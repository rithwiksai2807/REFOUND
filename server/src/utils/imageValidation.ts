export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMAGES_PER_REPORT = 5;

export const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

/**
 * Validates file buffer using magic-byte signatures so spoofed MIME types are rejected.
 */
export function detectImageSignature(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // GIF: GIF87a or GIF89a
  const gifHeader = buffer.subarray(0, 6).toString('ascii');
  if (gifHeader === 'GIF87a' || gifHeader === 'GIF89a') {
    return 'image/gif';
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

export function validateUploadedImage(params: {
  buffer: Buffer;
  declaredMime: string;
  originalName: string;
}): { valid: true; detectedMime: string } | { valid: false; reason: string } {
  if (!ALLOWED_IMAGE_MIMES.has(params.declaredMime)) {
    return {
      valid: false,
      reason: `Unsupported file type "${params.declaredMime}" for ${params.originalName}. Allowed: JPEG, PNG, WebP, GIF.`,
    };
  }
  if (params.buffer.length === 0) {
    return { valid: false, reason: `File ${params.originalName} is empty.` };
  }
  if (params.buffer.length > MAX_IMAGE_BYTES) {
    return { valid: false, reason: `File ${params.originalName} exceeds the 5 MB size limit.` };
  }
  const detectedMime = detectImageSignature(params.buffer);
  if (!detectedMime) {
    return {
      valid: false,
      reason: `File ${params.originalName} failed binary image signature validation.`,
    };
  }
  return { valid: true, detectedMime };
}
