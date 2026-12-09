import crypto from 'node:crypto';
import { RequestHandler, Router } from 'express';
import { z } from 'zod';
import { computeReportContentHash, orchestrateReportPipeline } from '../agents/orchestrator.js';
import { requireAuth } from '../middleware/auth.js';
import { aiPipelineLimiter } from '../middleware/rateLimit.js';
import { defaultRepo } from '../repositories/firestoreRepo.js';
import { DataRepository } from '../repositories/types.js';
import { ITEM_CATEGORIES } from '../types/domain.js';
import { MAX_IMAGES_PER_REPORT } from '../utils/imageValidation.js';
import { sanitizePublicReport } from '../utils/sanitizers.js';

const createReportSchema = z.object({
  report_type: z.enum(['lost', 'found']),
  item_name: z.string().trim().min(2, 'Item name must be at least 2 characters').max(120),
  category: z.enum(ITEM_CATEGORIES),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(2500),
  brand: z.string().trim().max(80).optional().nullable(),
  colour: z.string().trim().max(80).optional().nullable(),
  distinctive_features: z.string().trim().max(600).optional().nullable(),
  private_details: z.string().trim().max(1200).optional().nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  location_description: z.string().trim().min(2, 'Location description is required').max(300),
  event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  event_time: z.string().max(20).optional().nullable(),
  storage_status: z.enum(['with_finder', 'institutional_office', 'handed_to_admin']).optional().nullable(),
  storage_notes: z.string().trim().max(500).optional().nullable(),
  image_urls: z.array(z.string().url()).max(MAX_IMAGES_PER_REPORT).optional(),
  async_processing: z.boolean().optional(),
});

export function createReportsRouter(
  repo: DataRepository = defaultRepo,
  authMiddleware: RequestHandler = requireAuth
) {
  const router = Router();

  router.get('/my', authMiddleware, async (req, res) => {
    try {
      const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
      const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
      const result = await repo.listUserReports(req.user!.id, limit, cursor);
      res.json({ reports: result.items, nextCursor: result.nextCursor });
    } catch (err) {
      console.error('[ReportsMy] Error:', err);
      res.status(500).json({ error: 'Failed to load your reports.' });
    }
  });

  router.get('/:id', authMiddleware, async (req, res) => {
    try {
      const reportId = String(req.params.id);
      const full = await repo.getReportById(reportId, true);
      if (!full) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }

      const analysis = await repo.getAnalysis(reportId);
      const sanitized = sanitizePublicReport(
        {
          ...full,
          ai_analysis: analysis
            ? {
                vision_output: analysis.vision_output,
                description_output: analysis.description_output,
                agent_status: analysis.agent_status,
                model_used: analysis.model_used,
              }
            : null,
        },
        req.user!.id,
        req.user!.role
      );

      res.json({ report: sanitized });
    } catch (err) {
      console.error('[ReportDetail] Error:', err);
      res.status(500).json({ error: 'Failed to load report details.' });
    }
  });

  router.post('/', authMiddleware, aiPipelineLimiter, async (req, res) => {
    const parsed = createReportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
      return;
    }

    const payload = parsed.data;
    try {
      const contentHash = computeReportContentHash({
        item_name: payload.item_name,
        category: payload.category,
        description: payload.description,
        brand: payload.brand || null,
        colour: payload.colour || null,
        distinctive_features: payload.distinctive_features || null,
        location_description: payload.location_description,
        event_date: payload.event_date,
        imageUrls: payload.image_urls || [],
      });

      const dup = await repo.findRecentDuplicateReport(req.user!.id, payload.report_type, contentHash);
      if (dup) {
        res.status(409).json({
          error: 'An identical report was already submitted by you recently.',
          existingReportId: dup.id,
        });
        return;
      }

      const images = (payload.image_urls || []).map((url) => ({
        id: crypto.randomUUID(),
        image_url: url,
      }));

      const created = await repo.createReport(
        {
          user_id: req.user!.id,
          report_type: payload.report_type,
          item_name: payload.item_name,
          category: payload.category,
          description: payload.description,
          brand: payload.brand || null,
          colour: payload.colour || null,
          distinctive_features: payload.distinctive_features || null,
          latitude: payload.latitude ?? null,
          longitude: payload.longitude ?? null,
          location_description: payload.location_description,
          event_date: payload.event_date,
          event_time: payload.event_time || null,
          storage_status: payload.report_type === 'found' ? payload.storage_status || 'with_finder' : null,
          status: 'open',
          is_demo: false,
          images,
        },
        {
          private_details: payload.private_details || null,
          storage_notes: payload.report_type === 'found' ? payload.storage_notes || null : null,
        },
        contentHash
      );

      if (payload.async_processing) {
        void orchestrateReportPipeline(created.id, repo).catch((e) =>
          console.error('[AsyncOrchestration] Failed:', e)
        );
        res.status(201).json({ report: created, orchestration: { async: true } });
        return;
      }

      let orchestrationResult = null;
      try {
        orchestrationResult = await orchestrateReportPipeline(created.id, repo);
      } catch (aiErr) {
        console.error('[Orchestration] Pipeline error (report preserved):', aiErr);
      }

      const refreshed = (await repo.getReportById(created.id, true)) || created;
      res.status(201).json({
        report: refreshed,
        orchestration: orchestrationResult,
      });
    } catch (err) {
      console.error('[CreateReport] Error:', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to submit report.' });
    }
  });

  router.post('/upload-images', authMiddleware, (_req, res) => {
    res.status(410).json({
      error: 'Direct Firebase Storage upload is disabled on Spark plan. Upload images directly to Cloudinary and pass secure_url in image_urls.',
    });
  });

  router.post('/:id/reprocess', authMiddleware, aiPipelineLimiter, async (req, res) => {
    try {
      const reportId = String(req.params.id);
      const report = await repo.getReportById(reportId);
      if (!report) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }
      if (report.user_id !== req.user!.id && req.user!.role !== 'admin') {
        res.status(403).json({ error: 'Only the report owner or an administrator can trigger reprocessing.' });
        return;
      }

      const result = await orchestrateReportPipeline(report.id, repo, { forceReanalyze: true });
      res.json({ orchestration: result });
    } catch (err) {
      console.error('[ReprocessReport] Error:', err);
      res.status(500).json({ error: 'Failed to reprocess report.' });
    }
  });

  router.get('/:id/logs', authMiddleware, async (req, res) => {
    try {
      const reportId = String(req.params.id);
      const report = await repo.getReportById(reportId);
      if (!report) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }
      if (report.user_id !== req.user!.id && req.user!.role !== 'admin') {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      const logs = await repo.listAgentLogsByReport(report.id);
      res.json({ logs });
    } catch (err) {
      console.error('[ReportLogs] Error:', err);
      res.status(500).json({ error: 'Failed to fetch agent logs.' });
    }
  });

  return router;
}
