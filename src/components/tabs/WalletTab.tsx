import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Calendar,
  CreditCard,
  Edit3,
  ExternalLink,
  Eye,
  FileBadge,
  IdCard,
  Link2,
  Plus,
  QrCode,
  Settings,
  Shield,
  Star,
  User,
  Wallet,
} from 'lucide-react';
import { differenceInCalendarDays, format, parseISO, startOfDay } from 'date-fns';
import type { UserProfile, WalletDocument } from '../../types';
import {
  BARCODE_FORMAT_LABELS,
  DOCUMENT_TYPE_LABELS,
  resolveWalletShortcuts,
} from '../../lib/wallet';
import { extractPhotoId, isHttpUrl } from '../../lib/photos';
import { getPhotoObjectUrl } from '../../lib/services';
import { cn } from '../../lib/format';
import { CardWrapper } from '../ui/CardWrapper';
import { Button } from '../ui/Button';

interface WalletTabProps {
  userProfile: UserProfile | null;
  walletDocuments: WalletDocument[];
  onOpenDocumentModal: (doc?: WalletDocument | null) => void;
  onViewPhotos: (doc: WalletDocument) => void;
  onShowBarcode: (doc: WalletDocument) => void;
  onOpenSettings: () => void;
  onNotify: (message: string, variant?: 'success' | 'error' | 'info') => void;
}

const PrivateDocumentThumbnail: React.FC<{
  storagePath: string;
  alt: string;
  onClick: () => void;
}> = ({ storagePath, alt, onClick }) => {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;
    setObjectUrl(null);
    setFailed(false);

    const photoId = extractPhotoId(storagePath);
    if (photoId) {
      getPhotoObjectUrl(photoId)
        .then((url) => {
          if (cancelled) {
            URL.revokeObjectURL(url);
            return;
          }
          createdUrl = url;
          setObjectUrl(url);
        })
        .catch(() => {
          if (!cancelled) setFailed(true);
        });
    } else if (isHttpUrl(storagePath)) {
      setObjectUrl(storagePath);
    } else {
      setFailed(true);
    }

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [storagePath]);

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Ver foto de ${alt}`}
      className="w-20 h-14 sm:w-24 sm:h-16 rounded-2xl overflow-hidden bg-slate-950 border border-white/10 shrink-0 flex items-center justify-center hover:border-indigo-500/40 transition-all group"
    >
      {objectUrl ? (
        <img
          src={objectUrl}
          alt={alt}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
        />
      ) : failed ? (
        <FileBadge size={20} className="text-slate-600" />
      ) : (
        <div className="w-full h-full animate-pulse bg-white/5" />
      )}
    </button>
  );
};

function getExpiryStatus(expiryDate?: string): {
  label: string;
  tone: 'expired' | 'soon' | 'ok';
} | null {
  if (!expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) return null;
  try {
    const today = startOfDay(new Date());
    const due = startOfDay(parseISO(expiryDate));
    if (Number.isNaN(due.getTime())) return null;
    const days = differenceInCalendarDays(due, today);
    const formatted = format(due, 'dd/MM/yyyy');
    if (days < 0) {
      return { label: `Vencido (${formatted})`, tone: 'expired' };
    }
    if (days <= 30) {
      return {
        label: days === 0 ? `Vence hoy (${formatted})` : `Vence en ${days}d (${formatted})`,
        tone: 'soon',
      };
    }
    return { label: `Vence ${formatted}`, tone: 'ok' };
  } catch {
    return null;
  }
}

export const WalletTab: React.FC<WalletTabProps> = ({
  userProfile,
  walletDocuments,
  onOpenDocumentModal,
  onViewPhotos,
  onShowBarcode,
  onOpenSettings,
  onNotify,
}) => {
  const shortcuts = useMemo(
    () => resolveWalletShortcuts(userProfile?.walletShortcuts),
    [userProfile?.walletShortcuts]
  );

  // Group documents by holderName
  const groupedDocuments = useMemo(() => {
    const map = new Map<string, WalletDocument[]>();
    for (const docItem of walletDocuments) {
      const key = docItem.holderName.trim() || 'Sin titular';
      const existing = map.get(key) || [];
      existing.push(docItem);
      map.set(key, existing);
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b, 'es', { sensitivity: 'base' }))
      .map(([holder, docs]) => ({
        holder,
        docs: [...docs].sort((a, b) => {
          if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
          return a.title.localeCompare(b.title, 'es', { sensitivity: 'base' });
        }),
      }));
  }, [walletDocuments]);

  const barcodeDocuments = useMemo(
    () =>
      walletDocuments
        .filter((d) => Boolean(d.barcodeValue?.trim()))
        .sort((a, b) => {
          if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
          return a.title.localeCompare(b.title, 'es', { sensitivity: 'base' });
        }),
    [walletDocuments]
  );

  const copyDirectLink = async (docItem: WalletDocument) => {
    const url = `${window.location.origin}/?show=doc-${docItem.id}`;
    try {
      await navigator.clipboard.writeText(url);
      onNotify(`Acceso directo de "${docItem.title}" copiado.`, 'success');
    } catch {
      onNotify('No se pudo copiar el enlace al portapapeles.', 'error');
    }
  };

  const renderShortcutAnchor = (
    key: string,
    label: string,
    subtitle: string,
    url: string,
    iconNode: React.ReactNode,
    accentClass: string
  ) => {
    const isIntent = url.toLowerCase().startsWith('intent://');
    return (
      <a
        key={key}
        href={url}
        target={isIntent ? undefined : '_blank'}
        rel={isIntent ? undefined : 'noopener noreferrer'}
        className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-white/[0.03] border border-white/10 hover:bg-white/[0.07] hover:border-indigo-500/35 transition-all group"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className={cn('p-2.5 rounded-2xl border shrink-0', accentClass)}>{iconNode}</div>
          <div className="min-w-0">
            <p className="text-sm font-black text-white group-hover:text-indigo-300 transition-colors truncate">
              {label}
            </p>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider truncate">
              {subtitle}
            </p>
          </div>
        </div>
        <ExternalLink
          size={16}
          className="text-slate-500 group-hover:text-indigo-400 transition-colors shrink-0"
        />
      </a>
    );
  };

  return (
    <motion.div
      key="wallet"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="space-y-6 pb-10"
    >
      {/* 1. Accesos rápidos */}
      <CardWrapper title="Accesos rápidos" subtitle="Apps y enlaces de tu billetera digital">
        <div className="flex justify-end mb-4 -mt-2">
          <Button
            variant="ghost"
            icon={Settings}
            onClick={onOpenSettings}
            className="py-1.5 px-3 text-[10px] font-black uppercase tracking-widest border border-white/5"
          >
            Editar accesos
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {renderShortcutAnchor(
            'google-wallet',
            'Google Wallet',
            'Tarjetas y pases NFC',
            shortcuts.googleWalletUrl,
            <Wallet size={18} />,
            'bg-indigo-500/15 text-indigo-400 border-indigo-500/25'
          )}
          {renderShortcutAnchor(
            'portal-paraguay',
            'Portal Paraguay',
            'Documentos digitales PY',
            shortcuts.portalParaguayUrl,
            <Shield size={18} />,
            'bg-emerald-500/15 text-emerald-400 border-emerald-500/25'
          )}
          {shortcuts.customLinks.map((link) =>
            renderShortcutAnchor(
              link.id,
              link.name,
              'Acceso personalizado',
              link.url,
              <CreditCard size={18} />,
              'bg-amber-400/15 text-amber-300 border-amber-400/25'
            )
          )}
        </div>
      </CardWrapper>

      {/* 2. Mis documentos */}
      <CardWrapper
        title="Mis documentos"
        subtitle="Cédulas, licencias, carnets y seguros privados en tu nube"
      >
        <div className="flex items-center justify-between gap-3 mb-5">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">
            {walletDocuments.length}{' '}
            {walletDocuments.length === 1 ? 'documento guardado' : 'documentos guardados'}
          </p>
          <Button
            variant="primary"
            icon={Plus}
            onClick={() => onOpenDocumentModal(null)}
            className="text-[10px] font-black uppercase tracking-widest py-2 px-3.5"
          >
            Agregar documento
          </Button>
        </div>

        {groupedDocuments.length === 0 ? (
          <div className="text-center py-10 px-4 rounded-2xl bg-white/[0.02] border border-dashed border-white/10 space-y-3">
            <IdCard size={34} className="mx-auto text-slate-600" />
            <p className="text-sm font-bold text-slate-300">Todavía no guardaste documentos</p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Guarda cédulas, licencias, habilitaciones o carnets con código de barras. Las fotos se
              almacenan de forma privada solo para tu cuenta.
            </p>
            <Button
              variant="secondary"
              icon={Plus}
              onClick={() => onOpenDocumentModal(null)}
              className="mx-auto text-xs font-bold"
            >
              Cargar primer documento
            </Button>
          </div>
        ) : (
          <div className="space-y-6">
            {groupedDocuments.map(({ holder, docs }) => (
              <div key={holder} className="space-y-3">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-indigo-500/15 text-indigo-400 border border-indigo-500/20">
                    <User size={13} />
                  </div>
                  <h4 className="text-xs font-black uppercase tracking-[0.2em] text-slate-300">
                    {holder}
                  </h4>
                  <span className="text-[10px] font-bold text-slate-500">({docs.length})</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {docs.map((docItem) => {
                    const expiry = getExpiryStatus(docItem.expiryDate);
                    return (
                      <div
                        key={docItem.id}
                        className="p-4 rounded-2xl bg-white/[0.02] border border-white/10 hover:border-indigo-500/30 transition-all flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-start gap-3.5 min-w-0">
                          <PrivateDocumentThumbnail
                            storagePath={docItem.frontPath}
                            alt={docItem.title}
                            onClick={() => onViewPhotos(docItem)}
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full bg-white/5 text-slate-300 border border-white/10">
                                {DOCUMENT_TYPE_LABELS[docItem.type]}
                              </span>
                              {docItem.isFavorite && (
                                <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-300 border border-amber-400/25">
                                  <Star size={9} className="fill-amber-300" />
                                  Favorito
                                </span>
                              )}
                            </div>

                            <h5 className="text-sm font-black text-white truncate">
                              {docItem.title}
                            </h5>

                            {docItem.documentNumber && (
                              <p className="text-xs font-mono text-slate-400 truncate">
                                N° {docItem.documentNumber}
                              </p>
                            )}

                            {expiry && (
                              <p
                                className={cn(
                                  'inline-flex items-center gap-1 text-[10px] font-bold',
                                  expiry.tone === 'expired' && 'text-rose-400',
                                  expiry.tone === 'soon' && 'text-amber-300',
                                  expiry.tone === 'ok' && 'text-slate-400'
                                )}
                              >
                                <Calendar size={11} />
                                {expiry.label}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/5">
                          {docItem.barcodeValue && (
                            <Button
                              variant="primary"
                              icon={QrCode}
                              onClick={() => onShowBarcode(docItem)}
                              className="py-1.5 px-3 text-[10px] font-black uppercase tracking-widest"
                            >
                              Mostrar código
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            icon={Eye}
                            onClick={() => onViewPhotos(docItem)}
                            className="py-1.5 px-2.5 text-[10px] font-bold border border-white/5"
                          >
                            Ver fotos
                          </Button>
                          <Button
                            variant="ghost"
                            icon={Edit3}
                            onClick={() => onOpenDocumentModal(docItem)}
                            className="py-1.5 px-2.5 text-[10px] font-bold border border-white/5 ml-auto"
                          >
                            Editar
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardWrapper>

      {/* 3. Código de barras para marcación */}
      <CardWrapper
        title="Código de barras para marcación"
        subtitle="Acceso rápido a pantalla completa para lectores de acceso"
      >
        {barcodeDocuments.length === 0 ? (
          <p className="text-xs text-slate-400 leading-relaxed">
            Cuando cargues un carnet o documento con código de barras (Code 128, Code 39, EAN-13,
            ITF, QR o PDF417), aparecerá aquí para abrirlo al instante con pantalla blanca y brillo
            activo.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {barcodeDocuments.map((docItem) => (
              <div
                key={`barcode-${docItem.id}`}
                className="p-4 rounded-2xl bg-indigo-500/5 border border-indigo-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <QrCode size={15} className="text-indigo-400 shrink-0" />
                    <p className="text-sm font-black text-white truncate">{docItem.title}</p>
                    {docItem.isFavorite && (
                      <Star size={12} className="text-amber-400 fill-amber-400 shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] font-mono text-slate-300 mt-1 truncate">
                    {docItem.barcodeValue}
                  </p>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    {docItem.holderName} ·{' '}
                    {BARCODE_FORMAT_LABELS[docItem.barcodeFormat || 'code_128']}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="ghost"
                    icon={Link2}
                    onClick={() => copyDirectLink(docItem)}
                    className="py-2 px-2.5 text-[10px] font-bold border border-white/10"
                  >
                    Acceso directo
                  </Button>
                  <Button
                    variant="primary"
                    icon={QrCode}
                    onClick={() => onShowBarcode(docItem)}
                    className="py-2 px-3 text-[10px] font-black uppercase tracking-widest"
                  >
                    Mostrar código
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardWrapper>
    </motion.div>
  );
};

export default WalletTab;
