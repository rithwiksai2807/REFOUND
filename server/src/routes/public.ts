import { Router } from 'express';
import { env, getFirebaseConfigDiagnostics, isFirebaseConfigured, isGeminiConfigured } from '../config/env.js';
import { probeFirebaseConnectivity } from '../lib/firebase.js';
import { probeGeminiConnectivity } from '../lib/gemini.js';
import { defaultRepo } from '../repositories/firestoreRepo.js';
import { DataRepository } from '../repositories/types.js';

export function createPublicRouter(repo: DataRepository = defaultRepo, forceConfigured = false) {
  const router = Router();

  router.get('/health', async (req, res) => {
    const probeParam = String(req.query.probe || '');
    const shouldProbeGemini = probeParam === 'gemini' || probeParam === 'all';
    const shouldProbeFirebase = probeParam === 'firebase' || probeParam === 'all';

    const [geminiProbe, firebaseProbe] = await Promise.all([
      shouldProbeGemini ? probeGeminiConnectivity() : Promise.resolve(null),
      shouldProbeFirebase ? probeFirebaseConnectivity() : Promise.resolve(null),
    ]);

    const fbDiag = getFirebaseConfigDiagnostics();

    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      service: 'refound-api',
      integrations: {
        firebase: forceConfigured || isFirebaseConfigured(),
        firebaseMode: fbDiag.mode,
        firebaseMissingVars: forceConfigured ? [] : fbDiag.missingVars,
        gemini: isGeminiConfigured(),
        geminiModel: env.geminiModel,
        ...(geminiProbe ? { geminiProbe } : {}),
        ...(firebaseProbe ? { firebaseProbe } : {}),
      },
    });
  });

  router.get('/public/stats', async (_req, res) => {
    if (!forceConfigured && !isFirebaseConfigured()) {
      res.json({
        configured: false,
        stats: {
          itemsReported: 0,
          potentialMatches: 0,
          itemsRecovered: 0,
          activeUsers: 0,
        },
        recentActivity: [],
      });
      return;
    }

    try {
      const [reportCounts, matches, recoveries, activeUsers, recent] = await Promise.all([
        repo.countReports(false),
        repo.listAllMatches(500),
        repo.listAllRecoveries(500),
        repo.countActiveProfiles(),
        repo.listPublicReports({ limit: 8 }),
      ]);

      res.json({
        configured: true,
        stats: {
          itemsReported: reportCounts.total,
          potentialMatches: matches.length,
          itemsRecovered: recoveries.filter((r) => r.recovery_status === 'Successfully Recovered').length,
          activeUsers,
        },
        recentActivity: recent.items.map((r) => ({
          id: r.id,
          report_type: r.report_type,
          item_name: r.item_name,
          category: r.category,
          location_description: r.location_description,
          status: r.status,
          created_at: r.created_at,
        })),
      });
    } catch (err) {
      console.error('[PublicStats] Error:', err);
      res.status(500).json({ error: 'Failed to load platform statistics.' });
    }
  });

  router.get('/public/reports', async (req, res) => {
    if (!forceConfigured && !isFirebaseConfigured()) {
      res.json({ configured: false, reports: [], nextCursor: null });
      return;
    }

    try {
      const typeFilter = req.query.type === 'lost' || req.query.type === 'found' ? req.query.type : undefined;
      const categoryFilter = typeof req.query.category === 'string' ? req.query.category : undefined;
      const search = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;
      const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 24));
      const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;

      const result = await repo.listPublicReports({
        type: typeFilter,
        category: categoryFilter,
        search,
        limit,
        cursor,
      });

      res.json({
        configured: true,
        reports: result.items.map((r) => ({
          ...r,
          private_details: undefined,
          storage_notes: undefined,
        })),
        nextCursor: result.nextCursor,
      });
    } catch (err) {
      console.error('[PublicReports] Error:', err);
      res.status(500).json({ error: 'Failed to load public reports.' });
    }
  });

  return router;
}
