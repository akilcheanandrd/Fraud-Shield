import { useEffect, useRef, useState } from 'react';
import {
  Globe2,
  Mic,
  MicOff,
  Radio,
  Sparkles,
  Square,
  Volume2,
  Waves,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

type StudioMode = 'voice' | 'translate';

interface TranscriptItem {
  id: number;
  speaker: 'user' | 'assistant' | 'source' | 'translated';
  text: string;
  time: string;
}

const VOICES = ['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir'] as const;

const LANGUAGES = [
  { code: 'es', label: 'Spanish (Español)' },
  { code: 'fr', label: 'French (Français)' },
  { code: 'de', label: 'German (Deutsch)' },
  { code: 'hi', label: 'Hindi (हिन्दी)' },
  { code: 'ta', label: 'Tamil (தமிழ்)' },
  { code: 'te', label: 'Telugu (తెలుగు)' },
  { code: 'ar', label: 'Arabic (العربية)' },
  { code: 'ja', label: 'Japanese (日本語)' },
  { code: 'zh', label: 'Chinese (中文)' },
  { code: 'ko', label: 'Korean (한국어)' },
  { code: 'pt', label: 'Portuguese (Português)' },
  { code: 'it', label: 'Italian (Italiano)' },
  { code: 'nl', label: 'Dutch (Nederlands)' },
  { code: 'ru', label: 'Russian (Русский)' },
  { code: 'tr', label: 'Turkish (Türkçe)' },
  { code: 'id', label: 'Indonesian (Bahasa)' },
  { code: 'vi', label: 'Vietnamese (Tiếng Việt)' },
  { code: 'th', label: 'Thai (ไทย)' },
  { code: 'pl', label: 'Polish (Polski)' },
  { code: 'sv', label: 'Swedish (Svenska)' },
];

function float32ToPcm16Base64(float32: Float32Array): string {
  const pcm16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(pcm16.buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function pcm16Base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

export function VoiceStudioView() {
  const { voicePreference, syncVoicePreference } = useAuth();
  const [mode, setMode] = useState<StudioMode>('voice');
  const [targetLang, setTargetLang] = useState('es');
  const [mirrorSpeakerVoice, setMirrorSpeakerVoice] = useState(true);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [transcripts, setTranscripts] = useState<TranscriptItem[]>([]);
  const [seq, setSeq] = useState(1);

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const seqRef = useRef(seq);

  useEffect(() => {
    seqRef.current = seq;
  }, [seq]);

  const stopOutputPlayback = () => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
  };

  const cleanupSession = () => {
    stopOutputPlayback();
    try {
      processorRef.current?.disconnect();
    } catch {
      // ignore
    }
    processorRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close();
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close();
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'audioStreamEnd' }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    setMicLevel(0);
  };

  useEffect(() => {
    return () => {
      cleanupSession();
    };
  }, []);

  const appendTranscript = (speaker: TranscriptItem['speaker'], text: string) => {
    const clean = text.trim();
    if (!clean) return;
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker && last.text.length < 220) {
        return [...prev.slice(0, -1), { ...last, text: `${last.text} ${clean}` }];
      }
      const nextId = seqRef.current + 1;
      setSeq(nextId);
      return [...prev, { id: nextId, speaker, text: clean, time: now }].slice(-40);
    });
  };

  const schedulePcm24k = (base64Audio: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    const float32 = pcm16Base64ToFloat32(base64Audio);
    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    activeSourcesRef.current.add(source);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
    };

    const startAt = Math.max(ctx.currentTime + 0.02, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;
  };

  async function startSession() {
    cleanupSession();
    setError(null);
    setStatus('connecting');

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setStatus('error');
      setError('Microphone permission denied. Please allow microphone access to start live audio.');
      return;
    }
    streamRef.current = stream;

    const inputCtx = new AudioContext({ sampleRate: 16000 });
    const outputCtx = new AudioContext({ sampleRate: 24000 });
    inputCtxRef.current = inputCtx;
    outputCtxRef.current = outputCtx;

    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const path =
      mode === 'voice'
        ? `/ws/live-voice?voice=${encodeURIComponent(voicePreference)}`
        : `/ws/live-translate?targetLang=${encodeURIComponent(targetLang)}${mirrorSpeakerVoice ? '' : `&voice=${encodeURIComponent(voicePreference)}`}`;

    const ws = new WebSocket(`${proto}://${window.location.host}${path}`);
    wsRef.current = ws;

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string) as {
          type?: string;
          audio?: string;
          speaker?: TranscriptItem['speaker'];
          text?: string;
          error?: string;
        };
        if (msg.type === 'ready') {
          setStatus('live');
        } else if (msg.type === 'audio' && msg.audio) {
          schedulePcm24k(msg.audio);
        } else if (msg.type === 'transcript' && msg.speaker && msg.text) {
          appendTranscript(msg.speaker, msg.text);
        } else if (msg.type === 'interrupted') {
          stopOutputPlayback();
        } else if (msg.type === 'error') {
          setError(msg.error || 'Live audio stream encountered an error.');
          setStatus('error');
          cleanupSession();
        } else if (msg.type === 'closed') {
          setStatus('idle');
          cleanupSession();
        }
      } catch {
        // ignore malformed message
      }
    };

    ws.onerror = () => {
      setError('Unable to connect to the live Gemini WebSocket endpoint.');
      setStatus('error');
      cleanupSession();
    };

    ws.onclose = () => {
      setStatus((prev) => (prev === 'error' ? 'error' : 'idle'));
    };

    const source = inputCtx.createMediaStreamSource(stream);
    const processor = inputCtx.createScriptProcessor(4096, 1, 1);
    processorRef.current = processor;
    source.connect(processor);
    processor.connect(inputCtx.destination);

    processor.onaudioprocess = (e) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const samples = e.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < samples.length; i += 4) {
        sum += samples[i] * samples[i];
      }
      const rms = Math.sqrt(sum / (samples.length / 4));
      setMicLevel(Math.min(100, Math.round(rms * 380)));

      ws.send(JSON.stringify({ type: 'audio', audio: float32ToPcm16Base64(samples) }));
    };
  }

  function stopSession() {
    cleanupSession();
    setStatus('idle');
  }

  const isActive = status === 'live' || status === 'connecting';

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Vibrant Hero Switcher */}
      <section className="overflow-hidden rounded-2xl bg-gradient-to-r from-indigo-900 via-violet-800 to-cyan-700 p-6 text-white shadow-xl">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-cyan-200">
              <Radio className="h-4 w-4" />
              Real-Time Multimodal Audio Studio
            </div>
            <h2 className="mt-2 text-2xl font-bold tracking-tight">
              {mode === 'voice'
                ? 'Live Fraud Analyst Voice Briefing'
                : 'Live Cross-Border Speech Translation'}
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-indigo-100 sm:text-[13px]">
              {mode === 'voice'
                ? 'Converse hands-free with FraudShield’s Gemini 4 Live analyst about suspicious transactions, risk indicators, and human approval checks.'
                : 'Speak naturally for real-time speech-to-speech interpretation across global banking hubs via Gemini 4 Live Translate.'}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 rounded-xl bg-white/15 p-1.5 backdrop-blur-sm">
            <button
              type="button"
              onClick={() => {
                if (isActive) stopSession();
                setMode('voice');
              }}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-all whitespace-nowrap ${
                mode === 'voice'
                  ? 'bg-white text-indigo-900 shadow-sm'
                  : 'text-white hover:bg-white/10'
              }`}
            >
              <Mic className="h-3.5 w-3.5" />
              Voice Analyst
            </button>
            <button
              type="button"
              onClick={() => {
                if (isActive) stopSession();
                setMode('translate');
              }}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-all whitespace-nowrap ${
                mode === 'translate'
                  ? 'bg-white text-cyan-900 shadow-sm'
                  : 'text-white hover:bg-white/10'
              }`}
            >
              <Globe2 className="h-3.5 w-3.5" />
              Live Translate
            </button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Audio Controls Panel */}
        <section className="fs-surface rounded-2xl p-6 lg:col-span-5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Waves className="h-4 w-4 text-indigo-600" />
            Session Controls
          </h3>

          <div className="mt-4 space-y-4">
            {mode === 'translate' && (
              <>
                <label className="block text-xs">
                  <span className="mb-1.5 block font-semibold text-slate-700">Target Language</span>
                  <select
                    disabled={isActive}
                    value={targetLang}
                    onChange={(e) => setTargetLang(e.target.value)}
                    className="w-full rounded-xl border border-indigo-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none disabled:opacity-60"
                  >
                    {LANGUAGES.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-2.5 rounded-xl border border-indigo-100 bg-indigo-50/60 px-3.5 py-2.5 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    disabled={isActive}
                    checked={mirrorSpeakerVoice}
                    onChange={(e) => setMirrorSpeakerVoice(e.target.checked)}
                    className="h-4 w-4 rounded accent-indigo-600"
                  />
                  <span>Mirror speaker’s voice characteristics automatically</span>
                </label>
              </>
            )}

            {(mode === 'voice' || !mirrorSpeakerVoice) && (
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Preset Voice Profile
                </span>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {VOICES.map((voice) => (
                    <button
                      key={voice}
                      type="button"
                      disabled={isActive}
                      onClick={() => void syncVoicePreference(voice)}
                      className={`rounded-lg border px-2 py-2 text-xs font-semibold transition-all disabled:opacity-60 ${
                        voicePreference === voice
                          ? 'border-indigo-600 bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300'
                      }`}
                    >
                      {voice}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Live Mic Level Meter */}
            <div className="rounded-xl border border-slate-200/80 bg-slate-50 p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-slate-700">
                  {status === 'live' ? (
                    <Volume2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <MicOff className="h-4 w-4 text-slate-400" />
                  )}
                  {status === 'live'
                    ? 'Microphone streaming (16kHz PCM)'
                    : status === 'connecting'
                      ? 'Connecting to Gemini Live…'
                      : 'Ready to connect'}
                </span>
                <span className="font-mono text-[11px] font-semibold text-indigo-700 tabular-nums">
                  {micLevel}%
                </span>
              </div>
              <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-cyan-500 to-indigo-600 transition-all duration-75"
                  style={{ width: `${Math.max(isActive ? 4 : 0, micLevel)}%` }}
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                {error}
              </div>
            )}

            <div className="flex items-center gap-3 pt-1">
              {!isActive ? (
                <button
                  type="button"
                  onClick={startSession}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-600 px-5 py-3 text-sm font-bold text-white shadow-md transition-all hover:opacity-95"
                >
                  <Mic className="h-4 w-4" />
                  {mode === 'voice' ? 'Start Voice Conversation' : 'Start Live Translation'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopSession}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 px-5 py-3 text-sm font-bold text-white shadow-md transition-all hover:opacity-95"
                >
                  <Square className="h-4 w-4" />
                  End Live Session
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Live Transcript Feed */}
        <section className="fs-surface flex min-h-[380px] flex-col rounded-2xl p-6 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Sparkles className="h-4 w-4 text-violet-600" />
                Live Audio Transcript
              </h3>
              <p className="text-[11px] text-slate-500">
                24kHz PCM streamed output with automatic barge-in interruption handling
              </p>
            </div>
            {transcripts.length > 0 && (
              <button
                type="button"
                onClick={() => setTranscripts([])}
                className="rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                Clear
              </button>
            )}
          </div>

          <div className="scroll-subtle mt-4 flex-1 space-y-3 overflow-y-auto pr-1">
            {transcripts.length === 0 ? (
              <div className="flex h-full min-h-[240px] flex-col items-center justify-center text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-100 to-cyan-100 text-indigo-700">
                  {mode === 'voice' ? <Mic className="h-6 w-6" /> : <Globe2 className="h-6 w-6" />}
                </div>
                <p className="text-sm font-semibold text-slate-800">
                  {mode === 'voice'
                    ? 'Ask about suspicious alerts or risk trends'
                    : 'Speak in any language for real-time translation'}
                </p>
                <p className="mt-1 max-w-sm text-xs text-slate-500">
                  {mode === 'voice'
                    ? 'Try: “Summarize how many suspicious transactions are waiting for my approval.”'
                    : 'Translated speech plays back automatically in real time with synced captions.'}
                </p>
              </div>
            ) : (
              transcripts.map((item) => {
                const isInput = item.speaker === 'user' || item.speaker === 'source';
                return (
                  <div
                    key={item.id}
                    className={`flex ${isInput ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed shadow-xs ${
                        isInput
                          ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white'
                          : 'border border-cyan-200 bg-gradient-to-br from-cyan-50 to-white text-slate-800'
                      }`}
                    >
                      <div
                        className={`mb-1 text-[10px] font-bold uppercase tracking-wide ${
                          isInput ? 'text-indigo-200' : 'text-cyan-700'
                        }`}
                      >
                        {item.speaker === 'user'
                          ? 'Analyst'
                          : item.speaker === 'assistant'
                            ? 'FraudShield Voice'
                            : item.speaker === 'source'
                              ? 'Spoken Input'
                              : 'Translated Audio'}{' '}
                        · {item.time}
                      </div>
                      <p>{item.text}</p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
