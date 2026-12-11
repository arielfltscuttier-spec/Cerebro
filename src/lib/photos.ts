export const PHOTO_REF_PREFIX = 'photo:';
export const MAX_PHOTO_BASE64_LENGTH = 700_000;

const PHOTO_ID_PATTERN = /^[A-Za-z0-9]{1,128}$/;

export function toPhotoRef(photoId: string): string {
  return `${PHOTO_REF_PREFIX}${photoId}`;
}

export function extractPhotoId(value?: string | null): string | null {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed.startsWith(PHOTO_REF_PREFIX)) return null;
  const id = trimmed.slice(PHOTO_REF_PREFIX.length).trim();
  return PHOTO_ID_PATTERN.test(id) ? id : null;
}

export function isHttpUrl(value?: string | null): boolean {
  if (!value || typeof value !== 'string') return false;
  return /^https?:\/\//i.test(value.trim());
}

export function base64ToBlob(base64: string, mimeType = 'image/jpeg'): Blob {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo cargar la imagen seleccionada.'));
    img.src = src;
  });
}

function renderResizedBase64(
  img: HTMLImageElement,
  origW: number,
  origH: number,
  maxDimension: number,
  qualities: number[]
): string | null {
  const scale = Math.min(1, maxDimension / Math.max(origW, origH));
  const targetW = Math.max(1, Math.round(origW * scale));
  const targetH = Math.max(1, Math.round(origH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo para procesar la imagen.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  for (const quality of qualities) {
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) continue;
    const base64 = dataUrl.slice(commaIdx + 1);
    if (base64.length > 0 && base64.length <= MAX_PHOTO_BASE64_LENGTH) {
      return base64;
    }
  }

  return null;
}

/**
 * Compresses an image file to JPEG base64 (without data: prefix) fitting within Firestore limits.
 * Starts at max 1280px & quality 0.7; retries with qualities 0.6, 0.5, 0.4,
 * then reduces max dimension to 1024px and 800px until <= 700,000 base64 characters.
 */
export async function compressPhotoToBase64(file: File | Blob): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const origW = img.naturalWidth || img.width;
    const origH = img.naturalHeight || img.height;
    if (!origW || !origH) {
      throw new Error('No se pudieron leer las dimensiones de la imagen.');
    }

    const attempts: Array<{ maxDim: number; qualities: number[] }> = [
      { maxDim: 1280, qualities: [0.7, 0.6, 0.5, 0.4] },
      { maxDim: 1024, qualities: [0.6, 0.5, 0.4] },
      { maxDim: 800, qualities: [0.6, 0.5, 0.4] },
    ];

    for (const attempt of attempts) {
      const result = renderResizedBase64(img, origW, origH, attempt.maxDim, attempt.qualities);
      if (result) {
        return result;
      }
    }

    throw new Error('La foto es demasiado grande');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
