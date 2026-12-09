import { RequestHandler, Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { defaultRepo } from '../repositories/firestoreRepo.js';
import { DataRepository } from '../repositories/types.js';

const updateProfileSchema = z.object({
  full_name: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().max(30).optional().nullable(),
});

export function createProfileRouter(
  repo: DataRepository = defaultRepo,
  authMiddleware: RequestHandler = requireAuth
) {
  const router = Router();

  router.get('/me', authMiddleware, async (req, res) => {
    try {
      const userId = req.user!.id;
      const [profile, reportsPage, matches] = await Promise.all([
        repo.getProfile(userId),
        repo.listUserReports(userId, 50),
        repo.listMatchesForUser(userId, 50),
      ]);

      const reports = reportsPage.items;
      const reportIds = reports.map((r) => r.id);
      const logs = await repo.listAgentLogsByReports(reportIds, 20);

      res.json({
        profile: profile || req.user,
        summary: {
          lostCount: reports.filter((r) => r.report_type === 'lost').length,
          foundCount: reports.filter((r) => r.report_type === 'found').length,
          potentialMatchesCount: matches.filter((m) => m.status !== 'rejected').length,
          recoveredCount: reports.filter((r) => r.status === 'recovered').length,
          pendingVerifications: matches.filter((m) => m.status === 'verification_pending').length,
        },
        reports,
        recentMatches: matches.slice(0, 6),
        aiActivity: logs,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load profile dashboard.';
      console.error('[ProfileMe] Error:', msg);
      res.status(500).json({ error: `Failed to load profile dashboard: ${msg}` });
    }
  });

  router.patch('/me', authMiddleware, async (req, res) => {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile fields', details: parsed.error.flatten() });
      return;
    }

    try {
      // Strictly whitelist safe fields — never allow self-updating role or account_status
      const patch: Record<string, unknown> = {};
      if (parsed.data.full_name !== undefined) patch.full_name = parsed.data.full_name;
      if (parsed.data.phone !== undefined) patch.phone = parsed.data.phone;

      const updated = await repo.updateProfile(req.user!.id, patch);
      if (!updated) {
        res.status(404).json({ error: 'Profile not found.' });
        return;
      }
      res.json({ profile: updated });
    } catch (err) {
      console.error('[UpdateProfile] Error:', err);
      res.status(500).json({ error: 'Failed to update profile.' });
    }
  });

  return router;
}
