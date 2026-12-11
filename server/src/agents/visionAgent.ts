import { fetchImageAsBase64, generateGeminiJson, getGeminiClient } from '../lib/gemini.js';
import { ItemReportRecord, VisionAgentOutput } from '../types/domain.js';

export async function runVisionAgent(
  report: Pick<ItemReportRecord, 'item_name' | 'category' | 'colour' | 'brand' | 'distinctive_features'>,
  imageUrls: string[]
): Promise<{ output: VisionAgentOutput; status: 'completed' | 'fallback'; modelUsed: string; error?: string }> {
  const client = getGeminiClient();

  if (!imageUrls || imageUrls.length === 0) {
    return {
      output: buildStructuredFallback(report, 'No image provided; derived visual profile from report metadata.'),
      status: 'fallback',
      modelUsed: 'deterministic-metadata-fallback',
    };
  }

  if (!client) {
    return {
      output: buildStructuredFallback(
        report,
        'GEMINI_API_KEY not configured on backend; fallback visual metadata profile generated.'
      ),
      status: 'fallback',
      modelUsed: 'deterministic-metadata-fallback',
      error: 'GEMINI_API_KEY missing or placeholder.',
    };
  }

  try {
    const inlineParts: Array<{ inlineData: { data: string; mimeType: string } }> = [];
    for (const url of imageUrls.slice(0, 3)) {
      const encoded = await fetchImageAsBase64(url);
      if (encoded) {
        inlineParts.push({ inlineData: encoded });
      }
    }

    if (inlineParts.length === 0) {
      return {
        output: buildStructuredFallback(report, 'Could not decode uploaded image bytes; used metadata fallback.'),
        status: 'fallback',
        modelUsed: 'deterministic-metadata-fallback',
        error: 'Unable to fetch or decode image bytes.',
      };
    }

    const prompt = `You are the RE:FOUND Vision Agent. Identify the ACTUAL primary subject or object visibly shown in the uploaded photograph(s) for lost-and-found matching.
Reported category hint (may be inaccurate or generic): "${report.category}". Item title hint: "${report.item_name}".
CRITICAL RULES:
1. Identify what is ACTUALLY in the image (e.g., if it is a dog/puppy/cat/pet, brown pants/jeans, shoes, keys, wallet, backpack, phone, etc.), EVEN IF it differs from the category hint. Never force an animal or unrelated item into the wrong object name.
2. Do NOT invent invisible details, serial numbers, rust, scratches, or markings not clearly visible in the photo.
3. If the photograph is blurry, dark, cropped, or ambiguous, state explicitly in "confidence_note" that recognition is "uncertain" and why.
Return ONLY valid JSON matching this exact schema:
{
  "detected_object": "concise actual object or animal type visible in photo (e.g., 'Golden Retriever dog', 'Navy blue denim pants', 'Set of metal keys')",
  "predicted_category": "one of Electronics, Bags, Wallets, Identification Cards, Books, Clothing, Accessories, Jewellery, Keys, Other",
  "primary_colors": ["visible color 1", "visible color 2"],
  "identified_brand": "visible brand/logo string if identifiable, otherwise null",
  "brand_guesses": ["visible brand/logo candidates"],
  "material_or_finish": ["e.g., matte nylon, brushed metal, fur/coat, denim, leather"],
  "distinctive_visible_features": ["collar, coat patches, stickers, patches, keychains, visible marks only if clearly seen"],
  "other_visual_features": ["shape, fur length, pant style, strap style, closures, size"],
  "condition_notes": "brief objective visual condition summary",
  "visual_tags": ["searchable visual keywords describing the actual subject"],
  "confidence_note": "clear assessment of image clarity; include 'uncertain' if recognition is ambiguous or unclear"
}`;

    const { data: parsed, modelUsed } = await generateGeminiJson<Omit<VisionAgentOutput, 'used_fallback'>>({
      parts: [prompt, ...inlineParts],
      temperature: 0.15,
    });
    const brandGuesses = Array.isArray(parsed.brand_guesses) ? parsed.brand_guesses : [];
    const identifiedBrand = parsed.identified_brand || brandGuesses[0] || null;

    return {
      output: {
        detected_object: parsed.detected_object || report.item_name,
        predicted_category: parsed.predicted_category || report.category,
        primary_colors: Array.isArray(parsed.primary_colors) ? parsed.primary_colors : [],
        identified_brand: identifiedBrand,
        brand_guesses: brandGuesses,
        material_or_finish: Array.isArray(parsed.material_or_finish) ? parsed.material_or_finish : [],
        distinctive_visible_features: Array.isArray(parsed.distinctive_visible_features)
          ? parsed.distinctive_visible_features
          : [],
        other_visual_features: Array.isArray(parsed.other_visual_features)
          ? parsed.other_visual_features
          : [],
        condition_notes: parsed.condition_notes || 'Analyzed from uploaded photograph.',
        visual_tags: Array.isArray(parsed.visual_tags) ? parsed.visual_tags : [],
        confidence_note: parsed.confidence_note || 'Live Gemini Vision extraction.',
        used_fallback: false,
      },
      status: 'completed',
      modelUsed,
    };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return {
      output: buildStructuredFallback(report, `Gemini Vision API error (${errorMsg}); fallback profile used.`),
      status: 'fallback',
      modelUsed: 'deterministic-metadata-fallback',
      error: errorMsg,
    };
  }
}

function buildStructuredFallback(
  report: Pick<ItemReportRecord, 'item_name' | 'category' | 'colour' | 'brand' | 'distinctive_features'>,
  note: string
): VisionAgentOutput {
  const colors = report.colour
    ? report.colour.split(/[,/]+/).map((s) => s.trim().toLowerCase()).filter(Boolean)
    : [];
  const features = report.distinctive_features
    ? report.distinctive_features.split(/[,;.]+/).map((s) => s.trim()).filter(Boolean)
    : [];
  const tags = [
    ...report.item_name.toLowerCase().split(/\s+/),
    report.category.toLowerCase(),
    ...colors,
    ...(report.brand ? [report.brand.toLowerCase()] : []),
  ].filter((t) => t.length > 2);

  return {
    detected_object: report.item_name,
    predicted_category: report.category,
    primary_colors: colors,
    identified_brand: report.brand || null,
    brand_guesses: report.brand ? [report.brand] : [],
    material_or_finish: [],
    distinctive_visible_features: features,
    other_visual_features: [],
    condition_notes: 'Fallback metadata extraction (no live AI vision analysis).',
    visual_tags: Array.from(new Set(tags)),
    confidence_note: note,
    used_fallback: true,
  };
}
