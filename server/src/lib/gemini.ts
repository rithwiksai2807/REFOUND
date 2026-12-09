import { GoogleGenAI, Part } from '@google/genai';
import { env, isGeminiConfigured } from '../config/env.js';

let geminiClient: GoogleGenAI | null = null;
let cachedApiKey = '';

const FALLBACK_GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3-flash', 'gemini-2.5-flash'];

export function getGeminiClient(): GoogleGenAI | null {
  if (!isGeminiConfigured()) return null;
  if (!geminiClient || cachedApiKey !== env.geminiApiKey) {
    cachedApiKey = env.geminiApiKey;
    geminiClient = new GoogleGenAI({ apiKey: env.geminiApiKey });
  }
  return geminiClient;
}

export async function generateGeminiJson<T>(params: {
  parts: Array<string | Part>;
  temperature?: number;
}): Promise<{ data: T; modelUsed: string }> {
  const client = getGeminiClient();
  if (!client) {
    throw new Error('GEMINI_API_KEY missing or placeholder.');
  }

  const candidateModels = Array.from(new Set([env.geminiModel, ...FALLBACK_GEMINI_MODELS]));
  let lastError: unknown;

  for (const model of candidateModels) {
    try {
      const raw = await withRetry(async () => {
        const response = await client.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: params.parts.map((p) => (typeof p === 'string' ? { text: p } : p)),
            },
          ],
          config: {
            responseMimeType: 'application/json',
            temperature: params.temperature ?? 0.15,
          },
        });
        return response.text || '';
      });

      return {
        data: parseJsonFromGemini<T>(raw),
        modelUsed: model,
      };
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isModelNotFound = msg.includes('404') || msg.includes('NOT_FOUND') || msg.includes('no longer available');
      if (!isModelNotFound) {
        throw err;
      }
    }
  }

  throw lastError;
}

export async function probeGeminiConnectivity(): Promise<{
  configured: boolean;
  reachable: boolean;
  model: string;
  error?: string;
}> {
  if (!isGeminiConfigured()) {
    return {
      configured: false,
      reachable: false,
      model: env.geminiModel,
      error: 'GEMINI_API_KEY is not set in backend .env. Add GEMINI_API_KEY=your_actual_api_key and restart the backend.',
    };
  }

  try {
    const res = await generateGeminiJson<{ ok?: boolean }>({
      parts: ['Return ONLY JSON: {"ok": true}'],
      temperature: 0,
    });
    return {
      configured: true,
      reachable: Boolean(res.data.ok),
      model: res.modelUsed,
    };
  } catch (err) {
    return {
      configured: true,
      reachable: false,
      model: env.geminiModel,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function withRetry<T>(
  operation: () => Promise<T>,
  retries = 2,
  baseDelayMs = 800
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('ETIMEDOUT') ||
        msg.includes('fetch failed');
      if (!isTransient || attempt === retries) {
        break;
      }
      const delay = baseDelayMs * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

export function parseJsonFromGemini<T>(rawText: string): T {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

export async function fetchImageAsBase64(imageUrl: string): Promise<{ data: string; mimeType: string } | null> {
  try {
    if (imageUrl.startsWith('data:')) {
      const match = imageUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) return null;
      return { mimeType: match[1], data: match[2] };
    }
    const response = await fetch(imageUrl, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) return null;
    const contentType = response.headers.get('content-type') || 'image/jpeg';
    const mimeType = contentType.split(';')[0].trim();
    if (!mimeType.startsWith('image/')) return null;
    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength > 6 * 1024 * 1024) return null;
    const base64 = Buffer.from(arrayBuffer).toString('base64');
    return { data: base64, mimeType };
  } catch {
    return null;
  }
}
