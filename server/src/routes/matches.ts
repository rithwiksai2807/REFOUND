import { RequestHandler, Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { defaultRepo } from '../repositories/firestoreRepo.js';
import { DataRepository } from '../repositories/types.js';
import { sanitizePublicReport } from '../utils/sanitizers.js';

export function createMatchesRouter(
  repo: DataRepository = defaultRepo,
  authMiddleware: RequestHandler = requireAuth
) {
  const router = Router();

  router.get('/my', authMiddleware, async (req, res) => {
    try {
      const userId = req.user!.id;
      const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 25));
      const rawMatches = await repo.listMatchesForUser(userId, limit);

      const matches = await Promise.all(
        rawMatches.map(async (m) => {
          const [lost, found, verif, rec] = await Promise.all([
            repo.getReportById(m.lost_report_id, false),
            repo.getReportById(m.found_report_id, false),
            repo.getVerificationByMatchAndClaimant(m.id, m.lost_user_id),
            repo.getRecoveryByMatchId(m.id),
          ]);
          return {
            ...m,
            userRoleInMatch: m.lost_user_id === userId ? 'owner' : 'finder',
            lost_report: lost ? sanitizePublicReport(lost, userId, req.user!.role) : null,
            found_report: found ? sanitizePublicReport(found, userId, req.user!.role) : null,
            verification: verif
              ? {
                  id: verif.id,
                  verification_status: verif.verification_status,
                  attempt_count: verif.attempt_count,
                  max_attempts: verif.max_attempts,
                  created_at: verif.created_at,
                }
              : null,
            recovery: rec
              ? {
                  id: rec.id,
                  recovery_status: rec.recovery_status,
                  handover_location: rec.handover_location,
                  scheduled_at: rec.scheduled_at,
                }
              : null,
          };
        })
      );

      res.json({ matches });
    } catch (err) {
      console.error('[MatchesMy] Error:', err);
      res.status(500).json({ error: 'Failed to load matches.' });
    }
  });

  router.get('/:id', authMiddleware, async (req, res) => {
    try {
      const matchId = String(req.params.id);
      const m = await repo.getMatchById(matchId);
      if (!m) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const isParticipant = m.lost_user_id === req.user!.id || m.found_user_id === req.user!.id;
      if (!isParticipant && req.user!.role !== 'admin') {
        res.status(403).json({ error: 'Only match participants or administrators may view this match.' });
        return;
      }

      const [lost, found, lostAnalysis, foundAnalysis, verif, rec] = await Promise.all([
        repo.getReportById(m.lost_report_id, true),
        repo.getReportById(m.found_report_id, true),
        repo.getAnalysis(m.lost_report_id),
        repo.getAnalysis(m.found_report_id),
        repo.getVerificationByMatchAndClaimant(m.id, m.lost_user_id),
        repo.getRecoveryByMatchId(m.id),
      ]);

      res.json({
        match: {
          ...m,
          userRoleInMatch:
            m.lost_user_id === req.user!.id ? 'owner' : m.found_user_id === req.user!.id ? 'finder' : 'admin',
          lost_report: lost
            ? sanitizePublicReport({ ...lost, ai_analysis: lostAnalysis }, req.user!.id, req.user!.role)
            : null,
          found_report: found
            ? sanitizePublicReport({ ...found, ai_analysis: foundAnalysis }, req.user!.id, req.user!.role)
            : null,
          verification: verif
            ? {
                id: verif.id,
                match_id: verif.match_id,
                claimant_id: verif.claimant_id,
                questions: verif.questions,
                responses: verif.responses,
                ai_evaluation: verif.ai_evaluation,
                attempt_count: verif.attempt_count,
                max_attempts: verif.max_attempts,
                verification_status: verif.verification_status,
                created_at: verif.created_at,
              }
            : null,
          recovery: rec || null,
        },
      });
    } catch (err) {
      console.error('[MatchDetail] Error:', err);
      res.status(500).json({ error: 'Failed to load match details.' });
    }
  });

  router.post('/:id/reject', authMiddleware, async (req, res) => {
    try {
      const m = await repo.getMatchById(String(req.params.id));
      if (!m) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const isParticipant = m.lost_user_id === req.user!.id || m.found_user_id === req.user!.id;
      if (!isParticipant && req.user!.role !== 'admin') {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      const updated = await repo.updateMatchStatus(m.id, 'rejected');
      res.json({ match: updated });
    } catch (err) {
      console.error('[RejectMatch] Error:', err);
      res.status(500).json({ error: 'Failed to reject match.' });
    }
  });

  const reportIncorrectSchema = z.object({
    reason: z.string().trim().min(5).max(500),
  });

  router.post('/:id/report-incorrect', authMiddleware, async (req, res) => {
    const parsed = reportIncorrectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a brief reason (5-500 chars).' });
      return;
    }

    try {
      const m = await repo.getMatchById(String(req.params.id));
      if (!m) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const isParticipant = m.lost_user_id === req.user!.id || m.found_user_id === req.user!.id;
      if (!isParticipant && req.user!.role !== 'admin') {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      await repo.updateMatchStatus(m.id, 'incorrect_reported');
      await repo.createModerationFlag({
        reporter_id: req.user!.id,
        target_type: 'match',
        target_id: m.id,
        reason: 'Incorrect AI Match Reported',
        details: parsed.data.reason,
        status: 'open',
      });

      res.json({ message: 'Match flagged as incorrect and sent to administrators for review.' });
    } catch (err) {
      console.error('[ReportIncorrectMatch] Error:', err);
      res.status(500).json({ error: 'Failed to report incorrect match.' });
    }
  });

  return router;
}
