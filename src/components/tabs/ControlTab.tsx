import React, { useState } from 'react';
import { motion } from 'motion/react';
import { BrainCircuit, Calendar, Check, CreditCard, Plus, Repeat } from 'lucide-react';
import { differenceInCalendarDays, format, startOfDay } from 'date-fns';
import type { Account, Card, RecurringPayment } from '../../types';
import { cn, currentMonthDueDate, formatGs, nextDueDate } from '../../lib/format';
import { CardWrapper } from '../ui/CardWrapper';
import { Button } from '../ui/Button';

interface ControlTabProps {
  cards: Card[];
  accounts: Account[];
  recurringPayments: RecurringPayment[];
  onOpenCardModal: (card?: Card | null) => void;
  onOpenRecurringModal: (payment?: RecurringPayment | null) => void;
  onMarkRecurringPaid: (payment: RecurringPayment, accountId: string) => Promise<void>;
  onOpenStrategy: () => void;
  onNotify: (message: string, variant?: 'success' | 'error' | 'info') => void;
}

export const ControlTab: React.FC<ControlTabProps> = ({
  cards,
  accounts,
  recurringPayments,
  onOpenCardModal,
  onOpenRecurringModal,
  onMarkRecurringPaid,
  onOpenStrategy,
  onNotify,
}) => {
  const [selectedAccounts, setSelectedAccounts] = useState<Record<string, string>>({});
  const [payingId, setPayingId] = useState<string | null>(null);

  const today = startOfDay(new Date());
  const currentMonthKey = format(today, 'yyyy-MM');

  const totalLimit = cards.reduce((acc, c) => acc + c.limit, 0);
  const totalDebt = cards.reduce((acc, c) => acc + c.currentBalance, 0);
  const totalAvailable = totalLimit - totalDebt;

  const sortedCards = [...cards].sort((a, b) => {
    const dueA = nextDueDate(a, today)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const dueB = nextDueDate(b, today)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    return dueA - dueB;
  });

  const sortedRecurring = [...recurringPayments].sort((a, b) => a.dueDay - b.dueDay);

  const resolveAccountForPayment = (payment: RecurringPayment): string => {
    const custom = selectedAccounts[payment.id];
    if (custom && accounts.some((a) => a.id === custom)) return custom;
    if (payment.accountId && accounts.some((a) => a.id === payment.accountId)) {
      return payment.accountId;
    }
    return accounts[0]?.id ?? '';
  };

  const handlePayClick = async (payment: RecurringPayment) => {
    if (payingId) return;
    const chosenAccountId = resolveAccountForPayment(payment);
    if (!chosenAccountId) {
      onNotify('Primero crea o selecciona una cuenta para descontar este pago.', 'error');
      return;
    }

    setPayingId(payment.id);
    try {
      await onMarkRecurringPaid(payment, chosenAccountId);
    } finally {
      setPayingId(null);
    }
  };

  return (
    <motion.div
      key="control"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="space-y-6"
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <CardWrapper className="bg-slate-900 text-white border-none">
          <p className="text-slate-400 text-xs font-bold uppercase tracking-widest mb-1">
            Capacidad Total de Crédito
          </p>
          <h3 className="text-3xl font-bold font-mono">{formatGs(totalLimit)}</h3>
          <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
            <span>Deuda Total: {formatGs(totalDebt)}</span>
            <span className="text-emerald-400">Disponible: {formatGs(totalAvailable)}</span>
          </div>
        </CardWrapper>

        <CardWrapper className="border-white/5 bg-indigo-500/5 backdrop-blur-3xl">
          <p className="text-indigo-400/60 text-[10px] font-black uppercase tracking-[0.2em] mb-2">
            Costo de Deuda <span className="font-light">Mensual</span>
          </p>
          <h3 className="text-3xl font-black text-white tracking-tight">
            {formatGs(totalDebt * 0.05)}
          </h3>
          <p className="text-[9px] text-indigo-400 font-bold mt-2 opacity-60">
            *Estimación basada en pago mínimo (5%)
          </p>
        </CardWrapper>
      </div>

      {/* Pagos del mes (External & Recurring Payments) */}
      <CardWrapper title="Pagos del mes" subtitle="Servicios, cuotas y compromisos externos">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <span className="w-1 h-3 bg-indigo-500 rounded-full" />
            <p className="text-[10px] text-slate-500 font-black uppercase tracking-[0.2em]">
              Ciclo <span className="font-light">{format(today, 'MM/yyyy')}</span>
            </p>
          </div>
          <Button
            variant="ghost"
            className="py-1.5 px-3 uppercase tracking-widest text-[10px] font-black border border-white/5"
            icon={Plus}
            onClick={() => onOpenRecurringModal(null)}
          >
            Nuevo Pago
          </Button>
        </div>

        <div className="space-y-3">
          {sortedRecurring.map((payment) => {
            const dueThisMonth = currentMonthDueDate(payment.dueDay, today);
            const daysUntil = differenceInCalendarDays(dueThisMonth, today);
            const isPaid = payment.lastPaidMonth === currentMonthKey;
            const isOverdue = payment.isActive && !isPaid && daysUntil < 0;
            const statusLabel = !payment.isActive
              ? 'Inactivo'
              : isPaid
                ? 'Pagado'
                : isOverdue
                  ? 'Vencido'
                  : 'Pendiente';
            const selectedAccountId = resolveAccountForPayment(payment);

            return (
              <div
                key={payment.id}
                className={cn(
                  'p-4 rounded-2xl border transition-all flex flex-col gap-3',
                  !payment.isActive
                    ? 'bg-white/[0.01] border-white/5 opacity-60'
                    : isPaid
                      ? 'bg-emerald-500/5 border-emerald-500/20'
                      : isOverdue
                        ? 'bg-rose-500/5 border-rose-500/20'
                        : 'bg-white/[0.02] border-white/5 hover:border-indigo-500/30'
                )}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div
                    onClick={() => onOpenRecurringModal(payment)}
                    className="flex items-start gap-3 cursor-pointer group flex-1 min-w-0"
                  >
                    <div
                      className={cn(
                        'p-2.5 rounded-xl border shrink-0',
                        isPaid
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                          : isOverdue
                            ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                            : 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20'
                      )}
                    >
                      <Repeat size={16} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs font-black text-white uppercase tracking-tight group-hover:text-indigo-400 transition-colors truncate">
                          {payment.name}
                        </p>
                        <span
                          className={cn(
                            'text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full border',
                            !payment.isActive
                              ? 'bg-white/5 text-slate-400 border-white/10'
                              : isPaid
                                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25'
                                : isOverdue
                                  ? 'bg-rose-500/15 text-rose-400 border-rose-500/25'
                                  : 'bg-amber-400/15 text-amber-400 border-amber-400/25'
                          )}
                        >
                          {statusLabel}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider mt-1">
                        {payment.category} · Vence el {format(dueThisMonth, 'dd/MM')}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <p className="text-sm font-black text-white">{formatGs(payment.amount)}</p>
                    <button
                      type="button"
                      onClick={() => onOpenRecurringModal(payment)}
                      className="text-[10px] font-bold uppercase tracking-widest text-slate-400 hover:text-white px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 transition-colors"
                    >
                      Editar
                    </button>
                  </div>
                </div>

                {payment.isActive && !isPaid && (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-3 border-t border-white/5">
                    <select
                      value={selectedAccountId}
                      onChange={(e) =>
                        setSelectedAccounts((prev) => ({ ...prev, [payment.id]: e.target.value }))
                      }
                      aria-label={`Cuenta para pagar ${payment.name}`}
                      className="flex-1 bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-bold focus:outline-none focus:border-indigo-500/60"
                    >
                      {accounts.length === 0 && (
                        <option value="" className="bg-slate-900 text-slate-400">
                          Sin cuentas disponibles
                        </option>
                      )}
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id} className="bg-slate-900 text-white">
                          {acc.name} ({formatGs(acc.balance)})
                        </option>
                      ))}
                    </select>
                    <Button
                      variant="success"
                      icon={Check}
                      disabled={payingId === payment.id || accounts.length === 0}
                      onClick={() => handlePayClick(payment)}
                      className="text-[10px] font-black uppercase tracking-widest py-2 px-4"
                    >
                      {payingId === payment.id ? 'Registrando...' : 'Marcar como pagado'}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}

          {sortedRecurring.length === 0 && (
            <div className="text-center py-8 border-2 border-dashed border-white/5 rounded-2xl">
              <p className="text-xs text-slate-400 mb-3">
                No tienes pagos recurrentes registrados (alquiler, ANDE, ESSAP, internet, colegio,
                préstamos).
              </p>
              <Button
                variant="secondary"
                icon={Plus}
                onClick={() => onOpenRecurringModal(null)}
                className="mx-auto text-xs font-bold"
              >
                Agregar primer pago recurrente
              </Button>
            </div>
          )}
        </div>
      </CardWrapper>

      <CardWrapper title="Estado de Líneas de Crédito">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {cards.map((card) => {
            const usagePercent =
              card.limit > 0 ? Math.min((card.currentBalance / card.limit) * 100, 100) : 0;
            const available = card.limit - card.currentBalance;
            const due = nextDueDate(card, today);

            return (
              <div
                key={card.id}
                onClick={() => onOpenCardModal(card)}
                className="cursor-pointer bg-slate-900/40 backdrop-blur-xl border border-white/5 rounded-3xl p-5 hover:border-indigo-500/30 transition-all relative group overflow-hidden"
              >
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <p className="text-xs font-black text-white uppercase tracking-tight">
                      {card.name}
                    </p>
                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest leading-none mt-1">
                      {due ? `Vence: ${format(due, 'd MMM')}` : 'Sin fecha'}
                      {card.closingDay ? ` · Cierre día ${card.closingDay}` : ''}
                    </p>
                  </div>
                  <div
                    className={cn(
                      'p-2.5 rounded-xl',
                      usagePercent > 80
                        ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20 shadow-xl shadow-rose-900/10'
                        : 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 shadow-xl shadow-indigo-900/10'
                    )}
                  >
                    <CreditCard size={18} />
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between text-[10px] font-bold mb-2">
                      <span className="text-slate-500 uppercase tracking-widest">UTILIZACIÓN</span>
                      <span className={usagePercent > 80 ? 'text-rose-400' : 'text-indigo-400'}>
                        {usagePercent.toFixed(1)}%
                      </span>
                    </div>
                    <div className="w-full bg-white/5 h-2 rounded-full overflow-hidden border border-white/5">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${usagePercent}%` }}
                        className={cn(
                          'h-full transition-all duration-1000',
                          usagePercent > 80
                            ? 'bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.4)]'
                            : 'bg-indigo-500 shadow-[0_0_10px_rgba(79,70,229,0.4)]'
                        )}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 pt-4 border-t border-white/5">
                    <div>
                      <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest">
                        Disponible
                      </p>
                      <p className="text-sm font-black text-emerald-400">{formatGs(available)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest">
                        Deuda
                      </p>
                      <p className="text-sm font-black text-white">
                        {formatGs(card.currentBalance)}
                      </p>
                    </div>
                  </div>
                </div>

                {usagePercent > 90 && (
                  <div className="absolute top-0 left-0 w-full h-1 bg-rose-500" />
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => onOpenCardModal(null)}
            className="border-2 border-dashed border-slate-200 rounded-2xl p-8 flex flex-col items-center justify-center text-slate-400 hover:text-indigo-500 hover:border-indigo-200 transition-all group min-h-[160px]"
          >
            <Plus size={32} className="mb-2" />
            <span className="font-bold text-sm">Nueva Tarjeta</span>
          </button>
        </div>
      </CardWrapper>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <CardWrapper title="Próximos Vencimientos Críticos">
          <div className="space-y-3">
            {sortedCards.map((card) => {
              if (card.currentBalance === 0) return null;
              const due = nextDueDate(card, today);
              const daysUntil = due ? differenceInCalendarDays(due, today) : 999;
              const isEmergency = daysUntil <= 5;

              return (
                <div
                  key={card.id}
                  onClick={() => onOpenCardModal(card)}
                  className={cn(
                    'flex items-center gap-4 p-4 rounded-2xl border transition-all cursor-pointer',
                    isEmergency
                      ? 'bg-rose-500/5 border-rose-500/20 shadow-2xl shadow-rose-500/5'
                      : 'bg-white/[0.02] border-white/5 opacity-50 hover:opacity-80'
                  )}
                >
                  <Calendar className={isEmergency ? 'text-rose-400' : 'text-slate-600'} size={20} />
                  <div className="flex-1">
                    <p
                      className={cn(
                        'font-black text-xs uppercase tracking-tight',
                        isEmergency ? 'text-white' : 'text-slate-500'
                      )}
                    >
                      {card.name}
                    </p>
                    <p
                      className={cn(
                        'text-[9px] font-bold uppercase tracking-widest',
                        isEmergency ? 'text-rose-400' : 'text-slate-600'
                      )}
                    >
                      {due ? `Vence el ${format(due, 'dd/MM')}` : 'Sin fecha'}
                    </p>
                  </div>
                  <div className="text-right">
                    <p
                      className={cn(
                        'font-bold text-sm',
                        isEmergency ? 'text-rose-400' : 'text-slate-400'
                      )}
                    >
                      {formatGs(card.currentBalance)}
                    </p>
                    <p className="text-[8px] font-black text-slate-600 uppercase tracking-widest">
                      Total Auditable
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </CardWrapper>

        <CardWrapper title="Estrategia de Alivio (Radar)">
          <div className="p-5 bg-white/[0.02] rounded-3xl border border-white/5 relative overflow-hidden group">
            <div className="absolute top-0 left-0 w-1 h-full bg-indigo-600" />
            <div className="flex items-center gap-3 mb-4">
              <div className="bg-indigo-600/20 p-2 rounded-xl text-indigo-400 border border-indigo-600/20">
                <BrainCircuit size={20} />
              </div>
              <h4 className="font-black text-white uppercase tracking-[0.2em] text-[10px]">
                IA: <span className="font-light">Método Avalancha</span>
              </h4>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              El Radar detecta que la tarjeta{' '}
              <span className="text-white font-bold underline decoration-indigo-500/50">
                Itaú Visa
              </span>{' '}
              tiene la mayor tasa de interés proyectada. Tu saldo en BNF permite liquidar el 100% de
              esta deuda hoy mismo, liberando{' '}
              <span className="font-bold uppercase tracking-[0.2em] text-[10px] text-indigo-400">
                Capacidad de Blindaje
              </span>{' '}
              técnico.
            </p>
            <Button
              variant="zap"
              className="w-full mt-5 text-[10px] font-black uppercase tracking-widest py-2.5 shadow-indigo-500/20"
              onClick={onOpenStrategy}
            >
              Ver Plan Maestro
            </Button>
          </div>
        </CardWrapper>
      </div>
    </motion.div>
  );
};
