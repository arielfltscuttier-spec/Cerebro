import React, { useEffect, useState } from 'react';
import type { Envelope } from '../../types';
import type { EnvelopePayload } from '../../lib/services';
import { parseStrictAmount } from '../../lib/format';
import { Button } from '../ui/Button';
import { Modal } from './Modal';

interface EnvelopeModalProps {
  isOpen: boolean;
  editingItem: Envelope | null;
  onClose: () => void;
  onSave: (payload: EnvelopePayload, existingId?: string) => Promise<string | null>;
  onDelete: (envelope: Envelope) => void;
}

export const EnvelopeModal: React.FC<EnvelopeModalProps> = ({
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
    const category = String(formData.get('category') || '').trim();
    const targetAmount = parseStrictAmount(formData.get('targetAmount'));
    const currentAmount = parseStrictAmount(formData.get('currentAmount'), { allowZero: true });

    if (!name || !category) {
      setFormError('Completa el nombre y la categoría del sobre.');
      return;
    }
    if (targetAmount === null) {
      setFormError('Ingresa una meta numérica válida mayor a 0.');
      return;
    }
    if (currentAmount === null) {
      setFormError('Ingresa un monto reservado numérico válido (0 o mayor).');
      return;
    }

    setIsSaving(true);
    try {
      const err = await onSave(
        { name, category, targetAmount, currentAmount },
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
      title={editingItem ? 'Ajustar Sobre' : 'Nuevo Sobre'}
      error={formError}
    >
      <form
        key={editingItem?.id || 'new-envelope'}
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4"
      >
        <div>
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
            Nombre del Objetivo
          </label>
          <input
            name="name"
            defaultValue={editingItem?.name ?? ''}
            required
            placeholder="Ej: Educación hijas"
            className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Reservado (Gs)
            </label>
            <input
              type="number"
              name="currentAmount"
              defaultValue={editingItem?.currentAmount ?? ''}
              required
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Meta (Gs)
            </label>
            <input
              type="number"
              name="targetAmount"
              defaultValue={editingItem?.targetAmount ?? ''}
              required
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
            />
          </div>
        </div>
        <div>
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
            Categoría
          </label>
          <input
            name="category"
            defaultValue={editingItem?.category ?? ''}
            required
            className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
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
          <Button
            variant="primary"
            type="submit"
            disabled={isSaving}
            className="flex-1 font-bold uppercase tracking-widest text-xs py-4"
          >
            {isSaving ? 'Guardando...' : 'Guardar Blindaje'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
