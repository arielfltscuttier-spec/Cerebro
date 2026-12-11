import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import type { BarcodeFormat, WalletDocument } from '../../types';
import {
  BARCODE_FORMAT_LABELS,
  is2DBarcodeFormat,
  mapBarcodeFormatToBwipBcid,
} from '../../lib/wallet';

interface BarcodeFullscreenModalProps {
  documentItem: WalletDocument | null;
  onClose: () => void;
}

export const BarcodeFullscreenModal: React.FC<BarcodeFullscreenModalProps> = ({
  documentItem,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  const barcodeValue = documentItem?.barcodeValue?.trim() || '';
  const barcodeFormat: BarcodeFormat = documentItem?.barcodeFormat || 'code_128';

  // Request screen WakeLock + Fullscreen while open, and clean up on close
  useEffect(() => {
    if (!documentItem) return;

    let active = true;
    let wakeLockSentinel: WakeLockSentinel | null = null;
    let enteredFullscreen = false;

    const requestWakeLock = async () => {
      try {
        if ('wakeLock' in navigator && typeof navigator.wakeLock?.request === 'function') {
          const sentinel = await navigator.wakeLock.request('screen');
          if (!active) {
            await sentinel.release().catch(() => {});
            return;
          }
          wakeLockSentinel = sentinel;
        }
      } catch {
        // WakeLock may be unsupported or blocked by policy
      }
    };

    const requestFs = async () => {
      try {
        if (
          typeof document !== 'undefined' &&
          !document.fullscreenElement &&
          typeof document.documentElement.requestFullscreen === 'function'
        ) {
          await document.documentElement.requestFullscreen();
          enteredFullscreen = true;
        }
      } catch {
        // Fullscreen requires user gesture or may be blocked in iframe/iOS Safari
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && active) {
        requestWakeLock().catch(() => {});
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    requestWakeLock();
    requestFs();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('keydown', handleKeyDown);

      if (wakeLockSentinel) {
        wakeLockSentinel.release().catch(() => {});
        wakeLockSentinel = null;
      }

      if (enteredFullscreen && document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, [documentItem, onClose]);

  // Render barcode onto high-contrast canvas with bwip-js
  useEffect(() => {
    if (!documentItem || !barcodeValue) return;
    let cancelled = false;
    setRenderError(null);

    (async () => {
      try {
        const bwipModule = await import('bwip-js/browser');
        const bwipjs = bwipModule.default ?? bwipModule;
        if (cancelled || !canvasRef.current) return;

        const bcid = mapBarcodeFormatToBwipBcid(barcodeFormat);
        const is2d = is2DBarcodeFormat(barcodeFormat);

        const options: Record<string, unknown> = {
          bcid,
          text: barcodeValue,
          scale: is2d ? 8 : 5,
          includetext: false,
          backgroundcolor: 'ffffff',
          barcolor: '000000',
          paddingwidth: 12,
          paddingheight: 12,
        };

        if (!is2d) {
          options.height = 28;
        }

        bwipjs.toCanvas(canvasRef.current, options as never);
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : String(err);
          setRenderError(
            `No se pudo generar el código en formato ${BARCODE_FORMAT_LABELS[barcodeFormat]}: ${msg}`
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [documentItem, barcodeValue, barcodeFormat]);

  if (!documentItem) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Código de barras de ${documentItem.title}`}
      className="fixed inset-0 z-[100] bg-white text-slate-950 flex flex-col justify-between p-5 sm:p-8 select-none"
    >
      {/* Top Bar */}
      <div className="flex items-start justify-between gap-4">
        <div className="w-11 shrink-0" aria-hidden="true" />
        <div className="text-center min-w-0 flex-1">
          <h2 className="text-xl sm:text-2xl font-black text-slate-950 tracking-tight truncate">
            {documentItem.title}
          </h2>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-500 mt-1 truncate">
            {documentItem.holderName}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar vista de código"
          className="w-11 h-11 rounded-full bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-900 flex items-center justify-center transition-all shrink-0 border border-slate-200"
        >
          <X size={24} />
        </button>
      </div>

      {/* Centered Barcode */}
      <div className="flex-1 flex flex-col items-center justify-center w-full max-w-2xl mx-auto px-2 py-6">
        {!barcodeValue ? (
          <div className="text-center space-y-2 text-slate-600">
            <AlertCircle size={32} className="mx-auto text-slate-400" />
            <p className="text-sm font-bold">Este documento no tiene un código guardado.</p>
          </div>
        ) : renderError ? (
          <div className="text-center space-y-2 max-w-md bg-rose-50 border border-rose-200 rounded-2xl p-5 text-rose-700">
            <AlertCircle size={28} className="mx-auto text-rose-500" />
            <p className="text-xs font-bold leading-relaxed">{renderError}</p>
          </div>
        ) : (
          <div className="w-full flex items-center justify-center bg-white rounded-2xl p-2 sm:p-4">
            <canvas
              ref={canvasRef}
              className="max-w-full max-h-[55vh] w-auto h-auto object-contain"
              aria-label={`Código ${BARCODE_FORMAT_LABELS[barcodeFormat]} ${barcodeValue}`}
            />
          </div>
        )}
      </div>

      {/* Bottom Code Number */}
      <div className="text-center pb-2 sm:pb-4 space-y-1.5">
        {barcodeValue && (
          <p className="text-2xl sm:text-3xl font-mono font-black text-slate-950 tracking-[0.12em] break-all">
            {barcodeValue}
          </p>
        )}
        <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-slate-400">
          {BARCODE_FORMAT_LABELS[barcodeFormat]}
        </p>
      </div>
    </div>
  );
};
