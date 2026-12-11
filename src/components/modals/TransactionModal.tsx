import React, { useEffect, useState } from 'react';
import { Camera, Check } from 'lucide-react';
import type { Account, Card, CurrencyCode, Transaction, WarrantyInfo } from '../../types';
import type { TransactionPayload } from '../../lib/services';
import { CATEGORIES } from '../../lib/categories';
import { normalizeCurrency, parseStrictAmount } from '../../lib/format';
import { Button } from '../ui/Button';
import { Modal } from './Modal';

interface TransactionModalProps {
  isOpen: boolean;
  editingItem: Transaction | null;
  accounts: Account[];
  cards: Card[];
  onClose: () => void;
  onSave: (
    payload: Omit<TransactionPayload, 'receiptUrl'> & {
      receiptFile?: File;
      existingReceiptUrl?: string;
    },
    editingItem: Transaction | null
  ) => Promise<string | null>;
  onDelete: (tx: Transaction) => void;
}

export const TransactionModal: React.FC<TransactionModalProps> = ({
  isOpen,
  editingItem,
  accounts,
  cards,
  onClose,
  onSave,
  onDelete,
}) => {
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [hasWarranty, setHasWarranty] = useState(false);
  const [selectedReceiptName, setSelectedReceiptName] = useState<string | null>(null);
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode>('PYG');

  const resolveCurrencyForSource = (sourceId: string): CurrencyCode => {
    const acc = accounts.find((a) => a.id === sourceId);
    if (acc) return normalizeCurrency(acc.currency);
    const card = cards.find((c) => c.id === sourceId);
    if (card) return normalizeCurrency(card.currency);
    return 'PYG';
  };

  useEffect(() => {
    if (isOpen) {
      setFormError(null);
      setIsSaving(false);
      setHasWarranty(Boolean(editingItem?.warranty));
      setSelectedReceiptName(null);
      if (editingItem) {
        setSelectedCurrency(normalizeCurrency(editingItem.currency));
      } else {
        const defaultSourceId = accounts[0]?.id ?? cards[0]?.id ?? '';
        setSelectedCurrency(resolveCurrencyForSource(defaultSourceId));
      }
    }
  }, [isOpen, editingItem, accounts, cards]);

  const legacyCategory =
    editingItem?.category && !(CATEGORIES as readonly string[]).includes(editingItem.category)
      ? editingItem.category
      : null;

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSaving) return;
    setFormError(null);

    const formData = new FormData(e.currentTarget);
    const rawType = String(formData.get('type') || 'expense');
    const type: 'income' | 'expense' = rawType === 'income' ? 'income' : 'expense';
    const amount = parseStrictAmount(formData.get('amount'));
    const description = String(formData.get('description') || '').trim();
    const category = String(formData.get('category') || '').trim();
    const merchant = String(formData.get('merchant') || '').trim().slice(0, 100) || undefined;
    const currency = normalizeCurrency(String(formData.get('currency') || selectedCurrency));
    const accountId = String(formData.get('accountId') || '').trim();

    if (!description || !category) {
      setFormError('Completa la descripción y la categoría del movimiento.');
      return;
    }
    if (amount === null) {
      setFormError('Ingresa un monto numérico válido mayor a 0.');
      return;
    }
    if (!accountId) {
      setFormError('Selecciona una cuenta o tarjeta válida antes de guardar el movimiento.');
      return;
    }

    const tagsString = String(formData.get('tags') || '');
    const tags = tagsString
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t !== '')
      .slice(0, 10);

    const receiptInput = e.currentTarget.elements.namedItem('receipt') as HTMLInputElement | null;
    const receiptFile = receiptInput?.files?.[0];

    if (receiptFile) {
      if (!receiptFile.type.startsWith('image/')) {
        setFormError('El comprobante debe ser un archivo de imagen válido.');
        return;
      }
      if (receiptFile.size > 5 * 1024 * 1024) {
        setFormError('La imagen del comprobante no puede superar los 5 MB.');
        return;
      }
    }

    const warranty: WarrantyInfo | undefined = hasWarranty
      ? {
          expiryDate: String(formData.get('warrantyExpiry') || '').slice(0, 32),
          provider: String(formData.get('warrantyProvider') || '').slice(0, 100),
          notes: String(formData.get('warrantyNotes') || '').slice(0, 500),
        }
      : undefined;

    const numericAmount = type === 'income' ? amount : -amount;

    setIsSaving(true);
    try {
      const err = await onSave(
        {
          amount: numericAmount,
          description,
          category,
          merchant,
          currency,
          type,
          accountId,
          tags,
          warranty,
          receiptFile,
          existingReceiptUrl: editingItem?.receiptUrl,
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
      title={editingItem ? 'Editar Movimiento' : 'Registro Manual'}
      error={formError}
    >
      <form
        key={editingItem?.id || 'new-transaction'}
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4"
      >
        <div>
          <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
            Descripción
          </label>
          <input
            name="description"
            defaultValue={editingItem?.description ?? ''}
            placeholder="Ej: Compra semanal, Alquiler..."
            required
            className="w-full bg-slate-50 text-slate-900 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
              Monto
            </label>
            <input
              type="number"
              step="any"
              name="amount"
              defaultValue={editingItem ? Math.abs(editingItem.amount) : ''}
              required
              className="w-full bg-slate-50 text-slate-900 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase mb-1">Moneda</label>
            <select
              name="currency"
              value={selectedCurrency}
              onChange={(e) => setSelectedCurrency(normalizeCurrency(e.target.value))}
              className="w-full bg-slate-50 text-slate-900 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="PYG">PYG (Gs)</option>
              <option value="USD">USD (US$)</option>
              <option value="BRL">BRL (R$)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase mb-1">Tipo</label>
            <select
              name="type"
              defaultValue={editingItem?.type ?? 'expense'}
              className="w-full bg-slate-50 text-slate-900 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="expense">Gasto</option>
              <option value="income">Ingreso</option>
            </select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
              Cuenta / Tarjeta
            </label>
            <select
              name="accountId"
              defaultValue={editingItem?.accountId ?? accounts[0]?.id ?? cards[0]?.id ?? ''}
              onChange={(e) => {
                if (!editingItem) {
                  setSelectedCurrency(resolveCurrencyForSource(e.target.value));
                }
              }}
              className="w-full bg-slate-50 text-slate-900 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {accounts.length > 0 && (
                <optgroup label="Cuentas">
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({normalizeCurrency(acc.currency)})
                    </option>
                  ))}
                </optgroup>
              )}
              {cards.length > 0 && (
                <optgroup label="Tarjetas">
                  {cards.map((card) => (
                    <option key={card.id} value={card.id}>
                      Tarjeta: {card.name} ({normalizeCurrency(card.currency)})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
              Categoría
            </label>
            <select
              name="category"
              defaultValue={editingItem?.category ?? CATEGORIES[0]}
              required
              className="w-full bg-slate-50 text-slate-900 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {legacyCategory && <option value={legacyCategory}>{legacyCategory}</option>}
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
            Comercio (opcional)
          </label>
          <input
            name="merchant"
            defaultValue={editingItem?.merchant ?? ''}
            maxLength={100}
            placeholder="Ej: Superseis, Stock, Biggie, Petrobras"
            className="w-full bg-slate-50 text-slate-900 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
            Etiquetas (Separadas por coma)
          </label>
          <input
            name="tags"
            defaultValue={editingItem?.tags?.join(', ') ?? ''}
            placeholder="Ej: Vacaciones, Importante, Eficiencia"
            className="w-full bg-slate-50 text-slate-900 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="border-t border-white/5 pt-4">
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-3">
            Documentación
          </label>

          <div className="grid grid-cols-1 gap-4">
            <label className="flex items-center gap-4 p-4 bg-white/5 border border-white/10 border-dashed rounded-2xl cursor-pointer hover:bg-white/10 hover:border-indigo-500/50 transition-all group">
              <div className="p-3 bg-slate-950 rounded-xl text-slate-400 group-hover:text-indigo-400 transition-all shadow-xl group-hover:rotate-6">
                <Camera size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white uppercase tracking-tight truncate">
                  {selectedReceiptName || 'Capturar Ticket / Factura'}
                </p>
                <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">
                  {editingItem?.receiptUrl && !selectedReceiptName
                    ? 'Comprobante adjunto (click para reemplazar)'
                    : 'Click para cámara o galería'}
                </p>
              </div>
              <input
                type="file"
                name="receipt"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => setSelectedReceiptName(e.target.files?.[0]?.name || null)}
              />
            </label>

            <label className="flex items-center gap-3 cursor-pointer group p-2 rounded-xl hover:bg-white/5 transition-colors">
              <input
                type="checkbox"
                name="hasWarranty"
                checked={hasWarranty}
                onChange={(e) => setHasWarranty(e.target.checked)}
                className="w-5 h-5 rounded-lg border-white/10 bg-white/5 text-indigo-500 focus:ring-indigo-500/50"
              />
              <span className="text-sm font-bold text-slate-300 group-hover:text-white transition-colors">
                ¿Activar Gestión de Garantía?
              </span>
            </label>
          </div>

          {hasWarranty && (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                    Vencimiento
                  </label>
                  <input
                    type="date"
                    name="warrantyExpiry"
                    defaultValue={editingItem?.warranty?.expiryDate ?? ''}
                    className="w-full bg-slate-50 text-slate-900 border border-slate-200 rounded-xl p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                    Proveedor/Marca
                  </label>
                  <input
                    name="warrantyProvider"
                    defaultValue={editingItem?.warranty?.provider ?? ''}
                    placeholder="Ej: Samsung"
                    className="w-full bg-slate-50 text-slate-900 border border-slate-200 rounded-xl p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                  Notas de Garantía
                </label>
                <input
                  name="warrantyNotes"
                  defaultValue={editingItem?.warranty?.notes ?? ''}
                  placeholder="Ej: En caja original con recibo"
                  className="w-full bg-slate-50 text-slate-900 border border-slate-200 rounded-xl p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          )}
        </div>

        <div className="pt-4 flex gap-3">
          {editingItem && (
            <Button
              variant="danger"
              type="button"
              onClick={() => onDelete(editingItem)}
              disabled={isSaving}
              className="flex-1 py-4 uppercase font-black tracking-widest text-[10px]"
            >
              Eliminar
            </Button>
          )}
          <Button
            variant="primary"
            type="submit"
            className="flex-[2] py-4 uppercase font-black tracking-widest text-[10px]"
            disabled={isSaving}
            icon={Check}
          >
            {isSaving
              ? 'Guardando...'
              : editingItem
                ? 'Actualizar Registro'
                : 'Registrar Operación'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
