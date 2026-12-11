import { generateGeminiJson, getGeminiClient } from '../lib/gemini.js';
import {
  ConfidenceLevel,
  DescriptionAgentOutput,
  ItemReportRecord,
  LocationAgentOutput,
  MatchingAgentOutput,
  MatchingWeights,
  TemporalAgentOutput,
  VisionAgentOutput,
} from '../types/domain.js';
import { checkCandidateObjectCompatibility } from './objectCompatibility.js';

interface CandidateContext {
  lostReport: ItemReportRecord;
  foundReport: ItemReportRecord;
  lostVision: VisionAgentOutput | null;
  foundVision: VisionAgentOutput | null;
  lostDescription: DescriptionAgentOutput | null;
  foundDescription: DescriptionAgentOutput | null;
  locationResult: LocationAgentOutput;
  temporalResult: TemporalAgentOutput;
  weights: MatchingWeights;
}

function computeCategoryAndAttributesScore(
  lost: ItemReportRecord,
  found: ItemReportRecord
): {
  score: number;
  matches: string[];
  conflicts: string[];
  missing: string[];
} {
  const matches: string[] = [];
  const conflicts: string[] = [];
  const missing: string[] = [];

  let points = 0;
  let maxPoints = 0;

  // Category (50 pts)
  maxPoints += 50;
  if (lost.category === found.category) {
    points += 50;
    matches.push(`Same category (${lost.category})`);
  } else if (
    (lost.category === 'Bags' && found.category === 'Accessories') ||
    (lost.category === 'Accessories' && found.category === 'Bags') ||
    (lost.category === 'Wallets' && found.category === 'Identification Cards') ||
    (lost.category === 'Identification Cards' && found.category === 'Wallets')
  ) {
    points += 25;
    conflicts.push(`Related but distinct categories: ${lost.category} vs ${found.category}`);
  } else {
    conflicts.push(`Category mismatch: ${lost.category} vs ${found.category}`);
  }

  // Brand (25 pts - only penalized if BOTH specify brands and they disagree)
  if (lost.brand && found.brand) {
    maxPoints += 25;
    const b1 = lost.brand.trim().toLowerCase();
    const b2 = found.brand.trim().toLowerCase();
    if (b1 === b2 || b1.includes(b2) || b2.includes(b1)) {
      points += 25;
      matches.push(`Brand match (${lost.brand})`);
    } else {
      conflicts.push(`Different brands reported: "${lost.brand}" vs "${found.brand}"`);
    }
  } else if (lost.brand || found.brand) {
    missing.push(`Brand missing on ${lost.brand ? 'found' : 'lost'} report`);
  } else {
    missing.push('Brand not specified on either report');
  }

  // Colour (25 pts - only evaluated if BOTH specify colour)
  if (lost.colour && found.colour) {
    maxPoints += 25;
    const c1 = lost.colour.toLowerCase().split(/[,/\s]+/).filter(Boolean);
    const c2 = found.colour.toLowerCase().split(/[,/\s]+/).filter(Boolean);
    const overlap = c1.filter((c) => c2.some((x) => x.includes(c) || c.includes(x)));
    if (overlap.length > 0) {
      points += 25;
      matches.push(`Colour match (${overlap.join(', ')})`);
    } else {
      conflicts.push(`Different colours: "${lost.colour}" vs "${found.colour}"`);
    }
  } else {
    missing.push('Colour information incomplete across both reports');
  }

  const score = maxPoints > 0 ? Math.round((points / maxPoints) * 100) : 50;
  return { score, matches, conflicts, missing };
}

function jaccardScore(a: string[], b: string[]): number {
  const setA = new Set(a.map((s) => s.toLowerCase().trim()).filter(Boolean));
  const setB = new Set(b.map((s) => s.toLowerCase().trim()).filter(Boolean));
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function determineConfidence(
  overallScore: number,
  evidenceCoverage: number,
  conflictCount: number
): ConfidenceLevel {
  if (overallScore >= 76 && evidenceCoverage >= 70 && conflictCount <= 1) {
    return 'High Confidence';
  }
  if (overallScore >= 52) {
    return 'Medium Confidence';
  }
  return 'Low Confidence';
}

export async function runMatchingAgent(ctx: CandidateContext): Promise<MatchingAgentOutput> {
  const {
    lostReport,
    foundReport,
    lostVision,
    foundVision,
    lostDescription,
    foundDescription,
    locationResult,
    temporalResult,
    weights,
  } = ctx;

  const attrEval = computeCategoryAndAttributesScore(lostReport, foundReport);
  const missingInfo: string[] = [...attrEval.missing];

  const objectCompat = checkCandidateObjectCompatibility({
    lostReport,
    foundReport,
    lostVision,
    foundVision,
  });

  if (locationResult.missing_coordinates) {
    missingInfo.push(locationResult.notes);
  }
  if (temporalResult.temporal_score === null) {
    missingInfo.push(temporalResult.notes);
  }
  if (!lostReport.images?.length || !foundReport.images?.length) {
    missingInfo.push(
      !lostReport.images?.length && !foundReport.images?.length
        ? 'No photographs uploaded on either report'
        : `Photograph missing on ${!lostReport.images?.length ? 'lost' : 'found'} report`
    );
  }
  if (objectCompat.clarificationReason) {
    missingInfo.push(objectCompat.clarificationReason);
  }

  const hasVisualEvidence = Boolean(
    (lostReport.images && lostReport.images.length > 0 && lostVision && !lostVision.used_fallback) ||
      (foundReport.images && foundReport.images.length > 0 && foundVision && !foundVision.used_fallback) ||
      (lostVision && foundVision && lostVision.visual_tags.length > 0 && foundVision.visual_tags.length > 0)
  );

  // Strict hard gate: incompatible object identities/categories (e.g. Dog vs Pants, Wallet vs Shoes)
  // must NEVER match regardless of colour, location, or temporal proximity.
  if (!objectCompat.compatible) {
    return {
      overall_score: 0,
      visual_score: hasVisualEvidence ? 0 : null,
      description_score: 0,
      category_score: 0,
      location_score: locationResult.location_score,
      temporal_score: temporalResult.temporal_score,
      evidence_coverage: 100,
      confidence_level: 'Low Confidence',
      matching_characteristics: [],
      conflicting_characteristics: Array.from(
        new Set([objectCompat.reason || 'Incompatible object types', ...attrEval.conflicts])
      ),
      missing_information: Array.from(new Set(missingInfo)),
      explanation: `Rejected candidate: ${objectCompat.reason || 'Object types are incompatible.'} Location, colour, or time proximity cannot override mismatched object identities.`,
      recommended_action: 'Reject match — incompatible object types or categories.',
      used_fallback: false,
      model_used: 'strict-object-compatibility-gate',
    };
  }

  // Deterministic baseline scores
  const lostKeywords = lostDescription?.normalized_keywords || lostReport.description.toLowerCase().split(/\s+/);
  const foundKeywords = foundDescription?.normalized_keywords || foundReport.description.toLowerCase().split(/\s+/);
  const keywordSim = jaccardScore(lostKeywords, foundKeywords);
  const titleSim = jaccardScore(
    lostReport.item_name.toLowerCase().split(/\s+/),
    foundReport.item_name.toLowerCase().split(/\s+/)
  );
  const fallbackDescScore = Math.min(100, Math.round((keywordSim * 0.65 + titleSim * 0.35) * 140 + (attrEval.score >= 75 ? 18 : 0)));

  const fallbackVisualScoreStart = hasVisualEvidence && lostVision && foundVision;
  let fallbackVisualScore: number | null = null;
  if (fallbackVisualScoreStart && lostVision && foundVision) {
    const tagSim = jaccardScore(lostVision.visual_tags, foundVision.visual_tags);
    const colorSim = jaccardScore(lostVision.primary_colors, foundVision.primary_colors);
    const objSim = jaccardScore(
      lostVision.detected_object.split(/\s+/),
      foundVision.detected_object.split(/\s+/)
    );
    fallbackVisualScore = Math.min(100, Math.round((tagSim * 0.45 + colorSim * 0.3 + objSim * 0.25) * 130 + 15));
  }

  const client = getGeminiClient();
  let visualScore = fallbackVisualScore;
  let descriptionScore = fallbackDescScore;
  let matchingChars = [...attrEval.matches];
  let conflictingChars = [...attrEval.conflicts];
  let explanation = '';
  let recommendedAction = '';
  let usedFallback = true;
  let modelUsed = 'weighted-deterministic-fallback';
  let geminiError: string | undefined;
  let geminiObjectCompatible = true;
  let geminiObjectRejectionReason: string | null = null;
  let geminiVisualUncertain = false;

  if (client) {
    try {
      const prompt = `You are the RE:FOUND Matching Agent. Compare a Lost Item report and a Found Item report strictly based on provided evidence.
CRITICAL OBJECT COMPATIBILITY RULES:
1. First verify whether the physical object/animal shown in the Vision Output and item name/category are the SAME fundamental object type (e.g., Dog vs Dog = compatible; Keys vs Keys = compatible; Dog vs Pants = INCOMPATIBLE; Wallet vs Shoes = INCOMPATIBLE).
2. NEVER let shared colour, location proximity, date/time, or incidental keywords override an incompatible object identity! If incompatible, set "object_compatible": false and scores to 0.
3. If image recognition is uncertain/unclear or a photo conflicts with the report text, set "is_visual_uncertain": true and recommend clarification rather than high confidence.
4. Do NOT invent facts. Do NOT treat missing fields as mismatches.

LOST ITEM:
- Name: ${lostReport.item_name}
- Category: ${lostReport.category}
- Brand: ${lostReport.brand || 'Not specified'}
- Colour: ${lostReport.colour || 'Not specified'}
- Distinctive Features: ${lostReport.distinctive_features || 'Not specified'}
- Description: ${lostReport.description}
- Location: ${lostReport.location_description}
- Date/Time: ${lostReport.event_date} ${lostReport.event_time || ''}
- Vision Output: ${JSON.stringify(lostVision)}
- Description Output: ${JSON.stringify(lostDescription)}

FOUND ITEM:
- Name: ${foundReport.item_name}
- Category: ${foundReport.category}
- Brand: ${foundReport.brand || 'Not specified'}
- Colour: ${foundReport.colour || 'Not specified'}
- Distinctive Features: ${foundReport.distinctive_features || 'Not specified'}
- Description: ${foundReport.description}
- Location: ${foundReport.location_description}
- Date/Time: ${foundReport.event_date} ${foundReport.event_time || ''}
- Vision Output: ${JSON.stringify(foundVision)}
- Description Output: ${JSON.stringify(foundDescription)}

SPATIAL & TEMPORAL AGENT INPUTS:
- Location Agent: ${JSON.stringify(locationResult)}
- Temporal Agent: ${JSON.stringify(temporalResult)}

Return ONLY valid JSON:
{
  "object_compatible": boolean,
  "object_incompatibility_reason": "null if compatible, or brief reason why objects cannot match",
  "is_visual_uncertain": boolean,
  "visual_score": ${hasVisualEvidence ? 'number 0-100' : 'null'},
  "description_score": number 0-100,
  "matching_characteristics": ["specific matching evidence points"],
  "conflicting_characteristics": ["genuine conflicts only, never missing info"],
  "explanation": "2-3 sentence transparent, non-overclaiming evidence summary explaining why these may or may not be the same item.",
  "recommended_action": "concise next step (e.g., Initiate ownership verification / Request clarification / Reject incompatible match)"
}`;

      const { data: parsed, modelUsed: actualModel } = await generateGeminiJson<{
        object_compatible?: boolean;
        object_incompatibility_reason?: string | null;
        is_visual_uncertain?: boolean;
        visual_score: number | null;
        description_score: number;
        matching_characteristics: string[];
        conflicting_characteristics: string[];
        explanation: string;
        recommended_action: string;
      }>({
        parts: [prompt],
        temperature: 0.1,
      });
      modelUsed = actualModel;
      if (parsed.object_compatible === false) {
        geminiObjectCompatible = false;
        geminiObjectRejectionReason = parsed.object_incompatibility_reason || 'AI Vision/Matching identified incompatible object types.';
      }
      if (parsed.is_visual_uncertain === true) {
        geminiVisualUncertain = true;
      }

      if (hasVisualEvidence && typeof parsed.visual_score === 'number') {
        visualScore = Math.max(0, Math.min(100, Math.round(parsed.visual_score)));
      }
      if (typeof parsed.description_score === 'number') {
        descriptionScore = Math.max(0, Math.min(100, Math.round(parsed.description_score)));
      }
      if (Array.isArray(parsed.matching_characteristics) && parsed.matching_characteristics.length > 0) {
        matchingChars = Array.from(new Set([...attrEval.matches, ...parsed.matching_characteristics]));
      }
      if (Array.isArray(parsed.conflicting_characteristics)) {
        conflictingChars = Array.from(new Set([...attrEval.conflicts, ...parsed.conflicting_characteristics]));
      }
      explanation = parsed.explanation || '';
      recommendedAction = parsed.recommended_action || '';
      usedFallback = false;
    } catch (err) {
      geminiError = err instanceof Error ? err.message : String(err);
      usedFallback = true;
    }
  } else {
    geminiError = 'GEMINI_API_KEY missing or placeholder.';
  }

  if (!geminiObjectCompatible) {
    return {
      overall_score: 0,
      visual_score: hasVisualEvidence ? 0 : null,
      description_score: 0,
      category_score: 0,
      location_score: locationResult.location_score,
      temporal_score: temporalResult.temporal_score,
      evidence_coverage: 100,
      confidence_level: 'Low Confidence',
      matching_characteristics: [],
      conflicting_characteristics: Array.from(
        new Set([geminiObjectRejectionReason || 'Incompatible object types', ...conflictingChars])
      ),
      missing_information: Array.from(new Set(missingInfo)),
      explanation: `Rejected candidate: ${geminiObjectRejectionReason || 'Object types are incompatible.'}`,
      recommended_action: 'Reject match — incompatible object types or categories.',
      used_fallback: false,
      model_used: modelUsed,
    };
  }

  // Weighted aggregation over AVAILABLE dimensions (missing dimensions never count as 0-score mismatches)
  const dimensions: Array<{ score: number | null; weight: number }> = [
    { score: visualScore, weight: weights.visual },
    { score: descriptionScore, weight: weights.description },
    { score: attrEval.score, weight: weights.category },
    { score: locationResult.location_score, weight: weights.location },
    { score: temporalResult.temporal_score, weight: weights.temporal },
  ];

  let weightedSum = 0;
  let availableWeight = 0;
  for (const dim of dimensions) {
    if (dim.score !== null && Number.isFinite(dim.score)) {
      weightedSum += dim.score * dim.weight;
      availableWeight += dim.weight;
    }
  }

  const overallScore = availableWeight > 0 ? Math.round((weightedSum / availableWeight) * 100) / 100 : 0;
  const evidenceCoverage = Math.round(availableWeight * 100);

  if (locationResult.location_score !== null && locationResult.location_score >= 75) {
    matchingChars.push(locationResult.proximity_label);
  }
  if (temporalResult.temporal_score !== null && temporalResult.temporal_score >= 70) {
    matchingChars.push(temporalResult.notes);
  } else if (!temporalResult.plausible_sequence) {
    conflictingChars.push(temporalResult.notes);
  }

  matchingChars = Array.from(new Set(matchingChars));
  conflictingChars = Array.from(new Set(conflictingChars));

  const visualUncertain = objectCompat.uncertain || geminiVisualUncertain;
  const confidenceLevel = visualUncertain
    ? 'Low Confidence'
    : determineConfidence(overallScore, evidenceCoverage, conflictingChars.length);

  if (!explanation) {
    explanation = usedFallback
      ? `[Deterministic Fallback] Scored ${overallScore}% overall across ${evidenceCoverage}% available evidence dimensions. ${matchingChars.length ? `Aligned on: ${matchingChars.slice(0, 3).join('; ')}.` : ''} ${conflictingChars.length ? `Note conflicts: ${conflictingChars[0]}.` : ''}`
      : `Scored ${overallScore}% overall across ${evidenceCoverage}% available evidence.`;
  }

  if (visualUncertain && !recommendedAction) {
    recommendedAction =
      'Visual recognition is uncertain — request clarification or additional clear photographs before treating this as a confident match.';
  } else if (visualUncertain) {
    recommendedAction = `Clarification needed before confirming: ${recommendedAction}`;
  }

  if (!recommendedAction) {
    recommendedAction =
      confidenceLevel === 'High Confidence'
        ? 'Start secure ownership verification to confirm private identifying details.'
        : confidenceLevel === 'Medium Confidence'
        ? 'Review side-by-side evidence and initiate verification if details align.'
        : 'Low match confidence — request clarification or monitor for stronger candidates.';
  }

  return {
    overall_score: overallScore,
    visual_score: visualScore,
    description_score: descriptionScore,
    category_score: attrEval.score,
    location_score: locationResult.location_score,
    temporal_score: temporalResult.temporal_score,
    evidence_coverage: evidenceCoverage,
    confidence_level: confidenceLevel,
    matching_characteristics: matchingChars,
    conflicting_characteristics: conflictingChars,
    missing_information: Array.from(new Set(missingInfo)),
    explanation,
    recommended_action: recommendedAction,
    used_fallback: usedFallback,
    model_used: modelUsed,
    error: geminiError,
  };
}
