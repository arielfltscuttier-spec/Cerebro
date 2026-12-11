import React, { useEffect, useState } from 'react';
import type { Budget } from '../../types';
import type { BudgetPayload } from '../../lib/services';
import { CATEGORIES } from '../../lib/categories';
import { normalizeText } from '../../lib/alerts';
import { parseStrictAmount } from '../../lib/format';
import { Button } from '../ui/Button';
import { Modal } from './Modal';

const BUDGET_CATEGORIES = CATEGORIES.filter((cat) => normalizeText(cat) !== 'ahorro');

interface BudgetModalProps {
  isOpen: boolean;
  editingItem: Budget | null;
  existingBudgets: Budget[];
  onClose: () => void;
  onSave: (payload: BudgetPayload, existingItem?: Budget | null) => Promise<string | null>;
  onDelete: (budget: Budget) => void;
}

export const BudgetModal: React.FC<BudgetModalProps> = ({
  isOpen,
  editingItem,
  existingBudgets,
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
    const category = String(formData.get('category') || '').trim();
    const monthlyLimit = parseStrictAmount(formData.get('monthlyLimit'));

    if (!category) {
      setFormError('Selecciona una categoría.');
      return;
    }
    if (normalizeText(category) === 'ahorro') {
      setFormError('La categoría "Ahorro" no se presupuesta como gasto.');
      return;
    }
    if (monthlyLimit === null) {
      setFormError('Ingresa un límite mensual numérico válido mayor a 0.');
      return;
    }

    const duplicate = existingBudgets.find(
      (b) => b.category === category && b.id !== editingItem?.id
    );
    if (duplicate) {
      setFormError(`Ya existe un presupuesto configurado para "${category}".`);
      return;
    }

    setIsSaving(true);
    try {
      const err = await onSave({ category, monthlyLimit }, editingItem);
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
      title={editingItem ? 'Editar Presupuesto' : 'Nuevo Presupuesto'}
      error={formError}
    >
      <form
        key={editingItem?.id || 'new-budget'}
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4"
      >
        <div>
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
            Categoría
          </label>
          <select
            name="category"
            defaultValue={
              editingItem?.category && normalizeText(editingItem.category) !== 'ahorro'
                ? editingItem.category
                : BUDGET_CATEGORIES[0]
            }
            className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold appearance-none"
          >
            {BUDGET_CATEGORIES.map((cat) => (
              <option key={cat} value={cat} className="bg-slate-900 text-white">
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
            Límite Mensual (Gs)
          </label>
          <input
            type="number"
            name="monthlyLimit"
            defaultValue={editingItem?.monthlyLimit ?? ''}
            required
            placeholder="Ej: 2500000"
            className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold"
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
            {isSaving ? 'Guardando...' : 'Guardar Presupuesto'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
