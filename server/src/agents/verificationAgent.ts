import { generateGeminiJson, getGeminiClient } from '../lib/gemini.js';
import {
  ItemReportRecord,
  VerificationCriteria,
  VerificationEvaluationOutput,
  VerificationQuestion,
} from '../types/domain.js';

export async function generateVerificationQuestions(params: {
  lostReport: ItemReportRecord;
  foundReport: ItemReportRecord;
}): Promise<{
  questions: VerificationQuestion[];
  expectedCriteria: VerificationCriteria[];
  usedFallback: boolean;
  modelUsed: string;
  error?: string;
}> {
  const { lostReport, foundReport } = params;

  // Prefer found item's private_details (things the finder observed that aren't public) AND lost item's private_details
  const finderPrivate = foundReport.private_details?.trim() || '';
  const ownerPrivate = lostReport.private_details?.trim() || '';
  const publicContext = `${foundReport.item_name} (${foundReport.category})`;

  const client = getGeminiClient();
  let geminiError: string | undefined;

  if (client && (finderPrivate || ownerPrivate || foundReport.distinctive_features)) {
    try {
      const prompt = `You are the RE:FOUND Verification Agent. Generate 3 ownership verification questions for a claimant trying to prove ownership of a found item.
CRITICAL SECURITY RULES:
1. NEVER reveal or hint at the expected answers inside the question prompt!
2. Focus on non-public details (contents inside a bag/wallet, lockscreen wallpaper, engraved initials, exact sticker placement, serial digits, unique marks).
3. Keep questions concise, fair, and answerable by the true owner.

Item Category: ${foundReport.category}
Public Item Summary: ${publicContext}
Found Item Private Details (hidden from claimant): ${finderPrivate || 'None provided'}
Lost Item Private Details (owner previously submitted): ${ownerPrivate || 'None provided'}
Found Item Distinctive Features: ${foundReport.distinctive_features || 'None provided'}

Return ONLY valid JSON:
{
  "items": [
    {
      "id": "q1",
      "prompt": "Direct verification question without leaking any answer",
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

  // Deterministic fallback questions tailored by category without leaking private details
  const questions: VerificationQuestion[] = [
    {
      id: 'q1',
      prompt: `Describe any confidential or internal details of this ${foundReport.category.toLowerCase()} (such as contents inside, lockscreen/password hint, engraved initials, or non-visible markings).`,
      topic: 'Private Identifying Details',
    },
    {
      id: 'q2',
      prompt: 'Describe the exact brand, model, or any subtle wear, scratches, or accessories attached to the item.',
      topic: 'Physical Condition & Accessories',
    },
    {
      id: 'q3',
      prompt: `Confirm the specific area and timeframe where you believe you last had the ${foundReport.item_name}.`,
      topic: 'Loss Context',
    },
  ];

  const expectedCriteria: VerificationCriteria[] = [
    {
      question_id: 'q1',
      expected_evidence: finderPrivate || ownerPrivate || foundReport.distinctive_features || foundReport.description,
    },
    {
      question_id: 'q2',
      expected_evidence: `${foundReport.brand || ''} ${foundReport.distinctive_features || foundReport.colour || ''}`.trim() || foundReport.item_name,
    },
    {
      question_id: 'q3',
      expected_evidence: `${foundReport.location_description} around ${foundReport.event_date}`,
    },
  ];

  return {
    questions,
    expectedCriteria,
    usedFallback: true,
    modelUsed: 'deterministic-question-template',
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
      const prompt = `You are the RE:FOUND Verification Agent evaluating an ownership claim.
Be conservative and security-conscious:
- Never treat vague or generic answers ("it's black", "has stuff inside") as Verified.
- If private details match specifically and consistently, return "Verified".
- If answers are partially right, ambiguous, or missing private confirmation, return "Needs Manual Review".
- If answers clearly contradict private details or appear suspicious/fabricated, return "Rejected".
- NEVER quote confidential expected details back in a way that leaks secrets unnecessarily if rejected.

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
  "reasoning": "concise, security-safe evaluation summary without exposing raw secret strings",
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
        reasoning: parsed.reasoning || 'Evaluated against private item records.',
        flagged_discrepancies: Array.isArray(parsed.flagged_discrepancies) ? parsed.flagged_discrepancies : [],
        used_fallback: false,
      };
    } catch {
      // Fall through to deterministic check
    }
  }

  // Deterministic fallback evaluation: token overlap against expectedCriteria
  const answerText = responses.map((r) => r.answer.toLowerCase()).join(' ');
  const criteriaTokens = expectedCriteria
    .map((c) => c.expected_evidence.toLowerCase())
    .join(' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4);

  const uniqueCriteria = Array.from(new Set(criteriaTokens));
  if (uniqueCriteria.length === 0) {
    return {
      decision: 'Needs Manual Review',
      confidence_score: 50,
      reasoning: '[Fallback] Insufficient private criteria for automated verification; escalated for manual review.',
      flagged_discrepancies: ['Requires administrator or finder manual confirmation'],
      used_fallback: true,
    };
  }

  const hits = uniqueCriteria.filter((tok) => answerText.includes(tok));
  const ratio = hits.length / uniqueCriteria.length;

  if (ratio >= 0.35 && hits.length >= 3 && answerText.trim().length >= 15) {
    return {
      decision: 'Verified',
      confidence_score: Math.min(92, Math.round(60 + ratio * 40)),
      reasoning: '[Fallback] Claimant responses align with recorded private item identifiers.',
      flagged_discrepancies: [],
      used_fallback: true,
    };
  }

  if (ratio >= 0.18) {
    return {
      decision: 'Needs Manual Review',
      confidence_score: Math.round(45 + ratio * 35),
      reasoning: '[Fallback] Partial alignment with recorded details; flagged for administrator or finder review.',
      flagged_discrepancies: ['Partial match on specific private identifiers'],
      used_fallback: true,
    };
  }

  return {
    decision: 'Needs Manual Review',
    confidence_score: 25,
    reasoning: '[Fallback] Claimant answers did not sufficiently match recorded private identifiers; escalated for manual review.',
    flagged_discrepancies: ['Low overlap with confidential identifying details'],
    used_fallback: true,
  };
}
