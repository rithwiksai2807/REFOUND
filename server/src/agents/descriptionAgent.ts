import { generateGeminiJson, getGeminiClient } from '../lib/gemini.js';
import { DescriptionAgentOutput, ItemReportRecord } from '../types/domain.js';

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'near', 'from', 'that', 'this', 'have', 'been',
  'was', 'were', 'lost', 'found', 'item', 'left', 'around', 'about', 'into',
  'very', 'some', 'there', 'their', 'inside', 'outside', 'looks', 'like',
]);

export async function runDescriptionAgent(
  report: Pick<
    ItemReportRecord,
    'item_name' | 'category' | 'description' | 'brand' | 'colour' | 'distinctive_features'
  >
): Promise<{ output: DescriptionAgentOutput; status: 'completed' | 'fallback'; modelUsed: string; error?: string }> {
  const client = getGeminiClient();

  if (!client) {
    return {
      output: deterministicDescriptionExtraction(report),
      status: 'fallback',
      modelUsed: 'deterministic-nlp-fallback',
      error: 'GEMINI_API_KEY missing or placeholder.',
    };
  }

  try {
    const prompt = `You are the RE:FOUND Description Agent. Extract structured semantic attributes from this lost/found item report.
Item Name: ${report.item_name}
Category: ${report.category}
Reported Brand: ${report.brand || 'Not specified'}
Reported Colour: ${report.colour || 'Not specified'}
Distinctive Features: ${report.distinctive_features || 'Not specified'}
Full Description: ${report.description}

Check for internal contradictions (e.g. reported colour says "red" while description says "navy blue", or category mismatch).
Return ONLY valid JSON:
{
  "normalized_keywords": ["lowercase", "semantic", "keywords"],
  "extracted_brand": "brand string or null",
  "extracted_colors": ["lowercase colors mentioned"],
  "extracted_features": ["concise distinctive traits"],
  "semantic_summary": "1-2 sentence canonical description of the physical object",
  "potential_contradictions": ["any contradiction detected, or empty array"]
}`;

    const { data: parsed, modelUsed } = await generateGeminiJson<Omit<DescriptionAgentOutput, 'used_fallback'>>({
      parts: [prompt],
      temperature: 0.1,
    });
    return {
      output: {
        normalized_keywords: Array.isArray(parsed.normalized_keywords)
          ? parsed.normalized_keywords.map((k) => String(k).toLowerCase())
          : [],
        extracted_brand: parsed.extracted_brand || report.brand || null,
        extracted_colors: Array.isArray(parsed.extracted_colors)
          ? parsed.extracted_colors.map((c) => String(c).toLowerCase())
          : [],
        extracted_features: Array.isArray(parsed.extracted_features) ? parsed.extracted_features : [],
        semantic_summary: parsed.semantic_summary || report.description,
        potential_contradictions: Array.isArray(parsed.potential_contradictions)
          ? parsed.potential_contradictions
          : [],
        used_fallback: false,
      },
      status: 'completed',
      modelUsed,
    };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return {
      output: deterministicDescriptionExtraction(report),
      status: 'fallback',
      modelUsed: 'deterministic-nlp-fallback',
      error: errorMsg,
    };
  }
}

function deterministicDescriptionExtraction(
  report: Pick<
    ItemReportRecord,
    'item_name' | 'category' | 'description' | 'brand' | 'colour' | 'distinctive_features'
  >
): DescriptionAgentOutput {
  const combined = [
    report.item_name,
    report.category,
    report.brand || '',
    report.colour || '',
    report.distinctive_features || '',
    report.description,
  ]
    .join(' ')
    .toLowerCase();

  const tokens = combined
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t));

  const colors = (report.colour || '')
    .split(/[,/]+/)
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);

  const features = (report.distinctive_features || '')
    .split(/[,;.]+/)
    .map((f) => f.trim())
    .filter(Boolean);

  return {
    normalized_keywords: Array.from(new Set(tokens)).slice(0, 25),
    extracted_brand: report.brand || null,
    extracted_colors: colors,
    extracted_features: features,
    semantic_summary: `${report.colour ? report.colour + ' ' : ''}${report.brand ? report.brand + ' ' : ''}${report.item_name}: ${report.description.slice(0, 180)}`,
    potential_contradictions: [],
    used_fallback: true,
  };
}
