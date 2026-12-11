import { RequestHandler, Router } from 'express';
import { z } from 'zod';
import { runNotificationAgent } from '../agents/notificationAgent.js';
import {
  evaluateVerificationResponses,
  generateVerificationQuestions,
} from '../agents/verificationAgent.js';
import { requireAuth } from '../middleware/auth.js';
import { verificationLimiter } from '../middleware/rateLimit.js';
import { defaultRepo } from '../repositories/firestoreRepo.js';
import { DataRepository } from '../repositories/types.js';
import { sanitizeVerificationSession } from '../utils/sanitizers.js';

const startSchema = z.object({
  match_id: z.string().min(1),
});

const submitSchema = z.object({
  responses: z
    .array(
      z.object({
        question_id: z.string().min(1),
        answer: z.string().trim().min(2, 'Please provide an answer').max(800),
      })
    )
    .min(1),
});

export function createVerificationRouter(
  repo: DataRepository = defaultRepo,
  authMiddleware: RequestHandler = requireAuth
) {
  const router = Router();

  router.post('/start', authMiddleware, verificationLimiter, async (req, res) => {
    const parsed = startSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid match_id is required.' });
      return;
    }

    try {
      const m = await repo.getMatchById(parsed.data.match_id);
      if (!m) {
        res.status(404).json({ error: 'Match not found.' });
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

      if (lostReport.user_id !== req.user!.id && req.user!.role !== 'admin') {
        res.status(403).json({ error: 'Only the lost item owner (claimant) can initiate ownership verification.' });
        return;
      }

      const existing = await repo.getVerificationByMatchAndClaimant(m.id, lostReport.user_id);
      if (existing) {
        res.json({ session: sanitizeVerificationSession({ ...existing }) });
        return;
      }

      const startedAt = Date.now();
      const [lostAnalysis, foundAnalysis] = await Promise.all([
        repo.getAnalysis(m.lost_report_id),
        repo.getAnalysis(m.found_report_id),
      ]);
      const generated = await generateVerificationQuestions({
        lostReport,
        foundReport,
        lostVision: lostAnalysis?.vision_output || null,
        foundVision: foundAnalysis?.vision_output || null,
      });

      const session = await repo.createVerification({
        match_id: m.id,
        claimant_id: lostReport.user_id,
        questions: generated.questions,
        expected_criteria: generated.expectedCriteria,
        responses: [],
        ai_evaluation: null,
        attempt_count: 0,
        max_attempts: 3,
        verification_status: 'In Progress',
      });

      await repo.updateMatchStatus(m.id, 'verification_pending');
      await repo.addAgentLog({
        report_id: lostReport.id,
        match_id: m.id,
        agent_name: 'Verification Agent',
        execution_status: generated.usedFallback ? 'fallback' : 'completed',
        input_summary: { action: 'generate_questions', match_id: m.id },
        output_summary: { question_count: generated.questions.length },
        error_message: null,
        duration_ms: Math.max(1, Date.now() - startedAt),
        started_at: new Date(startedAt).toISOString(),
        completed_at: new Date().toISOString(),
      });

      await runNotificationAgent(
        {
          userId: lostReport.user_id,
          title: 'Ownership Verification Required',
          message: `Answer ${generated.questions.length} security questions to verify ownership of "${lostReport.item_name}".`,
          notificationType: 'Ownership Verification Required',
          relatedEntityType: 'verification',
          relatedEntityId: session.id,
          dedupKey: `verify-req-${session.id}`,
        },
        repo
      );

      res.status(201).json({ session: sanitizeVerificationSession({ ...session }) });
    } catch (err) {
      console.error('[VerificationStart] Error:', err);
      res.status(500).json({ error: 'Failed to start verification session.' });
    }
  });

  router.post('/:id/submit', authMiddleware, verificationLimiter, async (req, res) => {
    const parsed = submitSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please answer all verification questions.', details: parsed.error.flatten() });
      return;
    }

    try {
      const session = await repo.getVerificationById(String(req.params.id));
      if (!session) {
        res.status(404).json({ error: 'Verification session not found.' });
        return;
      }

      if (session.claimant_id !== req.user!.id && req.user!.role !== 'admin') {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      if (session.verification_status === 'Verified') {
        res.json({ session: sanitizeVerificationSession({ ...session }), message: 'Already verified.' });
        return;
      }

      if (session.attempt_count >= session.max_attempts) {
        await repo.updateVerification(session.id, { verification_status: 'Needs Manual Review' });
        res.status(429).json({
          error: 'Maximum automated verification attempts reached. Case has been escalated for administrator review.',
        });
        return;
      }

      const m = await repo.getMatchById(session.match_id);
      if (!m) {
        res.status(404).json({ error: 'Associated match not found.' });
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

      const startedAt = Date.now();
      const evalOutput = await evaluateVerificationResponses({
        questions: session.questions,
        expectedCriteria: session.expected_criteria,
        responses: parsed.data.responses,
        lostReport,
        foundReport,
      });

      const nextAttempts = session.attempt_count + 1;
      let nextStatus = evalOutput.decision;
      if (nextAttempts >= session.max_attempts && nextStatus !== 'Verified') {
        nextStatus = 'Needs Manual Review';
      }

      const updated = await repo.updateVerification(session.id, {
        responses: parsed.data.responses,
        ai_evaluation: evalOutput as unknown as Record<string, unknown>,
        attempt_count: nextAttempts,
        verification_status: nextStatus,
      });

      await repo.addAgentLog({
        report_id: lostReport.id,
        match_id: m.id,
        agent_name: 'Verification Agent',
        execution_status: evalOutput.used_fallback ? 'fallback' : 'completed',
        input_summary: { action: 'evaluate_responses', attempt: nextAttempts },
        output_summary: { decision: nextStatus, confidence_score: evalOutput.confidence_score },
        error_message: null,
        duration_ms: Math.max(1, Date.now() - startedAt),
        started_at: new Date(startedAt).toISOString(),
        completed_at: new Date().toISOString(),
      });

      if (nextStatus === 'Verified') {
        await Promise.all([
          repo.updateMatchStatus(m.id, 'verified'),
          repo.updateReportStatus(lostReport.id, 'verified'),
          repo.updateReportStatus(foundReport.id, 'verified'),
        ]);

        await runNotificationAgent(
          {
            userId: lostReport.user_id,
            title: 'Verification Successful',
            message: `Ownership of "${lostReport.item_name}" has been verified. Proceed to the Recovery Center to arrange a safe handover.`,
            notificationType: 'Verification Successful',
            relatedEntityType: 'match',
            relatedEntityId: m.id,
            dedupKey: `verified-${m.id}-${lostReport.user_id}`,
          },
          repo
        );
        await runNotificationAgent(
          {
            userId: foundReport.user_id,
            title: 'Claimant Ownership Verified',
            message: `The claimant for "${foundReport.item_name}" passed ownership verification. You can now coordinate handover in Recovery Center.`,
            notificationType: 'Verification Successful',
            relatedEntityType: 'match',
            relatedEntityId: m.id,
            dedupKey: `verified-${m.id}-${foundReport.user_id}`,
          },
          repo
        );
      }

      res.json({ session: sanitizeVerificationSession({ ...(updated || session) }) });
    } catch (err) {
      console.error('[VerificationSubmit] Error:', err);
      res.status(500).json({ error: 'Failed to evaluate verification responses.' });
    }
  });

  return router;
}
