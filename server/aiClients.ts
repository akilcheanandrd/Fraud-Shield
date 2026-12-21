import { GoogleGenAI } from '@google/genai';

function requireGeminiApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }
  return apiKey;
}

const HEADERS = { 'User-Agent': 'aistudio-build' };

let _defaultAi: GoogleGenAI | null = null;
let _decisionsAi: GoogleGenAI | null = null;
let _liveAi: GoogleGenAI | null = null;
let _mediaBetaAi: GoogleGenAI | null = null;

export function getDefaultAi(): GoogleGenAI {
  const apiKey = requireGeminiApiKey();
  if (!_defaultAi) {
    _defaultAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: HEADERS },
    });
  }
  return _defaultAi;
}

export function getDecisionsAi(): GoogleGenAI {
  const apiKey = requireGeminiApiKey();
  if (!_decisionsAi) {
    _decisionsAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: HEADERS },
    });
  }
  return _decisionsAi;
}

export function getLiveAi(): GoogleGenAI {
  const apiKey = requireGeminiApiKey();
  if (!_liveAi) {
    _liveAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: HEADERS },
    });
  }
  return _liveAi;
}

export function getMediaBetaAi(): GoogleGenAI {
  const apiKey = requireGeminiApiKey();
  if (!_mediaBetaAi) {
    _mediaBetaAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: HEADERS,
        timeout: 300_000,
      },
    });
  }
  return _mediaBetaAi;
}
