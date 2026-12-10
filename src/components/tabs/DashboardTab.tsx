import React, { Suspense, lazy, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Banknote,
  Bell,
  Calendar,
  ChevronRight,
  CreditCard,
  Gauge,
  Lightbulb,
  PiggyBank,
  Plus,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Wallet,
  Zap,
} from 'lucide-react';
import { differenceInCalendarDays, format, parseISO, startOfDay, subMonths } from 'date-fns';
import type { Account, Benefit, Card, Transaction } from '../../types';
import {
  doesBenefitApplyToday,
  normalizeText,
  type BudgetAlert,
  type DailyTip,
  type DueAlert,
} from '../../lib/alerts';
import { cn, formatGs, nextDueDate } from '../../lib/format';
import { CardWrapper } from '../ui/CardWrapper';
import { Button } from '../ui/Button';

const DashboardChart = lazy(() => import('./DashboardChart'));

interface DashboardTabProps {
  accounts: Account[];
  cards: Card[];
  dueAlerts: DueAlert[];
  budgetAlerts: BudgetAlert[];
  dailyTip: DailyTip;
  allTransactions: Transaction[];
  recentTransactions: Transaction[];
  benefits: Benefit[];
  totalPatrimonio: number;
  totalDeuda: number;
  saldoLibreReal: number;
  accountsLoaded: boolean;
  sampleDataLoaded: boolean;
  isLoadingSampleData: boolean;
  onLoadSampleData: () => void;
  onOpenAccountModal: (account?: Account | null) => void;
  onOpenControl: () => void;
  onOpenSupermarket: () => void;
  onOpenEnvelopes: () => void;
  onOpenRadar: () => void;
  onOpenHistory: () => void;
}

function formatDueCountdown(daysUntil: number): string {
  if (daysUntil < 0) {
    const overdueDays = Math.abs(daysUntil);
    return overdueDays === 1 ? 'Vencido hace 1d' : `Vencido hace ${overdueDays}d`;
  }
  if (daysUntil === 0) return 'Vence hoy';
  if (daysUntil === 1) return 'Vence mañana';
  return `En ${daysUntil} días`;
}

export const DashboardTab: React.FC<DashboardTabProps> = ({
  accounts,
  cards,
  dueAlerts,
  budgetAlerts,
  dailyTip,
  allTransactions,
  recentTransactions,
  benefits,
  totalPatrimonio,
  totalDeuda,
  saldoLibreReal,
  accountsLoaded,
  sampleDataLoaded,
  isLoadingSampleData,
  onLoadSampleData,
  onOpenAccountModal,
  onOpenControl,
  onOpenSupermarket,
  onOpenEnvelopes,
  onOpenRadar,
  onOpenHistory,
}) => {
  const todayDate = startOfDay(new Date());
  const activeToday = benefits.filter((b) => doesBenefitApplyToday(b, todayDate));

  const nearestCardDue = cards
    .filter((c) => c.currentBalance > 0)
    .map((c) => ({ card: c, due: nextDueDate(c, todayDate) }))
    .filter((entry): entry is { card: Card; due: Date } => entry.due !== null)
    .sort((a, b) => a.due.getTime() - b.due.getTime())[0];

  const nearestCardDays = nearestCardDue
    ? differenceInCalendarDays(nearestCardDue.due, todayDate)
    : null;

  const supermarketSummary = useMemo(() => {
    const now = new Date();
    const prev = subMonths(now, 1);
    let currentTotal = 0;
    let prevTotal = 0;
    let count = 0;

    for (const tx of allTransactions) {
      if (tx.type !== 'expense' && tx.amount >= 0) continue;
      if (normalizeText(tx.category || '') !== 'supermercado') continue;
      try {
        const d = parseISO(tx.date);
        const abs = Math.abs(tx.amount);
        if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) {
          currentTotal += abs;
          count += 1;
        } else if (d.getFullYear() === prev.getFullYear() && d.getMonth() === prev.getMonth()) {
          prevTotal += abs;
        }
      } catch {
        // Ignore malformed dates
      }
    }

    const diffPct =
      prevTotal > 0 ? Math.round(((currentTotal - prevTotal) / prevTotal) * 100) : null;
    return { currentTotal, prevTotal, diffPct, count };
  }, [allTransactions]);

  const totalAlertsCount = dueAlerts.length + budgetAlerts.length;

  const handleTipAction = () => {
    switch (dailyTip.actionTarget) {
      case 'supermarket':
        onOpenSupermarket();
        break;
      case 'envelopes':
        onOpenEnvelopes();
        break;
      case 'radar':
        onOpenRadar();
        break;
      case 'history':
        onOpenHistory();
        break;
      default:
        onOpenEnvelopes();
    }
  };

  return (
    <motion.div
      key="dashboard"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="space-y-6"
    >
      {/* Avisos de vencimientos y presupuestos */}
      {totalAlertsCount > 0 && (
        <CardWrapper className="bg-slate-900/70 border-white/10">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-rose-500/15 text-rose-400 border border-rose-500/20">
                <Bell size={16} />
              </div>
              <div>
                <h3 className="text-xs font-black text-white uppercase tracking-[0.2em]">
                  Avisos
                </h3>
                <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">
                  {totalAlertsCount}{' '}
                  {totalAlertsCount === 1 ? 'alerta activa' : 'alertas activas'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {budgetAlerts.length > 0 && (
                <Button
                  variant="ghost"
                  onClick={onOpenEnvelopes}
                  className="py-1.5 px-3 text-[10px] font-black uppercase tracking-widest border border-white/5"
                >
                  Ver Presupuestos
                </Button>
              )}
              {dueAlerts.length > 0 && (
                <Button
                  variant="ghost"
                  onClick={onOpenControl}
                  className="py-1.5 px-3 text-[10px] font-black uppercase tracking-widest border border-white/5"
                >
                  Ver Control
                </Button>
              )}
            </div>
          </div>

          <div className="space-y-2.5">
            {dueAlerts.map((alert) => (
              <div
                key={alert.id}
                onClick={onOpenControl}
                className={cn(
                  'cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-2xl border transition-all',
                  alert.severity === 'overdue' &&
                    'bg-rose-500/10 border-rose-500/25 hover:border-rose-500/40',
                  alert.severity === 'urgent' &&
                    'bg-amber-400/10 border-amber-400/25 hover:border-amber-400/40',
                  alert.severity === 'upcoming' &&
                    'bg-white/[0.03] border-white/10 hover:border-white/20'
                )}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Calendar
                    size={16}
                    className={cn(
                      'shrink-0',
                      alert.severity === 'overdue' && 'text-rose-400',
                      alert.severity === 'urgent' && 'text-amber-400',
                      alert.severity === 'upcoming' && 'text-slate-400'
                    )}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-black text-white uppercase tracking-tight truncate">
                      {alert.title}
                    </p>
                    <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                      {alert.subtitle} · {format(alert.dueDate, 'dd/MM')}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <span
                    className={cn(
                      'text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full border',
                      alert.severity === 'overdue' &&
                        'bg-rose-500/15 text-rose-300 border-rose-500/30',
                      alert.severity === 'urgent' &&
                        'bg-amber-400/15 text-amber-300 border-amber-400/30',
                      alert.severity === 'upcoming' &&
                        'bg-white/5 text-slate-300 border-white/15'
                    )}
                  >
                    {formatDueCountdown(alert.daysUntil)}
                  </span>
                  <span className="text-xs font-black text-white">{formatGs(alert.amount)}</span>
                </div>
              </div>
            ))}

            {budgetAlerts.map((bAlert) => (
              <div
                key={bAlert.id}
                onClick={onOpenEnvelopes}
                className={cn(
                  'cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-2xl border transition-all',
                  bAlert.severity === 'exceeded'
                    ? 'bg-rose-500/10 border-rose-500/30 hover:border-rose-500/45'
                    : 'bg-amber-400/10 border-amber-400/25 hover:border-amber-400/40'
                )}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Gauge
                    size={16}
                    className={cn(
                      'shrink-0',
                      bAlert.severity === 'exceeded' ? 'text-rose-400' : 'text-amber-400'
                    )}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-black text-white uppercase tracking-tight truncate">
                      Presupuesto {bAlert.category}
                    </p>
                    <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                      {formatGs(bAlert.spent)} de {formatGs(bAlert.limit)} este mes
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <span
                    className={cn(
                      'text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full border',
                      bAlert.severity === 'exceeded'
                        ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                        : 'bg-amber-400/15 text-amber-300 border-amber-400/30'
                    )}
                  >
                    {bAlert.severity === 'exceeded'
                      ? `Excedido · ${Math.round(bAlert.percent)}%`
                      : `${Math.round(bAlert.percent)}% usado`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </CardWrapper>
      )}

      {/* Daily Briefing (Benefits) */}
      {activeToday.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-emerald-500/10 border border-emerald-500/20 rounded-3xl p-4 flex items-center justify-between mb-2 shadow-2xl shadow-emerald-500/10 backdrop-blur-xl"
        >
          <div className="flex items-center gap-3">
            <div className="bg-emerald-500 p-2 rounded-xl text-white shadow-lg shadow-emerald-500/30">
              <Zap size={20} className="fill-white" />
            </div>
            <div>
              <h4 className="font-bold text-white text-sm">Oportunidades de Hoy</h4>
              <p className="text-xs text-emerald-400">
                Tienes <span className="font-bold">{activeToday.length} promociones</span> activas
                para ahorrar.
              </p>
            </div>
          </div>
          <div className="flex -space-x-2">
            {activeToday.slice(0, 3).map((b) => (
              <div
                key={b.id}
                title={b.title}
                className="w-8 h-8 rounded-full bg-slate-900 border-2 border-emerald-500/30 flex items-center justify-center text-[10px] font-bold text-emerald-400 shadow-sm"
              >
                {b.discount}%
              </div>
            ))}
          </div>
        </motion.div>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <CardWrapper className="bg-slate-900/60 border-white/5 shadow-indigo-500/5 overflow-hidden relative group">
          <div className="absolute -top-10 -right-10 w-40 h-40 bg-indigo-500/10 rounded-full blur-3xl group-hover:scale-110 transition-transform duration-700" />
          <div className="flex items-center gap-2 mb-2">
            <div className="w-1 h-3 bg-indigo-500 rounded-full" />
            <p className="text-slate-500 text-[10px] font-black uppercase tracking-widest">
              Patrimonio <span className="font-light">Total</span>
            </p>
          </div>
          <h3 className="text-3xl font-black text-white mb-4 tracking-tight">
            {formatGs(totalPatrimonio)}
          </h3>
          <div className="flex items-center gap-2 text-indigo-400 text-[10px] font-black uppercase tracking-[0.15em] bg-white/5 px-3 py-1.5 rounded-xl border border-white/5 backdrop-blur-md">
            <Zap size={14} className="fill-indigo-400" />
            <span>Libre Real: {formatGs(saldoLibreReal)}</span>
          </div>
        </CardWrapper>

        <CardWrapper className="bg-slate-900/60 border-white/5">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-1 h-3 bg-rose-500 rounded-full" />
            <p className="text-slate-500 text-[10px] font-black uppercase tracking-widest">
              Deuda <span className="font-light">Exigible</span>
            </p>
          </div>
          <h3 className="text-3xl font-black text-rose-500 mb-4 tracking-tight">
            {formatGs(totalDeuda)}
          </h3>
          <div className="flex items-center gap-2 text-rose-400/80 text-[10px] font-black uppercase tracking-[0.1em]">
            <AlertCircle size={14} />
            <span>
              {nearestCardDue && nearestCardDays !== null
                ? `${nearestCardDue.card.name}: ${format(nearestCardDue.due, 'dd/MM')} (${formatDueCountdown(nearestCardDays)})`
                : 'Sin vencimientos de tarjeta'}
            </span>
          </div>
        </CardWrapper>

        <CardWrapper className="bg-slate-900/60 border-white/5 shadow-emerald-500/5 overflow-hidden relative group">
          <div className="absolute -top-10 -right-10 w-40 h-40 bg-emerald-500/10 rounded-full blur-3xl group-hover:scale-110 transition-transform duration-700" />
          <div className="flex items-center gap-2 mb-2">
            <div className="w-1 h-3 bg-emerald-500 rounded-full" />
            <p className="text-slate-500 text-[10px] font-black uppercase tracking-widest">
              Capacidad <span className="font-light">Ocio</span>
            </p>
          </div>
          <h3 className="text-3xl font-black text-emerald-400 mb-4 tracking-tight">
            {formatGs(totalPatrimonio * 0.1)}
          </h3>
          <div className="w-full bg-white/5 h-1.5 rounded-full overflow-hidden border border-white/5">
            <div className="bg-emerald-500 h-full w-[10%] shadow-[0_0_15px_rgba(16,185,129,0.4)]" />
          </div>
        </CardWrapper>
      </div>

      {/* Supermercado este mes & Consejo del día */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <CardWrapper className="bg-slate-900/60 border-white/5 hover:border-indigo-500/30 transition-all cursor-pointer group">
          <div
            onClick={onOpenSupermarket}
            className="flex items-start justify-between gap-4"
          >
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-indigo-500/15 text-indigo-400 border border-indigo-500/20">
                  <ShoppingCart size={16} />
                </div>
                <p className="text-slate-400 text-[10px] font-black uppercase tracking-[0.2em]">
                  Supermercado este mes
                </p>
              </div>
              <h3 className="text-2xl font-black text-white tracking-tight">
                {formatGs(supermarketSummary.currentTotal)}
              </h3>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                {supermarketSummary.diffPct !== null ? (
                  <span
                    className={cn(
                      'px-2 py-0.5 rounded-full border text-[10px] font-black uppercase',
                      supermarketSummary.diffPct > 0
                        ? 'bg-rose-500/15 text-rose-300 border-rose-500/25'
                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25'
                    )}
                  >
                    {supermarketSummary.diffPct > 0 ? '+' : ''}
                    {supermarketSummary.diffPct}% vs. mes pasado
                  </span>
                ) : (
                  <span className="text-slate-500 text-[11px]">
                    {supermarketSummary.count}{' '}
                    {supermarketSummary.count === 1 ? 'compra este mes' : 'compras este mes'}
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-indigo-400 group-hover:translate-x-0.5 transition-transform shrink-0 mt-1">
              <span>Ver detalle</span>
              <ChevronRight size={14} />
            </div>
          </div>
        </CardWrapper>

        <CardWrapper className="bg-slate-900/60 border-white/5 relative overflow-hidden">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-2 min-w-0">
              <div className="flex items-center gap-2">
                <div
                  className={cn(
                    'p-2 rounded-xl border',
                    dailyTip.kind === 'spike'
                      ? 'bg-amber-400/15 text-amber-400 border-amber-400/25'
                      : dailyTip.kind === 'benefit'
                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25'
                        : 'bg-indigo-500/15 text-indigo-400 border-indigo-500/20'
                  )}
                >
                  <Lightbulb size={16} />
                </div>
                <p className="text-slate-400 text-[10px] font-black uppercase tracking-[0.2em]">
                  Consejo del día
                </p>
                {dailyTip.badge && (
                  <span
                    className={cn(
                      'text-[9px] font-black px-2 py-0.5 rounded-full uppercase border',
                      dailyTip.kind === 'spike'
                        ? 'bg-amber-400/15 text-amber-300 border-amber-400/25'
                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25'
                    )}
                  >
                    {dailyTip.badge}
                  </span>
                )}
              </div>
              <h4 className="text-sm font-black text-white leading-snug">{dailyTip.title}</h4>
              <p className="text-xs text-slate-400 leading-relaxed">{dailyTip.message}</p>
            </div>
            {dailyTip.actionLabel && (
              <Button
                variant="ghost"
                onClick={handleTipAction}
                className="py-1.5 px-3 text-[10px] font-black uppercase tracking-widest border border-white/5 shrink-0"
              >
                {dailyTip.actionLabel}
              </Button>
            )}
          </div>
        </CardWrapper>
      </div>

      {/* Accounts & Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <CardWrapper title="Tus Cuentas">
          <div className="flex justify-between items-center mb-6">
            <div className="flex items-center gap-2">
              <span className="w-1 h-3 bg-slate-700 rounded-full" />
              <p className="text-[10px] text-slate-500 font-black uppercase tracking-[0.2em]">
                Saldos <span className="font-light">Actuales</span>
              </p>
            </div>
            <Button
              variant="ghost"
              className="scale-75 py-1 uppercase tracking-widest text-[9px] font-black border border-white/5"
              icon={Plus}
              onClick={() => onOpenAccountModal(null)}
            >
              Añadir
            </Button>
          </div>
          <div className="space-y-3">
            {accounts.map((acc) => (
              <div
                key={acc.id}
                onClick={() => onOpenAccountModal(acc)}
                className="flex items-center justify-between p-4 rounded-2xl bg-white/[0.02] border border-white/[0.05] hover:bg-white/[0.05] hover:border-indigo-500/30 transition-all cursor-pointer group"
              >
                <div className="flex items-center gap-4">
                  <div
                    className={cn(
                      'p-2.5 rounded-xl transition-all shadow-xl group-hover:scale-110',
                      acc.type === 'bank'
                        ? 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/20'
                        : acc.type === 'savings'
                          ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                          : acc.type === 'cash'
                            ? 'bg-teal-500/10 text-teal-400 border border-teal-500/20'
                            : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                    )}
                  >
                    {acc.type === 'bank' ? (
                      <Wallet size={18} />
                    ) : acc.type === 'savings' ? (
                      <PiggyBank size={18} />
                    ) : acc.type === 'cash' ? (
                      <Banknote size={18} />
                    ) : (
                      <CreditCard size={18} />
                    )}
                  </div>
                  <div>
                    <p className="font-black text-white group-hover:text-indigo-400 transition-colors uppercase text-[11px] tracking-widest">
                      {acc.name}
                    </p>
                    <p className="text-[9px] text-slate-500 uppercase font-bold tracking-tighter">
                      {acc.type === 'cash'
                        ? 'Efectivo / Caja'
                        : acc.type === 'bank'
                          ? 'Banco'
                          : acc.type === 'savings'
                            ? 'Ahorro'
                            : 'Billetera'}
                    </p>
                  </div>
                </div>
                <p className="font-bold text-slate-200 text-sm">{formatGs(acc.balance)}</p>
              </div>
            ))}
            {accountsLoaded && accounts.length === 0 && !sampleDataLoaded && (
              <div className="text-center py-6 space-y-3">
                <p className="text-xs text-slate-400">No tienes cuentas registradas todavía.</p>
                <Button
                  variant="secondary"
                  onClick={onLoadSampleData}
                  disabled={isLoadingSampleData}
                  className="mx-auto text-xs font-bold"
                >
                  {isLoadingSampleData ? 'Cargando datos de ejemplo...' : 'Cargar datos de ejemplo'}
                </Button>
              </div>
            )}
          </div>
        </CardWrapper>

        <CardWrapper title="Evolución de Patrimonio">
          <div className="h-[250px] w-full relative">
            <div
              className="absolute inset-0 opacity-[0.03] pointer-events-none"
              style={{
                backgroundImage: 'radial-gradient(circle at 1px 1px, #fff 1px, transparent 0)',
                backgroundSize: '24px 24px',
              }}
            />
            <Suspense
              fallback={
                <div className="h-full w-full flex items-center justify-center text-xs text-slate-500 uppercase tracking-widest font-bold">
                  Cargando gráfico...
                </div>
              }
            >
              <DashboardChart totalPatrimonio={totalPatrimonio} />
            </Suspense>
          </div>
        </CardWrapper>
      </div>

      {/* Recent Activity */}
      <CardWrapper title="Actividad Reciente">
        <div className="space-y-4">
          {recentTransactions.map((tx) => (
            <div
              key={tx.id}
              className="flex items-center justify-between py-2 border-b border-white/5 last:border-0 group"
            >
              <div className="flex items-center gap-3">
                <div
                  className={cn(
                    'p-2 rounded-full',
                    tx.type === 'income'
                      ? 'bg-emerald-500/10 text-emerald-400'
                      : 'bg-rose-500/10 text-rose-400'
                  )}
                >
                  {tx.type === 'income' ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
                </div>
                <div>
                  <p className="font-bold text-white text-sm group-hover:text-indigo-400 transition-colors uppercase tracking-tight italic">
                    {tx.description}
                  </p>
                  <p className="text-[10px] text-slate-500 font-bold uppercase tracking-tighter">
                    {format(parseISO(tx.date), 'd MMM, HH:mm')}
                  </p>
                </div>
              </div>
              <p
                className={cn(
                  'font-bold text-sm',
                  tx.type === 'income' ? 'text-emerald-400' : 'text-white'
                )}
              >
                {tx.type === 'income' ? '+' : '-'} {formatGs(Math.abs(tx.amount))}
              </p>
            </div>
          ))}
          {recentTransactions.length === 0 && (
            <p className="text-center text-slate-400 py-10">Sin movimientos recientes.</p>
          )}
        </div>
      </CardWrapper>
    </motion.div>
  );
};
