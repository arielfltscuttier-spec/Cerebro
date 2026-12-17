import React, { useEffect, useState } from 'react';
import type { Account } from '../../types';
import type { AccountPayload } from '../../lib/services';
import { normalizeCurrency, parseStrictAmount } from '../../lib/format';
import { Button } from '../ui/Button';
import { Modal } from './Modal';

interface AccountModalProps {
  isOpen: boolean;
  editingItem: Account | null;
  onClose: () => void;
  onSave: (payload: AccountPayload, existingId?: string) => Promise<string | null>;
  onDelete: (account: Account) => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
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
    const balance = parseStrictAmount(formData.get('balance'), {
      allowZero: true,
      allowNegative: true,
    });
    const rawType = String(formData.get('type') || 'bank');
    const type: Account['type'] =
      rawType === 'savings' || rawType === 'wallet' || rawType === 'cash' ? rawType : 'bank';
    const currency = normalizeCurrency(String(formData.get('currency') || 'PYG'));
    const bank = String(formData.get('bank') || '').trim().slice(0, 60);
    const rawAccountKind = String(formData.get('accountKind') || '').trim();
    const accountKind: Account['accountKind'] =
      rawAccountKind === 'savings' || rawAccountKind === 'checking' ? rawAccountKind : undefined;
    const rawLast4 = String(formData.get('last4') || '').trim();

    if (!name) {
      setFormError('Ingresa un nombre válido para la cuenta.');
      return;
    }
    if (balance === null) {
      setFormError('Ingresa un saldo numérico válido.');
      return;
    }
    if (rawLast4 && !/^[0-9]{4}$/.test(rawLast4)) {
      setFormError('Los últimos dígitos deben ser exactamente 4 números (ej: 1234).');
      return;
    }

    setIsSaving(true);
    try {
      const err = await onSave(
        {
          name,
          balance,
          type,
          currency,
          bank: bank || undefined,
          accountKind,
          last4: rawLast4 || undefined,
        },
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
      title={editingItem ? 'Editar Cuenta' : 'Nueva Cuenta'}
      error={formError}
    >
      <form
        key={editingItem?.id || 'new-account'}
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4"
      >
        <div>
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
            Nombre de la Cuenta
          </label>
          <input
            name="name"
            defaultValue={editingItem?.name ?? ''}
            required
            placeholder="Ej: BNF Salario"
            className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Saldo Actual
            </label>
            <input
              type="number"
              step="any"
              name="balance"
              defaultValue={editingItem?.balance ?? ''}
              required
              placeholder="Ej: 5000000"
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
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Tipo de Activo
            </label>
            <select
              name="type"
              defaultValue={editingItem?.type ?? 'bank'}
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold appearance-none"
            >
              <option value="bank" className="bg-slate-900 text-white">
                Banco (Operativo)
              </option>
              <option value="wallet" className="bg-slate-900 text-white">
                Billetera Digital
              </option>
              <option value="cash" className="bg-slate-900 text-white">
                Efectivo / Caja
              </option>
              <option value="savings" className="bg-slate-900 text-white">
                Ahorro / Cooperativa
              </option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Modalidad (opcional)
            </label>
            <select
              name="accountKind"
              defaultValue={editingItem?.accountKind ?? ''}
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold appearance-none"
            >
              <option value="" className="bg-slate-900 text-slate-400">
                Sin especificar
              </option>
              <option value="savings" className="bg-slate-900 text-white">
                Caja de ahorro
              </option>
              <option value="checking" className="bg-slate-900 text-white">
                Cuenta corriente
              </option>
            </select>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Banco / Entidad (opcional)
            </label>
            <input
              name="bank"
              maxLength={60}
              defaultValue={editingItem?.bank ?? ''}
              placeholder="Ej: Itaú, BNF, Ueno"
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Últimos 4 dígitos (opcional)
            </label>
            <input
              name="last4"
              inputMode="numeric"
              maxLength={4}
              pattern="[0-9]{4}"
              defaultValue={editingItem?.last4 ?? ''}
              placeholder="Ej: 1234"
              className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold tracking-widest"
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
            {isSaving ? 'Guardando...' : 'Guardar Activo'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
