import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Calendar, Check, Gauge, Plus, ShieldCheck, Target, Wallet } from 'lucide-react';
import { differenceInCalendarDays, format, parseISO, startOfDay } from 'date-fns';
import type { Account, Budget, Envelope, FxRates, SavingsGoal, Transaction } from '../../types';
import { getMonthlyExpensesByCategory, normalizeText } from '../../lib/alerts';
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

interface EnvelopesTabProps {
  envelopes: Envelope[];
  budgets: Budget[];
  savingsGoals: SavingsGoal[];
  accounts: Account[];
  allTransactions: Transaction[];
  fxRates: FxRates;
  onOpenEnvelopeModal: (envelope?: Envelope | null) => void;
  onOpenBudgetModal: (budget?: Budget | null) => void;
  onOpenSavingsGoalModal: (goal?: SavingsGoal | null) => void;
  onContributeSavingsGoal: (goal: SavingsGoal, amount: number) => Promise<void>;
  onNotify: (message: string, variant?: 'success' | 'error' | 'info') => void;
}

export const EnvelopesTab: React.FC<EnvelopesTabProps> = ({
  envelopes,
  budgets,
  savingsGoals,
  accounts,
  allTransactions,
  fxRates,
  onOpenEnvelopeModal,
  onOpenBudgetModal,
  onOpenSavingsGoalModal,
  onContributeSavingsGoal,
  onNotify,
}) => {
  const [contributingGoalId, setContributingGoalId] = useState<string | null>(null);
  const [contributionInput, setContributionInput] = useState<string>('');
  const [submittingGoalId, setSubmittingGoalId] = useState<string | null>(null);

  const accountNameById = useMemo(
    () => new Map(accounts.map((a) => [a.id, a.name])),
    [accounts]
  );

  const spentByCategory = useMemo(() => {
    const now = new Date();
    return getMonthlyExpensesByCategory(
      allTransactions,
      now.getFullYear(),
      now.getMonth(),
      fxRates
    );
  }, [allTransactions, fxRates]);

  const sortedBudgets = useMemo(
    () =>
      budgets
        .filter((b) => normalizeText(b.category || '') !== 'ahorro')
        .sort((a, b) => {
          const pctA = a.monthlyLimit > 0 ? (spentByCategory[a.category] || 0) / a.monthlyLimit : 0;
          const pctB = b.monthlyLimit > 0 ? (spentByCategory[b.category] || 0) / b.monthlyLimit : 0;
          return pctB - pctA;
        }),
    [budgets, spentByCategory]
  );

  const sortedGoals = useMemo(
    () => [...savingsGoals].sort((a, b) => a.targetDate.localeCompare(b.targetDate)),
    [savingsGoals]
  );

  const today = startOfDay(new Date());

  const getGoalStats = (goal: SavingsGoal) => {
    const remaining = Math.max(goal.targetAmount - goal.currentAmount, 0);
    let daysLeft = 0;
    let formattedDate = goal.targetDate;
    try {
      const target = startOfDay(parseISO(goal.targetDate));
      daysLeft = differenceInCalendarDays(target, today);
      formattedDate = format(target, 'dd/MM/yyyy');
    } catch {
      // Keep raw targetDate
    }
    const monthsLeft = Math.max(1, Math.ceil(Math.max(daysLeft, 1) / 30.4375));
    const monthlyNeeded = remaining > 0 ? remaining / monthsLeft : 0;
    const isPastDue = daysLeft < 0 && remaining > 0;
    return { remaining, daysLeft, monthsLeft, monthlyNeeded, formattedDate, isPastDue };
  };

  const openContribute = (goal: SavingsGoal) => {
    const { remaining, monthlyNeeded } = getGoalStats(goal);
    const cur = normalizeCurrency(goal.currency);
    const suggested =
      remaining <= 0
        ? 0
        : cur === 'PYG'
          ? Math.min(Math.ceil(monthlyNeeded), remaining)
          : Math.min(Math.round(monthlyNeeded * 100) / 100, remaining);
    setContributingGoalId(goal.id);
    setContributionInput(suggested > 0 ? String(suggested) : '');
  };

  const handleConfirmContribution = async (goal: SavingsGoal) => {
    if (submittingGoalId) return;
    const parsed = parseStrictAmount(contributionInput, { allowZero: false });
    if (parsed === null) {
      onNotify('Ingresa un monto de aporte válido mayor a cero.', 'error');
      return;
    }

    setSubmittingGoalId(goal.id);
    try {
      await onContributeSavingsGoal(goal, parsed);
      setContributingGoalId(null);
      setContributionInput('');
    } finally {
      setSubmittingGoalId(null);
    }
  };

  return (
    <motion.div
      key="envelopes"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="space-y-8"
    >
      <div className="bg-white/5 border border-white/10 rounded-3xl p-6 backdrop-blur-3xl relative overflow-hidden group">
        <div className="absolute top-0 left-0 w-1 h-full bg-indigo-600" />
        <div className="flex items-center gap-3 mb-4">
          <div className="bg-indigo-600/20 p-2 rounded-xl text-indigo-400 border border-indigo-600/20">
            <ShieldCheck size={20} />
          </div>
          <h3 className="font-black text-white uppercase tracking-[0.2em] text-xs">
            Protocolo <span className="font-light">Base Cero: El Blindaje</span>
          </h3>
        </div>
        <p className="text-slate-400 text-sm leading-relaxed">
          Estos fondos ya están comprometidos para obligaciones contractuales e imprevistos. El{' '}
          <span className="text-indigo-400 font-bold uppercase tracking-widest text-[10px]">
            Patrimonio Libre
          </span>{' '}
          que visualizas es la liquidez real disponible para el ciclo actual.
        </p>
      </div>

      {/* Metas de Ahorro */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="bg-emerald-500/15 p-2 rounded-xl text-emerald-400 border border-emerald-500/20">
              <Target size={18} />
            </div>
            <div>
              <h3 className="text-xs font-black text-white uppercase tracking-[0.2em]">
                Metas <span className="font-light">de Ahorro</span>
              </h3>
              <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">
                Objetivos con fecha límite y cuota mensual sugerida
              </p>
            </div>
          </div>
          <Button
            variant="ghost"
            icon={Plus}
            onClick={() => onOpenSavingsGoalModal(null)}
            className="text-[10px] font-black uppercase tracking-widest py-1.5 border border-white/5"
          >
            Nueva Meta
          </Button>
        </div>

        {sortedGoals.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {sortedGoals.map((goal) => {
              const cur = normalizeCurrency(goal.currency);
              const { remaining, monthsLeft, monthlyNeeded, formattedDate, isPastDue } =
                getGoalStats(goal);
              const rawPct =
                goal.targetAmount > 0 ? (goal.currentAmount / goal.targetAmount) * 100 : 100;
              const barPct = Math.min(rawPct, 100);
              const isCompleted = remaining <= 0;
              const linkedAccountName = goal.accountId ? accountNameById.get(goal.accountId) : null;
              const isContributing = contributingGoalId === goal.id;

              return (
                <CardWrapper
                  key={goal.id}
                  className={cn(
                    'transition-all',
                    isCompleted
                      ? 'border-emerald-500/30 bg-emerald-500/5'
                      : 'hover:border-indigo-500/30'
                  )}
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div
                        onClick={() => onOpenSavingsGoalModal(goal)}
                        className="cursor-pointer group min-w-0 flex-1"
                      >
                        <p className="text-sm font-black text-white uppercase tracking-tight group-hover:text-indigo-400 transition-colors truncate">
                          {goal.name}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider',
                              isPastDue ? 'text-rose-400' : 'text-slate-400'
                            )}
                          >
                            <Calendar size={11} />
                            Meta: {formattedDate}
                          </span>
                          {linkedAccountName && (
                            <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-lg bg-white/5 text-slate-300 border border-white/10">
                              <Wallet size={10} />
                              {linkedAccountName}
                            </span>
                          )}
                        </div>
                      </div>
                      <span
                        className={cn(
                          'text-[10px] font-black px-2.5 py-1 rounded-full uppercase tracking-widest border shrink-0',
                          isCompleted
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-indigo-500/15 text-indigo-300 border-indigo-500/20'
                        )}
                      >
                        {Math.round(rawPct)}%
                      </span>
                    </div>

                    <div className="flex justify-between items-end gap-3">
                      <div>
                        <p className="text-[10px] text-slate-500 uppercase font-black tracking-widest">
                          Ahorrado
                        </p>
                        <p className="text-xl font-black text-white">
                          {formatGs(toPYG(goal.currentAmount, cur, fxRates))}
                        </p>
                        {cur !== 'PYG' && (
                          <p className="text-[10px] font-bold text-slate-400">
                            ({formatMoney(goal.currentAmount, cur)})
                          </p>
                        )}
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] text-slate-500 uppercase font-black tracking-widest">
                          Objetivo
                        </p>
                        <p className="text-base font-bold text-slate-300">
                          {formatGs(toPYG(goal.targetAmount, cur, fxRates))}
                        </p>
                        {cur !== 'PYG' && (
                          <p className="text-[10px] font-bold text-slate-400">
                            ({formatMoney(goal.targetAmount, cur)})
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="w-full bg-white/5 h-2.5 rounded-full overflow-hidden border border-white/5">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${barPct}%` }}
                        className={cn(
                          'h-full transition-all duration-700',
                          isCompleted ? 'bg-emerald-500' : 'bg-indigo-500'
                        )}
                      />
                    </div>

                    {isCompleted ? (
                      <p className="text-xs font-black text-emerald-400 uppercase tracking-wider">
                        ¡Meta alcanzada!
                      </p>
                    ) : (
                      <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-white/[0.02] border border-white/5 text-xs">
                        <div>
                          <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest">
                            Falta ahorrar
                          </p>
                          <p className="font-black text-white mt-0.5">
                            {formatGs(toPYG(remaining, cur, fxRates))}
                          </p>
                          {cur !== 'PYG' && (
                            <p className="text-[10px] font-bold text-slate-400">
                              ({formatMoney(remaining, cur)})
                            </p>
                          )}
                        </div>
                        <div className="text-right">
                          <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest">
                            Ahorro mensual ({monthsLeft} {monthsLeft === 1 ? 'mes' : 'meses'})
                          </p>
                          <p className="font-black text-emerald-400 mt-0.5">
                            {formatGs(toPYG(monthlyNeeded, cur, fxRates))}/mes
                          </p>
                          {cur !== 'PYG' && (
                            <p className="text-[10px] font-bold text-slate-400">
                              ({formatMoney(monthlyNeeded, cur)}/mes)
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    {isContributing ? (
                      <div className="pt-3 border-t border-white/10 space-y-2.5">
                        <div>
                          <label className="block text-[9px] font-black text-slate-500 uppercase tracking-widest mb-1">
                            Monto a aportar ({cur})
                            {linkedAccountName ? ` · Descuenta de ${linkedAccountName}` : ''}
                          </label>
                          <input
                            type="number"
                            step="any"
                            value={contributionInput}
                            onChange={(e) => setContributionInput(e.target.value)}
                            placeholder="Ej: 500000"
                            className="w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-bold focus:outline-none focus:border-indigo-500/60"
                          />
                        </div>
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="ghost"
                            onClick={() => setContributingGoalId(null)}
                            disabled={submittingGoalId === goal.id}
                            className="text-[10px] font-black uppercase tracking-widest py-2 px-3"
                          >
                            Cancelar
                          </Button>
                          <Button
                            variant="success"
                            icon={Check}
                            disabled={submittingGoalId === goal.id}
                            onClick={() => handleConfirmContribution(goal)}
                            className="text-[10px] font-black uppercase tracking-widest py-2 px-4"
                          >
                            {submittingGoalId === goal.id ? 'Aportando...' : 'Confirmar aporte'}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="pt-2 flex gap-2">
                        <Button
                          variant="secondary"
                          className="flex-1 py-2 text-xs"
                          onClick={() => onOpenSavingsGoalModal(goal)}
                        >
                          Editar
                        </Button>
                        <Button
                          variant="primary"
                          className="flex-1 py-2 text-xs"
                          icon={Plus}
                          onClick={() => openContribute(goal)}
                        >
                          Aportar
                        </Button>
                      </div>
                    )}
                  </div>
                </CardWrapper>
              );
            })}
          </div>
        ) : (
          <div className="bg-white/[0.02] border border-dashed border-white/10 rounded-3xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
            <p className="text-xs text-slate-400 text-center sm:text-left">
              Crea una meta de ahorro con fecha objetivo para saber cuánto apartar cada mes y
              registrar aportes directos.
            </p>
            <Button
              variant="secondary"
              icon={Plus}
              onClick={() => onOpenSavingsGoalModal(null)}
              className="text-xs shrink-0"
            >
              Crear Meta
            </Button>
          </div>
        )}
      </div>

      {/* Presupuestos por categoría */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="bg-amber-400/15 p-2 rounded-xl text-amber-400 border border-amber-400/20">
              <Gauge size={18} />
            </div>
            <div>
              <h3 className="text-xs font-black text-white uppercase tracking-[0.2em]">
                Presupuestos <span className="font-light">por Categoría</span>
              </h3>
              <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">
                Control de gasto mensual (aviso al 80% y alerta al 100%)
              </p>
            </div>
          </div>
          <Button
            variant="ghost"
            icon={Plus}
            onClick={() => onOpenBudgetModal(null)}
            className="text-[10px] font-black uppercase tracking-widest py-1.5 border border-white/5"
          >
            Nuevo Presupuesto
          </Button>
        </div>

        {sortedBudgets.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {sortedBudgets.map((budget) => {
              const spent = spentByCategory[budget.category] || 0;
              const rawPct = budget.monthlyLimit > 0 ? (spent / budget.monthlyLimit) * 100 : 0;
              const barPct = Math.min(rawPct, 100);
              const isExceeded = rawPct >= 100;
              const isWarning = rawPct >= 80 && rawPct < 100;
              const remaining = budget.monthlyLimit - spent;

              return (
                <CardWrapper
                  key={budget.id}
                  className={cn(
                    'cursor-pointer transition-all hover:border-indigo-500/30',
                    isExceeded && 'border-rose-500/30 bg-rose-500/5',
                    isWarning && 'border-amber-400/30 bg-amber-400/5'
                  )}
                >
                  <div onClick={() => onOpenBudgetModal(budget)} className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-black text-white uppercase tracking-wider">
                          {budget.category}
                        </p>
                        <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-0.5">
                          {formatGs(spent)} de {formatGs(budget.monthlyLimit)}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'text-[10px] font-black px-2.5 py-1 rounded-full uppercase tracking-widest border',
                          isExceeded
                            ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                            : isWarning
                              ? 'bg-amber-400/15 text-amber-300 border-amber-400/30'
                              : 'bg-indigo-500/15 text-indigo-300 border-indigo-500/20'
                        )}
                      >
                        {Math.round(rawPct)}%
                      </span>
                    </div>

                    <div className="w-full bg-white/5 h-2.5 rounded-full overflow-hidden border border-white/5">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${barPct}%` }}
                        className={cn(
                          'h-full transition-all duration-700',
                          isExceeded
                            ? 'bg-rose-500'
                            : isWarning
                              ? 'bg-amber-400'
                              : 'bg-indigo-500'
                        )}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span
                        className={cn(
                          isExceeded
                            ? 'text-rose-400'
                            : isWarning
                              ? 'text-amber-400'
                              : 'text-slate-400'
                        )}
                      >
                        {isExceeded
                          ? `Excedido por ${formatGs(Math.abs(remaining))}`
                          : `Disponible: ${formatGs(remaining)}`}
                      </span>
                      <span className="text-[10px] text-slate-500 uppercase tracking-widest">
                        Click para editar
                      </span>
                    </div>
                  </div>
                </CardWrapper>
              );
            })}
          </div>
        ) : (
          <div className="bg-white/[0.02] border border-dashed border-white/10 rounded-3xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
            <p className="text-xs text-slate-400 text-center sm:text-left">
              Aún no definiste presupuestos mensuales por categoría. Crea uno para recibir avisos
              al superar el 80% y el 100%.
            </p>
            <Button
              variant="secondary"
              icon={Plus}
              onClick={() => onOpenBudgetModal(null)}
              className="text-xs shrink-0"
            >
              Crear Presupuesto
            </Button>
          </div>
        )}
      </div>

      {/* Sobres de Blindaje */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {envelopes.map((env) => {
          const ratio = env.targetAmount > 0 ? env.currentAmount / env.targetAmount : 0;
          const pct = Math.min(ratio * 100, 100);

          return (
            <CardWrapper key={env.id} title={env.name}>
              <div className="space-y-4">
                <div className="flex justify-between items-end">
                  <div>
                    <p className="text-xs text-slate-400 uppercase font-bold tracking-tighter">
                      Reservado
                    </p>
                    <p className="text-2xl font-bold text-white">
                      {formatGs(env.currentAmount)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-400 uppercase font-bold tracking-tighter">
                      Meta Mensual
                    </p>
                    <p className="text-lg font-bold text-slate-400">
                      {formatGs(env.targetAmount)}
                    </p>
                  </div>
                </div>

                <div className="w-full bg-white/5 h-3 rounded-full overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${pct}%` }}
                    className={cn(
                      'h-full transition-all duration-1000',
                      ratio >= 1 ? 'bg-emerald-500' : 'bg-indigo-500'
                    )}
                  />
                </div>

                <div className="flex justify-between text-xs font-bold">
                  <span className={cn(ratio >= 1 ? 'text-emerald-400' : 'text-indigo-400')}>
                    {Math.round(ratio * 100)}% Completado
                  </span>
                  <span className="text-slate-400">
                    Restan {formatGs(Math.max(env.targetAmount - env.currentAmount, 0))}
                  </span>
                </div>

                <div className="pt-4 flex gap-2">
                  <Button
                    variant="secondary"
                    className="flex-1 py-2 text-xs"
                    onClick={() => onOpenEnvelopeModal(env)}
                  >
                    Editar
                  </Button>
                  <Button
                    variant="primary"
                    className="flex-1 py-2 text-xs"
                    icon={Plus}
                    onClick={() => onOpenEnvelopeModal(env)}
                  >
                    Cargar
                  </Button>
                </div>
              </div>
            </CardWrapper>
          );
        })}

        <button
          onClick={() => onOpenEnvelopeModal(null)}
          className="border-2 border-dashed border-white/5 rounded-2xl p-10 flex flex-col items-center justify-center text-slate-500 hover:text-indigo-400 hover:border-indigo-500/50 transition-all group bg-white/5 backdrop-blur-xl"
        >
          <div className="p-4 bg-slate-900 rounded-full mb-4 group-hover:bg-indigo-600 transition-colors shadow-2xl">
            <Plus size={32} />
          </div>
          <span className="font-bold uppercase tracking-widest text-sm">
            Nuevo Sobre de Blindaje
          </span>
        </button>
      </div>
    </motion.div>
  );
};
