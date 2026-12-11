import crypto from 'node:crypto';
import { RequestHandler, Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { isVisionUncertain, resolveReportObjectIdentity } from '../agents/objectCompatibility.js';
import { computeReportContentHash, orchestrateReportPipeline } from '../agents/orchestrator.js';
import { suggestOwnerPrivateQuestions } from '../agents/verificationAgent.js';
import { runVisionAgent } from '../agents/visionAgent.js';
import { requireAuth } from '../middleware/auth.js';
import { aiPipelineLimiter } from '../middleware/rateLimit.js';
import { defaultRepo } from '../repositories/firestoreRepo.js';
import { DataRepository } from '../repositories/types.js';
import { ITEM_CATEGORIES, ItemCategory } from '../types/domain.js';
import {
  ALLOWED_IMAGE_MIMES,
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_REPORT,
  validateUploadedImage,
} from '../utils/imageValidation.js';
import { sanitizePublicReport } from '../utils/sanitizers.js';

const suggestUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
      cb(new Error('Unsupported image format. Use JPEG, PNG, WebP, or GIF.'));
      return;
    }
    cb(null, true);
  },
});

const privateQuestionSchema = z.object({
  id: z.string().trim().min(1).max(40),
  prompt: z.string().trim().min(3, 'Question prompt must be at least 3 characters').max(300),
  answer: z.string().trim().min(1, 'Answer is required for each private question').max(600),
});

const createReportSchema = z.object({
  report_type: z.enum(['lost', 'found']),
  item_name: z.string().trim().min(2, 'Item name must be at least 2 characters').max(120),
  category: z.enum(ITEM_CATEGORIES),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(2500),
  brand: z.string().trim().max(80).optional().nullable(),
  colour: z.string().trim().max(80).optional().nullable(),
  distinctive_features: z.string().trim().max(600).optional().nullable(),
  private_details: z.string().trim().max(1200).optional().nullable(),
  private_questions: z.array(privateQuestionSchema).max(5).optional(),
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

const activeReprocessReports = new Set<string>();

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

  router.post(
    '/suggest-questions',
    authMiddleware,
    suggestUpload.single('image'),
    async (req, res) => {
      try {
        const itemName = typeof req.body?.item_name === 'string' ? req.body.item_name.trim() : '';
        const rawCategory = typeof req.body?.category === 'string' ? req.body.category : 'Other';
        const category: ItemCategory = (ITEM_CATEGORIES as readonly string[]).includes(rawCategory)
          ? (rawCategory as ItemCategory)
          : 'Other';
        const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
        const distinctiveFeatures =
          typeof req.body?.distinctive_features === 'string' ? req.body.distinctive_features.trim() : '';
        const colour = typeof req.body?.colour === 'string' ? req.body.colour.trim() : null;
        const brand = typeof req.body?.brand === 'string' ? req.body.brand.trim() : null;

        let visionOutput = null;
        let hasLiveVision = false;
        let visionError: string | null = null;

        if (req.file) {
          const v = validateUploadedImage({
            buffer: req.file.buffer,
            declaredMime: req.file.mimetype,
            originalName: req.file.originalname,
          });
          if (!v.valid) {
            res.status(400).json({ error: v.reason || 'Invalid uploaded image.' });
            return;
          }
          const dataUrl = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;
          const visionRes = await runVisionAgent(
            { item_name: itemName || category, category, colour, brand, distinctive_features: distinctiveFeatures || null },
            [dataUrl]
          );
          hasLiveVision = visionRes.status === 'completed' && !visionRes.output.used_fallback;
          visionOutput = hasLiveVision ? visionRes.output : null;
          if (!hasLiveVision) {
            visionError = visionRes.error || 'AI vision analysis was unavailable for the uploaded image.';
          }
        }

        const suggested = await suggestOwnerPrivateQuestions({
          itemName,
          category,
          description,
          distinctiveFeatures,
          visionOutput,
          imageProvided: Boolean(req.file),
        });

        const resolved = resolveReportObjectIdentity(
          { item_name: itemName, category, description, distinctive_features: distinctiveFeatures || null },
          visionOutput
        );
        const uncertainty = isVisionUncertain(
          { images: req.file ? [{ id: 'preview', image_url: 'memory' }] : [] },
          visionOutput
        );

        res.json({
          questions: suggested.questions,
          identity: suggested.identity,
          source: suggested.source,
          image_provided: Boolean(req.file),
          image_analyzed: suggested.imageAnalyzed,
          image_analysis_error: visionError,
          detected_object: visionOutput ? visionOutput.detected_object : null,
          predicted_category: visionOutput ? visionOutput.predicted_category : null,
          visual_warning:
            resolved.visualTextConflict ||
            (req.file && !hasLiveVision
              ? `Image analysis was unavailable (${visionError || 'AI vision offline'}); generated questions from item details instead.`
              : req.file && uncertainty.uncertain
              ? uncertainty.reason
              : null),
          used_fallback: suggested.usedFallback || (Boolean(req.file) && !hasLiveVision),
        });
      } catch (err) {
        console.error('[SuggestQuestions] Error:', err);
        res.status(500).json({ error: 'Unable to tailor item-specific questions right now.' });
      }
    }
  );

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
          private_questions:
            payload.report_type === 'lost' ? payload.private_questions || [] : [],
        },
        contentHash
      );

      // Save the report and private answers first; AI matching runs only when explicitly triggered.
      res.status(201).json({
        report: created,
        orchestration: null,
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
    const reportId = String(req.params.id);
    if (activeReprocessReports.has(reportId)) {
      res.status(409).json({ error: 'AI matching is already running for this report.' });
      return;
    }

    try {
      const report = await repo.getReportById(reportId, true);
      if (!report) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }
      if (report.user_id !== req.user!.id && req.user!.role !== 'admin') {
        res.status(403).json({ error: 'Only the report owner or an administrator can trigger matching.' });
        return;
      }

      activeReprocessReports.add(reportId);
      let result;
      try {
        result = await orchestrateReportPipeline(report.id, repo, { forceReanalyze: true });
      } finally {
        activeReprocessReports.delete(reportId);
      }

      const userMatches = await repo.listMatchesForUser(report.user_id, 20);
      const relevantMatches = userMatches.filter(
        (m) => m.lost_report_id === report.id || m.found_report_id === report.id
      );

      const matches = await Promise.all(
        relevantMatches.map(async (m) => {
          const [lostWithSecrets, foundPublic, finderVerif] = await Promise.all([
            repo.getReportById(m.lost_report_id, true),
            repo.getReportById(m.found_report_id, false),
            repo.getFinderMatchAnswers(m.found_report_id, m.id),
          ]);
          return {
            ...m,
            userRoleInMatch: m.lost_user_id === req.user!.id ? 'owner' : 'finder',
            lost_report: lostWithSecrets
              ? sanitizePublicReport(lostWithSecrets, req.user!.id, req.user!.role)
              : null,
            found_report: foundPublic
              ? sanitizePublicReport(foundPublic, req.user!.id, req.user!.role)
              : null,
            // Expose ONLY question prompts (never owner answers) to the matched finder
            owner_question_prompts: (lostWithSecrets?.private_questions || []).map(({ id, prompt }) => ({
              id,
              prompt,
            })),
            finder_verification: finderVerif,
          };
        })
      );

      res.json({ orchestration: result, matches });
    } catch (err) {
      console.error('[ReprocessReport] Error:', err);
      res.status(500).json({ error: 'Failed to run AI matching for report.' });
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
