import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import { Gauge, Plus, ShieldCheck } from 'lucide-react';
import type { Budget, Envelope, Transaction } from '../../types';
import { getMonthlyExpensesByCategory } from '../../lib/alerts';
import { cn, formatGs } from '../../lib/format';
import { CardWrapper } from '../ui/CardWrapper';
import { Button } from '../ui/Button';

interface EnvelopesTabProps {
  envelopes: Envelope[];
  budgets: Budget[];
  allTransactions: Transaction[];
  onOpenEnvelopeModal: (envelope?: Envelope | null) => void;
  onOpenBudgetModal: (budget?: Budget | null) => void;
}

export const EnvelopesTab: React.FC<EnvelopesTabProps> = ({
  envelopes,
  budgets,
  allTransactions,
  onOpenEnvelopeModal,
  onOpenBudgetModal,
}) => {
  const spentByCategory = useMemo(() => {
    const now = new Date();
    return getMonthlyExpensesByCategory(allTransactions, now.getFullYear(), now.getMonth());
  }, [allTransactions]);

  const sortedBudgets = useMemo(
    () =>
      [...budgets].sort((a, b) => {
        const pctA = a.monthlyLimit > 0 ? (spentByCategory[a.category] || 0) / a.monthlyLimit : 0;
        const pctB = b.monthlyLimit > 0 ? (spentByCategory[b.category] || 0) / b.monthlyLimit : 0;
        return pctB - pctA;
      }),
    [budgets, spentByCategory]
  );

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
