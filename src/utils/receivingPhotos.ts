export const RECEIVING_PHOTOS_BUCKET = 'receiving-photos';
export const RECEIVING_PHOTOS_TABLE = 'ssa_receiving_photos';
export const RECEIVING_PHOTOS_STORE_KEY = 'ssa_receiving_photos';
export const MAX_RECEIVING_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_RECEIVING_PHOTO_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
] as const;

export interface ReceivingPhotoRecord {
  id: string;
  receivingId: string;
  rcvNumber: string;
  photoUrl: string;
  storagePath?: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploadedAt: string;
  uploadedBy: string;
  uploadedByRole?: string;
}

export interface PendingReceivingPhoto {
  previewDataUrl: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  capturedAt: string;
  blob?: Blob;
}

export interface GrnSubmitGateInput {
  receivingMode: 'Warehouse' | 'Direct Shipment';
  stackedItemsCount: number;
  hasPhoto: boolean;
  isSubmitting: boolean;
}

export function isWarehouseReceivingPhotoRequired(
  mode: 'Warehouse' | 'Direct Shipment'
): boolean {
  return mode === 'Warehouse';
}

export function canSubmitGrnReceiving(input: GrnSubmitGateInput): boolean {
  if (input.isSubmitting) return false;
  if (input.stackedItemsCount <= 0) return false;
  if (isWarehouseReceivingPhotoRequired(input.receivingMode) && !input.hasPhoto) {
    return false;
  }
  return true;
}

export function getGrnSubmitDisabledReason(input: GrnSubmitGateInput): string | null {
  if (input.isSubmitting) return 'Saving receiving record...';
  if (isWarehouseReceivingPhotoRequired(input.receivingMode) && !input.hasPhoto) {
    return 'Attach goods / vehicle photo to enable saving';
  }
  if (input.stackedItemsCount <= 0) {
    return 'Add at least one PO or extra item to save receiving';
  }
  return null;
}

export function validateReceivingPhotoFile(file: {
  name?: string;
  type?: string;
  size?: number;
}): { valid: boolean; error?: string; normalizedMimeType: string } {
  const rawType = (file.type || '').trim().toLowerCase();
  const rawName = (file.name || '').trim().toLowerCase();

  // Explicitly reject SVG or non-image types to prevent embedded script payloads
  if (rawType === 'image/svg+xml' || rawName.endsWith('.svg')) {
    return {
      valid: false,
      error: 'SVG files are not allowed. Please capture or upload a JPG, PNG, or WebP photo.',
      normalizedMimeType: rawType,
    };
  }

  let normalizedMime = rawType;
  if (!normalizedMime) {
    if (rawName.endsWith('.jpg') || rawName.endsWith('.jpeg')) normalizedMime = 'image/jpeg';
    else if (rawName.endsWith('.png')) normalizedMime = 'image/png';
    else if (rawName.endsWith('.webp')) normalizedMime = 'image/webp';
    else if (rawName.endsWith('.heic')) normalizedMime = 'image/heic';
    else if (rawName.endsWith('.heif')) normalizedMime = 'image/heif';
  }

  if (
    !ALLOWED_RECEIVING_PHOTO_MIME_TYPES.includes(
      normalizedMime as (typeof ALLOWED_RECEIVING_PHOTO_MIME_TYPES)[number]
    )
  ) {
    return {
      valid: false,
      error: 'Unsupported file format. Please capture or upload a JPG, PNG, or WebP photo.',
      normalizedMimeType: normalizedMime,
    };
  }

  const size = Number(file.size ?? 0);
  if (!Number.isFinite(size) || size <= 0) {
    return {
      valid: false,
      error: 'Selected image file is empty. Please capture or upload a valid photo.',
      normalizedMimeType: normalizedMime,
    };
  }

  if (size > MAX_RECEIVING_PHOTO_BYTES) {
    return {
      valid: false,
      error: 'Photo exceeds the 10 MB limit. Please capture or upload a smaller image.',
      normalizedMimeType: normalizedMime,
    };
  }

  return {
    valid: true,
    normalizedMimeType: normalizedMime === 'image/jpg' ? 'image/jpeg' : normalizedMime,
  };
}

/**
 * Validates that a photo URL uses only safe image rendering schemes:
 * - http:// or https:// (e.g., Supabase Storage public/signed URLs)
 * - data:image/(jpeg|jpg|png|webp);base64,...
 * Strictly blocks javascript:, data:text/html, data:image/svg+xml, etc.
 */
export function isSafeReceivingPhotoUrl(url?: string | null): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;

  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function buildReceivingPhotoStoragePath(
  receivingId: string,
  fileName: string,
  timestampMs: number = Date.now()
): string {
  const safeId = (receivingId || 'grn')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64) || 'grn';

  const extMatch = (fileName || '').toLowerCase().match(/\.(jpg|jpeg|png|webp)$/);
  const ext = extMatch ? (extMatch[1] === 'jpeg' ? 'jpg' : extMatch[1]) : 'jpg';
  return `grn/${safeId}/${timestampMs}.${ext}`;
}

export function buildReceivingPhotoRecord(input: {
  id?: string;
  receivingId: string;
  rcvNumber: string;
  photoUrl: string;
  storagePath?: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploadedAt?: string;
  uploadedBy: string;
  uploadedByRole?: string;
}): ReceivingPhotoRecord {
  const nowIso = input.uploadedAt || new Date().toISOString();
  return {
    id: input.id || `grn-photo-${input.receivingId}-${Date.now()}`,
    receivingId: input.receivingId,
    rcvNumber: input.rcvNumber,
    photoUrl: input.photoUrl,
    storagePath: input.storagePath,
    fileName: input.fileName || 'receiving-photo.jpg',
    mimeType: input.mimeType || 'image/jpeg',
    fileSize: Math.max(0, Math.round(Number(input.fileSize) || 0)),
    uploadedAt: nowIso,
    uploadedBy: input.uploadedBy || 'Operator',
    uploadedByRole: input.uploadedByRole,
  };
}

export function formatPhotoFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read photo file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read selected photo.'));
    reader.readAsDataURL(file);
  });
}

function dataUrlToBlob(dataUrl: string, fallbackMime: string): Blob {
  const parts = dataUrl.split(',');
  const mimeMatch = parts[0]?.match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : fallbackMime;
  const binary = atob(parts[1] || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

/**
 * Validates and prepares a captured/uploaded image file for preview and Supabase Storage upload.
 * Downscales large camera photos on a canvas to max 1400px JPEG for fast upload and compact storage.
 */
export async function prepareReceivingPhotoFile(file: File): Promise<PendingReceivingPhoto> {
  const check = validateReceivingPhotoFile({
    name: file.name,
    type: file.type,
    size: file.size,
  });
  if (!check.valid) {
    throw new Error(check.error || 'Invalid photo file.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const capturedAt = new Date().toISOString();
  const baseName = (file.name || `receiving-${Date.now()}.jpg`).replace(/\.[^/.]+$/, '');

  // Attempt lightweight canvas downscale to JPEG for crisp thumbnails + fast uploads
  if (typeof window !== 'undefined' && typeof Image !== 'undefined') {
    try {
      const compressed = await new Promise<{ dataUrl: string; blob: Blob }>((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          try {
            const maxDim = 1400;
            let width = img.naturalWidth || img.width;
            let height = img.naturalHeight || img.height;
            if (!width || !height) {
              reject(new Error('Empty image dimensions'));
              return;
            }
            if (width > maxDim || height > maxDim) {
              const scale = maxDim / Math.max(width, height);
              width = Math.max(1, Math.round(width * scale));
              height = Math.max(1, Math.round(height * scale));
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              reject(new Error('Canvas context unavailable'));
              return;
            }
            ctx.drawImage(img, 0, 0, width, height);
            const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.82);
            const blob = dataUrlToBlob(jpegDataUrl, 'image/jpeg');
            resolve({ dataUrl: jpegDataUrl, blob });
          } catch (err) {
            reject(err);
          }
        };
        img.onerror = () => reject(new Error('Image decode failed'));
        img.src = rawDataUrl;
      });

      return {
        previewDataUrl: compressed.dataUrl,
        fileName: `${baseName}.jpg`,
        mimeType: 'image/jpeg',
        fileSize: compressed.blob.size,
        capturedAt,
        blob: compressed.blob,
      };
    } catch {
      // Fallback to original validated file when browser cannot decode/compress (e.g. non-canvas env)
    }
  }

  return {
    previewDataUrl: rawDataUrl,
    fileName: file.name || `${baseName}.jpg`,
    mimeType: check.normalizedMimeType,
    fileSize: file.size,
    capturedAt,
    blob: file,
  };
}
