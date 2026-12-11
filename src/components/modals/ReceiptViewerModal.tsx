import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Image as ImageIcon, Loader2, X } from 'lucide-react';
import { extractPhotoId, isHttpUrl } from '../../lib/photos';
import { getPhotoObjectUrl } from '../../lib/services';

interface ReceiptViewerModalProps {
  receiptUrl: string | null;
  onClose: () => void;
}

export const ReceiptViewerModal: React.FC<ReceiptViewerModalProps> = ({ receiptUrl, onClose }) => {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!receiptUrl) {
      setResolvedUrl(null);
      setIsLoading(false);
      setLoadError(null);
      return;
    }

    let cancelled = false;
    let createdObjectUrl: string | null = null;
    setLoadError(null);

    const photoId = extractPhotoId(receiptUrl);
    if (photoId) {
      setIsLoading(true);
      setResolvedUrl(null);
      getPhotoObjectUrl(photoId)
        .then((objectUrl) => {
          if (cancelled) {
            URL.revokeObjectURL(objectUrl);
            return;
          }
          createdObjectUrl = objectUrl;
          setResolvedUrl(objectUrl);
        })
        .catch((err) => {
          if (!cancelled) {
            console.error(
              'Error loading receipt photo:',
              err instanceof Error ? err.message : String(err)
            );
            setLoadError('No se pudo cargar la imagen del comprobante.');
          }
        })
        .finally(() => {
          if (!cancelled) setIsLoading(false);
        });
    } else if (isHttpUrl(receiptUrl)) {
      setIsLoading(false);
      setResolvedUrl(receiptUrl);
    } else {
      setIsLoading(false);
      setResolvedUrl(null);
      setLoadError('Formato de comprobante no compatible.');
    }

    return () => {
      cancelled = true;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [receiptUrl]);

  return (
    <AnimatePresence>
      {receiptUrl && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-900/90 backdrop-blur-md"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            className="relative bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col"
          >
            <div className="p-4 border-b border-white/5 flex items-center justify-between bg-slate-900">
              <h3 className="font-bold text-white flex items-center gap-2 italic uppercase tracking-tighter">
                <ImageIcon size={18} className="text-emerald-400" />
                Comprobante de Pago
              </h3>
              <button
                type="button"
                onClick={onClose}
                className="p-2 hover:bg-white/5 rounded-xl transition-colors text-slate-400"
                aria-label="Cerrar comprobante"
              >
                <X size={20} />
              </button>
            </div>
            <div className="p-2 bg-slate-950 flex-1 overflow-auto flex items-center justify-center min-h-[400px]">
              {isLoading ? (
                <div className="flex flex-col items-center gap-2 text-slate-400 py-12">
                  <Loader2 size={24} className="animate-spin text-emerald-400" />
                  <span className="text-xs font-bold">Cargando comprobante...</span>
                </div>
              ) : loadError ? (
                <p className="text-xs font-bold text-rose-400 text-center p-6">{loadError}</p>
              ) : resolvedUrl ? (
                <img
                  src={resolvedUrl}
                  alt="Ticket"
                  className="max-w-full h-auto rounded-lg shadow-2xl border border-white/5"
                  referrerPolicy="no-referrer"
                />
              ) : null}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
