import React, { useEffect, useState } from 'react';
import type { Debt, DebtDirection } from '../../types';
import type { DebtPayload } from '../../lib/services';
import { cn, normalizeCurrency, parseStrictAmount } from '../../lib/format';
import { Button } from '../ui/Button';
import { Modal } from './Modal';

interface DebtModalProps {
  isOpen: boolean;
  editingItem: Debt | null;
  defaultDirection?: DebtDirection;
  onClose: () => void;
  onSave: (payload: DebtPayload, existingItem?: Debt | null) => Promise<string | null>;
  onDelete: (debt: Debt) => void;
}

function parseOptionalInt(
  raw: FormDataEntryValue | null,
  min: number,
  max: number
): { value?: number; invalid: boolean } {
  const str = String(raw ?? '').trim();
  if (!str) return { value: undefined, invalid: false };
  const n = Number(str);
  if (!Number.isInteger(n) || n < min || n > max) {
    return { value: undefined, invalid: true };
  }
  return { value: n, invalid: false };
}

export const DebtModal: React.FC<DebtModalProps> = ({
  isOpen,
  editingItem,
  defaultDirection = 'i_owe',
  onClose,
  onSave,
  onDelete,
}) => {
  const [direction, setDirection] = useState<DebtDirection>(editingItem?.direction ?? defaultDirection);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDirection(editingItem?.direction ?? defaultDirection);
      setFormError(null);
      setIsSaving(false);
    }
  }, [isOpen, editingItem, defaultDirection]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSaving) return;
    setFormError(null);

    const formData = new FormData(e.currentTarget);
    const name = String(formData.get('name') || '').trim();
    const counterparty = String(formData.get('counterparty') || '').trim();
    const principal = parseStrictAmount(formData.get('principal'), { allowZero: false });
    const rawBalanceStr = String(formData.get('balance') || '').trim();
    const balance =
      rawBalanceStr === '' && !editingItem && principal !== null
        ? principal
        : parseStrictAmount(rawBalanceStr, { allowZero: true });
    const currency = normalizeCurrency(String(formData.get('currency') || 'PYG'));

    const rawInterestStr = String(formData.get('interestRate') || '').trim();
    const interestRate =
      rawInterestStr === ''
        ? undefined
        : parseStrictAmount(rawInterestStr, { allowZero: true });

    const rawInstallmentStr = String(formData.get('installmentAmount') || '').trim();
    const installmentAmount =
      rawInstallmentStr === ''
        ? undefined
        : parseStrictAmount(rawInstallmentStr, { allowZero: false });

    const totalRes = parseOptionalInt(formData.get('installmentsTotal'), 1, 600);
    const paidRes = parseOptionalInt(formData.get('installmentsPaid'), 0, 600);
    const dueDayRes = parseOptionalInt(formData.get('dueDay'), 1, 31);
    const notes = String(formData.get('notes') || '').trim() || undefined;

    if (!name) {
      setFormError('Ingresa un nombre o concepto para la deuda.');
      return;
    }
    if (!counterparty) {
      setFormError('Ingresa con quién es la deuda o préstamo (banco, persona, entidad).');
      return;
    }
    if (principal === null) {
      setFormError('Ingresa un monto original válido mayor a cero.');
      return;
    }
    if (balance === null) {
      setFormError('Ingresa un saldo pendiente válido (0 o mayor).');
      return;
    }
    if (rawInterestStr !== '' && (interestRate === null || interestRate > 1000)) {
      setFormError('La tasa de interés anual debe ser un número entre 0 y 1000.');
      return;
    }
    if (rawInstallmentStr !== '' && installmentAmount === null) {
      setFormError('El monto de cuota debe ser mayor a cero.');
      return;
    }
    if (totalRes.invalid) {
      setFormError('Las cuotas totales deben ser un entero entre 1 y 600.');
      return;
    }
    if (paidRes.invalid) {
      setFormError('Las cuotas pagadas deben ser un entero entre 0 y 600.');
      return;
    }
    if (dueDayRes.invalid) {
      setFormError('El día de vencimiento debe ser un número entre 1 y 31.');
      return;
    }

    setIsSaving(true);
    try {
      const err = await onSave(
        {
          name,
          direction,
          counterparty,
          principal,
          balance,
          currency,
          interestRate: interestRate ?? undefined,
          installmentAmount: installmentAmount ?? undefined,
          installmentsTotal: totalRes.value,
          installmentsPaid: paidRes.value,
          dueDay: dueDayRes.value,
          notes,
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
      title={editingItem ? 'Editar Deuda / Préstamo' : 'Nueva Deuda / Préstamo'}
      error={formError}
    >
      <form
        key={editingItem?.id || `new-debt-${defaultDirection}`}
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4"
      >
        <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-950/60 border border-white/5">
          <button
            type="button"
            onClick={() => setDirection('i_owe')}
            className={cn(
              'py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all',
              direction === 'i_owe'
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                : 'text-slate-500 hover:text-slate-300'
            )}
          >
            Lo que debo
          </button>
          <button
            type="button"
            onClick={() => setDirection('owed_to_me')}
            className={cn(
              'py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all',
              direction === 'owed_to_me'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                : 'text-slate-500 hover:text-slate-300'
            )}
          >
            Lo que me deben
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Concepto / Nombre
            </label>
            <input
              name="name"
              defaultValue={editingItem?.name ?? ''}
              required
              placeholder={
                direction === 'i_owe' ? 'Ej: Préstamo vehículo' : 'Ej: Préstamo a Carlos'
              }
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-3.5 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              {direction === 'i_owe' ? 'Acreedor / Entidad' : 'Deudor / Persona'}
            </label>
            <input
              name="counterparty"
              defaultValue={editingItem?.counterparty ?? ''}
              required
              placeholder={direction === 'i_owe' ? 'Ej: Itaú, Coomecipar' : 'Ej: Juan Pérez'}
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-3.5 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Monto Original
            </label>
            <input
              type="number"
              step="any"
              name="principal"
              defaultValue={editingItem?.principal ?? ''}
              required
              placeholder="Ej: 20000000"
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-3.5 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Saldo Actual
            </label>
            <input
              type="number"
              step="any"
              name="balance"
              defaultValue={editingItem?.balance ?? ''}
              placeholder="Igual al original"
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-3.5 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Moneda
            </label>
            <select
              name="currency"
              defaultValue={normalizeCurrency(editingItem?.currency)}
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-3.5 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold appearance-none"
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

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Cuota (Opc.)
            </label>
            <input
              type="number"
              step="any"
              name="installmentAmount"
              defaultValue={editingItem?.installmentAmount ?? ''}
              placeholder="Ej: 1500000"
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-3 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold text-sm"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Cuotas Tot.
            </label>
            <input
              type="number"
              min={1}
              max={600}
              name="installmentsTotal"
              defaultValue={editingItem?.installmentsTotal ?? ''}
              placeholder="Ej: 24"
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-3 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold text-sm"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Pagadas
            </label>
            <input
              type="number"
              min={0}
              max={600}
              name="installmentsPaid"
              defaultValue={editingItem?.installmentsPaid ?? ''}
              placeholder="Ej: 4"
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-3 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold text-sm"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Día Venc.
            </label>
            <input
              type="number"
              min={1}
              max={31}
              name="dueDay"
              defaultValue={editingItem?.dueDay ?? ''}
              placeholder="1 - 31"
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-3 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Interés % anual (Opc.)
            </label>
            <input
              type="number"
              step="any"
              name="interestRate"
              defaultValue={editingItem?.interestRate ?? ''}
              placeholder="Ej: 18.5"
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-3 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Notas (Opcional)
            </label>
            <input
              name="notes"
              defaultValue={editingItem?.notes ?? ''}
              placeholder="Detalles, número de contrato o acuerdo"
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-3 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold text-sm"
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
            {isSaving ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
