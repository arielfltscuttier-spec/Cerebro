import { getBlob, ref } from 'firebase/storage';
import { storage } from './firebase';
import type {
  BarcodeFormat,
  CustomWalletShortcut,
  DocumentType,
  WalletShortcutsConfig,
} from '../types';

export const DEFAULT_GOOGLE_WALLET_ANDROID_URL =
  'intent://#Intent;package=com.google.android.apps.walletnfcrel;S.browser_fallback_url=https%3A%2F%2Fwallet.google.com;end';
export const DEFAULT_GOOGLE_WALLET_WEB_URL = 'https://wallet.google.com';
export const DEFAULT_PORTAL_PARAGUAY_IOS_URL =
  'https://apps.apple.com/py/app/portalparaguay/id6451360455';
export const DEFAULT_PORTAL_PARAGUAY_ANDROID_URL =
  'https://play.google.com/store/search?q=Portal%20Paraguay&c=apps';

export type DevicePlatform = 'android' | 'ios' | 'other';

export function getDevicePlatform(userAgent?: string): DevicePlatform {
  const ua =
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent || '' : '');
  if (/android/i.test(ua)) return 'android';
  const isIosUa = /iphone|ipad|ipod/i.test(ua);
  const isIpadDesktopUa =
    typeof navigator !== 'undefined' &&
    /macintosh/i.test(ua) &&
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 1;
  if (isIosUa || isIpadDesktopUa) return 'ios';
  return 'other';
}

export function getDefaultGoogleWalletUrl(platform: DevicePlatform = getDevicePlatform()): string {
  return platform === 'android'
    ? DEFAULT_GOOGLE_WALLET_ANDROID_URL
    : DEFAULT_GOOGLE_WALLET_WEB_URL;
}

export function getDefaultPortalParaguayUrl(
  platform: DevicePlatform = getDevicePlatform()
): string {
  return platform === 'ios'
    ? DEFAULT_PORTAL_PARAGUAY_IOS_URL
    : DEFAULT_PORTAL_PARAGUAY_ANDROID_URL;
}

export function isSafeShortcutUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1000) return false;
  const lower = trimmed.toLowerCase();
  return (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('intent://')
  );
}

export function resolveWalletShortcuts(
  config?: WalletShortcutsConfig | null,
  platform: DevicePlatform = getDevicePlatform()
): {
  googleWalletUrl: string;
  portalParaguayUrl: string;
  customLinks: CustomWalletShortcut[];
} {
  const customGw = config?.googleWalletUrl?.trim() || '';
  const customPp = config?.portalParaguayUrl?.trim() || '';

  const googleWalletUrl = isSafeShortcutUrl(customGw)
    ? customGw
    : getDefaultGoogleWalletUrl(platform);
  const portalParaguayUrl = isSafeShortcutUrl(customPp)
    ? customPp
    : getDefaultPortalParaguayUrl(platform);

  const customLinks = Array.isArray(config?.customLinks)
    ? config.customLinks
        .filter(
          (item): item is CustomWalletShortcut =>
            Boolean(item && typeof item.name === 'string' && typeof item.url === 'string') &&
            item.name.trim().length > 0 &&
            isSafeShortcutUrl(item.url)
        )
        .map((item, idx) => ({
          id: item.id || `link-${idx}`,
          name: item.name.trim().slice(0, 80),
          url: item.url.trim(),
        }))
    : [];

  return { googleWalletUrl, portalParaguayUrl, customLinks };
}

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  cedula: 'Cédula',
  licencia: 'Licencia de conducir',
  habilitacion: 'Habilitación',
  carnet: 'Carnet',
  seguro: 'Seguro',
  otro: 'Otro',
};

export const DOCUMENT_TYPES: DocumentType[] = [
  'cedula',
  'licencia',
  'habilitacion',
  'carnet',
  'seguro',
  'otro',
];

export const SUPPORTED_BARCODE_FORMATS: BarcodeFormat[] = [
  'code_128',
  'code_39',
  'ean_13',
  'itf',
  'qr_code',
  'pdf417',
];

export const BARCODE_FORMAT_LABELS: Record<BarcodeFormat, string> = {
  code_128: 'Code 128',
  code_39: 'Code 39',
  ean_13: 'EAN-13',
  itf: 'ITF (Interleaved 2 of 5)',
  qr_code: 'QR Code',
  pdf417: 'PDF417',
};

export function mapBarcodeFormatToBwipBcid(format: BarcodeFormat): string {
  switch (format) {
    case 'code_128':
      return 'code128';
    case 'code_39':
      return 'code39';
    case 'ean_13':
      return 'ean13';
    case 'itf':
      return 'interleaved2of5';
    case 'qr_code':
      return 'qrcode';
    case 'pdf417':
      return 'pdf417';
    default:
      return 'code128';
  }
}

export function is2DBarcodeFormat(format: BarcodeFormat): boolean {
  return format === 'qr_code' || format === 'pdf417';
}

export function compressDocumentPhoto(
  file: File,
  maxDimension = 1600,
  quality = 0.85
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const origW = img.naturalWidth || img.width;
        const origH = img.naturalHeight || img.height;
        if (!origW || !origH) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('No se pudieron leer las dimensiones de la imagen.'));
          return;
        }

        const scale = Math.min(1, maxDimension / Math.max(origW, origH));
        const targetW = Math.max(1, Math.round(origW * scale));
        const targetH = Math.max(1, Math.round(origH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('No se pudo inicializar el lienzo para procesar la imagen.'));
          return;
        }

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        URL.revokeObjectURL(objectUrl);

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('No se pudo comprimir la foto en JPEG.'));
              return;
            }
            if (blob.size > 5 * 1024 * 1024) {
              reject(new Error('La imagen comprimida supera el límite de 5 MB.'));
              return;
            }
            resolve(blob);
          },
          'image/jpeg',
          quality
        );
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err instanceof Error ? err : new Error('Error procesando la imagen.'));
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('No se pudo cargar la imagen seleccionada.'));
    };

    img.src = objectUrl;
  });
}

interface NativeBarcodeDetectionResult {
  rawValue?: string;
  format?: string;
}

interface NativeBarcodeDetector {
  detect: (source: ImageBitmapSource) => Promise<NativeBarcodeDetectionResult[]>;
}

interface NativeBarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): NativeBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

function normalizeDetectedFormat(rawFormat: string | undefined): BarcodeFormat | null {
  if (!rawFormat) return null;
  const f = rawFormat.toLowerCase().replace(/[-\s]/g, '_');
  if (f === 'code_128' || f === 'code128') return 'code_128';
  if (f === 'code_39' || f === 'code39') return 'code_39';
  if (f === 'ean_13' || f === 'ean13') return 'ean_13';
  if (f === 'itf' || f === 'itf_14' || f === 'interleaved_2_of_5') return 'itf';
  if (f === 'qr_code' || f === 'qrcode') return 'qr_code';
  if (f === 'pdf417' || f === 'pdf_417') return 'pdf417';
  return null;
}

export interface DetectedBarcode {
  value: string;
  format: BarcodeFormat;
  engine: 'native' | 'zxing';
}

export async function detectBarcodeFromImage(
  file: File | Blob
): Promise<DetectedBarcode | null> {
  // 1. Try browser native BarcodeDetector if available
  const NativeDetector = (
    typeof window !== 'undefined'
      ? (window as unknown as { BarcodeDetector?: NativeBarcodeDetectorConstructor })
          .BarcodeDetector
      : undefined
  );

  if (NativeDetector) {
    try {
      let formats: string[] = [...SUPPORTED_BARCODE_FORMATS];
      if (typeof NativeDetector.getSupportedFormats === 'function') {
        const supported = await NativeDetector.getSupportedFormats();
        const intersection = SUPPORTED_BARCODE_FORMATS.filter((fmt) =>
          supported.includes(fmt)
        );
        if (intersection.length > 0) {
          formats = intersection;
        }
      }

      const detector = new NativeDetector({ formats });
      let source: ImageBitmapSource;
      let bitmap: ImageBitmap | null = null;
      let tempUrl: string | null = null;

      try {
        if (typeof createImageBitmap === 'function') {
          bitmap = await createImageBitmap(file);
          source = bitmap;
        } else {
          tempUrl = URL.createObjectURL(file);
          const img = await loadHtmlImage(tempUrl);
          source = img;
        }

        const results = await detector.detect(source);
        for (const res of results) {
          const val = (res.rawValue || '').trim();
          const fmt = normalizeDetectedFormat(res.format);
          if (val && fmt) {
            return { value: val, format: fmt, engine: 'native' };
          }
        }
      } finally {
        bitmap?.close();
        if (tempUrl) URL.revokeObjectURL(tempUrl);
      }
    } catch {
      // Fall through to @zxing/browser
    }
  }

  // 2. Fallback to @zxing/browser
  const objectUrl = URL.createObjectURL(file);
  try {
    const [{ BrowserMultiFormatReader }, { BarcodeFormat: ZxingFormat, DecodeHintType }] =
      await Promise.all([import('@zxing/browser'), import('@zxing/library')]);

    const hints = new Map<unknown, unknown>();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [
      ZxingFormat.CODE_128,
      ZxingFormat.CODE_39,
      ZxingFormat.EAN_13,
      ZxingFormat.ITF,
      ZxingFormat.QR_CODE,
      ZxingFormat.PDF_417,
    ]);
    hints.set(DecodeHintType.TRY_HARDER, true);

    const reader = new BrowserMultiFormatReader(hints as never);
    const result = await reader.decodeFromImageUrl(objectUrl);
    const value = result.getText().trim();
    const rawFormat = result.getBarcodeFormat();

    const formatMap: Partial<Record<number, BarcodeFormat>> = {
      [ZxingFormat.CODE_128]: 'code_128',
      [ZxingFormat.CODE_39]: 'code_39',
      [ZxingFormat.EAN_13]: 'ean_13',
      [ZxingFormat.ITF]: 'itf',
      [ZxingFormat.QR_CODE]: 'qr_code',
      [ZxingFormat.PDF_417]: 'pdf417',
    };

    const mapped = formatMap[rawFormat] ?? 'code_128';
    if (value) {
      return { value, format: mapped, engine: 'zxing' };
    }
    return null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo cargar la imagen.'));
    img.src = src;
  });
}

export async function fetchPrivateDocumentObjectUrl(storagePath: string): Promise<string> {
  const blob = await getBlob(ref(storage, storagePath));
  return URL.createObjectURL(blob);
}
