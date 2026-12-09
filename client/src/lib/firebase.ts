import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import { Auth, getAuth } from 'firebase/auth';

function cleanClientEnv(raw: string | undefined): string {
  return (raw || '')
    .trim()
    .replace(/[,;]+$/, '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
}

const firebaseConfig = {
  apiKey: cleanClientEnv(import.meta.env.VITE_FIREBASE_API_KEY),
  authDomain: cleanClientEnv(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN),
  projectId: cleanClientEnv(import.meta.env.VITE_FIREBASE_PROJECT_ID),
  storageBucket: cleanClientEnv(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET),
  messagingSenderId: cleanClientEnv(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID),
  appId: cleanClientEnv(import.meta.env.VITE_FIREBASE_APP_ID),
};

export const isClientFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    !firebaseConfig.apiKey.includes('your-firebase') &&
    !firebaseConfig.projectId.includes('your-firebase')
);

let firebaseApp: FirebaseApp | null = null;
let firebaseAuth: Auth | null = null;

if (isClientFirebaseConfigured) {
  firebaseApp = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  firebaseAuth = getAuth(firebaseApp);
}

export { firebaseApp, firebaseAuth };
