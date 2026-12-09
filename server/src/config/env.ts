import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '../../..');

// Load root .env first (canonical), then server/.env and cwd/.env if distinct
dotenv.config({ path: path.resolve(REPO_ROOT, '.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function parseWeight(val: string | undefined, fallback: number): number {
  const num = Number(val);
  return Number.isFinite(num) && num >= 0 && num <= 1 ? num : fallback;
}

function cleanEnvValue(raw: string | undefined): string {
  return (raw || '')
    .trim()
    .replace(/[,;]+$/, '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
}

function resolveGoogleCredentialsPath(): string {
  const raw = cleanEnvValue(process.env.GOOGLE_APPLICATION_CREDENTIALS);
  if (!raw) return '';
  const resolved = path.isAbsolute(raw) ? raw : path.resolve(REPO_ROOT, raw);
  process.env.GOOGLE_APPLICATION_CREDENTIALS = resolved;
  return resolved;
}

const resolvedGacPath = resolveGoogleCredentialsPath();

function resolveFirebaseProjectId(): string {
  const candidates = [
    cleanEnvValue(process.env.FIREBASE_PROJECT_ID),
    cleanEnvValue(process.env.GOOGLE_CLOUD_PROJECT),
    cleanEnvValue(process.env.VITE_FIREBASE_PROJECT_ID),
  ];
  for (const c of candidates) {
    if (c && !c.includes('your-firebase')) return c;
  }
  return candidates[0] || '';
}

export const env = {
  // Google Cloud Run injects PORT (defaults to 8080)
  port: Number(process.env.PORT) || 8080,
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',

  firebaseProjectId: resolveFirebaseProjectId(),
  firebaseClientEmail: cleanEnvValue(process.env.FIREBASE_CLIENT_EMAIL),
  firebasePrivateKey: cleanEnvValue(process.env.FIREBASE_PRIVATE_KEY).replace(/\\n/g, '\n'),
  firebaseStorageBucket:
    cleanEnvValue(process.env.FIREBASE_STORAGE_BUCKET) ||
    cleanEnvValue(process.env.VITE_FIREBASE_STORAGE_BUCKET),
  googleApplicationCredentialsPath: resolvedGacPath,

  geminiApiKey: cleanEnvValue(process.env.GEMINI_API_KEY),
  geminiModel: cleanEnvValue(process.env.GEMINI_MODEL) || 'gemini-3.5-flash-lite',

  defaultWeights: {
    visual: parseWeight(process.env.MATCH_WEIGHT_VISUAL, 0.30),
    description: parseWeight(process.env.MATCH_WEIGHT_DESCRIPTION, 0.25),
    category: parseWeight(process.env.MATCH_WEIGHT_CATEGORY, 0.15),
    location: parseWeight(process.env.MATCH_WEIGHT_LOCATION, 0.20),
    temporal: parseWeight(process.env.MATCH_WEIGHT_TEMPORAL, 0.10),
  },
};

export function getFirebaseConfigDiagnostics(): {
  configured: boolean;
  mode: 'service_account_env' | 'google_application_credentials' | 'cloud_run_adc' | 'unconfigured';
  missingVars: string[];
  projectIdPresent: boolean;
} {
  const hasProject = Boolean(env.firebaseProjectId && !env.firebaseProjectId.includes('your-firebase'));
  const hasEmail = Boolean(
    env.firebaseClientEmail && !env.firebaseClientEmail.includes('xxxxx')
  );
  const hasPrivateKey = Boolean(
    env.firebasePrivateKey &&
      !env.firebasePrivateKey.includes('YOUR_PRIVATE_KEY') &&
      env.firebasePrivateKey.includes('BEGIN PRIVATE KEY')
  );
  const hasExplicitCreds = hasEmail && hasPrivateKey;
  const hasGacFile = Boolean(
    env.googleApplicationCredentialsPath && fs.existsSync(env.googleApplicationCredentialsPath)
  );
  const isCloudRun = Boolean(process.env.K_SERVICE);

  const missingVars: string[] = [];
  if (!hasProject) {
    missingVars.push('FIREBASE_PROJECT_ID');
  }
  if (!hasExplicitCreds && !hasGacFile && !isCloudRun) {
    if (env.googleApplicationCredentialsPath && !hasGacFile) {
      missingVars.push('GOOGLE_APPLICATION_CREDENTIALS (file not found at configured path)');
    } else {
      missingVars.push('FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY (or GOOGLE_APPLICATION_CREDENTIALS)');
    }
  }

  let mode: 'service_account_env' | 'google_application_credentials' | 'cloud_run_adc' | 'unconfigured' =
    'unconfigured';
  if (hasProject && hasExplicitCreds) mode = 'service_account_env';
  else if (hasProject && hasGacFile) mode = 'google_application_credentials';
  else if (hasProject && isCloudRun) mode = 'cloud_run_adc';

  return {
    configured: mode !== 'unconfigured',
    mode,
    missingVars,
    projectIdPresent: hasProject,
  };
}

export function isFirebaseConfigured(): boolean {
  return getFirebaseConfigDiagnostics().configured;
}

export function isGeminiConfigured(): boolean {
  const key = env.geminiApiKey;
  if (!key) return false;
  const lower = key.toLowerCase();
  return (
    !lower.includes('your-google-gemini') &&
    !lower.includes('your_actual_api_key') &&
    !lower.includes('your_api_key') &&
    key.length >= 16
  );
}
