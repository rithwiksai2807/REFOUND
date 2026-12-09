import { Request, Response, NextFunction } from 'express';
import { getFirebaseConfigDiagnostics, isFirebaseConfigured } from '../config/env.js';
import { getDb, getFirebaseAuth } from '../lib/firebase.js';

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: 'user' | 'admin';
  full_name: string;
  account_status: 'active' | 'suspended' | 'banned';
}

export interface TokenVerifier {
  verifyIdToken: (token: string) => Promise<{
    uid: string;
    email?: string;
    name?: string;
  }>;
  getUserProfile: (uid: string, fallbackEmail: string, fallbackName: string) => Promise<AuthenticatedUser>;
}

const defaultTokenVerifier: TokenVerifier = {
  async verifyIdToken(token: string) {
    const decoded = await getFirebaseAuth().verifyIdToken(token, true);
    return {
      uid: decoded.uid,
      email: decoded.email,
      name: decoded.name,
    };
  },
  async getUserProfile(uid: string, fallbackEmail: string, fallbackName: string) {
    const db = getDb();
    const ref = db.collection('profiles').doc(uid);
    const snap = await ref.get();

    if (!snap.exists) {
      const now = new Date().toISOString();
      const newProfile = {
        id: uid,
        email: fallbackEmail,
        full_name: fallbackName,
        phone: null,
        role: 'user' as const,
        account_status: 'active' as const,
        created_at: now,
        updated_at: now,
      };
      await ref.set(newProfile);
      return {
        id: uid,
        email: fallbackEmail,
        role: 'user',
        full_name: fallbackName,
        account_status: 'active',
      };
    }

    const data = snap.data()!;
    return {
      id: uid,
      email: String(data.email || fallbackEmail),
      role: data.role === 'admin' ? 'admin' : 'user',
      full_name: String(data.full_name || fallbackName),
      account_status: (data.account_status as AuthenticatedUser['account_status']) || 'active',
    };
  },
};

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export function createRequireAuth(verifier: TokenVerifier = defaultTokenVerifier, bypassConfigCheck = false) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!bypassConfigCheck && !isFirebaseConfigured()) {
      const diag = getFirebaseConfigDiagnostics();
      res.status(503).json({
        error: `Firebase Admin SDK not configured on backend. Missing: ${diag.missingVars.join(', ')}`,
        code: 'FIREBASE_NOT_CONFIGURED',
        missingVars: diag.missingVars,
        message: 'Set FIREBASE_PROJECT_ID and service account credentials in root .env (or GOOGLE_APPLICATION_CREDENTIALS), then restart the backend.',
      });
      return;
    }

    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing or invalid authorization token.' });
      return;
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: 'Empty authorization token.' });
      return;
    }

    let decoded: { uid: string; email?: string; name?: string };
    try {
      decoded = await verifier.verifyIdToken(token);
    } catch {
      res.status(401).json({ error: 'Invalid or expired Firebase ID token.' });
      return;
    }

    try {
      const fallbackEmail = decoded.email || '';
      const fallbackName = decoded.name || fallbackEmail.split('@')[0] || 'User';
      const profile = await verifier.getUserProfile(decoded.uid, fallbackEmail, fallbackName);

      if (profile.account_status !== 'active') {
        res.status(403).json({ error: `Account is ${profile.account_status}. Please contact support.` });
        return;
      }

      req.user = profile;
      next();
    } catch (err) {
      console.error('[AuthMiddleware] Firestore profile error:', err instanceof Error ? err.message : err);
      res.status(503).json({
        error: 'Authenticated, but Cloud Firestore is unreachable or not initialized.',
        code: 'FIRESTORE_UNAVAILABLE',
      });
    }
  };
}

export const requireAuth = createRequireAuth();

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges required.' });
    return;
  }
  next();
}
