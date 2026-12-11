import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  QrCode,
  Star,
  Trash2,
} from 'lucide-react';
import type { BarcodeFormat, DocumentType, WalletDocument } from '../../types';
import type { WalletDocumentPayload } from '../../lib/services';
import { getPhotoObjectUrl } from '../../lib/services';
import { extractPhotoId, isHttpUrl } from '../../lib/photos';
import {
  BARCODE_FORMAT_LABELS,
  detectBarcodeFromImage,
  DOCUMENT_TYPE_LABELS,
  DOCUMENT_TYPES,
  SUPPORTED_BARCODE_FORMATS,
} from '../../lib/wallet';
import { Button } from '../ui/Button';
import { Modal } from './Modal';

interface DocumentModalProps {
  isOpen: boolean;
  editingItem: WalletDocument | null;
  onClose: () => void;
  onSave: (
    payload: WalletDocumentPayload,
    existingItem?: WalletDocument | null
  ) => Promise<string | null>;
  onDelete: (doc: WalletDocument) => void;
}

export const DocumentModal: React.FC<DocumentModalProps> = ({
  isOpen,
  editingItem,
  onClose,
  onSave,
  onDelete,
}) => {
  const [type, setType] = useState<DocumentType>('cedula');
  const [title, setTitle] = useState('');
  const [holderName, setHolderName] = useState('');
  const [documentNumber, setDocumentNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [barcodeValue, setBarcodeValue] = useState('');
  const [barcodeFormat, setBarcodeFormat] = useState<BarcodeFormat>('code_128');
  const [isFavorite, setIsFavorite] = useState(false);
  const [notes, setNotes] = useState('');

  const [frontFile, setFrontFile] = useState<File | null>(null);
  const [backFile, setBackFile] = useState<File | null>(null);
  const [removeBackPhoto, setRemoveBackPhoto] = useState(false);

  const [frontPreviewUrl, setFrontPreviewUrl] = useState<string | null>(null);
  const [backPreviewUrl, setBackPreviewUrl] = useState<string | null>(null);
  const [isDetectingBarcode, setIsDetectingBarcode] = useState(false);
  const [barcodeDetectHint, setBarcodeDetectHint] = useState<string | null>(null);

  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const frontCameraRef = useRef<HTMLInputElement | null>(null);
  const frontGalleryRef = useRef<HTMLInputElement | null>(null);
  const backCameraRef = useRef<HTMLInputElement | null>(null);
  const backGalleryRef = useRef<HTMLInputElement | null>(null);

  // Reset form fields when opening or changing item
  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    setIsSaving(false);
    setIsDetectingBarcode(false);
    setBarcodeDetectHint(null);
    setFrontFile(null);
    setBackFile(null);
    setRemoveBackPhoto(false);

    if (editingItem) {
      setType(editingItem.type);
      setTitle(editingItem.title);
      setHolderName(editingItem.holderName);
      setDocumentNumber(editingItem.documentNumber || '');
      setExpiryDate(editingItem.expiryDate || '');
      setBarcodeValue(editingItem.barcodeValue || '');
      setBarcodeFormat(editingItem.barcodeFormat || 'code_128');
      setIsFavorite(Boolean(editingItem.isFavorite));
      setNotes(editingItem.notes || '');
    } else {
      setType('cedula');
      setTitle('');
      setHolderName('');
      setDocumentNumber('');
      setExpiryDate('');
      setBarcodeValue('');
      setBarcodeFormat('code_128');
      setIsFavorite(false);
      setNotes('');
    }
  }, [isOpen, editingItem]);

  // Manage front preview ObjectURL (local file or Firestore photo blob) with guaranteed revoke
  useEffect(() => {
    if (!isOpen) {
      setFrontPreviewUrl(null);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;

    if (frontFile) {
      createdUrl = URL.createObjectURL(frontFile);
      setFrontPreviewUrl(createdUrl);
    } else if (editingItem?.frontPath) {
      const photoId = extractPhotoId(editingItem.frontPath);
      if (photoId) {
        setFrontPreviewUrl(null);
        getPhotoObjectUrl(photoId)
          .then((url) => {
            if (cancelled) {
              URL.revokeObjectURL(url);
              return;
            }
            createdUrl = url;
            setFrontPreviewUrl(url);
          })
          .catch(() => {
            if (!cancelled) setFrontPreviewUrl(null);
          });
      } else if (isHttpUrl(editingItem.frontPath)) {
        setFrontPreviewUrl(editingItem.frontPath);
      } else {
        setFrontPreviewUrl(null);
      }
    } else {
      setFrontPreviewUrl(null);
    }

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [isOpen, frontFile, editingItem?.frontPath]);

  // Manage back preview ObjectURL with guaranteed revoke
  useEffect(() => {
    if (!isOpen) {
      setBackPreviewUrl(null);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;

    if (backFile) {
      createdUrl = URL.createObjectURL(backFile);
      setBackPreviewUrl(createdUrl);
    } else if (!removeBackPhoto && editingItem?.backPath) {
      const photoId = extractPhotoId(editingItem.backPath);
      if (photoId) {
        setBackPreviewUrl(null);
        getPhotoObjectUrl(photoId)
          .then((url) => {
            if (cancelled) {
              URL.revokeObjectURL(url);
              return;
            }
            createdUrl = url;
            setBackPreviewUrl(url);
          })
          .catch(() => {
            if (!cancelled) setBackPreviewUrl(null);
          });
      } else if (isHttpUrl(editingItem.backPath)) {
        setBackPreviewUrl(editingItem.backPath);
      } else {
        setBackPreviewUrl(null);
      }
    } else {
      setBackPreviewUrl(null);
    }

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [isOpen, backFile, removeBackPhoto, editingItem?.backPath]);

  const tryAutoDetectBarcode = async (file: File) => {
    setIsDetectingBarcode(true);
    setBarcodeDetectHint(null);
    try {
      const detected = await detectBarcodeFromImage(file);
      if (detected) {
        setBarcodeValue(detected.value);
        setBarcodeFormat(detected.format);
        setBarcodeDetectHint(
          `Código detectado automáticamente (${BARCODE_FORMAT_LABELS[detected.format]}). Revísalo y confirma o corrige si hace falta.`
        );
      } else if (type === 'carnet') {
        setBarcodeDetectHint(
          'No se detectó un código automáticamente en la foto. Puedes escribir el valor manualmente abajo.'
        );
      }
    } finally {
      setIsDetectingBarcode(false);
    }
  };

  const handleFrontSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFrontFile(file);
    await tryAutoDetectBarcode(file);
  };

  const handleBackSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackFile(file);
    setRemoveBackPhoto(false);
    if (!barcodeValue.trim()) {
      await tryAutoDetectBarcode(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSaving) return;
    setFormError(null);

    if (!title.trim()) {
      setFormError('Ingresa un título para el documento.');
      return;
    }
    if (!holderName.trim()) {
      setFormError('Ingresa el nombre del titular (ej: Valentina).');
      return;
    }
    if (!editingItem && !frontFile) {
      setFormError('Debes cargar la foto de frente del documento.');
      return;
    }

    setIsSaving(true);
    try {
      const err = await onSave(
        {
          type,
          title: title.trim(),
          holderName: holderName.trim(),
          documentNumber: documentNumber.trim() || undefined,
          expiryDate: expiryDate.trim() || undefined,
          barcodeValue: barcodeValue.trim() || undefined,
          barcodeFormat: barcodeValue.trim() ? barcodeFormat : undefined,
          isFavorite,
          notes: notes.trim() || undefined,
          frontFile,
          backFile,
          removeBackPhoto,
        },
        editingItem
      );
      if (err) {
        setFormError(err);
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingItem ? 'Editar Documento' : 'Nuevo Documento'}
      error={formError}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {/* Tipo y Titular */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Tipo
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as DocumentType)}
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-3.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold appearance-none"
            >
              {DOCUMENT_TYPES.map((t) => (
                <option key={t} value={t} className="bg-slate-900 text-white">
                  {DOCUMENT_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Titular
            </label>
            <input
              type="text"
              value={holderName}
              onChange={(e) => setHolderName(e.target.value)}
              required
              maxLength={100}
              placeholder="Ej: Valentina"
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-3.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
            />
          </div>
        </div>

        {/* Título */}
        <div>
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
            Título del Documento
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            maxLength={100}
            placeholder="Ej: Cédula de Identidad, Carnet Trabajo, Seguro Médico"
            className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-3.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
          />
        </div>

        {/* Número y Vencimiento */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Número (opcional)
            </label>
            <input
              type="text"
              value={documentNumber}
              onChange={(e) => setDocumentNumber(e.target.value)}
              maxLength={100}
              placeholder="Ej: 4.567.890"
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-3.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Vencimiento (opcional)
            </label>
            <input
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-3.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
            />
          </div>
        </div>

        {/* Foto de Frente */}
        <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
              Foto de Frente {!editingItem && <span className="text-rose-400">*</span>}
            </label>
            <span className="text-[10px] text-slate-500 font-semibold">Max 1600px · JPEG</span>
          </div>

          <input
            ref={frontCameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFrontSelected}
            className="hidden"
          />
          <input
            ref={frontGalleryRef}
            type="file"
            accept="image/*"
            onChange={handleFrontSelected}
            className="hidden"
          />

          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              icon={Camera}
              onClick={() => frontCameraRef.current?.click()}
              className="flex-1 py-2.5 text-[11px] font-bold"
            >
              Cámara
            </Button>
            <Button
              type="button"
              variant="secondary"
              icon={ImageIcon}
              onClick={() => frontGalleryRef.current?.click()}
              className="flex-1 py-2.5 text-[11px] font-bold"
            >
              Galería
            </Button>
          </div>

          {frontPreviewUrl && (
            <div className="rounded-xl overflow-hidden border border-white/10 bg-slate-950 flex justify-center p-1.5">
              <img
                src={frontPreviewUrl}
                alt="Vista previa frente"
                className="max-h-36 object-contain rounded-lg"
              />
            </div>
          )}
        </div>

        {/* Foto de Dorso */}
        <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
              Foto de Dorso (opcional)
            </label>
            {(backPreviewUrl || backFile) && (
              <button
                type="button"
                onClick={() => {
                  setBackFile(null);
                  setRemoveBackPhoto(true);
                }}
                className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-400 hover:text-rose-300"
              >
                <Trash2 size={12} />
                Quitar
              </button>
            )}
          </div>

          <input
            ref={backCameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleBackSelected}
            className="hidden"
          />
          <input
            ref={backGalleryRef}
            type="file"
            accept="image/*"
            onChange={handleBackSelected}
            className="hidden"
          />

          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              icon={Camera}
              onClick={() => backCameraRef.current?.click()}
              className="flex-1 py-2.5 text-[11px] font-bold"
            >
              Cámara
            </Button>
            <Button
              type="button"
              variant="secondary"
              icon={ImageIcon}
              onClick={() => backGalleryRef.current?.click()}
              className="flex-1 py-2.5 text-[11px] font-bold"
            >
              Galería
            </Button>
          </div>

          {backPreviewUrl && (
            <div className="rounded-xl overflow-hidden border border-white/10 bg-slate-950 flex justify-center p-1.5">
              <img
                src={backPreviewUrl}
                alt="Vista previa dorso"
                className="max-h-36 object-contain rounded-lg"
              />
            </div>
          )}
        </div>

        {/* Código de barras para marcación */}
        <div className="p-3.5 rounded-2xl bg-indigo-500/5 border border-indigo-500/20 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <QrCode size={15} className="text-indigo-400" />
              <span className="text-[10px] font-black text-indigo-300 uppercase tracking-widest">
                Código de Barras / Marcación (opcional)
              </span>
            </div>
            {isDetectingBarcode && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-300">
                <Loader2 size={12} className="animate-spin" />
                Leyendo...
              </span>
            )}
          </div>

          {barcodeDetectHint && (
            <div className="flex items-start gap-2 rounded-xl bg-slate-950/80 border border-white/10 px-3 py-2 text-[11px] text-slate-300">
              <CheckCircle2 size={14} className="shrink-0 text-emerald-400 mt-0.5" />
              <span>{barcodeDetectHint}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
                Valor del Código
              </label>
              <input
                type="text"
                value={barcodeValue}
                onChange={(e) => setBarcodeValue(e.target.value)}
                maxLength={200}
                placeholder="Ej: 1234567890"
                className="w-full bg-slate-950/70 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm font-mono text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
              />
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
                Formato
              </label>
              <select
                value={barcodeFormat}
                onChange={(e) => setBarcodeFormat(e.target.value as BarcodeFormat)}
                className="w-full bg-slate-950/70 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500/50 appearance-none"
              >
                {SUPPORTED_BARCODE_FORMATS.map((fmt) => (
                  <option key={fmt} value={fmt} className="bg-slate-900 text-white">
                    {BARCODE_FORMAT_LABELS[fmt]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Favorito */}
        <label className="flex items-center gap-3 p-3.5 rounded-2xl bg-white/[0.03] border border-white/5 cursor-pointer hover:border-amber-400/30 transition-all">
          <input
            type="checkbox"
            checked={isFavorite}
            onChange={(e) => setIsFavorite(e.target.checked)}
            className="w-4 h-4 rounded accent-amber-400"
          />
          <Star
            size={16}
            className={isFavorite ? 'text-amber-400 fill-amber-400 shrink-0' : 'text-slate-500 shrink-0'}
          />
          <div className="min-w-0">
            <p className="text-xs font-black text-white">Marcar como favorito</p>
            <p className="text-[11px] text-slate-400">
              Aparecerá como acceso directo &ldquo;Mi carnet&rdquo; en el Dashboard.
            </p>
          </div>
        </label>

        {/* Notas */}
        <div>
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
            Notas (opcional)
          </label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={500}
            rows={2}
            placeholder="Ej: Póliza vigente, contacto de emergencia, observaciones..."
            className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-3.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all resize-none"
          />
        </div>

        {/* Actions */}
        <div className="pt-2 flex gap-2">
          {editingItem && (
            <Button
              variant="danger"
              type="button"
              onClick={() => onDelete(editingItem)}
              disabled={isSaving}
              className="flex-1"
            >
              Eliminar
            </Button>
          )}
          <Button
            variant="primary"
            type="submit"
            disabled={isSaving || isDetectingBarcode}
            className="flex-1 font-bold uppercase tracking-widest text-xs py-4"
          >
            {isSaving ? 'Guardando...' : 'Guardar Documento'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
