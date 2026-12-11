import React, { useEffect, useState } from 'react';
import type { Asset, AssetType } from '../../types';
import type { AssetPayload } from '../../lib/services';
import { normalizeCurrency, parseStrictAmount } from '../../lib/format';
import { Button } from '../ui/Button';
import { Modal } from './Modal';

interface AssetModalProps {
  isOpen: boolean;
  editingItem: Asset | null;
  onClose: () => void;
  onSave: (payload: AssetPayload, existingItem?: Asset | null) => Promise<string | null>;
  onDelete: (asset: Asset) => void;
}

export const AssetModal: React.FC<AssetModalProps> = ({
  isOpen,
  editingItem,
  onClose,
  onSave,
  onDelete,
}) => {
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setFormError(null);
      setIsSaving(false);
    }
  }, [isOpen, editingItem]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSaving) return;
    setFormError(null);

    const formData = new FormData(e.currentTarget);
    const name = String(formData.get('name') || '').trim();
    const value = parseStrictAmount(formData.get('value'), { allowZero: true });
    const rawType = String(formData.get('type') || 'investment');
    const type: AssetType =
      rawType === 'property' || rawType === 'vehicle' || rawType === 'other'
        ? rawType
        : 'investment';
    const currency = normalizeCurrency(String(formData.get('currency') || 'PYG'));

    if (!name) {
      setFormError('Ingresa un nombre válido para el activo.');
      return;
    }
    if (value === null) {
      setFormError('Ingresa un valor numérico válido (0 o mayor).');
      return;
    }

    setIsSaving(true);
    try {
      const err = await onSave({ name, type, value, currency }, editingItem);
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
      title={editingItem ? 'Editar Activo' : 'Nuevo Activo'}
      error={formError}
    >
      <form
        key={editingItem?.id || 'new-asset'}
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4"
      >
        <div>
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
            Nombre del Activo
          </label>
          <input
            name="name"
            defaultValue={editingItem?.name ?? ''}
            required
            placeholder="Ej: Departamento, Camioneta, Fondo Mutuo"
            className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Valor Estimado
            </label>
            <input
              type="number"
              step="any"
              name="value"
              defaultValue={editingItem?.value ?? ''}
              required
              placeholder="Ej: 120000"
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Moneda
            </label>
            <select
              name="currency"
              defaultValue={normalizeCurrency(editingItem?.currency)}
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold appearance-none"
            >
              <option value="PYG" className="bg-slate-900 text-white">
                PYG (Gs)
              </option>
              <option value="USD" className="bg-slate-900 text-white">
                USD (US$)
              </option>
              <option value="BRL" className="bg-slate-900 text-white">
                BRL (R$)
              </option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
            Tipo de Activo
          </label>
          <select
            name="type"
            defaultValue={editingItem?.type ?? 'investment'}
            className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold appearance-none"
          >
            <option value="investment" className="bg-slate-900 text-white">
              Inversión
            </option>
            <option value="property" className="bg-slate-900 text-white">
              Propiedad / Inmueble
            </option>
            <option value="vehicle" className="bg-slate-900 text-white">
              Vehículo
            </option>
            <option value="other" className="bg-slate-900 text-white">
              Otro
            </option>
          </select>
        </div>

        <div className="pt-4 flex gap-2">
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
            disabled={isSaving}
            className="flex-1 font-bold uppercase tracking-widest text-xs py-4"
          >
            {isSaving ? 'Guardando...' : 'Guardar Activo'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
