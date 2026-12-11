import React, { useEffect, useState } from 'react';
import { format } from 'date-fns';
import type { Card } from '../../types';
import type { CardPayload } from '../../lib/services';
import { nextDueDate, normalizeCurrency, parseStrictAmount } from '../../lib/format';
import { Button } from '../ui/Button';
import { Modal } from './Modal';

interface CardModalProps {
  isOpen: boolean;
  editingItem: Card | null;
  onClose: () => void;
  onSave: (payload: CardPayload, existingItem?: Card | null) => Promise<string | null>;
  onDelete: (card: Card) => void;
}

function parseOptionalDay(raw: FormDataEntryValue | null): { value?: number; error?: string } {
  if (raw === null) return {};
  const str = String(raw).trim();
  if (str === '') return {};
  const num = Number(str);
  if (!Number.isInteger(num) || num < 1 || num > 31) {
    return { error: 'Debe ser un número entero entre 1 y 31.' };
  }
  return { value: num };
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
    const rawDueDate = String(formData.get('dueDate') || '').trim();
    const closingParsed = parseOptionalDay(formData.get('closingDay'));
    const dueDayParsed = parseOptionalDay(formData.get('dueDay'));
    const limitVal = parseStrictAmount(formData.get('limit'));
    const currentBalance = parseStrictAmount(formData.get('currentBalance'), { allowZero: true });
    const currency = normalizeCurrency(String(formData.get('currency') || 'PYG'));

    if (!name) {
      setFormError('Completa el nombre de la tarjeta.');
      return;
    }
    if (closingParsed.error) {
      setFormError(`Día de cierre inválido: ${closingParsed.error}`);
      return;
    }
    if (dueDayParsed.error) {
      setFormError(`Día de vencimiento inválido: ${dueDayParsed.error}`);
      return;
    }
    if (!rawDueDate && dueDayParsed.value === undefined) {
      setFormError('Ingresa un día de vencimiento (1-31) o una fecha de vencimiento.');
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

    const computedDue =
      rawDueDate ||
      (() => {
        const next = nextDueDate({ dueDay: dueDayParsed.value, dueDate: '' });
        return next ? format(next, 'yyyy-MM-dd') : '';
      })();

    setIsSaving(true);
    try {
      const err = await onSave(
        {
          name,
          dueDate: computedDue,
          closingDay: closingParsed.value,
          dueDay: dueDayParsed.value,
          limit: limitVal,
          currentBalance,
          currency,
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
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Día de Cierre (1-31)
            </label>
            <input
              type="number"
              min={1}
              max={31}
              name="closingDay"
              defaultValue={editingItem?.closingDay ?? ''}
              placeholder="Ej: 25"
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Día de Vencimiento (1-31)
            </label>
            <input
              type="number"
              min={1}
              max={31}
              name="dueDay"
              defaultValue={editingItem?.dueDay ?? ''}
              placeholder="Ej: 10"
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
            />
          </div>
        </div>
        <div>
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
            Fecha de Vencimiento de Resumen (opcional si indicas día)
          </label>
          <input
            type="date"
            name="dueDate"
            defaultValue={editingItem?.dueDate ?? ''}
            className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Límite
            </label>
            <input
              type="number"
              step="any"
              name="limit"
              defaultValue={editingItem?.limit ?? ''}
              required
              placeholder="Ej: 10000000"
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Deuda Actual
            </label>
            <input
              type="number"
              step="any"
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
