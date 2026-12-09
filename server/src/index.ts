import { createApp } from './app.js';
import { env, getFirebaseConfigDiagnostics, isGeminiConfigured } from './config/env.js';

const app = createApp();

app.listen(env.port, '0.0.0.0', () => {
  const fb = getFirebaseConfigDiagnostics();
  console.log(`RE:FOUND API listening on http://0.0.0.0:${env.port}`);
  console.log(
    `Google Services -> Firebase Admin: ${fb.configured ? `CONFIGURED (${fb.mode})` : 'NOT CONFIGURED'} | Gemini AI: ${
      isGeminiConfigured() ? `CONFIGURED (${env.geminiModel})` : 'NOT CONFIGURED (FALLBACK MODE)'
    }`
  );
  if (!fb.configured) {
    console.warn(
      `[WARN] Firebase Admin SDK missing: ${fb.missingVars.join(', ')}. Configure in root .env and restart the backend.`
    );
  }
  if (!isGeminiConfigured()) {
    console.warn(
      '[WARN] GEMINI_API_KEY is missing or placeholder. Add GEMINI_API_KEY=your_actual_api_key to .env at the project root and restart the backend to activate live Gemini AI.'
    );
  }
});
