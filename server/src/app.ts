import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express, { RequestHandler } from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { requireAuth } from './middleware/auth.js';
import { generalApiLimiter } from './middleware/rateLimit.js';
import { defaultRepo } from './repositories/firestoreRepo.js';
import { DataRepository } from './repositories/types.js';
import { createAdminRouter } from './routes/admin.js';
import demoRoutes from './routes/demo.js';
import { createMatchesRouter } from './routes/matches.js';
import { createNotificationsRouter } from './routes/notifications.js';
import { createProfileRouter } from './routes/profile.js';
import { createPublicRouter } from './routes/public.js';
import { createRecoveryRouter } from './routes/recovery.js';
import { createReportsRouter } from './routes/reports.js';
import { createVerificationRouter } from './routes/verification.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface AppDependencies {
  repo?: DataRepository;
  authMiddleware?: RequestHandler;
  forceConfigured?: boolean;
  disableRateLimit?: boolean;
}

export function createApp(deps: AppDependencies = {}) {
  const repo = deps.repo ?? defaultRepo;
  const authMiddleware = deps.authMiddleware ?? requireAuth;

  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false,
    })
  );
  const allowedOrigins = new Set(
    env.clientUrl
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
  if (process.env.VERCEL_URL) {
    allowedOrigins.add(`https://${process.env.VERCEL_URL}`);
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    allowedOrigins.add(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
  }

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.has(origin) || origin.endsWith('.vercel.app')) {
          cb(null, true);
          return;
        }
        cb(new Error('Not allowed by CORS'));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '4mb' }));

  if (!deps.disableRateLimit) {
    app.use('/api', generalApiLimiter);
  }

  app.use('/api', createPublicRouter(repo, Boolean(deps.forceConfigured)));
  app.use('/api/reports', createReportsRouter(repo, authMiddleware));
  app.use('/api/matches', createMatchesRouter(repo, authMiddleware));
  app.use('/api/verifications', createVerificationRouter(repo, authMiddleware));
  app.use('/api/recovery', createRecoveryRouter(repo, authMiddleware));
  app.use('/api/notifications', createNotificationsRouter(repo, authMiddleware));
  app.use('/api/profile', createProfileRouter(repo, authMiddleware));
  app.use('/api/admin', createAdminRouter(repo, authMiddleware));
  app.use('/api/demo', demoRoutes);

  // Serve built Vite SPA in Cloud Run / standalone Node deployments (Vercel CDN handles static files)
  const clientDistDir = path.resolve(__dirname, '../../client/dist');
  if (!process.env.VERCEL && fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[UnhandledError]', err.message);
    res.status(400).json({ error: err.message || 'Request failed.' });
  });

  return app;
}
