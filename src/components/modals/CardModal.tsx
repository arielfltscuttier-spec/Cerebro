import React, { useEffect, useState } from 'react';
import type { Card } from '../../types';
import type { CardPayload } from '../../lib/services';
import { parseStrictAmount } from '../../lib/format';
import { Button } from '../ui/Button';
import { Modal } from './Modal';

interface CardModalProps {
  isOpen: boolean;
  editingItem: Card | null;
  onClose: () => void;
  onSave: (payload: CardPayload, existingId?: string) => Promise<string | null>;
  onDelete: (card: Card) => void;
}

export const CardModal: React.FC<CardModalProps> = ({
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
    const dueDate = String(formData.get('dueDate') || '').trim();
    const limitVal = parseStrictAmount(formData.get('limit'));
    const currentBalance = parseStrictAmount(formData.get('currentBalance'), { allowZero: true });

    if (!name || !dueDate) {
      setFormError('Completa el nombre y la fecha de vencimiento de la tarjeta.');
      return;
    }
    if (limitVal === null) {
      setFormError('Ingresa un límite numérico válido mayor a 0.');
      return;
    }
    if (currentBalance === null) {
      setFormError('Ingresa una deuda actual numérica válida (0 o mayor).');
      return;
    }

    setIsSaving(true);
    try {
      const err = await onSave(
        { name, dueDate, limit: limitVal, currentBalance },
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
      title={editingItem ? 'Editar Tarjeta' : 'Nueva Tarjeta'}
      error={formError}
    >
      <form
        key={editingItem?.id || 'new-card'}
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4"
      >
        <div>
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
            Nombre de la Tarjeta
          </label>
          <input
            name="name"
            defaultValue={editingItem?.name ?? ''}
            required
            placeholder="Ej: Itaú Infinite"
            className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
          />
        </div>
        <div>
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
            Fecha de Vencimiento de Resumen
          </label>
          <input
            type="date"
            name="dueDate"
            defaultValue={editingItem?.dueDate ?? ''}
            required
            className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Límite (Gs)
            </label>
            <input
              type="number"
              name="limit"
              defaultValue={editingItem?.limit ?? ''}
              required
              placeholder="Ej: 10000000"
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Deuda Actual (Gs)
            </label>
            <input
              type="number"
              name="currentBalance"
              defaultValue={editingItem?.currentBalance ?? ''}
              required
              placeholder="Ej: 1500000"
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
            />
          </div>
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
            {isSaving ? 'Sincronizando...' : 'Sincronizar Pasivo'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
