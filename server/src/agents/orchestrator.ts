import crypto from 'node:crypto';
import { defaultRepo } from '../repositories/firestoreRepo.js';
import { DataRepository } from '../repositories/types.js';
import {
  AgentLogEntry,
  AgentName,
  DescriptionAgentOutput,
  ItemReportRecord,
  LocationAgentOutput,
  TemporalAgentOutput,
  VisionAgentOutput,
} from '../types/domain.js';
import { runDescriptionAgent } from './descriptionAgent.js';
import { runLocationAgent } from './locationAgent.js';
import { runMatchingAgent } from './matchingAgent.js';
import { runNotificationAgent } from './notificationAgent.js';
import { checkCandidateObjectCompatibility } from './objectCompatibility.js';
import { runTemporalAgent } from './temporalAgent.js';
import { runVisionAgent } from './visionAgent.js';

const MAX_AI_MATCH_CANDIDATES = 5;
const PREFILTER_THRESHOLD = 28;

export function computeReportContentHash(
  report: Pick<
    ItemReportRecord,
    'item_name' | 'category' | 'description' | 'brand' | 'colour' | 'distinctive_features' | 'location_description' | 'event_date'
  > & { imageUrls?: string[] }
): string {
  const normalized = JSON.stringify({
    name: report.item_name.trim().toLowerCase(),
    cat: report.category,
    desc: report.description.trim().toLowerCase(),
    brand: (report.brand || '').trim().toLowerCase(),
    colour: (report.colour || '').trim().toLowerCase(),
    feat: (report.distinctive_features || '').trim().toLowerCase(),
    loc: report.location_description.trim().toLowerCase(),
    date: report.event_date,
    imgs: report.imageUrls || [],
  });
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

/**
 * Cheap deterministic pre-filter computed BEFORE invoking expensive Gemini matching calls.
 */
export function computePreFilterCandidateScore(
  lost: ItemReportRecord,
  found: ItemReportRecord,
  loc: LocationAgentOutput,
  temp: TemporalAgentOutput,
  lostVision?: VisionAgentOutput | null,
  foundVision?: VisionAgentOutput | null
): number {
  const objectCompat = checkCandidateObjectCompatibility({
    lostReport: lost,
    foundReport: found,
    lostVision,
    foundVision,
  });
  if (!objectCompat.compatible) {
    return 0;
  }

  let score = 0;
  if (lost.category === found.category) score += 35;
  else if (
    (lost.category === 'Bags' && found.category === 'Accessories') ||
    (lost.category === 'Accessories' && found.category === 'Bags') ||
    (lost.category === 'Wallets' && found.category === 'Identification Cards') ||
    (lost.category === 'Identification Cards' && found.category === 'Wallets')
  ) {
    score += 18;
  }

  // Colour & brand quick overlap
  if (lost.colour && found.colour) {
    const c1 = lost.colour.toLowerCase();
    const c2 = found.colour.toLowerCase();
    if (c1.includes(c2) || c2.includes(c1)) score += 15;
  }
  if (lost.brand && found.brand) {
    const b1 = lost.brand.toLowerCase();
    const b2 = found.brand.toLowerCase();
    if (b1.includes(b2) || b2.includes(b1)) score += 15;
  }

  // Word overlap on name + description
  const wordsA = new Set(
    `${lost.item_name} ${lost.description}`.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 4)
  );
  const wordsB = new Set(
    `${found.item_name} ${found.description}`.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 4)
  );
  let overlap = 0;
  for (const w of wordsA) if (wordsB.has(w)) overlap++;
  if (wordsA.size > 0 && wordsB.size > 0) {
    score += Math.min(20, Math.round((overlap / Math.min(wordsA.size, wordsB.size)) * 30));
  }

  if (loc.location_score !== null) {
    if (loc.distance_km !== null && loc.distance_km > 80 && lost.category !== found.category) {
      return 0; // Geographically implausible mismatch
    }
    score += Math.round(loc.location_score * 0.2);
  }
  if (temp.temporal_score !== null) {
    if (!temp.plausible_sequence) score -= 10;
    else score += Math.round(temp.temporal_score * 0.1);
  }

  return Math.max(0, Math.min(100, score));
}

async function recordAgentLog(
  repo: DataRepository,
  params: {
    reportId: string | null;
    matchId?: string | null;
    agentName: AgentName;
    status: 'started' | 'completed' | 'fallback' | 'failed';
    inputSummary?: Record<string, unknown>;
    outputSummary?: Record<string, unknown>;
    errorMessage?: string | null;
    startedAt: number;
  }
): Promise<AgentLogEntry> {
  const nowIso = new Date().toISOString();
  return repo.addAgentLog({
    report_id: params.reportId,
    match_id: params.matchId || null,
    agent_name: params.agentName,
    execution_status: params.status,
    input_summary: params.inputSummary || null,
    output_summary: params.outputSummary || null,
    error_message: params.errorMessage || null,
    duration_ms: Math.max(1, Date.now() - params.startedAt),
    started_at: new Date(params.startedAt).toISOString(),
    completed_at: nowIso,
  });
}

export async function orchestrateReportPipeline(
  reportId: string,
  repo: DataRepository = defaultRepo,
  options: { forceReanalyze?: boolean } = {}
): Promise<{
  reportId: string;
  matchesCreated: number;
  candidatesEvaluated: number;
  candidatesPreFilteredOut: number;
  reusedCachedAnalysis: boolean;
  usedFallback: boolean;
  logs: AgentLogEntry[];
}> {
  const logs: AgentLogEntry[] = [];
  const report = await repo.getReportById(reportId, false);
  if (!report) throw new Error('Report not found for orchestration.');

  await repo.updateReportStatus(reportId, 'processing');

  const imageUrls = (report.images || []).map((i) => i.image_url);
  const contentHash = computeReportContentHash({ ...report, imageUrls });

  // Efficiency: reuse cached AI analysis if report content hasn't changed
  const existingAnalysis = await repo.getAnalysis(reportId);
  let visionOutput: VisionAgentOutput;
  let descOutput: DescriptionAgentOutput;
  let visionFallback = false;
  let descFallback = false;
  let reusedCachedAnalysis = false;

  if (
    !options.forceReanalyze &&
    existingAnalysis &&
    existingAnalysis.content_hash === contentHash &&
    existingAnalysis.vision_output &&
    existingAnalysis.description_output
  ) {
    visionOutput = existingAnalysis.vision_output;
    descOutput = existingAnalysis.description_output;
    visionFallback = visionOutput.used_fallback;
    descFallback = descOutput.used_fallback;
    reusedCachedAnalysis = true;
  } else {
    const visionStart = Date.now();
    const visionRes = await runVisionAgent(report, imageUrls);
    visionOutput = visionRes.output;
    visionFallback = visionRes.output.used_fallback;
    logs.push(
      await recordAgentLog(repo, {
        reportId,
        agentName: 'Vision Agent',
        status: visionRes.status,
        inputSummary: { imageCount: imageUrls.length, category: report.category },
        outputSummary: {
          detected_object: visionRes.output.detected_object,
          primary_colors: visionRes.output.primary_colors,
          used_fallback: visionRes.output.used_fallback,
        },
        errorMessage: visionRes.error || null,
        startedAt: visionStart,
      })
    );

    const descStart = Date.now();
    const descRes = await runDescriptionAgent(report);
    descOutput = descRes.output;
    descFallback = descRes.output.used_fallback;
    logs.push(
      await recordAgentLog(repo, {
        reportId,
        agentName: 'Description Agent',
        status: descRes.status,
        inputSummary: { item_name: report.item_name, description_length: report.description.length },
        outputSummary: {
          keywords_count: descRes.output.normalized_keywords.length,
          contradictions: descRes.output.potential_contradictions,
          used_fallback: descRes.output.used_fallback,
        },
        errorMessage: descRes.error || null,
        startedAt: descStart,
      })
    );

    await repo.saveAnalysis({
      report_id: reportId,
      vision_output: visionOutput,
      description_output: descOutput,
      agent_status: visionFallback || descFallback ? 'fallback' : 'completed',
      model_used: descRes.modelUsed,
      content_hash: contentHash,
      updated_at: new Date().toISOString(),
    });
  }

  // Fetch bounded opposite candidates
  const oppositeType = report.report_type === 'lost' ? 'found' : 'lost';
  const rawCandidates = await repo.listCandidateOppositeReports(oppositeType, report.is_demo, 40);
  const eligible = rawCandidates.filter((c) => report.is_demo || c.user_id !== report.user_id);

  // Stage A: Cheap Location + Temporal + Strict Object Compatibility Pre-Filter BEFORE expensive Gemini Matching calls
  const preScored = eligible.map((candidate) => {
    const lostReport = report.report_type === 'lost' ? report : candidate;
    const foundReport = report.report_type === 'found' ? report : candidate;
    const locOutput = runLocationAgent(lostReport, foundReport);
    const tempOutput = runTemporalAgent(lostReport, foundReport);
    const preScore = computePreFilterCandidateScore(
      lostReport,
      foundReport,
      locOutput,
      tempOutput,
      report.report_type === 'lost' ? visionOutput : null,
      report.report_type === 'found' ? visionOutput : null
    );
    return { candidate, lostReport, foundReport, locOutput, tempOutput, preScore };
  });

  const shortlisted = preScored
    .filter((item) => item.preScore >= PREFILTER_THRESHOLD)
    .sort((a, b) => b.preScore - a.preScore)
    .slice(0, MAX_AI_MATCH_CANDIDATES);

  const candidatesPreFilteredOut = eligible.length - shortlisted.length;
  const weights = await repo.getMatchingWeights();
  let matchesCreated = 0;
  let anyFallback = visionFallback || descFallback;

  // Stage B: Full AI Matching Agent ONLY on shortlisted candidates
  for (const item of shortlisted) {
    const { candidate, lostReport, foundReport, locOutput, tempOutput } = item;

    const locStart = Date.now();
    logs.push(
      await recordAgentLog(repo, {
        reportId,
        agentName: 'Location Agent',
        status: 'completed',
        inputSummary: { candidate_id: candidate.id },
        outputSummary: { distance_km: locOutput.distance_km, location_score: locOutput.location_score },
        startedAt: locStart,
      })
    );

    const tempStart = Date.now();
    logs.push(
      await recordAgentLog(repo, {
        reportId,
        agentName: 'Temporal Agent',
        status: 'completed',
        inputSummary: { candidate_id: candidate.id },
        outputSummary: { days_apart: tempOutput.days_apart, temporal_score: tempOutput.temporal_score },
        startedAt: tempStart,
      })
    );

    const candAnalysis = await repo.getAnalysis(candidate.id);
    const lostVision = report.report_type === 'lost' ? visionOutput : candAnalysis?.vision_output || null;
    const foundVision = report.report_type === 'found' ? visionOutput : candAnalysis?.vision_output || null;
    const lostDesc = report.report_type === 'lost' ? descOutput : candAnalysis?.description_output || null;
    const foundDesc = report.report_type === 'found' ? descOutput : candAnalysis?.description_output || null;

    const matchStart = Date.now();
    const matchOutput = await runMatchingAgent({
      lostReport,
      foundReport,
      lostVision,
      foundVision,
      lostDescription: lostDesc,
      foundDescription: foundDesc,
      locationResult: locOutput,
      temporalResult: tempOutput,
      weights,
    });
    if (matchOutput.used_fallback) anyFallback = true;

    if (matchOutput.overall_score >= 45) {
      const savedMatch = await repo.upsertMatch({
        lost_report_id: lostReport.id,
        found_report_id: foundReport.id,
        lost_user_id: lostReport.user_id,
        found_user_id: foundReport.user_id,
        overall_score: matchOutput.overall_score,
        visual_score: matchOutput.visual_score,
        description_score: matchOutput.description_score,
        location_score: matchOutput.location_score,
        temporal_score: matchOutput.temporal_score,
        category_score: matchOutput.category_score,
        confidence_level: matchOutput.confidence_level,
        matching_characteristics: matchOutput.matching_characteristics,
        conflicting_characteristics: matchOutput.conflicting_characteristics,
        missing_information: matchOutput.missing_information,
        explanation: matchOutput.explanation,
        recommended_action: matchOutput.recommended_action,
        evidence_coverage: matchOutput.evidence_coverage,
        is_fallback: matchOutput.used_fallback,
        status: 'pending',
        is_demo: report.is_demo,
      });

      logs.push(
        await recordAgentLog(repo, {
          reportId,
          matchId: savedMatch.id,
          agentName: 'Matching Agent',
          status: matchOutput.used_fallback ? 'fallback' : 'completed',
          inputSummary: { lost_id: lostReport.id, found_id: foundReport.id, prefilter_score: item.preScore },
          outputSummary: {
            overall_score: matchOutput.overall_score,
            confidence_level: matchOutput.confidence_level,
          },
          errorMessage: matchOutput.error || null,
          startedAt: matchStart,
        })
      );

      matchesCreated++;
      const notifStart = Date.now();
      await runNotificationAgent(
        {
          userId: lostReport.user_id,
          title: `Potential Match Found (${Math.round(matchOutput.overall_score)}%)`,
          message: `RE:FOUND AI identified a ${matchOutput.confidence_level.toLowerCase()} candidate for "${lostReport.item_name}". Start ownership verification to confirm.`,
          notificationType: 'Potential Match Found',
          relatedEntityType: 'match',
          relatedEntityId: savedMatch.id,
          dedupKey: `match-${savedMatch.id}-${lostReport.user_id}`,
        },
        repo
      );
      await runNotificationAgent(
        {
          userId: foundReport.user_id,
          title: `Potential Owner Match (${Math.round(matchOutput.overall_score)}%)`,
          message: `A lost item report matches "${foundReport.item_name}". Wait for ownership verification before handover.`,
          notificationType: 'Potential Match Found',
          relatedEntityType: 'match',
          relatedEntityId: savedMatch.id,
          dedupKey: `match-${savedMatch.id}-${foundReport.user_id}`,
        },
        repo
      );
      logs.push(
        await recordAgentLog(repo, {
          reportId,
          matchId: savedMatch.id,
          agentName: 'Notification Agent',
          status: 'completed',
          inputSummary: { recipients: 2 },
          outputSummary: { notified: true },
          startedAt: notifStart,
        })
      );
    }
  }

  await repo.updateReportStatus(reportId, matchesCreated > 0 ? 'matched' : 'open');

  return {
    reportId,
    matchesCreated,
    candidatesEvaluated: shortlisted.length,
    candidatesPreFilteredOut,
    reusedCachedAnalysis,
    usedFallback: anyFallback,
    logs,
  };
}
