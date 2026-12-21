import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { Modality, type LiveServerMessage } from '@google/genai';
import { WebSocketServer, type WebSocket } from 'ws';
import { getLiveAi } from './aiClients.ts';
import { getDashboardMetrics } from './db.ts';

const ALLOWED_VOICES = new Set(['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir']);
const SAFE_LANG_CODE = /^[a-z]{2,3}(-[A-Z]{2})?$/;

function safeSend(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

async function handleLiveVoice(clientWs: WebSocket, reqUrl: URL) {
  const requestedVoice = reqUrl.searchParams.get('voice') || 'Zephyr';
  const voiceName = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Zephyr';

  let session: Awaited<ReturnType<ReturnType<typeof getLiveAi>['live']['connect']>> | null = null;
  let closed = false;

  try {
    const liveAi = getLiveAi();
    const metrics = getDashboardMetrics();

    session = await liveAi.live.connect({
      model: 'gemini-4-live',
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName } },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction: [
          'You are FraudShield Voice Analyst, an expert banking fraud risk advisor speaking concisely over live audio.',
          'Always remind analysts that all records are synthetic demonstration data and human approval is required before blocking any transaction.',
          `Current synthetic queue snapshot: ${metrics.totalTransactions} total transactions, ${metrics.suspiciousCount} suspicious, ${metrics.blockedCount} blocked, ${metrics.pendingReviewCount} pending human review, fraud detection rate ${metrics.fraudDetectionRate}%, average risk score ${metrics.avgRiskScore}/100.`,
          'Keep spoken answers clear, practical, and under 3 sentences unless asked for a deeper briefing.',
        ].join(' '),
      },
      callbacks: {
        onopen: () => {
          safeSend(clientWs, { type: 'ready', mode: 'voice', model: 'gemini-4-live', voice: voiceName });
        },
        onmessage: (message: LiveServerMessage) => {
          if (closed) return;
          const serverContent = message.serverContent;
          for (const part of serverContent?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              safeSend(clientWs, { type: 'audio', audio: part.inlineData.data });
            }
          }
          if (serverContent?.inputTranscription?.text) {
            safeSend(clientWs, {
              type: 'transcript',
              speaker: 'user',
              text: serverContent.inputTranscription.text,
            });
          }
          if (serverContent?.outputTranscription?.text) {
            safeSend(clientWs, {
              type: 'transcript',
              speaker: 'assistant',
              text: serverContent.outputTranscription.text,
            });
          }
          if (serverContent?.interrupted) {
            safeSend(clientWs, { type: 'interrupted' });
          }
          if (serverContent?.turnComplete) {
            safeSend(clientWs, { type: 'turnComplete' });
          }
        },
        onerror: (err: unknown) => {
          const message = err instanceof Error ? err.message : 'Live voice stream error.';
          safeSend(clientWs, { type: 'error', error: message });
        },
        onclose: () => {
          if (!closed) {
            safeSend(clientWs, { type: 'closed' });
          }
        },
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to connect to Gemini Live Voice.';
    safeSend(clientWs, { type: 'error', error: message });
    clientWs.close();
    return;
  }

  clientWs.on('message', (raw) => {
    if (!session || closed) return;
    try {
      const msg = JSON.parse(raw.toString()) as { type?: string; audio?: string };
      if (msg.type === 'audio' && typeof msg.audio === 'string' && msg.audio.length > 0) {
        session.sendRealtimeInput({
          audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
        });
      } else if (msg.type === 'audioStreamEnd') {
        session.sendRealtimeInput({ audioStreamEnd: true });
      }
    } catch {
      // Ignore malformed client audio frame
    }
  });

  clientWs.on('close', () => {
    closed = true;
    try {
      session?.close();
    } catch {
      // Already closed
    }
  });
}

async function handleLiveTranslate(clientWs: WebSocket, reqUrl: URL) {
  const rawLang = reqUrl.searchParams.get('targetLang') || 'es';
  const targetLanguageCode = SAFE_LANG_CODE.test(rawLang) ? rawLang : 'es';
  const requestedVoice = reqUrl.searchParams.get('voice') || '';
  const usePresetVoice = ALLOWED_VOICES.has(requestedVoice);

  let session: Awaited<ReturnType<ReturnType<typeof getLiveAi>['live']['connect']>> | null = null;
  let closed = false;

  try {
    const liveAi = getLiveAi();

    const config: Record<string, unknown> = {
      responseModalities: [Modality.AUDIO],
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      translationConfig: {
        targetLanguageCode,
        echoTargetLanguage: false,
      },
    };
    if (usePresetVoice) {
      config.speechConfig = {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: requestedVoice } },
      };
    }

    session = await liveAi.live.connect({
      model: 'gemini-4-live-translate',
      config,
      callbacks: {
        onopen: () => {
          safeSend(clientWs, {
            type: 'ready',
            mode: 'translate',
            model: 'gemini-4-live-translate',
            targetLanguageCode,
          });
        },
        onmessage: (message: LiveServerMessage) => {
          if (closed) return;
          const serverContent = message.serverContent;
          for (const part of serverContent?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              safeSend(clientWs, { type: 'audio', audio: part.inlineData.data });
            }
          }
          if (serverContent?.inputTranscription?.text) {
            safeSend(clientWs, {
              type: 'transcript',
              speaker: 'source',
              text: serverContent.inputTranscription.text,
            });
          }
          if (serverContent?.outputTranscription?.text) {
            safeSend(clientWs, {
              type: 'transcript',
              speaker: 'translated',
              text: serverContent.outputTranscription.text,
            });
          }
          if (serverContent?.interrupted) {
            safeSend(clientWs, { type: 'interrupted' });
          }
          if (serverContent?.turnComplete) {
            safeSend(clientWs, { type: 'turnComplete' });
          }
        },
        onerror: (err: unknown) => {
          const message = err instanceof Error ? err.message : 'Live translation stream error.';
          safeSend(clientWs, { type: 'error', error: message });
        },
        onclose: () => {
          if (!closed) {
            safeSend(clientWs, { type: 'closed' });
          }
        },
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to connect to Gemini Live Translate.';
    safeSend(clientWs, { type: 'error', error: message });
    clientWs.close();
    return;
  }

  clientWs.on('message', (raw) => {
    if (!session || closed) return;
    try {
      const msg = JSON.parse(raw.toString()) as { type?: string; audio?: string };
      if (msg.type === 'audio' && typeof msg.audio === 'string' && msg.audio.length > 0) {
        session.sendRealtimeInput({
          audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
        });
      } else if (msg.type === 'audioStreamEnd') {
        session.sendRealtimeInput({ audioStreamEnd: true });
      }
    } catch {
      // Ignore malformed client audio frame
    }
  });

  clientWs.on('close', () => {
    closed = true;
    try {
      session?.close();
    } catch {
      // Already closed
    }
  });
}

export function attachLiveWebSockets(server: import('node:http').Server) {
  const voiceWss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });
  const translateWss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });

  voiceWss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    const reqUrl = new URL(req.url || '/ws/live-voice', 'http://localhost');
    void handleLiveVoice(ws, reqUrl);
  });

  translateWss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    const reqUrl = new URL(req.url || '/ws/live-translate', 'http://localhost');
    void handleLiveTranslate(ws, reqUrl);
  });

  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const reqUrl = new URL(req.url || '/', 'http://localhost');
    if (reqUrl.pathname === '/ws/live-voice') {
      voiceWss.handleUpgrade(req, socket, head, (ws) => {
        voiceWss.emit('connection', ws, req);
      });
      return;
    }
    if (reqUrl.pathname === '/ws/live-translate') {
      translateWss.handleUpgrade(req, socket, head, (ws) => {
        translateWss.emit('connection', ws, req);
      });
      return;
    }
    // Leave other upgrade paths untouched so Vite/other middleware behaves normally if enabled
  });
}
