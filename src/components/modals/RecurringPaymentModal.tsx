import React, { useEffect, useState } from 'react';
import type { Account, RecurringPayment } from '../../types';
import type { RecurringPaymentPayload } from '../../lib/services';
import { formatMoney, normalizeCurrency, parseStrictAmount } from '../../lib/format';
import { Button } from '../ui/Button';
import { Modal } from './Modal';

interface RecurringPaymentModalProps {
  isOpen: boolean;
  editingItem: RecurringPayment | null;
  prefill?: Partial<RecurringPaymentPayload> | null;
  accounts: Account[];
  onClose: () => void;
  onSave: (
    payload: RecurringPaymentPayload,
    existingItem?: RecurringPayment | null
  ) => Promise<string | null>;
  onDelete: (payment: RecurringPayment) => void;
}

export const RecurringPaymentModal: React.FC<RecurringPaymentModalProps> = ({
  isOpen,
  editingItem,
  prefill,
  accounts,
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
  }, [isOpen, editingItem, prefill]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSaving) return;
    setFormError(null);

    const formData = new FormData(e.currentTarget);
    const name = String(formData.get('name') || '').trim();
    const category = String(formData.get('category') || '').trim();
    const amount = parseStrictAmount(formData.get('amount'));
    const currency = normalizeCurrency(String(formData.get('currency') || 'PYG'));
    const rawDueDay = String(formData.get('dueDay') || '').trim();
    const dueDay = Number(rawDueDay);
    const accountId = String(formData.get('accountId') || '').trim() || undefined;
    const isActive = formData.get('isActive') === 'on';

    if (!name || !category) {
      setFormError('Completa el nombre y la categoría del pago recurrente.');
      return;
    }
    if (amount === null) {
      setFormError('Ingresa un monto numérico válido mayor a 0.');
      return;
    }
    if (!rawDueDay || !Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
      setFormError('Ingresa un día de vencimiento válido entre 1 y 31.');
      return;
    }

    setIsSaving(true);
    try {
      const err = await onSave(
        { name, amount, dueDay, category, currency, accountId, isActive },
        editingItem
      );
      if (err) {
        setFormError(err);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const formKey = editingItem?.id || (prefill ? `prefill-${prefill.name || ''}-${prefill.amount || ''}` : 'new-recurring');
  const defaultAccountId =
    editingItem?.accountId ??
    (prefill?.accountId && accounts.some((a) => a.id === prefill.accountId)
      ? prefill.accountId
      : '');

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingItem ? 'Editar Pago Recurrente' : 'Nuevo Pago Recurrente'}
      error={formError}
    >
      <form
        key={formKey}
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4"
      >
        <div>
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
            Nombre del Pago
          </label>
          <input
            name="name"
            defaultValue={editingItem?.name ?? prefill?.name ?? ''}
            required
            placeholder="Ej: Alquiler, ANDE, ESSAP, Internet, Colegio"
            className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Monto
            </label>
            <input
              type="number"
              step="any"
              name="amount"
              defaultValue={editingItem?.amount ?? prefill?.amount ?? ''}
              required
              placeholder="Ej: 450000"
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Moneda
            </label>
            <select
              name="currency"
              defaultValue={normalizeCurrency(editingItem?.currency ?? prefill?.currency)}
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
              Día Venc. (1-31)
            </label>
            <input
              type="number"
              min={1}
              max={31}
              name="dueDay"
              defaultValue={editingItem?.dueDay ?? prefill?.dueDay ?? ''}
              required
              placeholder="Ej: 10"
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
            defaultValue={editingItem?.category ?? prefill?.category ?? ''}
            required
            placeholder="Ej: Servicios, Vivienda, Educación, Préstamo"
            className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
          />
        </div>

        <div>
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
            Cuenta predeterminada (opcional)
          </label>
          <select
            name="accountId"
            defaultValue={defaultAccountId}
            className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold appearance-none"
          >
            <option value="" className="bg-slate-900 text-slate-400">
              Elegir al momento de pagar
            </option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id} className="bg-slate-900 text-white">
                {acc.name} ({formatMoney(acc.balance, acc.currency)})
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center gap-3 cursor-pointer p-2 rounded-xl hover:bg-white/5 transition-colors">
          <input
            type="checkbox"
            name="isActive"
            defaultChecked={editingItem ? editingItem.isActive : (prefill?.isActive ?? true)}
            className="w-5 h-5 rounded-lg border-white/10 bg-white/5 text-indigo-500 focus:ring-indigo-500/50"
          />
          <span className="text-sm font-bold text-slate-300">Pago activo este mes</span>
        </label>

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
            {isSaving ? 'Guardando...' : 'Guardar Pago'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
