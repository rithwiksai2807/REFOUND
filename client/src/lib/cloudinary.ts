export const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export const MAX_IMAGE_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMAGES_COUNT = 5;

function cleanEnv(val: string | undefined): string {
  return (val || '')
    .trim()
    .replace(/[,;]+$/, '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
}

export function getCloudinaryConfig(): { cloudName: string; uploadPreset: string; configured: boolean } {
  const cloudName = cleanEnv(import.meta.env.VITE_CLOUDINARY_CLOUD_NAME);
  const uploadPreset = cleanEnv(import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET);
  return {
    cloudName,
    uploadPreset,
    configured: Boolean(cloudName && uploadPreset),
  };
}

export function validateImageFile(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return `Unsupported file type for "${file.name}". Please choose JPEG, PNG, WebP, or GIF.`;
  }
  if (file.size <= 0) {
    return `"${file.name}" is an empty file.`;
  }
  if (file.size > MAX_IMAGE_FILE_BYTES) {
    return `"${file.name}" exceeds the 5 MB image size limit.`;
  }
  return null;
}

export interface CloudinaryUploadResult {
  secureUrl: string;
  publicId: string;
  bytes: number;
  format: string;
}

export async function uploadImageToCloudinary(file: File): Promise<CloudinaryUploadResult> {
  const validationError = validateImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const { cloudName, uploadPreset, configured } = getCloudinaryConfig();
  if (!configured) {
    throw new Error(
      'Cloudinary is not configured. Set VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET in root .env and restart npm run dev.'
    );
  }

  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', uploadPreset);
  formData.append('folder', 'refound-items');

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
    {
      method: 'POST',
      body: formData,
    }
  );

  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.secure_url) {
    const rawMsg = payload?.error?.message || `Cloudinary upload failed with status ${response.status}.`;
    if (String(rawMsg).toLowerCase().includes('unknown api key')) {
      throw new Error(
        `Cloudinary upload rejected ("Unknown API key"). Verify VITE_CLOUDINARY_CLOUD_NAME ("${cloudName}") matches your exact Cloudinary Cloud Name and preset "${uploadPreset}" has Signing Mode = Unsigned.`
      );
    }
    throw new Error(rawMsg);
  }

  return {
    secureUrl: String(payload.secure_url),
    publicId: String(payload.public_id || ''),
    bytes: Number(payload.bytes || file.size),
    format: String(payload.format || ''),
  };
}

export async function uploadImagesToCloudinary(files: File[]): Promise<string[]> {
  if (files.length > MAX_IMAGES_COUNT) {
    throw new Error(`You can upload at most ${MAX_IMAGES_COUNT} images per report.`);
  }
  const results = await Promise.all(files.map((file) => uploadImageToCloudinary(file)));
  return results.map((r) => r.secureUrl);
}
