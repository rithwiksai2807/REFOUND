import { RequestHandler, Router } from 'express';
import { z } from 'zod';
import {
  runRecoveryAgentAdvance,
  runRecoveryAgentCreate,
  SAFE_HANDOVER_HUBS,
} from '../agents/recoveryAgent.js';
import { requireAuth } from '../middleware/auth.js';
import { defaultRepo } from '../repositories/firestoreRepo.js';
import { DataRepository } from '../repositories/types.js';

const createRecoverySchema = z.object({
  match_id: z.string().min(1),
  handover_location: z.string().trim().min(3).max(250),
  handover_latitude: z.number().min(-90).max(90).optional().nullable(),
  handover_longitude: z.number().min(-180).max(180).optional().nullable(),
  is_safe_hub: z.boolean().optional(),
  scheduled_at: z.string().optional().nullable(),
});

const advanceSchema = z.object({
  action: z.enum(['schedule', 'confirm_handover', 'complete', 'reject_request']),
  scheduled_at: z.string().optional(),
  note: z.string().trim().max(400).optional(),
});

export function createRecoveryRouter(
  repo: DataRepository = defaultRepo,
  authMiddleware: RequestHandler = requireAuth
) {
  const router = Router();

  router.get('/hubs', (_req, res) => {
    res.json({ hubs: SAFE_HANDOVER_HUBS });
  });

  router.get('/my', authMiddleware, async (req, res) => {
    try {
      const userId = req.user!.id;
      const matches = await repo.listMatchesForUser(userId, 50);
      const verified = matches.filter((m) => m.status === 'verified' || m.status === 'recovered');

      const cases = await Promise.all(
        verified.map(async (m) => {
          const [lost, found, verif, rec] = await Promise.all([
            repo.getReportById(m.lost_report_id, false),
            repo.getReportById(m.found_report_id, false),
            repo.getVerificationByMatchAndClaimant(m.id, m.lost_user_id),
            repo.getRecoveryByMatchId(m.id),
          ]);
          return {
            match_id: m.id,
            overall_score: m.overall_score,
            confidence_level: m.confidence_level,
            match_status: m.status,
            userRole: m.lost_user_id === userId ? 'owner' : 'finder',
            lost_report: lost
              ? { item_name: lost.item_name, location_description: lost.location_description }
              : null,
            found_report: found
              ? {
                  item_name: found.item_name,
                  location_description: found.location_description,
                  storage_status: found.storage_status,
                }
              : null,
            verification: verif
              ? { id: verif.id, verification_status: verif.verification_status }
              : null,
            recovery: rec || null,
          };
        })
      );

      res.json({ cases });
    } catch (err) {
      console.error('[RecoveryMy] Error:', err);
      res.status(500).json({ error: 'Failed to load recovery cases.' });
    }
  });

  router.post('/', authMiddleware, async (req, res) => {
    const parsed = createRecoverySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid recovery request details', details: parsed.error.flatten() });
      return;
    }

    try {
      const m = await repo.getMatchById(parsed.data.match_id);
      if (!m) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const isParticipant = m.lost_user_id === req.user!.id || m.found_user_id === req.user!.id;
      if (!isParticipant && req.user!.role !== 'admin') {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      if (m.status !== 'verified' && m.status !== 'recovered') {
        res.status(400).json({ error: 'Ownership verification must be completed before requesting handover.' });
        return;
      }

      const lostReport = await repo.getReportById(m.lost_report_id);
      const result = await runRecoveryAgentCreate(
        {
          matchId: m.id,
          requesterId: req.user!.id,
          ownerId: m.lost_user_id,
          finderId: m.found_user_id,
          itemName: lostReport?.item_name || 'Item',
          handoverLocation: parsed.data.handover_location,
          handoverLatitude: parsed.data.handover_latitude,
          handoverLongitude: parsed.data.handover_longitude,
          isSafeHub: parsed.data.is_safe_hub,
          scheduledAt: parsed.data.scheduled_at,
        },
        repo
      );

      res.status(201).json(result);
    } catch (err) {
      console.error('[CreateRecovery] Error:', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create recovery request.' });
    }
  });

  router.post('/:id/advance', authMiddleware, async (req, res) => {
    const parsed = advanceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid recovery action.' });
      return;
    }

    try {
      const result = await runRecoveryAgentAdvance(
        {
          recoveryId: String(req.params.id),
          actorId: req.user!.id,
          actorRole: req.user!.role,
          action: parsed.data.action,
          scheduledAt: parsed.data.scheduled_at,
          note: parsed.data.note,
        },
        repo
      );
      res.json(result);
    } catch (err) {
      console.error('[AdvanceRecovery] Error:', err);
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update recovery status.' });
    }
  });

  return router;
}
