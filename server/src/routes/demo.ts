import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { runDescriptionAgent } from '../agents/descriptionAgent.js';
import { runLocationAgent } from '../agents/locationAgent.js';
import { runMatchingAgent } from '../agents/matchingAgent.js';
import { SAFE_HANDOVER_HUBS } from '../agents/recoveryAgent.js';
import { runTemporalAgent } from '../agents/temporalAgent.js';
import {
  evaluateVerificationResponses,
  generateVerificationQuestions,
} from '../agents/verificationAgent.js';
import { runVisionAgent } from '../agents/visionAgent.js';
import { env, isGeminiConfigured } from '../config/env.js';
import { probeGeminiConnectivity } from '../lib/gemini.js';
import { ITEM_CATEGORIES, ItemReportRecord, VerificationCriteria, VerificationQuestion } from '../types/domain.js';
import { DEMO_IMAGES } from '../utils/demoImages.js';
import { ALLOWED_IMAGE_MIMES, MAX_IMAGE_BYTES, validateUploadedImage } from '../utils/imageValidation.js';

const router = Router();

const demoUpload = multer({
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

const DEMO_REPORTS: ItemReportRecord[] = [
  {
    id: 'demo-lost-backpack',
    user_id: 'demo-user-owner-1',
    report_type: 'lost',
    item_name: 'Matte Black Commuter Backpack',
    category: 'Bags',
    description:
      'Black weatherproof nylon laptop backpack left near the study tables on the ground floor outside the main university library. Has padded shoulder straps and a hidden side zip pocket.',
    brand: 'Bellroy',
    colour: 'Black',
    distinctive_features: 'Small embroidered mountain patch on top flap and brass zipper pull',
    private_details:
      'Inside the front mesh pocket there is a cobalt blue aluminum carabiner and a 14-inch silver laptop sleeve with a faint coffee stain on the label.',
    latitude: 37.4275,
    longitude: -122.1701,
    location_description: 'Green University Library — West Reading Alcove',
    event_date: '2026-12-07',
    event_time: '16:30',
    storage_status: null,
    status: 'open',
    is_demo: true,
    created_at: '2026-12-07T17:00:00Z',
    images: [{ id: 'demo-img-1', image_url: DEMO_IMAGES.backpackLost.dataUrl }],
  },
  {
    id: 'demo-found-backpack',
    user_id: 'demo-user-finder-1',
    report_type: 'found',
    item_name: 'Dark Nylon Laptop Backpack',
    category: 'Bags',
    description:
      'Found a black nylon laptop backpack unattended near the university library bicycle racks. Looks clean with metal zipper hardware and a small fabric patch near the top handle.',
    brand: 'Bellroy',
    colour: 'Matte Black',
    distinctive_features: 'Geometric mountain patch near top handle and brass-toned zipper pulls',
    private_details:
      'Checked front pocket for ID: contains a blue metal carabiner clip and a silver padded 14-inch laptop sleeve.',
    latitude: 37.4278,
    longitude: -122.1697,
    location_description: 'Green University Library — East Bike Racks',
    event_date: '2026-12-07',
    event_time: '18:15',
    storage_status: 'institutional_office',
    storage_notes: 'Turned in to Central Library Security Desk',
    status: 'open',
    is_demo: true,
    created_at: '2026-12-07T18:30:00Z',
    images: [{ id: 'demo-img-2', image_url: DEMO_IMAGES.backpackFound.dataUrl }],
  },
  {
    id: 'demo-lost-bottle',
    user_id: 'demo-user-owner-2',
    report_type: 'lost',
    item_name: 'Slate Insulated Stainless Water Bottle',
    category: 'Accessories',
    description:
      '32oz matte slate gray insulated stainless steel water bottle with wide-mouth loop cap. Likely rolled under a row of seats during the afternoon algorithms lecture.',
    brand: 'Hydro Flask',
    colour: 'Slate Gray',
    distinctive_features: 'Small circular campus robotics sticker near the base',
    private_details: 'Initials "R.S." lightly engraved on the underside metal rim and a tiny dent near the neck.',
    latitude: 37.4289,
    longitude: -122.1732,
    location_description: 'Gates Engineering Building — Classroom 204',
    event_date: '2026-12-08',
    event_time: '14:15',
    storage_status: null,
    status: 'open',
    is_demo: true,
    created_at: '2026-12-08T15:00:00Z',
    images: [{ id: 'demo-img-3', image_url: DEMO_IMAGES.bottleLost.dataUrl }],
  },
  {
    id: 'demo-found-bottle',
    user_id: 'demo-user-finder-2',
    report_type: 'found',
    item_name: 'Gray Metal Vacuum Flask Bottle',
    category: 'Accessories',
    description:
      'Dark gray insulated stainless steel water bottle left on a table inside the main campus cafeteria dining hall. Has a black screw-on loop lid and a small sticker near the bottom.',
    brand: 'Hydro Flask',
    colour: 'Dark Gray',
    distinctive_features: 'Small circular robotics club sticker on lower body',
    private_details: 'Underside rim has engraved initials R.S. and a small dent near the top rim.',
    latitude: 37.4244,
    longitude: -122.1705,
    location_description: 'Main Campus Cafeteria — North Dining Tables',
    event_date: '2026-12-08',
    event_time: '17:45',
    storage_status: 'with_finder',
    storage_notes: 'Held safely by student finder',
    status: 'open',
    is_demo: true,
    created_at: '2026-12-08T18:00:00Z',
    images: [{ id: 'demo-img-4', image_url: DEMO_IMAGES.bottleFound.dataUrl }],
  },
];

const demoVerifications = new Map<
  string,
  {
    id: string;
    pairId: string;
    lostReport: ItemReportRecord;
    foundReport: ItemReportRecord;
    questions: VerificationQuestion[];
    expectedCriteria: VerificationCriteria[];
  }
>();

function sanitizeDemoReport(r: ItemReportRecord) {
  const { private_details: _p, storage_notes: _s, ...safe } = r;
  return {
    ...safe,
    sample_label: 'SAMPLE DEMO DATA',
    has_confidential_details: Boolean(_p),
  };
}

router.get('/status', async (_req, res) => {
  const probe = await probeGeminiConnectivity();
  res.json({
    gemini_configured: probe.configured,
    gemini_reachable: probe.reachable,
    model: probe.model,
    error: probe.error || null,
  });
});

router.get('/scenarios', (_req, res) => {
  res.json({
    is_demo: true,
    gemini_configured: isGeminiConfigured(),
    gemini_model: env.geminiModel,
    scenarios: DEMO_REPORTS.map(sanitizeDemoReport),
    safe_hubs: SAFE_HANDOVER_HUBS,
  });
});

router.post('/analyze-image', demoUpload.single('image'), async (req, res) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: 'Upload an image file (JPEG, PNG, WebP, or GIF, max 5MB).' });
    return;
  }

  const check = validateUploadedImage({
    buffer: file.buffer,
    declaredMime: file.mimetype,
    originalName: file.originalname,
  });
  if (!check.valid) {
    res.status(400).json({ error: check.reason });
    return;
  }

  const itemName = typeof req.body.item_name === 'string' && req.body.item_name.trim()
    ? req.body.item_name.trim()
    : 'Uploaded Item';
  const categoryInput = typeof req.body.category === 'string' ? req.body.category : 'Other';
  const category = (ITEM_CATEGORIES as readonly string[]).includes(categoryInput)
    ? (categoryInput as ItemReportRecord['category'])
    : 'Other';
  const description = typeof req.body.description === 'string' && req.body.description.trim()
    ? req.body.description.trim()
    : 'User uploaded photograph for Vision and Description Agent inspection.';

  const dataUrl = `data:${check.detectedMime};base64,${file.buffer.toString('base64')}`;

  const [visionRes, descRes] = await Promise.all([
    runVisionAgent(
      {
        item_name: itemName,
        category,
        colour: null,
        brand: null,
        distinctive_features: null,
      },
      [dataUrl]
    ),
    runDescriptionAgent({
      item_name: itemName,
      category,
      description,
      brand: null,
      colour: null,
      distinctive_features: null,
    }),
  ]);

  res.json({
    is_demo: true,
    vision: {
      engine: visionRes.output.used_fallback ? 'deterministic_fallback' : 'gemini_ai',
      model_used: visionRes.modelUsed,
      status: visionRes.status,
      error: visionRes.error || null,
      output: visionRes.output,
    },
    description: {
      engine: descRes.output.used_fallback ? 'deterministic_fallback' : 'gemini_ai',
      model_used: descRes.modelUsed,
      status: descRes.status,
      error: descRes.error || null,
      output: descRes.output,
    },
  });
});

router.post('/run', async (_req, res) => {
  try {
    const pairs = [
      { pairId: 'pair-backpack', lost: DEMO_REPORTS[0], found: DEMO_REPORTS[1], label: 'Scenario 1 & 2: Library Backpack' },
      { pairId: 'pair-bottle', lost: DEMO_REPORTS[2], found: DEMO_REPORTS[3], label: 'Scenario 3 & 4: Campus Water Bottle' },
    ];

    const results = [];
    const apiErrors: string[] = [];
    let anyLiveGemini = false;

    for (const pair of pairs) {
      const logs: Array<{
        agent_name: string;
        execution_status: string;
        engine: 'gemini_ai' | 'deterministic_algorithm' | 'deterministic_fallback';
        model_used: string;
        duration_ms: number;
        summary: string;
        error_message: string | null;
      }> = [];

      const t0 = Date.now();
      const [lostVision, foundVision] = await Promise.all([
        runVisionAgent(pair.lost, (pair.lost.images || []).map((i) => i.image_url)),
        runVisionAgent(pair.found, (pair.found.images || []).map((i) => i.image_url)),
      ]);
      const visionLive = !lostVision.output.used_fallback && !foundVision.output.used_fallback;
      if (visionLive) anyLiveGemini = true;
      const visionError = lostVision.error || foundVision.error || null;
      if (visionError) apiErrors.push(`Vision Agent: ${visionError}`);

      logs.push({
        agent_name: 'Vision Agent',
        execution_status: lostVision.status === 'completed' && foundVision.status === 'completed' ? 'completed' : 'fallback',
        engine: visionLive ? 'gemini_ai' : 'deterministic_fallback',
        model_used: visionLive ? lostVision.modelUsed : 'deterministic-metadata-fallback',
        duration_ms: Date.now() - t0,
        summary: visionLive
          ? `Live Gemini Vision detected: "${lostVision.output.detected_object}" & "${foundVision.output.detected_object}"`
          : `Fallback visual profile used (${lostVision.output.confidence_note})`,
        error_message: visionError,
      });

      const t1 = Date.now();
      const [lostDesc, foundDesc] = await Promise.all([
        runDescriptionAgent(pair.lost),
        runDescriptionAgent(pair.found),
      ]);
      const descLive = !lostDesc.output.used_fallback && !foundDesc.output.used_fallback;
      if (descLive) anyLiveGemini = true;
      const descError = lostDesc.error || foundDesc.error || null;
      if (descError) apiErrors.push(`Description Agent: ${descError}`);

      logs.push({
        agent_name: 'Description Agent',
        execution_status: descLive ? 'completed' : 'fallback',
        engine: descLive ? 'gemini_ai' : 'deterministic_fallback',
        model_used: descLive ? lostDesc.modelUsed : 'deterministic-nlp-fallback',
        duration_ms: Date.now() - t1,
        summary: `Extracted ${lostDesc.output.normalized_keywords.length} & ${foundDesc.output.normalized_keywords.length} semantic keywords`,
        error_message: descError,
      });

      const t2 = Date.now();
      const locRes = runLocationAgent(pair.lost, pair.found);
      logs.push({
        agent_name: 'Location Agent',
        execution_status: 'completed',
        engine: 'deterministic_algorithm',
        model_used: 'haversine-geodesic',
        duration_ms: Math.max(1, Date.now() - t2),
        summary: `${locRes.distance_km ?? '?'} km apart — ${locRes.proximity_label} (${locRes.location_score ?? 'N/A'}%)`,
        error_message: null,
      });

      const t3 = Date.now();
      const tempRes = runTemporalAgent(pair.lost, pair.found);
      logs.push({
        agent_name: 'Temporal Agent',
        execution_status: 'completed',
        engine: 'deterministic_algorithm',
        model_used: 'temporal-window-scorer',
        duration_ms: Math.max(1, Date.now() - t3),
        summary: `${tempRes.days_apart ?? '?'} day(s) apart (${tempRes.temporal_score ?? 'N/A'}%)`,
        error_message: null,
      });

      const t4 = Date.now();
      const matchRes = await runMatchingAgent({
        lostReport: pair.lost,
        foundReport: pair.found,
        lostVision: lostVision.output,
        foundVision: foundVision.output,
        lostDescription: lostDesc.output,
        foundDescription: foundDesc.output,
        locationResult: locRes,
        temporalResult: tempRes,
        weights: env.defaultWeights,
      });
      if (!matchRes.used_fallback) anyLiveGemini = true;
      if (matchRes.error) apiErrors.push(`Matching Agent: ${matchRes.error}`);

      logs.push({
        agent_name: 'Matching Agent',
        execution_status: matchRes.used_fallback ? 'fallback' : 'completed',
        engine: matchRes.used_fallback ? 'deterministic_fallback' : 'gemini_ai',
        model_used: matchRes.used_fallback
          ? 'weighted-deterministic-fallback'
          : matchRes.model_used || env.geminiModel,
        duration_ms: Date.now() - t4,
        summary: `${matchRes.overall_score}% overall (${matchRes.confidence_level})`,
        error_message: matchRes.error || null,
      });

      const t5 = Date.now();
      const verif = await generateVerificationQuestions({
        lostReport: pair.lost,
        foundReport: pair.found,
      });
      if (!verif.usedFallback) anyLiveGemini = true;
      if (verif.error) apiErrors.push(`Verification Agent: ${verif.error}`);

      const sessionId = `demo-verif-${pair.pairId}`;
      demoVerifications.set(sessionId, {
        id: sessionId,
        pairId: pair.pairId,
        lostReport: pair.lost,
        foundReport: pair.found,
        questions: verif.questions,
        expectedCriteria: verif.expectedCriteria,
      });
      logs.push({
        agent_name: 'Verification Agent',
        execution_status: verif.usedFallback ? 'fallback' : 'completed',
        engine: verif.usedFallback ? 'deterministic_fallback' : 'gemini_ai',
        model_used: verif.usedFallback ? 'deterministic-question-template' : verif.modelUsed,
        duration_ms: Date.now() - t5,
        summary: `Generated ${verif.questions.length} non-leaking ownership challenge questions`,
        error_message: verif.error || null,
      });

      results.push({
        pairId: pair.pairId,
        label: pair.label,
        is_demo: true,
        lost_report: sanitizeDemoReport(pair.lost),
        found_report: sanitizeDemoReport(pair.found),
        vision_outputs: {
          lost: lostVision.output,
          found: foundVision.output,
        },
        description_outputs: {
          lost: lostDesc.output,
          found: foundDesc.output,
        },
        location: locRes,
        temporal: tempRes,
        match: matchRes,
        verification_session: {
          id: sessionId,
          questions: verif.questions,
        },
        agent_logs: logs,
        live_gemini_agents: logs.filter((l) => l.engine === 'gemini_ai').length,
        fallback_agents: logs.filter((l) => l.engine === 'deterministic_fallback').length,
      });
    }

    const actualModel =
      results
        .flatMap((r) => r.agent_logs)
        .find((l) => l.engine === 'gemini_ai')?.model_used || env.geminiModel;

    res.json({
      is_demo: true,
      gemini_configured: isGeminiConfigured(),
      gemini_live: anyLiveGemini,
      model: actualModel,
      api_errors: Array.from(new Set(apiErrors)),
      executed_at: new Date().toISOString(),
      results,
    });
  } catch (err) {
    console.error('[DemoRun] Error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Demo orchestration failed.' });
  }
});

router.post('/verify', async (req, res) => {
  const schema = z.object({
    session_id: z.string(),
    responses: z.array(z.object({ question_id: z.string(), answer: z.string().min(1) })).min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please answer the verification questions.' });
    return;
  }

  let sess = demoVerifications.get(parsed.data.session_id);
  if (!sess) {
    // Stateless fallback for serverless environments (e.g. Vercel) if /run and /verify hit different instances
    const pairMap: Record<string, { pairId: string; lost: ItemReportRecord; found: ItemReportRecord }> = {
      'demo-verif-pair-backpack': { pairId: 'pair-backpack', lost: DEMO_REPORTS[0], found: DEMO_REPORTS[1] },
      'demo-verif-pair-bottle': { pairId: 'pair-bottle', lost: DEMO_REPORTS[2], found: DEMO_REPORTS[3] },
    };
    const fallbackPair = pairMap[parsed.data.session_id];
    if (!fallbackPair) {
      res.status(404).json({ error: 'Demo session expired. Click "Run AI Matching Demo" first.' });
      return;
    }
    const verif = await generateVerificationQuestions({
      lostReport: fallbackPair.lost,
      foundReport: fallbackPair.found,
    });
    sess = {
      id: parsed.data.session_id,
      pairId: fallbackPair.pairId,
      lostReport: fallbackPair.lost,
      foundReport: fallbackPair.found,
      questions: verif.questions,
      expectedCriteria: verif.expectedCriteria,
    };
  }

  const evaluation = await evaluateVerificationResponses({
    questions: sess.questions,
    expectedCriteria: sess.expectedCriteria,
    responses: parsed.data.responses,
    lostReport: sess.lostReport,
    foundReport: sess.foundReport,
  });

  res.json({
    is_demo: true,
    engine: evaluation.used_fallback ? 'deterministic_fallback' : 'gemini_ai',
    evaluation,
    next_step:
      evaluation.decision === 'Verified'
        ? 'Ownership verified! Proceed to schedule a safe demo handover.'
        : 'Flagged for manual review or retry with more specific private identifiers.',
  });
});

router.post('/recover', (req, res) => {
  const schema = z.object({
    pair_id: z.string(),
    handover_location: z.string().min(3),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Select a handover location.' });
    return;
  }

  const now = new Date().toISOString();
  res.json({
    is_demo: true,
    recovery_status: 'Successfully Recovered',
    handover_location: parsed.data.handover_location,
    timeline: [
      { status: 'Match Identified', timestamp: now, note: 'Multi-agent scoring completed' },
      { status: 'Ownership Verified', timestamp: now, note: 'Private identifiers confirmed' },
      { status: 'Handover Scheduled', timestamp: now, note: `Assigned safe hub: ${parsed.data.handover_location}` },
      { status: 'Successfully Recovered', timestamp: now, note: 'Demo recovery cycle completed' },
    ],
  });
});

export default router;
