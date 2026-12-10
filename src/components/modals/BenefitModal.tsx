import React, { useEffect, useState } from 'react';
import type { Benefit } from '../../types';
import type { BenefitPayload } from '../../lib/services';
import { parseStrictAmount } from '../../lib/format';
import { Button } from '../ui/Button';
import { Modal } from './Modal';

interface BenefitModalProps {
  isOpen: boolean;
  editingItem: Benefit | null;
  onClose: () => void;
  onSave: (payload: BenefitPayload, existingId?: string) => Promise<string | null>;
  onDelete: (benefit: Benefit) => void;
}

export const BenefitModal: React.FC<BenefitModalProps> = ({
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
    const title = String(formData.get('title') || '').trim();
    const bank = String(formData.get('bank') || '').trim();
    const discount = parseStrictAmount(formData.get('discount'));
    const daysString = String(formData.get('days') || '');
    const description = String(formData.get('description') || '').trim();
    const category = String(formData.get('category') || '').trim() || 'General';

    if (!title || !bank) {
      setFormError('Completa el título y el banco del beneficio.');
      return;
    }
    if (discount === null || discount > 100) {
      setFormError('Ingresa un porcentaje de descuento numérico válido entre 1 y 100.');
      return;
    }

    const days = daysString
      .split(',')
      .map((d) => d.trim())
      .filter((d) => d !== '')
      .slice(0, 7);

    setIsSaving(true);
    try {
      const err = await onSave(
        { title, bank, description, discount, days, category },
        editingItem?.id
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
      title={editingItem ? 'Editar Beneficio' : 'Nuevo Beneficio'}
      error={formError}
    >
      <form
        key={editingItem?.id || 'new-benefit'}
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4"
      >
        <div>
          <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
            Título de la Promo
          </label>
          <input
            name="title"
            defaultValue={editingItem?.title ?? ''}
            placeholder="Ej: 25% Reintegro en Combustible"
            required
            className="w-full bg-slate-50 text-slate-900 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
              Banco / Emisor
            </label>
            <input
              name="bank"
              defaultValue={editingItem?.bank ?? ''}
              placeholder="Ej: Continental"
              required
              className="w-full bg-slate-50 text-slate-900 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
              % Descuento
            </label>
            <input
              type="number"
              name="discount"
              defaultValue={editingItem?.discount ?? ''}
              placeholder="25"
              required
              className="w-full bg-slate-50 text-slate-900 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
            Días (Separados por coma)
          </label>
          <input
            name="days"
            defaultValue={editingItem?.days?.join(', ') ?? ''}
            placeholder="Lunes, Viernes"
            className="w-full bg-slate-50 text-slate-900 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
            Categoría
          </label>
          <input
            name="category"
            defaultValue={editingItem?.category ?? ''}
            placeholder="Ej: Combustible, Super"
            className="w-full bg-slate-50 text-slate-900 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
            Descripción Breve
          </label>
          <textarea
            name="description"
            defaultValue={editingItem?.description ?? ''}
            placeholder="Detalles adicionales..."
            className="w-full bg-slate-50 text-slate-900 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 h-20"
          />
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
          <Button variant="primary" type="submit" disabled={isSaving} className="flex-1">
            {isSaving ? 'Guardando...' : 'Guardar Beneficio'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
