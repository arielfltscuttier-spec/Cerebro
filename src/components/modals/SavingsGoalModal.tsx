import React, { useEffect, useState } from 'react';
import { addMonths, format } from 'date-fns';
import type { Account, SavingsGoal } from '../../types';
import type { SavingsGoalPayload } from '../../lib/services';
import { formatMoney, normalizeCurrency, parseStrictAmount } from '../../lib/format';
import { Button } from '../ui/Button';
import { Modal } from './Modal';

interface SavingsGoalModalProps {
  isOpen: boolean;
  editingItem: SavingsGoal | null;
  accounts: Account[];
  onClose: () => void;
  onSave: (payload: SavingsGoalPayload, existingItem?: SavingsGoal | null) => Promise<string | null>;
  onDelete: (goal: SavingsGoal) => void;
}

export const SavingsGoalModal: React.FC<SavingsGoalModalProps> = ({
  isOpen,
  editingItem,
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
  }, [isOpen, editingItem]);

  const defaultTargetDate = editingItem?.targetDate ?? format(addMonths(new Date(), 6), 'yyyy-MM-dd');

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSaving) return;
    setFormError(null);

    const formData = new FormData(e.currentTarget);
    const name = String(formData.get('name') || '').trim();
    const targetAmount = parseStrictAmount(formData.get('targetAmount'), { allowZero: false });
    const currentAmount = parseStrictAmount(formData.get('currentAmount'), { allowZero: true });
    const currency = normalizeCurrency(String(formData.get('currency') || 'PYG'));
    const targetDate = String(formData.get('targetDate') || '').trim();
    const accountId = String(formData.get('accountId') || '').trim() || undefined;

    if (!name) {
      setFormError('Ingresa un nombre válido para la meta.');
      return;
    }
    if (targetAmount === null) {
      setFormError('Ingresa un monto objetivo válido mayor a cero.');
      return;
    }
    if (currentAmount === null) {
      setFormError('Ingresa un monto ahorrado válido (0 o mayor).');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
      setFormError('Selecciona una fecha objetivo válida.');
      return;
    }

    setIsSaving(true);
    try {
      const err = await onSave(
        { name, targetAmount, currentAmount, currency, targetDate, accountId },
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
      title={editingItem ? 'Editar Meta de Ahorro' : 'Nueva Meta de Ahorro'}
      error={formError}
    >
      <form
        key={editingItem?.id || 'new-savings-goal'}
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4"
      >
        <div>
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
            Nombre de la Meta
          </label>
          <input
            name="name"
            defaultValue={editingItem?.name ?? ''}
            required
            placeholder="Ej: Fondo de emergencia, Viaje, Terreno"
            className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Monto Objetivo
            </label>
            <input
              type="number"
              step="any"
              name="targetAmount"
              defaultValue={editingItem?.targetAmount ?? ''}
              required
              placeholder="Ej: 15000000"
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Ahorrado Actual
            </label>
            <input
              type="number"
              step="any"
              name="currentAmount"
              defaultValue={editingItem?.currentAmount ?? 0}
              required
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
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
              Fecha Objetivo
            </label>
            <input
              type="date"
              name="targetDate"
              defaultValue={defaultTargetDate}
              required
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
            />
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
            Cuenta de origen para aportes (Opcional)
          </label>
          <select
            name="accountId"
            defaultValue={editingItem?.accountId ?? ''}
            className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold appearance-none"
          >
            <option value="" className="bg-slate-900 text-slate-400">
              Sin cuenta vinculada (solo sumar a la meta)
            </option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id} className="bg-slate-900 text-white">
                {acc.name} ({formatMoney(acc.balance, acc.currency)})
              </option>
            ))}
          </select>
          <p className="text-[10px] text-slate-500 mt-1.5">
            Si vinculas una cuenta, cada aporte descontará su saldo y creará un movimiento de
            categoría Ahorro automáticamente.
          </p>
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
            {isSaving ? 'Guardando...' : 'Guardar Meta'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
