import { RequestHandler, Router } from 'express';
import { z } from 'zod';
import { runNotificationAgent } from '../agents/notificationAgent.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { defaultRepo } from '../repositories/firestoreRepo.js';
import { DataRepository } from '../repositories/types.js';

export function createAdminRouter(
  repo: DataRepository = defaultRepo,
  authMiddleware: RequestHandler = requireAuth
) {
  const router = Router();
  router.use(authMiddleware, requireAdmin);

  router.get('/overview', async (_req, res) => {
    try {
      const [activeUsers, reportCounts, allReportsPage, matches, verifications, recoveries] =
        await Promise.all([
          repo.countActiveProfiles(),
          repo.countReports(false),
          repo.listAllReports(200),
          repo.listAllMatches(200),
          repo.listAllVerifications(200),
          repo.listAllRecoveries(200),
        ]);

      const reports = allReportsPage.items;
      const successfulRecoveries = recoveries.filter((r) => r.recovery_status === 'Successfully Recovered');
      const pendingVerifications = verifications.filter((v) =>
        ['Pending', 'In Progress', 'Needs Manual Review'].includes(v.verification_status)
      ).length;

      let avgRecoveryHours: number | null = null;
      const durations = successfulRecoveries
        .filter((r) => r.completed_at && r.created_at)
        .map((r) => (new Date(r.completed_at!).getTime() - new Date(r.created_at).getTime()) / (1000 * 60 * 60))
        .filter((h) => h >= 0);
      if (durations.length > 0) {
        avgRecoveryHours = Math.round((durations.reduce((a, b) => a + b, 0) / durations.length) * 10) / 10;
      }

      const categoryMap = new Map<string, { lost: number; found: number }>();
      for (const r of reports) {
        const curr = categoryMap.get(r.category) || { lost: 0, found: 0 };
        if (r.report_type === 'lost') curr.lost++;
        else curr.found++;
        categoryMap.set(r.category, curr);
      }

      const monthMap = new Map<string, { month: string; reports: number; recoveries: number }>();
      for (const r of reports) {
        const m = new Date(r.created_at).toISOString().slice(0, 7);
        const curr = monthMap.get(m) || { month: m, reports: 0, recoveries: 0 };
        curr.reports++;
        monthMap.set(m, curr);
      }
      for (const rec of successfulRecoveries) {
        const m = new Date(rec.completed_at || rec.created_at).toISOString().slice(0, 7);
        const curr = monthMap.get(m) || { month: m, reports: 0, recoveries: 0 };
        curr.recoveries++;
        monthMap.set(m, curr);
      }

      const recoverySuccessRate =
        reportCounts.lost > 0 ? Math.round((successfulRecoveries.length / reportCounts.lost) * 1000) / 10 : 0;

      res.json({
        totals: {
          totalUsers: activeUsers,
          totalLostReports: reportCounts.lost,
          totalFoundReports: reportCounts.found,
          potentialMatches: matches.length,
          successfulRecoveries: successfulRecoveries.length,
          pendingVerifications,
          recoverySuccessRate,
          avgRecoveryHours,
        },
        charts: {
          lostVsFound: [
            { name: 'Lost Reports', value: reportCounts.lost },
            { name: 'Found Reports', value: reportCounts.found },
          ],
          categoryBreakdown: Array.from(categoryMap.entries()).map(([category, counts]) => ({
            category,
            lost: counts.lost,
            found: counts.found,
            total: counts.lost + counts.found,
          })),
          confidenceDistribution: [
            {
              level: 'High Confidence',
              count: matches.filter((m) => m.confidence_level === 'High Confidence').length,
            },
            {
              level: 'Medium Confidence',
              count: matches.filter((m) => m.confidence_level === 'Medium Confidence').length,
            },
            {
              level: 'Low Confidence',
              count: matches.filter((m) => m.confidence_level === 'Low Confidence').length,
            },
          ],
          monthlyTrends: Array.from(monthMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
        },
      });
    } catch (err) {
      console.error('[AdminOverview] Error:', err);
      res.status(500).json({ error: 'Failed to load admin overview.' });
    }
  });

  router.get('/users', async (req, res) => {
    try {
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
      const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
      const result = await repo.listProfiles(limit, cursor);
      res.json({ users: result.items, nextCursor: result.nextCursor });
    } catch (err) {
      console.error('[AdminUsers] Error:', err);
      res.status(500).json({ error: 'Failed to load users.' });
    }
  });

  router.patch('/users/:id', async (req, res) => {
    const schema = z.object({
      account_status: z.enum(['active', 'suspended', 'banned']).optional(),
      role: z.enum(['user', 'admin']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid user update payload.' });
      return;
    }

    try {
      const updated = await repo.updateProfile(String(req.params.id), parsed.data);
      if (!updated) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      res.json({ user: updated });
    } catch (err) {
      console.error('[AdminUpdateUser] Error:', err);
      res.status(500).json({ error: 'Failed to update user account.' });
    }
  });

  router.get('/reports', async (req, res) => {
    try {
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
      const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
      const result = await repo.listAllReports(limit, cursor);
      res.json({ reports: result.items, nextCursor: result.nextCursor });
    } catch (err) {
      console.error('[AdminReports] Error:', err);
      res.status(500).json({ error: 'Failed to load reports.' });
    }
  });

  router.patch('/reports/:id', async (req, res) => {
    const schema = z.object({
      status: z.enum([
        'open',
        'processing',
        'matched',
        'verification_pending',
        'verified',
        'recovered',
        'archived',
        'flagged',
      ]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }

    try {
      const updated = await repo.updateReportStatus(String(req.params.id), parsed.data.status);
      if (!updated) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }
      res.json({ report: updated });
    } catch (err) {
      console.error('[AdminUpdateReport] Error:', err);
      res.status(500).json({ error: 'Failed to update report.' });
    }
  });

  router.get('/logs', async (req, res) => {
    try {
      const limit = Math.min(150, Math.max(1, Number(req.query.limit) || 80));
      const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
      const result = await repo.listAllAgentLogs(limit, cursor);
      res.json({ logs: result.items, nextCursor: result.nextCursor });
    } catch (err) {
      console.error('[AdminLogs] Error:', err);
      res.status(500).json({ error: 'Failed to load AI execution logs.' });
    }
  });

  router.get('/verifications', async (_req, res) => {
    try {
      const verifications = await repo.listAllVerifications(80);
      res.json({ verifications });
    } catch (err) {
      console.error('[AdminVerifications] Error:', err);
      res.status(500).json({ error: 'Failed to load verification sessions.' });
    }
  });

  router.post('/verifications/:id/review', async (req, res) => {
    const schema = z.object({
      decision: z.enum(['Verified', 'Rejected']),
      notes: z.string().trim().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Decision must be Verified or Rejected.' });
      return;
    }

    try {
      const session = await repo.updateVerification(String(req.params.id), {
        verification_status: parsed.data.decision,
        reviewed_by: req.user!.id,
        reviewer_notes: parsed.data.notes || null,
      });
      if (!session) {
        res.status(404).json({ error: 'Verification session not found.' });
        return;
      }

      const matchStatus = parsed.data.decision === 'Verified' ? 'verified' : 'rejected';
      const m = await repo.updateMatchStatus(session.match_id, matchStatus);
      if (parsed.data.decision === 'Verified' && m) {
        await Promise.all([
          repo.updateReportStatus(m.lost_report_id, 'verified'),
          repo.updateReportStatus(m.found_report_id, 'verified'),
        ]);
      }

      await runNotificationAgent(
        {
          userId: session.claimant_id,
          title: `Verification ${parsed.data.decision} by Administrator`,
          message:
            parsed.data.decision === 'Verified'
              ? 'An administrator reviewed and approved your ownership verification. Proceed to Recovery Center.'
              : `An administrator reviewed your claim and marked it as rejected.${parsed.data.notes ? ` Note: ${parsed.data.notes}` : ''}`,
          notificationType: parsed.data.decision === 'Verified' ? 'Verification Successful' : 'System Alert',
          relatedEntityType: 'verification',
          relatedEntityId: session.id,
        },
        repo
      );

      res.json({ session });
    } catch (err) {
      console.error('[AdminReviewVerification] Error:', err);
      res.status(500).json({ error: 'Failed to submit administrator review.' });
    }
  });

  router.get('/recoveries', async (_req, res) => {
    try {
      const recoveries = await repo.listAllRecoveries(80);
      res.json({ recoveries });
    } catch (err) {
      console.error('[AdminRecoveries] Error:', err);
      res.status(500).json({ error: 'Failed to load recovery requests.' });
    }
  });

  router.get('/weights', async (_req, res) => {
    try {
      const w = await repo.getMatchingWeights();
      res.json({
        weights: {
          visual_weight: w.visual,
          description_weight: w.description,
          category_weight: w.category,
          location_weight: w.location,
          temporal_weight: w.temporal,
        },
      });
    } catch (err) {
      console.error('[AdminWeightsGet] Error:', err);
      res.status(500).json({ error: 'Failed to load matching weights.' });
    }
  });

  router.put('/weights', async (req, res) => {
    const schema = z.object({
      visual_weight: z.number().min(0).max(1),
      description_weight: z.number().min(0).max(1),
      category_weight: z.number().min(0).max(1),
      location_weight: z.number().min(0).max(1),
      temporal_weight: z.number().min(0).max(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid weights.' });
      return;
    }

    const sum =
      parsed.data.visual_weight +
      parsed.data.description_weight +
      parsed.data.category_weight +
      parsed.data.location_weight +
      parsed.data.temporal_weight;

    if (Math.abs(sum - 1) > 0.01) {
      res.status(400).json({ error: `Weights must sum to 1.00 (currently ${sum.toFixed(2)}).` });
      return;
    }

    try {
      const saved = await repo.saveMatchingWeights(
        {
          visual: parsed.data.visual_weight,
          description: parsed.data.description_weight,
          category: parsed.data.category_weight,
          location: parsed.data.location_weight,
          temporal: parsed.data.temporal_weight,
        },
        req.user!.id
      );
      res.json({ weights: saved });
    } catch (err) {
      console.error('[AdminWeightsUpdate] Error:', err);
      res.status(500).json({ error: 'Failed to update matching weights.' });
    }
  });

  router.get('/moderation', async (_req, res) => {
    try {
      const flags = await repo.listModerationFlags(80);
      res.json({ flags });
    } catch (err) {
      console.error('[AdminModeration] Error:', err);
      res.status(500).json({ error: 'Failed to load moderation flags.' });
    }
  });

  router.patch('/moderation/:id', async (req, res) => {
    const schema = z.object({ status: z.enum(['open', 'reviewing', 'resolved', 'dismissed']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid moderation status.' });
      return;
    }

    try {
      const updated = await repo.updateModerationFlag(String(req.params.id), {
        status: parsed.data.status,
        resolved_by: req.user!.id,
      });
      if (!updated) {
        res.status(404).json({ error: 'Flag not found.' });
        return;
      }
      res.json({ flag: updated });
    } catch (err) {
      console.error('[AdminModerationUpdate] Error:', err);
      res.status(500).json({ error: 'Failed to update moderation flag.' });
    }
  });

  return router;
}
