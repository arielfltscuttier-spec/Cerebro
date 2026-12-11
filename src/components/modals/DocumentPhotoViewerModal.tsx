import React, { useEffect, useState } from 'react';
import { Calendar, Edit3, Loader2, QrCode, Star, X } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import type { WalletDocument } from '../../types';
import { DOCUMENT_TYPE_LABELS } from '../../lib/wallet';
import { extractPhotoId, isHttpUrl } from '../../lib/photos';
import { getPhotoObjectUrl } from '../../lib/services';
import { cn } from '../../lib/format';
import { Button } from '../ui/Button';

interface DocumentPhotoViewerModalProps {
  documentItem: WalletDocument | null;
  onClose: () => void;
  onEdit: (doc: WalletDocument) => void;
  onShowBarcode: (doc: WalletDocument) => void;
}

export const DocumentPhotoViewerModal: React.FC<DocumentPhotoViewerModalProps> = ({
  documentItem,
  onClose,
  onEdit,
  onShowBarcode,
}) => {
  const [activeSide, setActiveSide] = useState<'front' | 'back'>('front');
  const [frontUrl, setFrontUrl] = useState<string | null>(null);
  const [backUrl, setBackUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    setActiveSide('front');
  }, [documentItem?.id]);

  useEffect(() => {
    if (!documentItem) return;
    let cancelled = false;
    const createdUrls: string[] = [];

    setIsLoading(true);
    setLoadError(null);
    setFrontUrl(null);
    setBackUrl(null);

    const resolveDocPhoto = async (
      path?: string
    ): Promise<{ url: string; isObjectUrl: boolean } | null> => {
      if (!path) return null;
      const photoId = extractPhotoId(path);
      if (photoId) {
        const url = await getPhotoObjectUrl(photoId);
        return { url, isObjectUrl: true };
      }
      if (isHttpUrl(path)) {
        return { url: path, isObjectUrl: false };
      }
      throw new Error('Esta foto se guardó anteriormente y requiere volver a cargarla.');
    };

    (async () => {
      try {
        const frontPromise = resolveDocPhoto(documentItem.frontPath);
        const backPromise = documentItem.backPath
          ? resolveDocPhoto(documentItem.backPath)
          : Promise.resolve(null);

        const [loadedFront, loadedBack] = await Promise.all([frontPromise, backPromise]);
        if (loadedFront?.isObjectUrl) createdUrls.push(loadedFront.url);
        if (loadedBack?.isObjectUrl) createdUrls.push(loadedBack.url);

        if (cancelled) {
          for (const url of createdUrls) URL.revokeObjectURL(url);
          return;
        }

        setFrontUrl(loadedFront?.url ?? null);
        setBackUrl(loadedBack?.url ?? null);
      } catch (err) {
        if (!cancelled) {
          console.error(
            'Error loading document photos:',
            err instanceof Error ? err.message : String(err)
          );
          setLoadError(
            err instanceof Error && err.message
              ? err.message
              : 'No se pudo cargar la imagen del documento.'
          );
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      for (const url of createdUrls) {
        URL.revokeObjectURL(url);
      }
    };
  }, [documentItem]);

  if (!documentItem) return null;

  const activeUrl = activeSide === 'back' && backUrl ? backUrl : frontUrl;

  let expiryLabel = '';
  if (documentItem.expiryDate) {
    try {
      expiryLabel = format(parseISO(documentItem.expiryDate), 'dd/MM/yyyy');
    } catch {
      expiryLabel = documentItem.expiryDate;
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-white/10 rounded-3xl w-full max-w-2xl max-h-[92vh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">
                {DOCUMENT_TYPE_LABELS[documentItem.type]}
              </span>
              {documentItem.isFavorite && (
                <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-amber-400/15 text-amber-300 border border-amber-400/25">
                  <Star size={10} className="fill-amber-300" />
                  Favorito
                </span>
              )}
            </div>
            <h3 className="text-lg font-black text-white mt-1.5 truncate">{documentItem.title}</h3>
            <p className="text-xs text-slate-400 font-bold">
              Titular: <span className="text-slate-200">{documentItem.holderName}</span>
              {documentItem.documentNumber ? ` · N° ${documentItem.documentNumber}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar visor"
            className="p-2 rounded-2xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-all"
          >
            <X size={20} />
          </button>
        </div>

        {/* Front / Back Switcher */}
        {documentItem.backPath && (
          <div className="flex p-1 bg-slate-950 rounded-2xl border border-white/5">
            <button
              type="button"
              onClick={() => setActiveSide('front')}
              className={cn(
                'flex-1 py-2 text-[11px] font-black uppercase tracking-widest rounded-xl transition-all',
                activeSide === 'front'
                  ? 'bg-indigo-600 text-white shadow-lg'
                  : 'text-slate-500 hover:text-slate-300'
              )}
            >
              Frente
            </button>
            <button
              type="button"
              onClick={() => setActiveSide('back')}
              className={cn(
                'flex-1 py-2 text-[11px] font-black uppercase tracking-widest rounded-xl transition-all',
                activeSide === 'back'
                  ? 'bg-indigo-600 text-white shadow-lg'
                  : 'text-slate-500 hover:text-slate-300'
              )}
            >
              Dorso
            </button>
          </div>
        )}

        {/* Image Container */}
        <div className="bg-slate-950 rounded-2xl border border-white/5 min-h-[240px] flex items-center justify-center overflow-hidden p-2">
          {isLoading ? (
            <div className="flex flex-col items-center gap-2 text-slate-400 py-12">
              <Loader2 size={24} className="animate-spin text-indigo-400" />
              <span className="text-xs font-bold">Cargando imagen segura...</span>
            </div>
          ) : loadError ? (
            <p className="text-xs font-bold text-rose-400 text-center p-6">{loadError}</p>
          ) : activeUrl ? (
            <img
              src={activeUrl}
              alt={`${documentItem.title} (${activeSide === 'front' ? 'Frente' : 'Dorso'})`}
              className="max-h-[56vh] w-auto object-contain rounded-xl"
            />
          ) : (
            <p className="text-xs text-slate-500 py-10">Sin imagen disponible.</p>
          )}
        </div>

        {/* Metadata & Notes */}
        {(expiryLabel || documentItem.notes) && (
          <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/5 space-y-1.5 text-xs">
            {expiryLabel && (
              <p className="flex items-center gap-2 text-slate-300 font-bold">
                <Calendar size={14} className="text-indigo-400" />
                Vencimiento: {expiryLabel}
              </p>
            )}
            {documentItem.notes && (
              <p className="text-slate-400 whitespace-pre-wrap leading-relaxed">
                {documentItem.notes}
              </p>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap gap-2 pt-1">
          {documentItem.barcodeValue && (
            <Button
              variant="primary"
              icon={QrCode}
              onClick={() => {
                onClose();
                onShowBarcode(documentItem);
              }}
              className="flex-1 text-xs font-black uppercase tracking-widest"
            >
              Mostrar código
            </Button>
          )}
          <Button
            variant="secondary"
            icon={Edit3}
            onClick={() => {
              onClose();
              onEdit(documentItem);
            }}
            className="flex-1 text-xs font-black uppercase tracking-widest"
          >
            Editar documento
          </Button>
        </div>
      </div>
    </div>
  );
};
