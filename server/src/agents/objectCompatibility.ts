import { ItemReportRecord, VisionAgentOutput } from '../types/domain.js';

export type ObjectDomain =
  | 'animal'
  | 'clothing'
  | 'footwear'
  | 'wallet'
  | 'id_card'
  | 'keys'
  | 'bag'
  | 'electronics'
  | 'drinkware'
  | 'book'
  | 'eyewear'
  | 'jewellery'
  | 'umbrella'
  | 'other';

export interface ObjectIdentity {
  domain: ObjectDomain;
  subtype: string;
  label: string;
  source: 'vision' | 'text' | 'category';
}

export interface ObjectCompatibilityResult {
  compatible: boolean;
  uncertain: boolean;
  reason: string | null;
  clarificationReason: string | null;
  lostIdentity: ObjectIdentity;
  foundIdentity: ObjectIdentity;
}

const DOMAIN_RULES: Array<{ domain: ObjectDomain; subtype: string; label: string; pattern: RegExp }> = [
  {
    domain: 'animal',
    subtype: 'dog',
    label: 'Dog',
    pattern:
      /\b(dog|dogs|puppy|puppies|canine|pooch|mutt|retriever|labrador|poodle|beagle|husky|bulldog|terrier|shepherd|pug|dachshund|chihuahua|corgi|spaniel|hound|rottweiler|doberman|pomeranian|shih\s?tzu)\b/i,
  },
  {
    domain: 'animal',
    subtype: 'cat',
    label: 'Cat',
    pattern: /\b(cat|cats|kitten|kittens|feline|tabby|siamese|persian)\b/i,
  },
  {
    domain: 'animal',
    subtype: 'pet',
    label: 'Pet / Animal',
    pattern: /\b(pet|pets|animal|bird|parrot|rabbit|bunny|hamster|tortoise|turtle)\b/i,
  },
  {
    domain: 'footwear',
    subtype: 'shoes',
    label: 'Footwear / Shoes',
    pattern: /\b(shoe|shoes|sneaker|sneakers|boot|boots|sandal|sandals|slipper|slippers|loafers|heels|cleats|trainers|footwear)\b/i,
  },
  {
    domain: 'clothing',
    subtype: 'pants',
    label: 'Pants / Trousers',
    pattern: /\b(pant|pants|trouser|trousers|jean|jeans|slacks|chinos|shorts|leggings|sweatpants|skirt)\b/i,
  },
  {
    domain: 'clothing',
    subtype: 'upper_garment',
    label: 'Upper Garment',
    pattern: /\b(shirt|shirts|t-shirt|tshirt|tee|jacket|coat|hoodie|sweater|cardigan|blouse|blazer|vest|sweatshirt|pullover)\b/i,
  },
  {
    domain: 'clothing',
    subtype: 'headwear',
    label: 'Headwear',
    pattern: /\b(hat|hats|cap|beanie|helmet)\b/i,
  },
  {
    domain: 'clothing',
    subtype: 'garment',
    label: 'Clothing',
    pattern: /\b(dress|suit|uniform|scarf|gloves|sock|socks|garment|apparel|clothing)\b/i,
  },
  {
    domain: 'keys',
    subtype: 'keys',
    label: 'Keys / Keychain',
    pattern: /\b(key|keys|keychain|keyring|keyfob|key\s?ring|key\s?chain|fob|padlock)\b/i,
  },
  {
    domain: 'wallet',
    subtype: 'wallet',
    label: 'Wallet',
    pattern: /\b(wallet|wallets|cardholder|card\s?holder|billfold|coin\s?purse)\b/i,
  },
  {
    domain: 'id_card',
    subtype: 'id_card',
    label: 'Identification Card',
    pattern: /\b(passport|id\s?card|student\s?id|driver'?s?\s?license|license\s?card|identity\s?card|credit\s?card|debit\s?card|smartcard|access\s?badge|lanyard\s?id)\b/i,
  },
  {
    domain: 'bag',
    subtype: 'bag',
    label: 'Bag / Backpack',
    pattern: /\b(backpack|rucksack|bag|tote|satchel|duffel|luggage|suitcase|handbag|briefcase|messenger\s?bag|knapsack|daypack|sling\s?bag)\b/i,
  },
  {
    domain: 'electronics',
    subtype: 'phone',
    label: 'Phone',
    pattern: /\b(phone|smartphone|iphone|android|galaxy|pixel|mobile\s?phone)\b/i,
  },
  {
    domain: 'electronics',
    subtype: 'laptop',
    label: 'Laptop',
    pattern: /\b(laptop|macbook|chromebook|ultrabook|thinkpad)\b/i,
  },
  {
    domain: 'electronics',
    subtype: 'tablet',
    label: 'Tablet',
    pattern: /\b(tablet|ipad|kindle|e-reader|ereader)\b/i,
  },
  {
    domain: 'electronics',
    subtype: 'audio',
    label: 'Audio / Headphones',
    pattern: /\b(airpods|earbuds|earphones|headphones|headset)\b/i,
  },
  {
    domain: 'electronics',
    subtype: 'electronics',
    label: 'Electronics',
    pattern: /\b(charger|power\s?bank|camera|smartwatch|usb\s?drive|flash\s?drive|hard\s?drive|mouse|keyboard|calculator|electronics)\b/i,
  },
  {
    domain: 'drinkware',
    subtype: 'bottle',
    label: 'Water Bottle / Drinkware',
    pattern: /\b(bottle|water\s?bottle|hydro\s?flask|flask|thermos|tumbler|canteen|mug|sipper)\b/i,
  },
  {
    domain: 'book',
    subtype: 'book',
    label: 'Book / Notebook',
    pattern: /\b(book|books|textbook|novel|notebook|journal|diary|binder|planner|workbook|dictionary|manual)\b/i,
  },
  {
    domain: 'eyewear',
    subtype: 'glasses',
    label: 'Eyewear / Glasses',
    pattern: /\b(glasses|eyeglasses|sunglasses|spectacles|shades)\b/i,
  },
  {
    domain: 'jewellery',
    subtype: 'jewellery',
    label: 'Jewellery / Watch',
    pattern: /\b(ring|necklace|bracelet|earring|earrings|pendant|bangle|watch|wristwatch|brooch|chain|jewellery|jewelry)\b/i,
  },
  {
    domain: 'umbrella',
    subtype: 'umbrella',
    label: 'Umbrella',
    pattern: /\b(umbrella|parasol)\b/i,
  },
];

const UNCERTAIN_VISION_PATTERN =
  /\b(uncertain|unclear|blurry|occluded|ambiguous|unknown|cannot\s+determine|hard\s+to\s+tell|indistinct|low\s+confidence|not\s+clearly\s+visible|unidentifiable)\b/i;

export function domainFromCategory(category?: string | null): ObjectIdentity {
  switch (category) {
    case 'Keys':
      return { domain: 'keys', subtype: 'keys', label: 'Keys', source: 'category' };
    case 'Wallets':
      return { domain: 'wallet', subtype: 'wallet', label: 'Wallet', source: 'category' };
    case 'Bags':
      return { domain: 'bag', subtype: 'bag', label: 'Bag', source: 'category' };
    case 'Electronics':
      return { domain: 'electronics', subtype: 'electronics', label: 'Electronics', source: 'category' };
    case 'Clothing':
      return { domain: 'clothing', subtype: 'garment', label: 'Clothing', source: 'category' };
    case 'Books':
      return { domain: 'book', subtype: 'book', label: 'Book', source: 'category' };
    case 'Identification Cards':
      return { domain: 'id_card', subtype: 'id_card', label: 'Identification Card', source: 'category' };
    case 'Jewellery':
      return { domain: 'jewellery', subtype: 'jewellery', label: 'Jewellery', source: 'category' };
    default:
      return { domain: 'other', subtype: 'other', label: category || 'Other', source: 'category' };
  }
}

export function classifyObjectFromText(
  text: string,
  fallbackCategory?: string | null,
  source: 'vision' | 'text' = 'text'
): ObjectIdentity {
  const normalized = (text || '').trim();
  if (normalized) {
    for (const rule of DOMAIN_RULES) {
      if (rule.pattern.test(normalized)) {
        return {
          domain: rule.domain,
          subtype: rule.subtype,
          label: rule.label,
          source,
        };
      }
    }
  }
  return domainFromCategory(fallbackCategory);
}

export function isVisionUncertain(
  report: Pick<ItemReportRecord, 'images'>,
  vision: VisionAgentOutput | null | undefined
): { uncertain: boolean; reason: string | null } {
  const hasImages = (report.images?.length ?? 0) > 0;
  if (hasImages && (!vision || vision.used_fallback)) {
    return {
      uncertain: true,
      reason: 'Image recognition could not run live for uploaded photograph(s); request clarification before confirming a match.',
    };
  }
  if (vision) {
    const checkText = `${vision.detected_object} ${vision.confidence_note}`;
    if (UNCERTAIN_VISION_PATTERN.test(checkText)) {
      return {
        uncertain: true,
        reason: `Image recognition is uncertain (${vision.confidence_note || vision.detected_object}).`,
      };
    }
  }
  return { uncertain: false, reason: null };
}

export function resolveReportObjectIdentity(
  report: Pick<ItemReportRecord, 'item_name' | 'category' | 'description' | 'distinctive_features'>,
  vision?: VisionAgentOutput | null
): {
  identity: ObjectIdentity;
  visualTextConflict: string | null;
} {
  const textCombined = `${report.item_name} ${report.distinctive_features || ''} ${report.description || ''}`;
  const titleIdentity = classifyObjectFromText(report.item_name, report.category, 'text');
  const textIdentity =
    titleIdentity.domain !== 'other'
      ? titleIdentity
      : classifyObjectFromText(textCombined, report.category, 'text');

  if (vision && !vision.used_fallback && vision.detected_object) {
    const visionIdentity = classifyObjectFromText(
      vision.detected_object,
      vision.predicted_category,
      'vision'
    );

    // Check if the uploaded photo clearly shows a completely different domain than the text report
    if (
      visionIdentity.domain !== 'other' &&
      textIdentity.domain !== 'other' &&
      visionIdentity.domain !== textIdentity.domain
    ) {
      return {
        // Trust actual visual evidence over conflicting metadata so e.g. a dog photo won't match pants
        identity: visionIdentity,
        visualTextConflict: `Uploaded photo shows "${vision.detected_object}" (${visionIdentity.label}), which conflicts with reported "${report.item_name}" (${report.category}).`,
      };
    }

    if (visionIdentity.domain !== 'other') {
      return { identity: visionIdentity, visualTextConflict: null };
    }
  }

  return { identity: textIdentity, visualTextConflict: null };
}

function areSubtypesCompatible(subA: string, subB: string, domain: ObjectDomain): boolean {
  if (subA === subB) return true;
  if (domain === 'animal') {
    // Generic 'pet' can match a named pet, but 'dog' must never match 'cat'
    return subA === 'pet' || subB === 'pet';
  }
  if (domain === 'clothing') {
    // Generic 'garment' category fallback can match a garment, but 'pants' must never match 'upper_garment'/'headwear'
    return subA === 'garment' || subB === 'garment';
  }
  if (domain === 'electronics') {
    return subA === 'electronics' || subB === 'electronics';
  }
  return true;
}

export function checkCandidateObjectCompatibility(params: {
  lostReport: Pick<ItemReportRecord, 'item_name' | 'category' | 'description' | 'distinctive_features' | 'images'>;
  foundReport: Pick<ItemReportRecord, 'item_name' | 'category' | 'description' | 'distinctive_features' | 'images'>;
  lostVision?: VisionAgentOutput | null;
  foundVision?: VisionAgentOutput | null;
}): ObjectCompatibilityResult {
  const { lostReport, foundReport, lostVision, foundVision } = params;
  const lostResolved = resolveReportObjectIdentity(lostReport, lostVision);
  const foundResolved = resolveReportObjectIdentity(foundReport, foundVision);
  const lostIdentity = lostResolved.identity;
  const foundIdentity = foundResolved.identity;

  const lostUncertain = isVisionUncertain(lostReport, lostVision);
  const foundUncertain = isVisionUncertain(foundReport, foundVision);
  const clarificationParts: string[] = [];
  if (lostResolved.visualTextConflict) clarificationParts.push(lostResolved.visualTextConflict);
  if (foundResolved.visualTextConflict) clarificationParts.push(foundResolved.visualTextConflict);
  if (lostUncertain.reason) clarificationParts.push(lostUncertain.reason);
  if (foundUncertain.reason) clarificationParts.push(foundUncertain.reason);

  const uncertain = clarificationParts.length > 0;
  const clarificationReason = clarificationParts.length > 0 ? clarificationParts.join(' ') : null;

  // 1. Both domains specifically resolved and disagree -> strict rejection
  if (lostIdentity.domain !== 'other' && foundIdentity.domain !== 'other') {
    if (lostIdentity.domain !== foundIdentity.domain) {
      return {
        compatible: false,
        uncertain,
        reason: `Incompatible object types: "${lostIdentity.label}" cannot match "${foundIdentity.label}".`,
        clarificationReason,
        lostIdentity,
        foundIdentity,
      };
    }

    if (!areSubtypesCompatible(lostIdentity.subtype, foundIdentity.subtype, lostIdentity.domain)) {
      return {
        compatible: false,
        uncertain,
        reason: `Incompatible ${lostIdentity.domain} types: "${lostIdentity.label}" cannot match "${foundIdentity.label}".`,
        clarificationReason,
        lostIdentity,
        foundIdentity,
      };
    }
  }

  // 2. One side specifically resolved (e.g. Dog or Wallet) while other has an explicit mismatched category (e.g. Clothing or Keys)
  const genericCategories = new Set(['Other', 'Accessories']);
  if (
    lostIdentity.domain !== foundIdentity.domain &&
    !genericCategories.has(lostReport.category) &&
    !genericCategories.has(foundReport.category)
  ) {
    const allowedCategoryPair =
      (lostReport.category === 'Wallets' && foundReport.category === 'Identification Cards') ||
      (lostReport.category === 'Identification Cards' && foundReport.category === 'Wallets');
    if (!allowedCategoryPair) {
      return {
        compatible: false,
        uncertain,
        reason: `Incompatible categories/objects: "${lostIdentity.label}" (${lostReport.category}) vs "${foundIdentity.label}" (${foundReport.category}).`,
        clarificationReason,
        lostIdentity,
        foundIdentity,
      };
    }
  }

  return {
    compatible: true,
    uncertain,
    reason: null,
    clarificationReason,
    lostIdentity,
    foundIdentity,
  };
}
