import { generateGeminiJson, getGeminiClient } from '../lib/gemini.js';
import {
  ItemReportRecord,
  PrivateAnswerComparisonResult,
  PrivateOwnershipQuestion,
  VerificationCriteria,
  VerificationEvaluationOutput,
  VerificationQuestion,
  VisionAgentOutput,
} from '../types/domain.js';
import {
  ObjectIdentity,
  resolveReportObjectIdentity,
} from './objectCompatibility.js';

const SEMANTIC_SYNONYM_GROUPS: string[][] = [
  ['rust', 'rusty', 'rusted', 'corrosion', 'corroded', 'tarnish', 'tarnished', 'oxidized'],
  ['bent', 'damage', 'damaged', 'crooked', 'warped', 'dented', 'dent', 'deformed', 'twisted'],
  ['scratch', 'scratched', 'scratches', 'scuff', 'scuffed', 'scuffs', 'scrape', 'scraped', 'worn'],
  ['key', 'keys', 'keychain', 'keyring', 'fob'],
  ['mark', 'marks', 'spot', 'spots', 'stain', 'stains', 'smudge'],
  ['carabiner', 'clip', 'hook', 'clasp', 'buckle'],
  ['sleeve', 'pouch', 'case', 'cover', 'liner'],
  ['blue', 'cobalt', 'navy', 'azure'],
  ['gray', 'grey', 'slate', 'silver', 'charcoal'],
  ['black', 'dark', 'ebony', 'matte'],
  ['engrave', 'engraved', 'etched', 'initial', 'initials', 'monogram'],
  ['wallpaper', 'lockscreen', 'background', 'screen', 'photo'],
  ['sticker', 'decal', 'patch', 'badge', 'emblem', 'logo'],
  ['inside', 'interior', 'pocket', 'compartment', 'zipper', 'zip'],
  ['broken', 'cracked', 'chip', 'chipped', 'torn', 'frayed'],
];

const STOP_WORDS = new Set([
  'with', 'have', 'that', 'this', 'from', 'some', 'very', 'look', 'looks', 'they', 'there',
  'their', 'slightly', 'little', 'around', 'near', 'inside', 'about', 'item', 'thing',
]);

function normalizeConceptTokens(text: string): Set<string> {
  const rawWords = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

  const concepts = new Set<string>();
  for (const w of rawWords) {
    // Simple plural/suffix stemmer for semantic fallback matching
    const stem = w.replace(/(ies|ing|ed|ly|es|s)$/, (m) => (m === 'ies' ? 'y' : '')) || w;
    concepts.add(stem.length >= 3 ? stem : w);

    for (let i = 0; i < SEMANTIC_SYNONYM_GROUPS.length; i++) {
      if (SEMANTIC_SYNONYM_GROUPS[i].some((syn) => syn === w || syn === stem || w.startsWith(syn) || syn.startsWith(stem))) {
        concepts.add(`syn:${i}`);
      }
    }
  }
  return concepts;
}

function computeConceptOverlap(referenceText: string, candidateText: string): {
  ratio: number;
  matchedCount: number;
  totalCount: number;
} {
  const refTokens = normalizeConceptTokens(referenceText);
  const candTokens = normalizeConceptTokens(candidateText);
  if (refTokens.size === 0) return { ratio: 0, matchedCount: 0, totalCount: 0 };

  let matchedCount = 0;
  for (const tok of refTokens) {
    if (candTokens.has(tok)) {
      matchedCount++;
    } else if (!tok.startsWith('syn:')) {
      for (const c of candTokens) {
        if (!c.startsWith('syn:') && (c.startsWith(tok) || tok.startsWith(c))) {
          matchedCount++;
          break;
        }
      }
    }
  }
  return {
    ratio: matchedCount / refTokens.size,
    matchedCount,
    totalCount: refTokens.size,
  };
}

export function buildItemSpecificQuestionTemplates(params: {
  itemName: string;
  category: string;
  description?: string;
  distinctiveFeatures?: string | null;
  visionOutput?: VisionAgentOutput | null;
}): Array<{ id: string; prompt: string; topic: string }> {
  const { identity } = resolveReportObjectIdentity(
    {
      item_name: params.itemName,
      category: params.category as ItemReportRecord['category'],
      description: params.description || '',
      distinctive_features: params.distinctiveFeatures || null,
    },
    params.visionOutput
  );
  const label = params.itemName.trim() || identity.label;

  if (identity.domain === 'animal') {
    const animalWord =
      identity.subtype === 'dog' ? 'dog' : identity.subtype === 'cat' ? 'cat' : 'pet';
    return [
      {
        id: 'pq1',
        prompt: `What colour or style is the ${animalWord}'s collar, harness, or ID tag?`,
        topic: 'Collar & Tag',
      },
      {
        id: 'pq2',
        prompt: `Does the ${animalWord} have distinctive coat markings around its face, chest, or paws?`,
        topic: 'Face & Coat Markings',
      },
      {
        id: 'pq3',
        prompt: `Are there any visible identifying features on the ${animalWord}'s ears, tail, or fur?`,
        topic: 'Ears, Tail & Features',
      },
    ];
  }

  if (identity.domain === 'keys') {
    return [
      {
        id: 'pq1',
        prompt: 'How many keys are visible on the ring, and what colours or sizes are they?',
        topic: 'Key Count & Types',
      },
      {
        id: 'pq2',
        prompt: 'What type of keychain, fob, or tag is attached to the keys?',
        topic: 'Keychain & Tag',
      },
      {
        id: 'pq3',
        prompt: 'Are there distinctive key shapes, brand stamps, or markings?',
        topic: 'Shapes & Markings',
      },
    ];
  }

  if (identity.domain === 'bag') {
    return [
      {
        id: 'pq1',
        prompt: 'What colour and style are the straps, buckles, or zipper hardware?',
        topic: 'Straps & Hardware',
      },
      {
        id: 'pq2',
        prompt: 'How many visible compartments does the bag have, and what is inside?',
        topic: 'Compartments & Contents',
      },
      {
        id: 'pq3',
        prompt: 'Is there a visible logo, patch, label, or distinctive mark on the bag?',
        topic: 'Logo & Markings',
      },
    ];
  }

  if (identity.domain === 'wallet') {
    return [
      {
        id: 'pq1',
        prompt: 'What cards, photos, receipts, or non-public items are kept inside this wallet?',
        topic: 'Wallet Contents',
      },
      {
        id: 'pq2',
        prompt: 'Describe any interior pocket lining, stitching detail, or personal mark inside.',
        topic: 'Interior & Markings',
      },
    ];
  }

  if (identity.domain === 'electronics') {
    return [
      {
        id: 'pq1',
        prompt: 'What lockscreen wallpaper, engraved initials, serial suffix, or sticker identifies this device?',
        topic: 'Device Identifiers',
      },
      {
        id: 'pq2',
        prompt: 'Describe the protective case, accessories, or any non-public physical condition details.',
        topic: 'Case & Condition',
      },
    ];
  }

  if (identity.domain === 'id_card') {
    return [
      {
        id: 'pq1',
        prompt: 'What issuing institution, protective sleeve/holder, or partial name/date confirms this card?',
        topic: 'Card Details',
      },
      {
        id: 'pq2',
        prompt: 'Describe any lanyard, sticker, or backing marks carried with the card.',
        topic: 'Holder & Markings',
      },
    ];
  }

  if (identity.domain === 'clothing') {
    return [
      {
        id: 'pq1',
        prompt: 'What brand label, size tag, or care-tag detail appears inside this garment?',
        topic: 'Labels & Sizing',
      },
      {
        id: 'pq2',
        prompt: 'Describe any pocket contents, stitching, buttons, or personal alterations.',
        topic: 'Garment Details',
      },
    ];
  }

  if (identity.domain === 'footwear') {
    return [
      {
        id: 'pq1',
        prompt: 'What size label, insole detail, lace style, or sole wear identifies this footwear?',
        topic: 'Size & Sole Details',
      },
      {
        id: 'pq2',
        prompt: 'Describe any distinctive scuff, tag, or hidden mark on or inside the shoes.',
        topic: 'Distinctive Traits',
      },
    ];
  }

  if (identity.domain === 'book') {
    return [
      {
        id: 'pq1',
        prompt: 'What handwritten name, notes, sticky tabs, or annotations appear inside the book?',
        topic: 'Inside Notes',
      },
      {
        id: 'pq2',
        prompt: 'Which pages, bookmarks, or inside-cover marks uniquely identify this copy?',
        topic: 'Bookmarks & Marks',
      },
    ];
  }

  if (identity.domain === 'jewellery') {
    return [
      {
        id: 'pq1',
        prompt: 'Describe the clasp type, hallmark stamp, engraving, or setting details on this piece.',
        topic: 'Clasp & Engraving',
      },
      {
        id: 'pq2',
        prompt: 'What stone detail, sizing, or pouch/box is associated with this item?',
        topic: 'Setting & Accessories',
      },
    ];
  }

  if (identity.domain === 'drinkware') {
    return [
      {
        id: 'pq1',
        prompt: 'What stickers, cap/lid style, engraving, or bottom print identifies this bottle?',
        topic: 'Bottle Details',
      },
      {
        id: 'pq2',
        prompt: 'Describe any interior strainer, handle, or non-public mark on the container.',
        topic: 'Interior & Markings',
      },
    ];
  }

  return [
    {
      id: 'pq1',
      prompt: `What distinctive physical features, labels, or markings help identify this ${label}?`,
      topic: 'Distinctive Features',
    },
    {
      id: 'pq2',
      prompt: `What personal accessories, contents, or non-public details are associated with this ${label}?`,
      topic: 'Associated Details',
    },
  ];
}

export async function suggestOwnerPrivateQuestions(params: {
  itemName: string;
  category: string;
  description?: string;
  distinctiveFeatures?: string | null;
  visionOutput?: VisionAgentOutput | null;
  imageProvided?: boolean;
}): Promise<{
  questions: Array<{ id: string; prompt: string; topic: string }>;
  identity: ObjectIdentity;
  source: 'image_vision' | 'item_details';
  imageAnalyzed: boolean;
  usedFallback: boolean;
}> {
  const hasLiveVision = Boolean(params.visionOutput && !params.visionOutput.used_fallback);
  const trustedVision = hasLiveVision ? params.visionOutput! : null;
  const fallbackTemplates = buildItemSpecificQuestionTemplates({
    ...params,
    visionOutput: trustedVision,
  });
  const { identity } = resolveReportObjectIdentity(
    {
      item_name: params.itemName,
      category: params.category as ItemReportRecord['category'],
      description: params.description || '',
      distinctive_features: params.distinctiveFeatures || null,
    },
    trustedVision
  );

  const client = getGeminiClient();
  const hasRichInput = Boolean(
    hasLiveVision || (params.description && params.description.trim().length >= 8)
  );

  if (client && hasRichInput && (!params.imageProvided || hasLiveVision)) {
    try {
      const visionContextBlock = trustedVision
        ? `PRIMARY IMAGE ANALYSIS (use what is actually visible in this uploaded photo FIRST; use text below only as supporting context):
- Detected Subject/Object: ${trustedVision.detected_object}
- Predicted Category: ${trustedVision.predicted_category}
- Visible Colours: ${trustedVision.primary_colors.join(', ') || 'Not clearly specified'}
- Identified Brand/Logo: ${trustedVision.identified_brand || 'None clearly visible'}
- Material/Finish: ${trustedVision.material_or_finish.join(', ') || 'Not specified'}
- Distinctive Visible Features: ${trustedVision.distinctive_visible_features.join(', ') || 'None noted'}
- Other Visual Features: ${trustedVision.other_visual_features.join(', ') || 'None noted'}
- Condition Notes: ${trustedVision.condition_notes}`
        : 'IMAGE ANALYSIS: No image uploaded — generate questions strictly from item details below.';

      const prompt = `You are helping a lost-item owner write 3 private ownership verification questions that a finder will later answer to prove a match.
CRITICAL RULES:
1. Tailor EVERY question strictly to the ACTUAL item/animal identity ("${identity.label}", domain "${identity.domain}").
2. When image analysis is provided, base questions on what is ACTUALLY visible in the uploaded photo (using item name & description only as supporting context):
   - Dog/pet: collar colour/style, facial coat markings, visible features on ears/tail/paws — NEVER ask about rust or scratches.
   - Backpack/bag: strap colour, visible compartments, logos/patches/distinctive marks — NEVER invent unseen scratches.
   - Keys: number of visible keys, keychain type attached, distinctive shapes/markings.
3. NEVER use generic rust/scratches questions for unrelated items, and NEVER invent visual characteristics that the image does not establish.
4. Keep each question concise (under 140 characters) and open so the owner writes the private answer.

${visionContextBlock}

Supporting Item Details:
- Item Name: ${params.itemName || 'Not specified'}
- Category: ${params.category}
- Owner Description: ${params.description || 'None provided'}
- Owner Distinctive Features: ${params.distinctiveFeatures || 'None provided'}

Return ONLY valid JSON:
{
  "items": [
    {
      "id": "pq1",
      "prompt": "image- and item-specific ownership question prompt",
      "topic": "short topic"
    }
  ]
}`;
      const { data: parsed } = await generateGeminiJson<{
        items: Array<{ id: string; prompt: string; topic: string }>;
      }>({
        parts: [prompt],
        temperature: 0.2,
      });

      if (Array.isArray(parsed.items) && parsed.items.length >= 2) {
        return {
          questions: parsed.items.slice(0, 3).map((q, idx) => ({
            id: q.id || `pq${idx + 1}`,
            prompt: String(q.prompt || '').trim() || fallbackTemplates[idx % fallbackTemplates.length].prompt,
            topic: String(q.topic || 'Ownership Detail'),
          })),
          identity,
          source: hasLiveVision ? 'image_vision' : 'item_details',
          imageAnalyzed: hasLiveVision,
          usedFallback: false,
        };
      }
    } catch {
      // Fall back cleanly to deterministic item-specific templates
    }
  }

  return {
    questions: fallbackTemplates,
    identity,
    source: hasLiveVision ? 'image_vision' : 'item_details',
    imageAnalyzed: hasLiveVision,
    usedFallback: true,
  };
}

export async function generateVerificationQuestions(params: {
  lostReport: ItemReportRecord;
  foundReport: ItemReportRecord;
  lostVision?: VisionAgentOutput | null;
  foundVision?: VisionAgentOutput | null;
}): Promise<{
  questions: VerificationQuestion[];
  expectedCriteria: VerificationCriteria[];
  usedFallback: boolean;
  modelUsed: string;
  error?: string;
}> {
  const { lostReport, foundReport, lostVision, foundVision } = params;

  // If the lost item owner explicitly defined private ownership questions, prioritize them safely (prompts only)
  const ownerQuestions = (lostReport.private_questions || []).filter((q) => q.prompt.trim() && q.answer.trim());
  if (ownerQuestions.length > 0) {
    return {
      questions: ownerQuestions.map((q) => ({
        id: q.id,
        prompt: q.prompt,
        topic: 'Owner Private Question',
      })),
      expectedCriteria: ownerQuestions.map((q) => ({
        question_id: q.id,
        expected_evidence: q.answer,
      })),
      usedFallback: false,
      modelUsed: 'owner-defined-private-questions',
    };
  }

  // Prefer found item's private_details (things the finder observed that aren't public) AND lost item's private_details
  const finderPrivate = foundReport.private_details?.trim() || '';
  const ownerPrivate = lostReport.private_details?.trim() || '';
  const publicContext = `${foundReport.item_name} (${foundReport.category})`;
  const activeVision = (foundVision && !foundVision.used_fallback ? foundVision : null) ||
    (lostVision && !lostVision.used_fallback ? lostVision : null);
  const { identity } = resolveReportObjectIdentity(foundReport, activeVision);

  const client = getGeminiClient();
  let geminiError: string | undefined;

  if (client && (finderPrivate || ownerPrivate || foundReport.distinctive_features || activeVision || foundReport.description)) {
    try {
      const prompt = `You are the RE:FOUND Verification Agent. Generate 2-3 item-specific ownership verification questions for a claimant trying to prove ownership.
CRITICAL RULES:
1. NEVER reveal or hint at expected answers inside the question prompt!
2. Questions MUST match the ACTUAL item type/identity ("${identity.label}", category "${foundReport.category}"):
   - Dog/pet: ask about collar, harness, ID tag, coat markings, ear/tail traits, or microchip — NEVER ask about rust, scratches, or brand/model.
   - Keys: ask about key count, keychain/fob, scratches, rust, bends, or tag.
   - Bags: ask about straps, compartments, inside contents, labels, or patches.
3. NEVER use generic rust/scratches templates for every item, and NEVER invent visual characteristics that the image or report does not establish.
4. Keep questions concise, fair, and answerable by the true owner.

Item Category: ${foundReport.category}
Detected Object Identity: ${identity.label} (${identity.domain})
Vision Object Note: ${activeVision ? `${activeVision.detected_object} — visible traits: ${activeVision.distinctive_visible_features.join(', ') || 'none'}` : 'No live vision analysis'}
Public Item Summary: ${publicContext}
Found Item Private Details (hidden from claimant): ${finderPrivate || 'None provided'}
Lost Item Private Details (owner previously submitted): ${ownerPrivate || 'None provided'}
Found Item Distinctive Features: ${foundReport.distinctive_features || 'None provided'}

Return ONLY valid JSON:
{
  "items": [
    {
      "id": "q1",
      "prompt": "Item-specific direct verification question without leaking any answer",
      "topic": "short 2-3 word topic label",
      "expected_evidence": "server-side grading rubric summarizing what a genuine owner should answer"
    }
  ]
}`;

      const { data: parsed, modelUsed } = await generateGeminiJson<{
        items: Array<{ id: string; prompt: string; topic: string; expected_evidence: string }>;
      }>({
        parts: [prompt],
        temperature: 0.2,
      });

      if (Array.isArray(parsed.items) && parsed.items.length > 0) {
        const questions: VerificationQuestion[] = parsed.items.slice(0, 4).map((q, idx) => ({
          id: q.id || `q${idx + 1}`,
          prompt: q.prompt,
          topic: q.topic || 'Ownership Detail',
        }));
        const expectedCriteria: VerificationCriteria[] = parsed.items.slice(0, 4).map((q, idx) => ({
          question_id: q.id || `q${idx + 1}`,
          expected_evidence: q.expected_evidence || finderPrivate || ownerPrivate || 'Consistent specific physical details',
        }));
        return { questions, expectedCriteria, usedFallback: false, modelUsed };
      }
    } catch (err) {
      geminiError = err instanceof Error ? err.message : String(err);
    }
  } else if (!client) {
    geminiError = 'GEMINI_API_KEY missing or placeholder.';
  }

  // Deterministic item-specific fallback questions (NO generic rust/scratches across all items)
  const itemTemplates = buildItemSpecificQuestionTemplates({
    itemName: foundReport.item_name || lostReport.item_name,
    category: foundReport.category || lostReport.category,
    description: `${foundReport.description || ''} ${lostReport.description || ''}`,
    distinctiveFeatures: foundReport.distinctive_features || lostReport.distinctive_features,
    visionOutput: activeVision,
  });

  const questions: VerificationQuestion[] = [
    ...itemTemplates.map((t, idx) => ({
      id: `q${idx + 1}`,
      prompt: t.prompt,
      topic: t.topic,
    })),
    {
      id: `q${itemTemplates.length + 1}`,
      prompt: `Confirm the specific location and timeframe where you last had this ${foundReport.item_name}.`,
      topic: 'Loss Context',
    },
  ];

  const expectedCriteria: VerificationCriteria[] = questions.map((q, idx) => ({
    question_id: q.id,
    expected_evidence:
      idx === questions.length - 1
        ? `${foundReport.location_description} around ${foundReport.event_date}`
        : idx === 0
        ? finderPrivate || ownerPrivate || foundReport.distinctive_features || foundReport.description
        : `${foundReport.brand || ''} ${foundReport.distinctive_features || foundReport.colour || foundReport.description}`.trim() ||
          foundReport.item_name,
  }));

  return {
    questions,
    expectedCriteria,
    usedFallback: true,
    modelUsed: 'deterministic-item-specific-template',
    error: geminiError,
  };
}

export async function evaluateVerificationResponses(params: {
  questions: VerificationQuestion[];
  expectedCriteria: VerificationCriteria[];
  responses: Array<{ question_id: string; answer: string }>;
  lostReport: ItemReportRecord;
  foundReport: ItemReportRecord;
}): Promise<VerificationEvaluationOutput> {
  const { questions, expectedCriteria, responses, lostReport, foundReport } = params;
  const client = getGeminiClient();

  if (client) {
    try {
      const prompt = `You are the RE:FOUND Verification Agent performing semantic ownership evaluation.
IMPORTANT COMPARISON RULES:
- Compare by MEANING, context, and physical characteristics—NEVER require exact wording.
- Accept synonyms and paraphrases describing the same condition or detail (for example, "The keys are rusty and slightly bent." and "Some keys have rust marks and look damaged." describe the same physical state and ARE semantically similar -> "Verified").
- Do not reject a genuine match merely because answers are phrased differently.
- Only treat empty/trivial answers ("it is a bag", "idk") as insufficient; when evidence is insufficient or unclear, return "Needs Manual Review" and ask for clarification instead of rejecting.
- Only return "Rejected" if answers clearly and directly contradict core confidential evidence.
- NEVER quote confidential expected details back in reasoning.

Found Item Private Details: ${foundReport.private_details || 'None'}
Lost Item Private Details: ${lostReport.private_details || 'None'}
Questions & Expected Criteria: ${JSON.stringify(
        questions.map((q) => ({
          id: q.id,
          prompt: q.prompt,
          expected: expectedCriteria.find((c) => c.question_id === q.id)?.expected_evidence || '',
        }))
      )}
Claimant Responses: ${JSON.stringify(responses)}

Return ONLY valid JSON:
{
  "decision": "Verified" | "Needs Manual Review" | "Rejected",
  "confidence_score": number 0-100,
  "reasoning": "concise, security-safe evaluation summary (requesting clarification if Needs Manual Review) without exposing raw secret strings",
  "flagged_discrepancies": ["any suspicious or mismatched points"]
}`;

      const { data: parsed } = await generateGeminiJson<Omit<VerificationEvaluationOutput, 'used_fallback'>>({
        parts: [prompt],
        temperature: 0.1,
      });
      const decision =
        parsed.decision === 'Verified' || parsed.decision === 'Rejected'
          ? parsed.decision
          : 'Needs Manual Review';

      return {
        decision,
        confidence_score: Math.max(0, Math.min(100, Math.round(Number(parsed.confidence_score) || 50))),
        reasoning: parsed.reasoning || 'Evaluated semantically against private item records.',
        flagged_discrepancies: Array.isArray(parsed.flagged_discrepancies) ? parsed.flagged_discrepancies : [],
        used_fallback: false,
      };
    } catch {
      // Fall through to deterministic semantic check
    }
  }

  // Deterministic semantic fallback: stem & synonym overlap against expectedCriteria
  const answerText = responses.map((r) => r.answer).join(' ');
  const expectedText = expectedCriteria.map((c) => c.expected_evidence).join(' ');
  const overlap = computeConceptOverlap(expectedText, answerText);

  if (overlap.totalCount === 0) {
    return {
      decision: 'Needs Manual Review',
      confidence_score: 50,
      reasoning: '[Fallback] Please provide a bit more specific detail about private identifiers for verification.',
      flagged_discrepancies: ['Clarification requested: insufficient recorded criteria'],
      used_fallback: true,
    };
  }

  if ((overlap.ratio >= 0.34 && overlap.matchedCount >= 2 && answerText.trim().length >= 12) || overlap.matchedCount >= 3) {
    return {
      decision: 'Verified',
      confidence_score: Math.min(94, Math.round(62 + overlap.ratio * 35)),
      reasoning: '[Fallback] Claimant responses semantically align with recorded private item characteristics.',
      flagged_discrepancies: [],
      used_fallback: true,
    };
  }

  return {
    decision: 'Needs Manual Review',
    confidence_score: Math.max(25, Math.round(35 + overlap.ratio * 40)),
    reasoning:
      '[Fallback] Evidence is currently insufficient to confirm automatically—please clarify specific marks, contents, or details.',
    flagged_discrepancies: ['Additional clarifying details needed'],
    used_fallback: true,
  };
}

/**
 * Compares the Lost Owner's confidential answers against the Found Finder's physical answers
 * using flexible semantic AI comparison. Never reveals owner answers and requests clarification
 * instead of auto-rejecting when evidence is insufficient.
 */
export async function comparePrivateQuestionAnswers(params: {
  questions: PrivateOwnershipQuestion[];
  finderResponses: Array<{ question_id: string; answer: string }>;
  lostReport: ItemReportRecord;
  foundReport: ItemReportRecord;
}): Promise<PrivateAnswerComparisonResult> {
  const { questions, finderResponses, lostReport, foundReport } = params;
  const pairs = questions.map((q) => ({
    id: q.id,
    prompt: q.prompt,
    ownerAnswer: q.answer,
    finderAnswer: finderResponses.find((r) => r.question_id === q.id)?.answer || '',
  }));

  const client = getGeminiClient();
  if (client) {
    try {
      const prompt = `You are the RE:FOUND Semantic Ownership Verification Agent.
Compare the Lost Item Owner's private answers with the Found Item Finder's answers based on the physical item.

CRITICAL RULES:
1. Do NOT require exact wording. Use flexible semantic comparison based on context, physical characteristics, and meaning.
2. Accept paraphrases and synonyms describing the same item condition (for example: Owner "The keys are rusty and slightly bent." vs Finder "Some keys have rust marks and look damaged." MUST be evaluated as "Verified").
3. Never reject a genuine match simply because the two users phrased their observations differently.
4. If the finder's answers are too vague, incomplete, or missing details needed to confirm, return "Needs Clarification" with a helpful, specific clarification_prompt (WITHOUT leaking the owner's expected answers!).
5. Only treat genuine semantic alignment across key characteristics as "Verified".

Item: ${lostReport.item_name} (${lostReport.category}) vs ${foundReport.item_name} (${foundReport.category})
Question Pairs: ${JSON.stringify(pairs)}

Return ONLY valid JSON:
{
  "decision": "Verified" | "Needs Clarification",
  "similarity_score": number 0-100,
  "reasoning": "clear, non-leaking explanation of semantic similarity or why clarification is requested",
  "clarification_prompt": "null if Verified, or a concise non-leaking prompt asking the finder what extra physical detail to check"
}`;

      const { data: parsed } = await generateGeminiJson<Omit<PrivateAnswerComparisonResult, 'used_fallback'>>({
        parts: [prompt],
        temperature: 0.1,
      });

      const decision = parsed.decision === 'Verified' ? 'Verified' : 'Needs Clarification';
      return {
        decision,
        similarity_score: Math.max(0, Math.min(100, Math.round(Number(parsed.similarity_score) || 50))),
        reasoning:
          parsed.reasoning ||
          (decision === 'Verified'
            ? 'Owner and finder descriptions are semantically consistent.'
            : 'Please clarify a few more physical details from the found item.'),
        clarification_prompt: decision === 'Verified' ? null : parsed.clarification_prompt || 'Please check the physical item and describe any specific marks, contents, or details.',
        used_fallback: false,
      };
    } catch {
      // Fall through to deterministic semantic fallback
    }
  }

  const ownerCombined = pairs.map((p) => p.ownerAnswer).join(' ');
  const finderCombined = pairs.map((p) => p.finderAnswer).join(' ');
  const overlap = computeConceptOverlap(ownerCombined, finderCombined);

  if (
    overlap.totalCount > 0 &&
    ((overlap.ratio >= 0.34 && overlap.matchedCount >= 2 && finderCombined.trim().length >= 10) ||
      overlap.matchedCount >= 3)
  ) {
    return {
      decision: 'Verified',
      similarity_score: Math.min(95, Math.round(65 + overlap.ratio * 30)),
      reasoning:
        '[Semantic Fallback] The finder’s physical description aligns semantically in meaning and characteristics with the owner’s private proof.',
      clarification_prompt: null,
      used_fallback: true,
    };
  }

  return {
    decision: 'Needs Clarification',
    similarity_score: Math.max(20, Math.round(30 + overlap.ratio * 40)),
    reasoning:
      '[Semantic Fallback] Evidence is not yet sufficient to confirm automatically without risking a false decision.',
    clarification_prompt:
      'Please clarify with more specific physical details visible on the item (such as wear, rust, markings, colour shades, or attached accessories).',
    used_fallback: true,
  };
}
