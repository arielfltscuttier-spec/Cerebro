import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  PieChart as PieChartIcon,
  Plus,
  Radar,
  Store,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import type { Account, Benefit, Card, PendingTransaction } from '../../types';
import type { ConfirmPendingOptions } from '../../lib/services';
import { CATEGORIES } from '../../lib/categories';
import { cn, formatGs, formatMoney, parseStrictAmount } from '../../lib/format';
import { CardWrapper } from '../ui/CardWrapper';
import { Button } from '../ui/Button';

interface RadarTabProps {
  pendingTransactions: PendingTransaction[];
  accounts: Account[];
  cards: Card[];
  benefits: Benefit[];
  manualScanText: string;
  isScanningManual: boolean;
  onManualScanTextChange: (value: string) => void;
  onManualScan: () => void;
  onConfirmPending: (pending: PendingTransaction, options: ConfirmPendingOptions) => Promise<void>;
  onRejectPending: (id: string) => Promise<void>;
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
  const [draft, setDraft] = useState<PendingDraft>(() => ({
    target: resolveInitialTarget(pending, accounts, cards),
    type: pending.amount >= 0 ? 'income' : 'expense',
    amount: String(Math.abs(pending.amount)),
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
  const signedPreview =
    parsedMagnitude !== null
      ? draft.type === 'income'
        ? parsedMagnitude
        : -parsedMagnitude
      : pending.amount;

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
    if (amountVal === null) {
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
    <CardWrapper className="border-l-4 border-l-amber-400 group">
      <div className="flex flex-col gap-5">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-2">
              <span className="bg-amber-400/20 text-amber-400 text-[10px] font-black px-2 py-0.5 rounded uppercase tracking-widest border border-amber-400/20">
                Pendiente
              </span>
              <span className="text-slate-500 text-[10px] font-bold uppercase tracking-widest">
                {format(parseISO(pending.date), 'HH:mm')}
              </span>
            </div>
            <h4 className="text-xl font-black text-white mb-1 uppercase tracking-tight">
              {signedPreview < 0 ? '- ' : '+ '}
              {formatGs(Math.abs(signedPreview))}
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
              disabled={isSubmitting}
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
              value={draft.amount}
              onChange={(e) => setDraft((prev) => ({ ...prev, amount: e.target.value }))}
              className="w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-bold focus:outline-none focus:border-indigo-500/60"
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

export const RadarTab: React.FC<RadarTabProps> = ({
  pendingTransactions,
  accounts,
  cards,
  benefits,
  manualScanText,
  isScanningManual,
  onManualScanTextChange,
  onManualScan,
  onConfirmPending,
  onRejectPending,
  onOpenBenefitModal,
  onNotify,
}) => (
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
        <div className="text-center py-20">
          <div className="bg-slate-100 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 text-slate-400">
            <Check size={32} />
          </div>
          <h3 className="text-xl font-bold text-slate-800">Todo al día</h3>
          <p className="text-slate-500">No hay transacciones pendientes de validación.</p>
        </div>
      )}
    </div>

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
          <div className="col-span-full text-center py-10 bg-slate-50 rounded-3xl border-2 border-dashed border-slate-200">
            <p className="text-slate-400 text-sm">
              No tienes beneficios cargados. ¡Aprovecha los descuentos de tus tarjetas!
            </p>
          </div>
        )}
      </div>
    </div>
  </motion.div>
);
