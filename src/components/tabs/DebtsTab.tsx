import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  Check,
  HandCoins,
  Percent,
  Plus,
  ScanLine,
} from 'lucide-react';
import type { Account, Debt, DebtDirection, FxRates } from '../../types';
import {
  cn,
  formatGs,
  formatMoney,
  normalizeCurrency,
  parseStrictAmount,
  toPYG,
} from '../../lib/format';
import { CardWrapper } from '../ui/CardWrapper';
import { Button } from '../ui/Button';

interface DebtsTabProps {
  debts: Debt[];
  accounts: Account[];
  fxRates: FxRates;
  onOpenDebtModal: (debt?: Debt | null, defaultDirection?: DebtDirection) => void;
  onOpenImportModal: () => void;
  onRecordDebtPayment: (debt: Debt, amount: number, accountId: string) => Promise<void>;
  onNotify: (message: string, variant?: 'success' | 'error' | 'info') => void;
}

export const DebtsTab: React.FC<DebtsTabProps> = ({
  debts,
  accounts,
  fxRates,
  onOpenDebtModal,
  onOpenImportModal,
  onRecordDebtPayment,
  onNotify,
}) => {
  const [activePayDebtId, setActivePayDebtId] = useState<string | null>(null);
  const [payAmountInput, setPayAmountInput] = useState<string>('');
  const [payAccountId, setPayAccountId] = useState<string>('');
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const iOweDebts = useMemo(
    () =>
      debts
        .filter((d) => d.direction === 'i_owe')
        .sort((a, b) => {
          if (a.balance <= 0 && b.balance > 0) return 1;
          if (a.balance > 0 && b.balance <= 0) return -1;
          return toPYG(b.balance, b.currency, fxRates) - toPYG(a.balance, a.currency, fxRates);
        }),
    [debts, fxRates]
  );

  const owedToMeDebts = useMemo(
    () =>
      debts
        .filter((d) => d.direction === 'owed_to_me')
        .sort((a, b) => {
          if (a.balance <= 0 && b.balance > 0) return 1;
          if (a.balance > 0 && b.balance <= 0) return -1;
          return toPYG(b.balance, b.currency, fxRates) - toPYG(a.balance, a.currency, fxRates);
        }),
    [debts, fxRates]
  );

  const totalIOwe = useMemo(
    () => iOweDebts.reduce((acc, d) => acc + toPYG(d.balance, d.currency, fxRates), 0),
    [iOweDebts, fxRates]
  );

  const totalOwedToMe = useMemo(
    () => owedToMeDebts.reduce((acc, d) => acc + toPYG(d.balance, d.currency, fxRates), 0),
    [owedToMeDebts, fxRates]
  );

  const netPosition = totalOwedToMe - totalIOwe;

  const openInlinePayment = (debt: Debt) => {
    const suggested =
      debt.installmentAmount && debt.installmentAmount > 0
        ? Math.min(debt.installmentAmount, debt.balance)
        : debt.balance;
    setActivePayDebtId(debt.id);
    setPayAmountInput(String(suggested));
    setPayAccountId((prev) =>
      prev && accounts.some((a) => a.id === prev) ? prev : (accounts[0]?.id ?? '')
    );
  };

  const handleConfirmPayment = async (debt: Debt) => {
    if (submittingId) return;
    const parsedAmount = parseStrictAmount(payAmountInput, { allowZero: false });
    if (parsedAmount === null) {
      onNotify('Ingresa un monto válido mayor a cero.', 'error');
      return;
    }
    const chosenAcc =
      payAccountId && accounts.some((a) => a.id === payAccountId)
        ? payAccountId
        : (accounts[0]?.id ?? '');
    if (!chosenAcc) {
      onNotify('Primero crea una cuenta para registrar el pago o cobro.', 'error');
      return;
    }

    setSubmittingId(debt.id);
    try {
      await onRecordDebtPayment(debt, parsedAmount, chosenAcc);
      setActivePayDebtId(null);
      setPayAmountInput('');
    } finally {
      setSubmittingId(null);
    }
  };

  const renderDebtCard = (debt: Debt) => {
    const cur = normalizeCurrency(debt.currency);
    const balancePyg = toPYG(debt.balance, cur, fxRates);
    const principalPyg = toPYG(debt.principal, cur, fxRates);
    const paidAmount = Math.max(debt.principal - debt.balance, 0);
    const progressPct =
      debt.principal > 0 ? Math.min(Math.max((paidAmount / debt.principal) * 100, 0), 100) : 100;
    const isSettled = debt.balance <= 0;
    const isIOwe = debt.direction === 'i_owe';
    const isPaying = activePayDebtId === debt.id;

    return (
      <div
        key={debt.id}
        className={cn(
          'p-5 rounded-3xl border transition-all flex flex-col gap-4',
          isSettled
            ? 'bg-emerald-500/5 border-emerald-500/20 opacity-75'
            : isIOwe
              ? 'bg-slate-900/50 border-white/5 hover:border-rose-500/30'
              : 'bg-slate-900/50 border-white/5 hover:border-emerald-500/30'
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div
            onClick={() => onOpenDebtModal(debt)}
            className="flex items-start gap-3 cursor-pointer group min-w-0 flex-1"
          >
            <div
              className={cn(
                'p-2.5 rounded-xl border shrink-0',
                isSettled
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25'
                  : isIOwe
                    ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                    : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
              )}
            >
              {isIOwe ? <ArrowUpRight size={18} /> : <ArrowDownLeft size={18} />}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-black text-white uppercase tracking-tight group-hover:text-indigo-400 transition-colors truncate">
                  {debt.name}
                </p>
                {isSettled && (
                  <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full border bg-emerald-500/15 text-emerald-300 border-emerald-500/30">
                    Saldado
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 font-bold mt-0.5 truncate">
                {debt.counterparty}
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                {debt.installmentsTotal !== undefined && (
                  <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg bg-white/5 text-slate-300 border border-white/10">
                    Cuota {debt.installmentsPaid ?? 0}/{debt.installmentsTotal}
                  </span>
                )}
                {debt.dueDay !== undefined && (
                  <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                    <Calendar size={10} />
                    Día {debt.dueDay}
                  </span>
                )}
                {debt.interestRate !== undefined && (
                  <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg bg-amber-400/10 text-amber-300 border border-amber-400/20">
                    <Percent size={10} />
                    {debt.interestRate}% anual
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="text-right shrink-0">
            <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest">
              Saldo Pendiente
            </p>
            <p
              className={cn(
                'text-lg font-black tracking-tight',
                isSettled ? 'text-emerald-400' : isIOwe ? 'text-rose-400' : 'text-emerald-400'
              )}
            >
              {formatGs(balancePyg)}
            </p>
            {cur !== 'PYG' && (
              <p className="text-[10px] font-bold text-slate-400">
                ({formatMoney(debt.balance, cur)})
              </p>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="space-y-1.5">
          <div className="w-full bg-white/5 h-2 rounded-full overflow-hidden border border-white/5">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${progressPct}%` }}
              className={cn(
                'h-full transition-all duration-700',
                isSettled ? 'bg-emerald-500' : isIOwe ? 'bg-indigo-500' : 'bg-emerald-500'
              )}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold text-slate-400">
            <span>{Math.round(progressPct)}% {isIOwe ? 'amortizado' : 'cobrado'}</span>
            <span>
              Original: {formatGs(principalPyg)}
              {cur !== 'PYG' ? ` (${formatMoney(debt.principal, cur)})` : ''}
            </span>
          </div>
          {debt.installmentAmount !== undefined && !isSettled && (
            <p className="text-[10px] font-bold text-indigo-300">
              Cuota estimada: {formatGs(toPYG(debt.installmentAmount, cur, fxRates))}
              {cur !== 'PYG' ? ` (${formatMoney(debt.installmentAmount, cur)})` : ''}
            </p>
          )}
          {debt.notes && (
            <p className="text-xs text-slate-400 italic pt-1">{debt.notes}</p>
          )}
        </div>

        {/* Inline Payment / Collection Form */}
        {isPaying && !isSettled && (
          <div className="pt-3 border-t border-white/10 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[9px] font-black text-slate-500 uppercase tracking-widest mb-1">
                  Monto ({cur})
                </label>
                <input
                  type="number"
                  step="any"
                  value={payAmountInput}
                  onChange={(e) => setPayAmountInput(e.target.value)}
                  className="w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-bold focus:outline-none focus:border-indigo-500/60"
                />
              </div>
              <div>
                <label className="block text-[9px] font-black text-slate-500 uppercase tracking-widest mb-1">
                  {isIOwe ? 'Cuenta de pago' : 'Cuenta de ingreso'}
                </label>
                <select
                  value={payAccountId}
                  onChange={(e) => setPayAccountId(e.target.value)}
                  className="w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-bold focus:outline-none focus:border-indigo-500/60"
                >
                  {accounts.length === 0 && (
                    <option value="" className="bg-slate-900 text-slate-400">
                      Sin cuentas disponibles
                    </option>
                  )}
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id} className="bg-slate-900 text-white">
                      {acc.name} ({formatMoney(acc.balance, acc.currency)})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="ghost"
                onClick={() => setActivePayDebtId(null)}
                disabled={submittingId === debt.id}
                className="text-[10px] font-black uppercase tracking-widest py-2 px-3"
              >
                Cancelar
              </Button>
              <Button
                variant="success"
                icon={Check}
                disabled={submittingId === debt.id || accounts.length === 0}
                onClick={() => handleConfirmPayment(debt)}
                className="text-[10px] font-black uppercase tracking-widest py-2 px-4"
              >
                {submittingId === debt.id
                  ? 'Registrando...'
                  : isIOwe
                    ? 'Confirmar pago'
                    : 'Confirmar cobro'}
              </Button>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        {!isPaying && (
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/5">
            <button
              type="button"
              onClick={() => onOpenDebtModal(debt)}
              className="text-[10px] font-bold uppercase tracking-widest text-slate-400 hover:text-white px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 transition-colors"
            >
              Editar
            </button>
            {!isSettled && (
              <Button
                variant={isIOwe ? 'primary' : 'success'}
                icon={Check}
                onClick={() => openInlinePayment(debt)}
                className="text-[10px] font-black uppercase tracking-widest py-2 px-4"
              >
                {isIOwe ? 'Registrar pago' : 'Registrar cobro'}
              </Button>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <motion.div
      key="debts"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="space-y-8"
    >
      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <CardWrapper className="bg-slate-900/60 border-white/5">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-1 h-3 bg-rose-500 rounded-full" />
            <p className="text-slate-500 text-[10px] font-black uppercase tracking-widest">
              Total <span className="font-light">que debo</span>
            </p>
          </div>
          <h3 className="text-3xl font-black text-rose-400 tracking-tight">
            {formatGs(totalIOwe)}
          </h3>
          <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider mt-2">
            {iOweDebts.filter((d) => d.balance > 0).length} deuda(s) activa(s)
          </p>
        </CardWrapper>

        <CardWrapper className="bg-slate-900/60 border-white/5">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-1 h-3 bg-emerald-500 rounded-full" />
            <p className="text-slate-500 text-[10px] font-black uppercase tracking-widest">
              Total <span className="font-light">que me deben</span>
            </p>
          </div>
          <h3 className="text-3xl font-black text-emerald-400 tracking-tight">
            {formatGs(totalOwedToMe)}
          </h3>
          <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider mt-2">
            {owedToMeDebts.filter((d) => d.balance > 0).length} préstamo(s) por cobrar
          </p>
        </CardWrapper>

        <CardWrapper className="bg-slate-900/60 border-white/5">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-1 h-3 bg-indigo-500 rounded-full" />
            <p className="text-slate-500 text-[10px] font-black uppercase tracking-widest">
              Posición <span className="font-light">Neta</span>
            </p>
          </div>
          <h3
            className={cn(
              'text-3xl font-black tracking-tight',
              netPosition >= 0 ? 'text-emerald-400' : 'text-white'
            )}
          >
            {netPosition > 0 ? '+' : ''}
            {formatGs(netPosition)}
          </h3>
          <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider mt-2">
            Por cobrar menos deudas
          </p>
        </CardWrapper>
      </div>

      {/* Lo que debo */}
      <CardWrapper
        title="Lo que debo"
        subtitle="Préstamos bancarios, cuotas y compromisos personales"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-rose-500/10 text-rose-400 border border-rose-500/20">
              <HandCoins size={16} />
            </div>
            <p className="text-[10px] text-slate-400 font-black uppercase tracking-[0.2em]">
              Pasivos y Cuotas
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              icon={ScanLine}
              onClick={onOpenImportModal}
              className="text-[10px] font-black uppercase tracking-widest py-1.5 border border-indigo-500/20 text-indigo-300 hover:bg-indigo-500/10"
            >
              Importar desde captura
            </Button>
            <Button
              variant="ghost"
              icon={Plus}
              onClick={() => onOpenDebtModal(null, 'i_owe')}
              className="text-[10px] font-black uppercase tracking-widest py-1.5 border border-white/5"
            >
              Nueva Deuda
            </Button>
          </div>
        </div>

        {iOweDebts.length > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {iOweDebts.map(renderDebtCard)}
          </div>
        ) : (
          <div className="text-center py-8 border-2 border-dashed border-white/5 rounded-2xl">
            <p className="text-xs text-slate-400 mb-3">
              No tienes deudas registradas. Agrega préstamos, cuotas o saldos pendientes.
            </p>
            <Button
              variant="secondary"
              icon={Plus}
              onClick={() => onOpenDebtModal(null, 'i_owe')}
              className="mx-auto text-xs font-bold"
            >
              Registrar deuda
            </Button>
          </div>
        )}
      </CardWrapper>

      {/* Lo que me deben */}
      <CardWrapper
        title="Lo que me deben"
        subtitle="Dinero prestado a terceros y cuentas por cobrar"
      >
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <HandCoins size={16} />
            </div>
            <p className="text-[10px] text-slate-400 font-black uppercase tracking-[0.2em]">
              Préstamos Otorgados
            </p>
          </div>
          <Button
            variant="ghost"
            icon={Plus}
            onClick={() => onOpenDebtModal(null, 'owed_to_me')}
            className="text-[10px] font-black uppercase tracking-widest py-1.5 border border-white/5"
          >
            Nuevo Préstamo
          </Button>
        </div>

        {owedToMeDebts.length > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {owedToMeDebts.map(renderDebtCard)}
          </div>
        ) : (
          <div className="text-center py-8 border-2 border-dashed border-white/5 rounded-2xl">
            <p className="text-xs text-slate-400 mb-3">
              No tienes préstamos por cobrar registrados.
            </p>
            <Button
              variant="secondary"
              icon={Plus}
              onClick={() => onOpenDebtModal(null, 'owed_to_me')}
              className="mx-auto text-xs font-bold"
            >
              Registrar préstamo otorgado
            </Button>
          </div>
        )}
      </CardWrapper>
    </motion.div>
  );
};
