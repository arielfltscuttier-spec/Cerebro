import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Ban,
  Bell,
  Check,
  Inbox,
  Loader2,
  Mail,
  MessageSquare,
  PenLine,
  PieChart as PieChartIcon,
  Plus,
  Radar,
  RefreshCw,
  Store,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { format, isValid, parseISO } from 'date-fns';
import type {
  Account,
  Benefit,
  Card,
  CurrencyCode,
  InboundMessage,
  InboundMessageSource,
  InboundMessageStatus,
  PendingTransaction,
} from '../../types';
import type { ConfirmPendingOptions, TransactionPayload } from '../../lib/services';
import { CATEGORIES } from '../../lib/categories';
import { cn, CURRENCIES, formatGs, formatMoney, normalizeCurrency, parseStrictAmount } from '../../lib/format';
import { CardWrapper } from '../ui/CardWrapper';
import { Button } from '../ui/Button';
import { Modal } from '../modals/Modal';

interface RadarTabProps {
  pendingTransactions: PendingTransaction[];
  inboundMessages: InboundMessage[];
  accounts: Account[];
  cards: Card[];
  benefits: Benefit[];
  manualScanText: string;
  isScanningManual: boolean;
  onManualScanTextChange: (value: string) => void;
  onManualScan: () => void;
  onConfirmPending: (pending: PendingTransaction, options: ConfirmPendingOptions) => Promise<void>;
  onRejectPending: (id: string) => Promise<void>;
  onRetryInboundMessage: (message: InboundMessage) => Promise<void>;
  onDiscardInboundMessage: (id: string) => Promise<void>;
  onCreateTransactionFromMessage: (payload: TransactionPayload) => Promise<string | null>;
  onOpenBenefitModal: (benefit?: Benefit | null) => void;
  onNotify: (message: string, variant?: 'success' | 'error' | 'info') => void;
}

interface PendingDraft {
  target: string; // "account:<id>" | "card:<id>" | ""
  type: 'income' | 'expense';
  amount: string;
  category: string;
  merchant: string;
}

type InboundFilter = 'all' | InboundMessageStatus;

const INBOUND_STATUS_META: Record<
  InboundMessageStatus,
  { label: string; badgeClass: string }
> = {
  processed: {
    label: 'Procesado',
    badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25',
  },
  needs_amount: {
    label: 'Falta monto',
    badgeClass: 'bg-amber-400/15 text-amber-300 border-amber-400/30',
  },
  not_understood: {
    label: 'No entendido',
    badgeClass: 'bg-rose-500/15 text-rose-400 border-rose-500/25',
  },
  duplicate: {
    label: 'Duplicado',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/25',
  },
  ignored: {
    label: 'Ignorado',
    badgeClass: 'bg-slate-500/15 text-slate-400 border-slate-500/25',
  },
};

const INBOUND_SOURCE_META: Record<
  InboundMessageSource,
  { label: string; icon: typeof MessageSquare }
> = {
  sms: { label: 'SMS', icon: MessageSquare },
  notification: { label: 'Notificación', icon: Bell },
  email: { label: 'Correo', icon: Mail },
  manual: { label: 'Manual', icon: PenLine },
};

const INBOUND_FILTERS: Array<{ key: InboundFilter; label: string }> = [
  { key: 'all', label: 'Todos' },
  { key: 'processed', label: 'Procesados' },
  { key: 'needs_amount', label: 'Falta monto' },
  { key: 'not_understood', label: 'No entendidos' },
  { key: 'duplicate', label: 'Duplicados' },
  { key: 'ignored', label: 'Ignorados' },
];

function formatInboundTimestamp(iso: string): string {
  try {
    const parsed = parseISO(iso);
    if (isValid(parsed)) {
      return format(parsed, 'dd/MM/yyyy HH:mm');
    }
  } catch {
    // ignore
  }
  return iso.slice(0, 16).replace('T', ' ');
}

function resolveInitialTarget(
  pending: PendingTransaction,
  accounts: Account[],
  cards: Card[]
): string {
  if (pending.detectedAccountId && accounts.some((a) => a.id === pending.detectedAccountId)) {
    return `account:${pending.detectedAccountId}`;
  }
  if (pending.detectedCardId && cards.some((c) => c.id === pending.detectedCardId)) {
    return `card:${pending.detectedCardId}`;
  }
  return '';
}

function inferDefaultType(pending: PendingTransaction): 'income' | 'expense' {
  const isMissingAmount = Boolean(pending.needsAmount) || pending.amount === 0;
  if (isMissingAmount) {
    if (
      pending.detectedCategory === 'Salario' ||
      pending.detectedCategory === 'Otros ingresos'
    ) {
      return 'income';
    }
    return 'expense';
  }
  return pending.amount >= 0 ? 'income' : 'expense';
}

interface PendingCardProps {
  pending: PendingTransaction;
  accounts: Account[];
  cards: Card[];
  onConfirm: (pending: PendingTransaction, options: ConfirmPendingOptions) => Promise<void>;
  onReject: (id: string) => Promise<void>;
  onNotify: (message: string, variant?: 'success' | 'error' | 'info') => void;
}

const PendingTransactionCard: React.FC<PendingCardProps> = ({
  pending,
  accounts,
  cards,
  onConfirm,
  onReject,
  onNotify,
}) => {
  const isMissingAmount = Boolean(pending.needsAmount) || pending.amount === 0;

  const [draft, setDraft] = useState<PendingDraft>(() => ({
    target: resolveInitialTarget(pending, accounts, cards),
    type: inferDefaultType(pending),
    amount: isMissingAmount ? '' : String(Math.abs(pending.amount)),
    category: pending.detectedCategory || 'Varios',
    merchant: pending.merchant || '',
  }));
  const [isSubmitting, setIsSubmitting] = useState(false);

  const legacyCategory =
    draft.category && !(CATEGORIES as readonly string[]).includes(draft.category)
      ? draft.category
      : null;

  // Sync detected target if accounts/cards finish loading after initial render and user hasn't picked one yet
  useEffect(() => {
    setDraft((prev) => {
      if (prev.target) return prev;
      const detected = resolveInitialTarget(pending, accounts, cards);
      return detected ? { ...prev, target: detected } : prev;
    });
  }, [pending, accounts, cards]);

  const parsedMagnitude = parseStrictAmount(draft.amount);
  const hasValidAmount = parsedMagnitude !== null && parsedMagnitude > 0;
  const signedPreview = hasValidAmount
    ? draft.type === 'income'
      ? parsedMagnitude
      : -parsedMagnitude
    : null;

  const detectedAccountObj = pending.detectedAccountId
    ? accounts.find((a) => a.id === pending.detectedAccountId)
    : undefined;
  const detectedCardObj = pending.detectedCardId
    ? cards.find((c) => c.id === pending.detectedCardId)
    : undefined;
  const hasAutoDetectedTarget = Boolean(detectedAccountObj || detectedCardObj);

  const handleConfirmClick = async () => {
    if (isSubmitting) return;

    const amountVal = parseStrictAmount(draft.amount);
    if (amountVal === null || amountVal <= 0) {
      onNotify('Ingresa un monto numérico válido mayor a 0 antes de confirmar.', 'error');
      return;
    }

    const categoryVal = draft.category.trim();
    if (!categoryVal) {
      onNotify('Ingresa una categoría antes de confirmar.', 'error');
      return;
    }

    if (!draft.target) {
      onNotify('Selecciona una cuenta o tarjeta para confirmar este movimiento.', 'error');
      return;
    }

    const [targetKind, targetId] = draft.target.split(':');
    if ((targetKind !== 'account' && targetKind !== 'card') || !targetId) {
      onNotify('La cuenta o tarjeta seleccionada no es válida.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      await onConfirm(pending, {
        targetType: targetKind,
        targetId,
        amount: draft.type === 'income' ? amountVal : -amountVal,
        category: categoryVal,
        merchant: draft.merchant.trim().slice(0, 100) || undefined,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <CardWrapper
      className={cn(
        'border-l-4 group',
        isMissingAmount ? 'border-l-rose-400' : 'border-l-amber-400'
      )}
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="bg-amber-400/20 text-amber-400 text-[10px] font-black px-2 py-0.5 rounded uppercase tracking-widest border border-amber-400/20">
                Pendiente
              </span>
              {isMissingAmount && (
                <span className="bg-rose-500/15 text-rose-400 text-[10px] font-black px-2 py-0.5 rounded uppercase tracking-widest border border-rose-500/25 flex items-center gap-1">
                  <AlertTriangle size={10} />
                  Falta monto
                </span>
              )}
              <span className="text-slate-500 text-[10px] font-bold uppercase tracking-widest">
                {format(parseISO(pending.date), 'HH:mm')}
              </span>
            </div>
            <h4 className="text-xl font-black text-white mb-1 uppercase tracking-tight">
              {signedPreview !== null ? (
                <>
                  {signedPreview < 0 ? '- ' : '+ '}
                  {formatGs(Math.abs(signedPreview))}
                </>
              ) : (
                <span className="text-rose-400">Falta monto</span>
              )}
            </h4>
            <p className="text-indigo-400/60 font-bold text-xs uppercase tracking-widest">
              {pending.rawText}
            </p>
            <div className="flex flex-wrap items-center gap-4 mt-3">
              <div className="flex items-center gap-1 text-slate-500 text-[10px] font-bold uppercase tracking-tighter">
                <Zap
                  size={12}
                  className={cn(pending.source === 'email' ? 'text-rose-400' : 'text-amber-400')}
                />
                <span>Vía: {pending.source || 'Manual'}</span>
              </div>
              <div className="flex items-center gap-1 text-slate-500 text-[10px] font-bold uppercase tracking-tighter">
                <Wallet size={12} />
                <span>
                  Detectado:{' '}
                  {detectedAccountObj?.name || detectedCardObj?.name || pending.detectedAccount}
                </span>
              </div>
              <div className="flex items-center gap-1 text-slate-500 text-[10px] font-bold uppercase tracking-tighter">
                <PieChartIcon size={12} />
                <span>Categoría: {draft.category || pending.detectedCategory}</span>
              </div>
              {(draft.merchant || pending.merchant) && (
                <div className="flex items-center gap-1 text-indigo-400 text-[10px] font-bold uppercase tracking-tighter">
                  <Store size={12} />
                  <span>Comercio: {draft.merchant || pending.merchant}</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Button
              variant="ghost"
              icon={X}
              disabled={isSubmitting}
              className="text-rose-400 hover:bg-rose-500/10"
              onClick={() => onReject(pending.id)}
            >
              Rechazar
            </Button>
            <Button
              variant="zap"
              icon={Zap}
              disabled={isSubmitting || !hasValidAmount}
              onClick={handleConfirmClick}
            >
              {isSubmitting ? 'Confirmando...' : 'Confirmar con Rayo'}
            </Button>
          </div>
        </div>

        {/* Editable fields before confirming */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-4 border-t border-white/5">
          <div>
            <label className="block text-[9px] font-black text-slate-500 uppercase tracking-widest mb-1">
              {hasAutoDetectedTarget ? 'Cuenta / Tarjeta (IA)' : 'Elegir Cuenta o Tarjeta'}
            </label>
            <select
              value={draft.target}
              onChange={(e) => setDraft((prev) => ({ ...prev, target: e.target.value }))}
              className={cn(
                'w-full bg-slate-950 border rounded-xl px-3 py-2 text-xs text-white font-bold focus:outline-none focus:border-indigo-500/60',
                !draft.target ? 'border-amber-400/50' : 'border-white/10'
              )}
            >
              <option value="" className="bg-slate-900 text-slate-400">
                Seleccionar cuenta o tarjeta...
              </option>
              {accounts.length > 0 && (
                <optgroup label="Cuentas" className="bg-slate-900 text-slate-300">
                  {accounts.map((acc) => (
                    <option key={acc.id} value={`account:${acc.id}`} className="bg-slate-900 text-white">
                      {acc.name} ({formatMoney(acc.balance, acc.currency)})
                    </option>
                  ))}
                </optgroup>
              )}
              {cards.length > 0 && (
                <optgroup label="Tarjetas" className="bg-slate-900 text-slate-300">
                  {cards.map((card) => (
                    <option key={card.id} value={`card:${card.id}`} className="bg-slate-900 text-white">
                      Tarjeta: {card.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div>
            <label className="block text-[9px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Tipo
            </label>
            <select
              value={draft.type}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  type: e.target.value === 'income' ? 'income' : 'expense',
                }))
              }
              className="w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-bold focus:outline-none focus:border-indigo-500/60"
            >
              <option value="expense" className="bg-slate-900 text-white">
                Gasto
              </option>
              <option value="income" className="bg-slate-900 text-white">
                Ingreso
              </option>
            </select>
          </div>

          <div>
            <label className="block text-[9px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Monto (Gs)
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={draft.amount}
              placeholder={isMissingAmount ? 'Ingresar monto...' : '0'}
              onChange={(e) => setDraft((prev) => ({ ...prev, amount: e.target.value }))}
              className={cn(
                'w-full bg-slate-950 border rounded-xl px-3 py-2 text-xs text-white font-bold placeholder:text-slate-600 focus:outline-none focus:border-indigo-500/60',
                !hasValidAmount ? 'border-rose-500/50' : 'border-white/10'
              )}
            />
          </div>

          <div>
            <label className="block text-[9px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Categoría
            </label>
            <select
              value={draft.category}
              onChange={(e) => setDraft((prev) => ({ ...prev, category: e.target.value }))}
              className="w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-bold focus:outline-none focus:border-indigo-500/60"
            >
              {legacyCategory && (
                <option value={legacyCategory} className="bg-slate-900 text-white">
                  {legacyCategory}
                </option>
              )}
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat} className="bg-slate-900 text-white">
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[9px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Comercio (opcional)
            </label>
            <input
              type="text"
              value={draft.merchant}
              maxLength={100}
              onChange={(e) => setDraft((prev) => ({ ...prev, merchant: e.target.value }))}
              placeholder="Ej: Superseis, Stock..."
              className="w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-bold focus:outline-none focus:border-indigo-500/60"
            />
          </div>
        </div>
      </div>
    </CardWrapper>
  );
};

interface CreateFromInboundModalProps {
  message: InboundMessage | null;
  accounts: Account[];
  cards: Card[];
  onClose: () => void;
  onSave: (payload: TransactionPayload) => Promise<string | null>;
}

const CreateFromInboundModal: React.FC<CreateFromInboundModalProps> = ({
  message,
  accounts,
  cards,
  onClose,
  onSave,
}) => {
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('PYG');
  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [category, setCategory] = useState<string>('Varios');
  const [merchant, setMerchant] = useState('');
  const [accountId, setAccountId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (message) {
      setDescription(message.text.trim().slice(0, 200));
      setAmount('');
      setCurrency('PYG');
      setType('expense');
      setCategory('Varios');
      setMerchant('');
      setAccountId(accounts[0]?.id || cards[0]?.id || '');
      setFormError(null);
      setIsSaving(false);
    }
  }, [message, accounts, cards]);

  const parsedAmount = parseStrictAmount(amount);
  const hasValidAmount = parsedAmount !== null && parsedAmount > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || !message) return;
    setFormError(null);

    if (!description.trim()) {
      setFormError('Ingresa una descripción para el movimiento.');
      return;
    }
    if (!hasValidAmount || parsedAmount === null) {
      setFormError('Ingresa un monto numérico válido mayor a 0.');
      return;
    }
    if (!accountId) {
      setFormError('Selecciona una cuenta o tarjeta para registrar el movimiento.');
      return;
    }

    setIsSaving(true);
    try {
      const err = await onSave({
        amount: type === 'income' ? parsedAmount : -parsedAmount,
        currency: normalizeCurrency(currency),
        description: description.trim().slice(0, 200),
        category: category.trim() || 'Varios',
        merchant: merchant.trim().slice(0, 100) || undefined,
        type,
        accountId,
        tags: ['Radar'],
      });
      if (err) {
        setFormError(err);
      } else {
        onClose();
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(message)}
      onClose={onClose}
      title="Confirmar movimiento manual"
      error={formError}
    >
      {message && (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="bg-slate-950/70 border border-white/10 rounded-2xl p-3.5 space-y-1">
            <div className="flex items-center justify-between gap-2 text-[10px] font-black uppercase tracking-widest text-slate-500">
              <span>Mensaje original ({INBOUND_SOURCE_META[message.source]?.label || message.source})</span>
              {message.sender && <span className="text-indigo-400 truncate">{message.sender}</span>}
            </div>
            <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap break-words">
              {message.text}
            </p>
          </div>

          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
              Descripción
            </label>
            <input
              type="text"
              value={description}
              maxLength={200}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full bg-slate-950/50 border border-white/10 rounded-2xl p-3.5 text-sm text-white font-bold focus:outline-none focus:border-indigo-500/60"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
                Monto
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={amount}
                placeholder="Ingresar monto..."
                onChange={(e) => setAmount(e.target.value)}
                autoFocus
                className={cn(
                  'w-full bg-slate-950/50 border rounded-2xl p-3.5 text-sm text-white font-bold placeholder:text-slate-600 focus:outline-none focus:border-indigo-500/60',
                  !hasValidAmount ? 'border-rose-500/50' : 'border-white/10'
                )}
              />
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
                Moneda
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(normalizeCurrency(e.target.value))}
                className="w-full bg-slate-950/50 border border-white/10 rounded-2xl p-3.5 text-sm text-white font-bold focus:outline-none focus:border-indigo-500/60"
              >
                {CURRENCIES.map((cur) => (
                  <option key={cur} value={cur} className="bg-slate-900 text-white">
                    {cur}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
                Tipo
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value === 'income' ? 'income' : 'expense')}
                className="w-full bg-slate-950/50 border border-white/10 rounded-2xl p-3.5 text-sm text-white font-bold focus:outline-none focus:border-indigo-500/60"
              >
                <option value="expense" className="bg-slate-900 text-white">
                  Gasto
                </option>
                <option value="income" className="bg-slate-900 text-white">
                  Ingreso
                </option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
                Categoría
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-slate-950/50 border border-white/10 rounded-2xl p-3.5 text-sm text-white font-bold focus:outline-none focus:border-indigo-500/60"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat} className="bg-slate-900 text-white">
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
                Cuenta o Tarjeta
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full bg-slate-950/50 border border-white/10 rounded-2xl p-3.5 text-sm text-white font-bold focus:outline-none focus:border-indigo-500/60"
              >
                <option value="" className="bg-slate-900 text-slate-400">
                  Seleccionar...
                </option>
                {accounts.length > 0 && (
                  <optgroup label="Cuentas" className="bg-slate-900 text-slate-300">
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id} className="bg-slate-900 text-white">
                        {acc.name} ({formatMoney(acc.balance, acc.currency)})
                      </option>
                    ))}
                  </optgroup>
                )}
                {cards.length > 0 && (
                  <optgroup label="Tarjetas" className="bg-slate-900 text-slate-300">
                    {cards.map((card) => (
                      <option key={card.id} value={card.id} className="bg-slate-900 text-white">
                        Tarjeta: {card.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
                Comercio (opcional)
              </label>
              <input
                type="text"
                value={merchant}
                maxLength={100}
                placeholder="Ej: Superseis, BNF..."
                onChange={(e) => setMerchant(e.target.value)}
                className="w-full bg-slate-950/50 border border-white/10 rounded-2xl p-3.5 text-sm text-white font-bold placeholder:text-slate-600 focus:outline-none focus:border-indigo-500/60"
              />
            </div>
          </div>

          <div className="pt-2 flex gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={isSaving}
              className="flex-1"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="zap"
              icon={Zap}
              disabled={isSaving || !hasValidAmount || !accountId}
              className="flex-1"
            >
              {isSaving ? 'Guardando...' : 'Confirmar'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
};

export const RadarTab: React.FC<RadarTabProps> = ({
  pendingTransactions,
  inboundMessages,
  accounts,
  cards,
  benefits,
  manualScanText,
  isScanningManual,
  onManualScanTextChange,
  onManualScan,
  onConfirmPending,
  onRejectPending,
  onRetryInboundMessage,
  onDiscardInboundMessage,
  onCreateTransactionFromMessage,
  onOpenBenefitModal,
  onNotify,
}) => {
  const [inboundFilter, setInboundFilter] = useState<InboundFilter>('all');
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [discardingId, setDiscardingId] = useState<string | null>(null);
  const [creatingFromMessage, setCreatingFromMessage] = useState<InboundMessage | null>(null);

  const inboundCounts = useMemo(() => {
    const counts: Record<InboundFilter, number> = {
      all: inboundMessages.length,
      processed: 0,
      needs_amount: 0,
      not_understood: 0,
      duplicate: 0,
      ignored: 0,
    };
    for (const msg of inboundMessages) {
      if (msg.status in counts) {
        counts[msg.status] += 1;
      }
    }
    return counts;
  }, [inboundMessages]);

  const filteredInboundMessages = useMemo(() => {
    if (inboundFilter === 'all') return inboundMessages;
    return inboundMessages.filter((msg) => msg.status === inboundFilter);
  }, [inboundMessages, inboundFilter]);

  const handleRetryClick = async (msg: InboundMessage) => {
    if (retryingId) return;
    setRetryingId(msg.id);
    try {
      await onRetryInboundMessage(msg);
    } finally {
      setRetryingId(null);
    }
  };

  const handleDiscardClick = async (id: string) => {
    if (discardingId) return;
    setDiscardingId(id);
    try {
      await onDiscardInboundMessage(id);
    } finally {
      setDiscardingId(null);
    }
  };

  return (
    <motion.div
      key="radar"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="space-y-6"
    >
      <div className="bg-amber-400/5 border border-amber-400/10 rounded-3xl p-6 flex items-start gap-5 backdrop-blur-2xl relative overflow-hidden group">
        <div className="absolute top-0 left-0 w-1 h-full bg-amber-400" />
        <div className="bg-amber-400/20 p-3 rounded-2xl text-amber-400 shadow-[0_0_15px_rgba(251,191,36,0.2)]">
          <Radar size={24} className="fill-amber-400/30" />
        </div>
        <div>
          <h3 className="font-black text-amber-400 uppercase tracking-[0.2em] text-xs mb-1">
            Radar <span className="font-light">Sincronizado</span>
          </h3>
          <p className="text-slate-400 text-sm leading-relaxed">
            He detectado movimientos en tu flujo de datos asíncronos.{' '}
            <span className="text-white font-bold">Valida estas transacciones</span> para auditar tu
            patrimonio en tiempo real.
          </p>
        </div>
      </div>

      {/* Manual Scan Section */}
      <div className="bg-slate-900/40 backdrop-blur-xl border border-white/5 rounded-3xl p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="bg-indigo-600/20 p-2 rounded-xl text-indigo-400 border border-indigo-600/20">
            <Zap size={20} />
          </div>
          <h3 className="font-black text-white uppercase tracking-[0.2em] text-xs">
            Escaneo <span className="font-light">Manual de Texto</span>
          </h3>
        </div>
        <div className="flex flex-col gap-3">
          <textarea
            value={manualScanText}
            onChange={(e) => onManualScanTextChange(e.target.value)}
            placeholder="Pega aquí el texto de tu SMS o notificación..."
            className="w-full h-24 bg-slate-950 border border-white/5 rounded-2xl p-4 text-sm text-slate-300 focus:outline-none focus:border-indigo-500/50 transition-all resize-none"
          />
          <Button
            variant="zap"
            icon={isScanningManual ? undefined : Zap}
            onClick={onManualScan}
            disabled={isScanningManual || !manualScanText.trim()}
            className="w-full"
          >
            {isScanningManual ? 'Procesando con IA...' : 'Detectar Movimiento'}
          </Button>
        </div>
      </div>

      <div className="space-y-4">
        {pendingTransactions.map((pending) => (
          <PendingTransactionCard
            key={pending.id}
            pending={pending}
            accounts={accounts}
            cards={cards}
            onConfirm={onConfirmPending}
            onReject={onRejectPending}
            onNotify={onNotify}
          />
        ))}
        {pendingTransactions.length === 0 && (
          <div className="text-center py-16">
            <div className="bg-slate-900/60 border border-white/5 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 text-emerald-400">
              <Check size={32} />
            </div>
            <h3 className="text-xl font-bold text-white">Todo al día</h3>
            <p className="text-slate-500 text-sm">No hay transacciones pendientes de validación.</p>
          </div>
        )}
      </div>

      {/* Inbound Messages Inbox */}
      <div className="pt-10 border-t border-white/5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-1 h-5 bg-indigo-500 rounded-full" />
            <div>
              <h3 className="text-xs font-black text-white uppercase tracking-[0.2em]">
                Mensajes <span className="font-light">recibidos</span>
              </h3>
              <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">
                Últimos 50 SMS, notificaciones y correos capturados por el Radar
              </p>
            </div>
          </div>
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest bg-white/5 border border-white/5 px-3 py-1.5 rounded-xl self-start sm:self-auto">
            {inboundMessages.length} en bandeja
          </span>
        </div>

        {/* Status Filters */}
        <div className="flex flex-wrap gap-2">
          {INBOUND_FILTERS.map((filterItem) => {
            const active = inboundFilter === filterItem.key;
            const count = inboundCounts[filterItem.key];
            return (
              <button
                key={filterItem.key}
                type="button"
                onClick={() => setInboundFilter(filterItem.key)}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all flex items-center gap-1.5',
                  active
                    ? 'bg-indigo-600/20 text-indigo-300 border-indigo-500/40'
                    : 'bg-slate-900/50 text-slate-400 border-white/5 hover:text-white hover:bg-white/5'
                )}
              >
                <span>{filterItem.label}</span>
                <span
                  className={cn(
                    'px-1.5 py-0.5 rounded-md text-[9px]',
                    active ? 'bg-indigo-500/30 text-indigo-200' : 'bg-white/5 text-slate-500'
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Messages List */}
        {filteredInboundMessages.length === 0 ? (
          <div className="bg-slate-900/40 border border-white/5 rounded-3xl p-10 text-center">
            <div className="bg-white/5 w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-3 text-slate-500">
              <Inbox size={22} />
            </div>
            <p className="text-sm font-bold text-slate-300">
              {inboundMessages.length === 0
                ? 'Todavía no llegaron mensajes al Radar.'
                : 'No hay mensajes con el filtro seleccionado.'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Cada SMS, notificación o correo que entre por los webhooks quedará registrado aquí.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredInboundMessages.map((msg) => {
              const statusMeta = INBOUND_STATUS_META[msg.status] || INBOUND_STATUS_META.not_understood;
              const sourceMeta = INBOUND_SOURCE_META[msg.source] || INBOUND_SOURCE_META.sms;
              const SourceIcon = sourceMeta.icon;
              const isRetrying = retryingId === msg.id;
              const isDiscarding = discardingId === msg.id;

              return (
                <div
                  key={msg.id}
                  className="bg-slate-900/40 backdrop-blur-xl border border-white/5 rounded-3xl p-5 space-y-3 transition-all hover:border-white/10"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'text-[10px] font-black px-2.5 py-0.5 rounded-lg uppercase tracking-widest border',
                          statusMeta.badgeClass
                        )}
                      >
                        {statusMeta.label}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-slate-300 bg-white/5 border border-white/5 px-2 py-0.5 rounded-lg">
                        <SourceIcon size={11} className="text-indigo-400" />
                        {sourceMeta.label}
                      </span>
                      {msg.sender && (
                        <span className="text-[11px] font-bold text-indigo-300 bg-indigo-500/10 border border-indigo-500/20 px-2 py-0.5 rounded-lg max-w-[200px] truncate">
                          {msg.sender}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                      {formatInboundTimestamp(msg.receivedAt)}
                    </span>
                  </div>

                  <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap break-words bg-slate-950/60 border border-white/5 rounded-2xl p-3.5">
                    {msg.text}
                  </p>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <Button
                      variant="secondary"
                      icon={Plus}
                      onClick={() => setCreatingFromMessage(msg)}
                      disabled={isRetrying || isDiscarding}
                      className="text-[10px] font-black uppercase tracking-widest py-1.5 px-3"
                    >
                      Crear movimiento
                    </Button>
                    <Button
                      variant="primary"
                      icon={isRetrying ? Loader2 : RefreshCw}
                      onClick={() => handleRetryClick(msg)}
                      disabled={Boolean(retryingId) || isDiscarding}
                      className="text-[10px] font-black uppercase tracking-widest py-1.5 px-3"
                    >
                      {isRetrying ? 'Analizando...' : 'Reintentar con IA'}
                    </Button>
                    <Button
                      variant="ghost"
                      icon={Ban}
                      onClick={() => handleDiscardClick(msg.id)}
                      disabled={msg.status === 'ignored' || isRetrying || isDiscarding}
                      className="text-[10px] font-black uppercase tracking-widest py-1.5 px-3 text-rose-400 hover:bg-rose-500/10"
                    >
                      {isDiscarding ? 'Descartando...' : 'Descartar'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Benefits Section */}
      <div className="pt-10 border-t border-white/5">
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-3">
            <div className="w-1 h-5 bg-emerald-500 rounded-full" />
            <div>
              <h3 className="text-xs font-black text-white uppercase tracking-[0.2em]">
                Logística <span className="font-light">de Beneficios</span>
              </h3>
              <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">
                Oportunidades de ahorro técnico
              </p>
            </div>
          </div>
          <Button
            variant="ghost"
            className="text-[10px] font-black uppercase tracking-widest py-1 border border-white/5"
            icon={Plus}
            onClick={() => onOpenBenefitModal(null)}
          >
            Insertar
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {benefits.map((benefit) => (
            <motion.div
              key={benefit.id}
              whileHover={{ y: -5, borderColor: 'rgba(99, 102, 241, 0.4)' }}
              onClick={() => onOpenBenefitModal(benefit)}
              className="cursor-pointer bg-slate-900/40 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-2xl transition-all relative overflow-hidden group"
            >
              <div className="absolute top-0 right-0 w-20 h-20 bg-emerald-500/10 rounded-bl-[60px] flex items-start justify-end p-4">
                <Zap className="text-emerald-500/20 fill-emerald-500/10" size={24} />
              </div>

              <div className="flex items-center gap-2 mb-3">
                <span className="bg-emerald-500/10 text-emerald-400 text-[10px] font-black px-2 py-1 rounded-full border border-emerald-500/10">
                  {benefit.discount}% OFF
                </span>
                <span className="text-slate-500 text-[10px] font-black uppercase tracking-widest">
                  {benefit.bank}
                </span>
              </div>

              <h4 className="font-black text-white mb-1 group-hover:text-indigo-400 transition-colors uppercase tracking-[0.05em] text-xs leading-tight">
                {benefit.title}
              </h4>
              <p className="text-[11px] text-slate-400 line-clamp-2 mb-4 leading-relaxed">
                {benefit.description}
              </p>

              <div className="flex flex-wrap gap-1 mt-auto">
                {benefit.days.map((day) => (
                  <span
                    key={day}
                    className="text-[8px] font-black bg-white/5 text-slate-500 px-1.5 py-0.5 rounded uppercase border border-white/5"
                  >
                    {day}
                  </span>
                ))}
              </div>
            </motion.div>
          ))}
          {benefits.length === 0 && (
            <div className="col-span-full text-center py-10 bg-slate-900/40 rounded-3xl border border-dashed border-white/10">
              <p className="text-slate-400 text-sm">
                No tienes beneficios cargados. ¡Aprovecha los descuentos de tus tarjetas!
              </p>
            </div>
          )}
        </div>
      </div>

      <CreateFromInboundModal
        message={creatingFromMessage}
        accounts={accounts}
        cards={cards}
        onClose={() => setCreatingFromMessage(null)}
        onSave={onCreateTransactionFromMessage}
      />
    </motion.div>
  );
};
