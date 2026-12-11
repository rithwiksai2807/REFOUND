import { RequestHandler, Router } from 'express';
import { z } from 'zod';
import { runNotificationAgent } from '../agents/notificationAgent.js';
import { comparePrivateQuestionAnswers } from '../agents/verificationAgent.js';
import { requireAuth } from '../middleware/auth.js';
import { verificationLimiter } from '../middleware/rateLimit.js';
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
          const [lost, found, verif, rec, finderAns] = await Promise.all([
            repo.getReportById(m.lost_report_id, true),
            repo.getReportById(m.found_report_id, false),
            repo.getVerificationByMatchAndClaimant(m.id, m.lost_user_id),
            repo.getRecoveryByMatchId(m.id),
            repo.getFinderMatchAnswers(m.found_report_id, m.id),
          ]);
          return {
            ...m,
            userRoleInMatch: m.lost_user_id === userId ? 'owner' : 'finder',
            lost_report: lost ? sanitizePublicReport(lost, userId, req.user!.role) : null,
            found_report: found ? sanitizePublicReport(found, userId, req.user!.role) : null,
            owner_question_prompts: (lost?.private_questions || []).map(({ id, prompt }) => ({
              id,
              prompt,
            })),
            finder_verification:
              m.found_user_id === userId || req.user!.role === 'admin'
                ? finderAns
                : finderAns
                ? {
                    match_id: finderAns.match_id,
                    finder_id: finderAns.finder_id,
                    responses: [],
                    evaluation: finderAns.evaluation,
                    updated_at: finderAns.updated_at,
                  }
                : null,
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

      const [lost, found, lostAnalysis, foundAnalysis, verif, rec, finderAns] = await Promise.all([
        repo.getReportById(m.lost_report_id, true),
        repo.getReportById(m.found_report_id, true),
        repo.getAnalysis(m.lost_report_id),
        repo.getAnalysis(m.found_report_id),
        repo.getVerificationByMatchAndClaimant(m.id, m.lost_user_id),
        repo.getRecoveryByMatchId(m.id),
        repo.getFinderMatchAnswers(m.found_report_id, m.id),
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
          // Never expose owner's confidential answers to the finder; send prompt text only
          owner_question_prompts: (lost?.private_questions || []).map(({ id, prompt }) => ({
            id,
            prompt,
          })),
          finder_verification:
            m.found_user_id === req.user!.id || req.user!.role === 'admin'
              ? finderAns
              : finderAns
              ? {
                  match_id: finderAns.match_id,
                  finder_id: finderAns.finder_id,
                  responses: [],
                  evaluation: finderAns.evaluation,
                  updated_at: finderAns.updated_at,
                }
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

  const finderAnswersSchema = z.object({
    responses: z
      .array(
        z.object({
          question_id: z.string().min(1),
          answer: z.string().trim().min(2, 'Please provide a clear observation').max(600),
        })
      )
      .min(1),
  });

  router.post('/:id/finder-answers', authMiddleware, verificationLimiter, async (req, res) => {
    const parsed = finderAnswersSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please answer the verification questions.', details: parsed.error.flatten() });
      return;
    }

    try {
      const m = await repo.getMatchById(String(req.params.id));
      if (!m) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      if (m.found_user_id !== req.user!.id && req.user!.role !== 'admin') {
        res.status(403).json({ error: 'Only the finder of this matched item may submit physical verification answers.' });
        return;
      }

      const [lostReport, foundReport] = await Promise.all([
        repo.getReportById(m.lost_report_id, true),
        repo.getReportById(m.found_report_id, true),
      ]);
      if (!lostReport || !foundReport) {
        res.status(404).json({ error: 'Associated reports not found.' });
        return;
      }

      const ownerQuestions = (lostReport.private_questions || []).filter(
        (q) => q.prompt.trim() && q.answer.trim()
      );
      if (ownerQuestions.length === 0) {
        res.status(400).json({ error: 'The lost item owner did not add private questions for this report.' });
        return;
      }

      const startedAt = Date.now();
      const evaluation = await comparePrivateQuestionAnswers({
        questions: ownerQuestions,
        finderResponses: parsed.data.responses,
        lostReport,
        foundReport,
      });

      const savedRecord = {
        match_id: m.id,
        finder_id: m.found_user_id,
        responses: parsed.data.responses,
        evaluation,
        updated_at: new Date().toISOString(),
      };
      await repo.saveFinderMatchAnswers(m.found_report_id, m.id, savedRecord);

      await repo.addAgentLog({
        report_id: foundReport.id,
        match_id: m.id,
        agent_name: 'Verification Agent',
        execution_status: evaluation.used_fallback ? 'fallback' : 'completed',
        input_summary: { action: 'semantic_finder_owner_comparison', match_id: m.id },
        output_summary: { decision: evaluation.decision, similarity_score: evaluation.similarity_score },
        error_message: null,
        duration_ms: Math.max(1, Date.now() - startedAt),
        started_at: new Date(startedAt).toISOString(),
        completed_at: new Date().toISOString(),
      });

      if (evaluation.decision === 'Verified') {
        await Promise.all([
          repo.updateMatchStatus(m.id, 'verified'),
          repo.updateReportStatus(lostReport.id, 'verified'),
          repo.updateReportStatus(foundReport.id, 'verified'),
        ]);

        await runNotificationAgent(
          {
            userId: lostReport.user_id,
            title: 'Ownership Verified via Private Questions',
            message: `Finder observations for "${lostReport.item_name}" matched your private answers (${evaluation.similarity_score}% semantic alignment). Proceed to Recovery Center.`,
            notificationType: 'Verification Successful',
            relatedEntityType: 'match',
            relatedEntityId: m.id,
            dedupKey: `finder-verified-${m.id}-${lostReport.user_id}`,
          },
          repo
        );
        await runNotificationAgent(
          {
            userId: foundReport.user_id,
            title: 'Physical Verification Confirmed',
            message: `Your physical answers matched the owner's confidential details for "${foundReport.item_name}". Proceed to Recovery Center to coordinate handover.`,
            notificationType: 'Verification Successful',
            relatedEntityType: 'match',
            relatedEntityId: m.id,
            dedupKey: `finder-verified-${m.id}-${foundReport.user_id}`,
          },
          repo
        );
      } else if (m.status === 'matched') {
        await repo.updateMatchStatus(m.id, 'verification_pending');
      }

      res.json({
        evaluation,
        finder_verification: savedRecord,
      });
    } catch (err) {
      console.error('[FinderAnswers] Error:', err);
      res.status(500).json({ error: 'Failed to compare private verification answers.' });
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
