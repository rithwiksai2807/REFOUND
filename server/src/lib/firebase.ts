import { App, applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { Auth, getAuth } from 'firebase-admin/auth';
import { Firestore, getFirestore } from 'firebase-admin/firestore';
import { getStorage, Storage } from 'firebase-admin/storage';
import { env, getFirebaseConfigDiagnostics, isFirebaseConfigured } from '../config/env.js';

let appInstance: App | null = null;

export function getFirebaseApp(): App {
  const diag = getFirebaseConfigDiagnostics();
  if (!diag.configured) {
    throw new Error(
      `Firebase Admin SDK is missing required configuration: ${diag.missingVars.join(', ')}.`
    );
  }
  if (!appInstance) {
    const existing = getApps();
    if (existing.length > 0) {
      appInstance = existing[0];
    } else if (diag.mode === 'service_account_env') {
      appInstance = initializeApp({
        credential: cert({
          projectId: env.firebaseProjectId,
          clientEmail: env.firebaseClientEmail,
          privateKey: env.firebasePrivateKey,
        }),
        projectId: env.firebaseProjectId,
        storageBucket: env.firebaseStorageBucket || `${env.firebaseProjectId}.firebasestorage.app`,
      });
    } else {
      appInstance = initializeApp({
        credential: applicationDefault(),
        projectId: env.firebaseProjectId,
        storageBucket: env.firebaseStorageBucket || `${env.firebaseProjectId}.firebasestorage.app`,
      });
    }
  }
  return appInstance;
}

export function getFirebaseAuth(): Auth {
  return getAuth(getFirebaseApp());
}

export function getDb(): Firestore {
  return getFirestore(getFirebaseApp());
}

export function getStorageBucket() {
  const storage: Storage = getStorage(getFirebaseApp());
  return storage.bucket(env.firebaseStorageBucket || `${env.firebaseProjectId}.firebasestorage.app`);
}

export async function probeFirebaseConnectivity(): Promise<{
  configured: boolean;
  mode: string;
  missingVars: string[];
  firestoreReachable: boolean;
  authInitialized: boolean;
  projectId: string | null;
  error?: string;
}> {
  const diag = getFirebaseConfigDiagnostics();
  if (!isFirebaseConfigured()) {
    return {
      configured: false,
      mode: diag.mode,
      missingVars: diag.missingVars,
      firestoreReachable: false,
      authInitialized: false,
      projectId: diag.projectIdPresent ? env.firebaseProjectId : null,
      error: `Missing backend Firebase Admin variables: ${diag.missingVars.join(', ')}`,
    };
  }

  try {
    const auth = getFirebaseAuth();
    const db = getDb();
    await db.collection('item_reports').limit(1).get();
    return {
      configured: true,
      mode: diag.mode,
      missingVars: [],
      firestoreReachable: true,
      authInitialized: Boolean(auth),
      projectId: env.firebaseProjectId,
    };
  } catch (err) {
    return {
      configured: true,
      mode: diag.mode,
      missingVars: [],
      firestoreReachable: false,
      authInitialized: false,
      projectId: env.firebaseProjectId,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
