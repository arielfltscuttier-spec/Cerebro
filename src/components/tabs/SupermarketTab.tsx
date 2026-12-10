import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  Plus,
  ShoppingCart,
  Store,
  TrendingDown,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { format, parseISO, subMonths } from 'date-fns';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Benefit, Transaction } from '../../types';
import { doesBenefitApplyToday, getSpanishDayName, normalizeText } from '../../lib/alerts';
import { cn, formatGs } from '../../lib/format';
import { CardWrapper } from '../ui/CardWrapper';
import { Button } from '../ui/Button';

interface SupermarketTabProps {
  allTransactions: Transaction[];
  benefits: Benefit[];
  onBack: () => void;
  onOpenBenefitModal: (benefit?: Benefit | null) => void;
  onOpenTransactionModal: (tx?: Transaction | null) => void;
}

const SupermarketTab: React.FC<SupermarketTabProps> = ({
  allTransactions,
  benefits,
  onBack,
  onOpenBenefitModal,
  onOpenTransactionModal,
}) => {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const prevDate = subMonths(now, 1);
  const prevYear = prevDate.getFullYear();
  const prevMonth = prevDate.getMonth();
  const todayDayName = getSpanishDayName(now);

  const { currentMonthTxs, currentTotal, prevTotal, diffPct, merchantChartData } = useMemo(() => {
    const currTxs: Transaction[] = [];
    let currSum = 0;
    let prevSum = 0;
    const byMerchant: Record<string, number> = {};

    for (const tx of allTransactions) {
      if (tx.type !== 'expense' && tx.amount >= 0) continue;
      if (normalizeText(tx.category || '') !== 'supermercado') continue;

      try {
        const d = parseISO(tx.date);
        const y = d.getFullYear();
        const m = d.getMonth();
        const absAmount = Math.abs(tx.amount);

        if (y === currentYear && m === currentMonth) {
          currTxs.push(tx);
          currSum += absAmount;
          const merchantLabel = tx.merchant?.trim() || 'Sin comercio';
          byMerchant[merchantLabel] = (byMerchant[merchantLabel] || 0) + absAmount;
        } else if (y === prevYear && m === prevMonth) {
          prevSum += absAmount;
        }
      } catch {
        // Ignore malformed dates
      }
    }

    const chartData = Object.entries(byMerchant)
      .map(([merchant, total]) => ({ merchant, total }))
      .sort((a, b) => b.total - a.total);

    const pct =
      prevSum > 0 ? Math.round(((currSum - prevSum) / prevSum) * 100) : null;

    return {
      currentMonthTxs: currTxs,
      currentTotal: currSum,
      prevTotal: prevSum,
      diffPct: pct,
      merchantChartData: chartData,
    };
  }, [allTransactions, currentYear, currentMonth, prevYear, prevMonth]);

  const supermarketBenefits = useMemo(
    () =>
      benefits
        .filter((b) => b.isActive && normalizeText(b.category || '').includes('supermercado'))
        .sort((a, b) => {
          const aToday = doesBenefitApplyToday(a, now) ? 1 : 0;
          const bToday = doesBenefitApplyToday(b, now) ? 1 : 0;
          if (aToday !== bToday) return bToday - aToday;
          return b.discount - a.discount;
        }),
    [benefits, now]
  );

  const todayBenefits = useMemo(
    () => supermarketBenefits.filter((b) => doesBenefitApplyToday(b, now)),
    [supermarketBenefits, now]
  );

  const diffGs = currentTotal - prevTotal;

  return (
    <motion.div
      key="supermarket"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="space-y-6"
    >
      {/* Back bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="ghost"
          icon={ArrowLeft}
          onClick={onBack}
          className="text-xs font-black uppercase tracking-widest border border-white/5"
        >
          Volver al Dashboard
        </Button>
        <Button
          variant="primary"
          icon={Plus}
          onClick={() => onOpenTransactionModal(null)}
          className="text-xs font-black uppercase tracking-widest py-2"
        >
          Registrar Compra
        </Button>
      </div>

      {/* Today's supermarket benefit banner */}
      {todayBenefits.length > 0 ? (
        <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-3xl p-5 backdrop-blur-xl relative overflow-hidden">
          <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500" />
          <div className="flex items-start gap-4">
            <div className="bg-emerald-500 p-2.5 rounded-2xl text-white shadow-lg shadow-emerald-500/25 shrink-0">
              <Zap size={20} className="fill-white" />
            </div>
            <div className="space-y-1.5">
              <p className="text-[10px] font-black text-emerald-400 uppercase tracking-[0.2em]">
                Beneficio activo hoy ({todayDayName})
              </p>
              {todayBenefits.map((b) => (
                <div key={b.id}>
                  <p className="text-sm font-black text-white">
                    Hoy {todayDayName.toLowerCase()}: {b.discount}% con {b.bank} — {b.title}
                  </p>
                  {b.description && (
                    <p className="text-xs text-slate-300 mt-0.5">{b.description}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white/5 border border-white/10 rounded-3xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-slate-800 text-slate-400">
              <ShoppingCart size={18} />
            </div>
            <p className="text-xs text-slate-400">
              Hoy <span className="text-white font-bold">{todayDayName.toLowerCase()}</span> no
              tienes beneficios de Supermercado cargados para este día.
            </p>
          </div>
          <Button
            variant="ghost"
            icon={Plus}
            onClick={() => onOpenBenefitModal(null)}
            className="text-[10px] font-black uppercase tracking-widest border border-white/5 shrink-0"
          >
            Cargar
          </Button>
        </div>
      )}

      {/* Summary metrics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <CardWrapper className="bg-slate-900/60 border-white/5">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-1 h-3 bg-indigo-500 rounded-full" />
            <p className="text-slate-500 text-[10px] font-black uppercase tracking-widest">
              Supermercado <span className="font-light">Este Mes</span>
            </p>
          </div>
          <h3 className="text-3xl font-black text-white tracking-tight mb-2">
            {formatGs(currentTotal)}
          </h3>
          <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">
            {currentMonthTxs.length}{' '}
            {currentMonthTxs.length === 1 ? 'compra registrada' : 'compras registradas'}
          </p>
        </CardWrapper>

        <CardWrapper className="bg-slate-900/60 border-white/5">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-1 h-3 bg-slate-500 rounded-full" />
            <p className="text-slate-500 text-[10px] font-black uppercase tracking-widest">
              Mes <span className="font-light">Anterior</span>
            </p>
          </div>
          <h3 className="text-3xl font-black text-slate-300 tracking-tight mb-2">
            {formatGs(prevTotal)}
          </h3>
          <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">
            Referencia {format(prevDate, 'MM/yyyy')}
          </p>
        </CardWrapper>

        <CardWrapper className="bg-slate-900/60 border-white/5">
          <div className="flex items-center gap-2 mb-2">
            <div
              className={cn(
                'w-1 h-3 rounded-full',
                diffGs > 0 ? 'bg-rose-500' : 'bg-emerald-500'
              )}
            />
            <p className="text-slate-500 text-[10px] font-black uppercase tracking-widest">
              Variación <span className="font-light">Mensual</span>
            </p>
          </div>
          <div className="flex items-center gap-2 mb-2">
            {diffGs > 0 ? (
              <TrendingUp size={24} className="text-rose-400" />
            ) : (
              <TrendingDown size={24} className="text-emerald-400" />
            )}
            <h3
              className={cn(
                'text-3xl font-black tracking-tight',
                diffPct === null
                  ? 'text-slate-300'
                  : diffPct > 0
                    ? 'text-rose-400'
                    : 'text-emerald-400'
              )}
            >
              {diffPct === null ? 'Sin base' : `${diffPct > 0 ? '+' : ''}${diffPct}%`}
            </h3>
          </div>
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">
            {diffGs === 0
              ? 'Igual que el mes pasado'
              : `${diffGs > 0 ? '+' : '-'} ${formatGs(Math.abs(diffGs))}`}
          </p>
        </CardWrapper>
      </div>

      {/* Spending by Merchant Chart */}
      <CardWrapper title="Gasto por Comercio (Este Mes)">
        {merchantChartData.length > 0 ? (
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={merchantChartData}
                margin={{ top: 10, right: 16, left: 8, bottom: 8 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="rgba(255,255,255,0.06)"
                />
                <XAxis
                  dataKey="merchant"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 700 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  tickFormatter={(value: number) =>
                    value >= 1_000_000
                      ? `${(value / 1_000_000).toFixed(1)}M`
                      : value >= 1_000
                        ? `${Math.round(value / 1_000)}k`
                        : String(value)
                  }
                />
                <Tooltip
                  cursor={{ fill: 'rgba(99, 102, 241, 0.08)' }}
                  formatter={(value) => [formatGs(Number(value ?? 0)), 'Gastado']}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderRadius: '16px',
                    border: '1px solid rgba(255,255,255,0.1)',
                    boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.5)',
                    color: '#fff',
                  }}
                  itemStyle={{ color: '#818cf8', fontWeight: 'bold' }}
                />
                <Bar dataKey="total" fill="#6366f1" radius={[10, 10, 0, 0]} maxBarSize={56} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="text-center py-14">
            <Store size={32} className="mx-auto mb-3 text-slate-600" />
            <p className="text-sm font-bold text-slate-400">
              Aún no hay gastos en Supermercado registrados este mes.
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Al cargar una compra, indica el comercio (ej: Superseis, Stock, Biggie) para comparar
              aquí.
            </p>
          </div>
        )}
      </CardWrapper>

      {/* Active Supermarket Benefits */}
      <CardWrapper title="Beneficios Activos de Supermercado">
        <div className="flex items-center justify-between mb-4">
          <p className="text-[10px] text-slate-500 font-black uppercase tracking-widest">
            Hoy es {todayDayName}
          </p>
          <Button
            variant="ghost"
            icon={Plus}
            onClick={() => onOpenBenefitModal(null)}
            className="text-[10px] font-black uppercase tracking-widest py-1 border border-white/5"
          >
            Añadir Beneficio
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {supermarketBenefits.map((benefit) => {
            const appliesToday = doesBenefitApplyToday(benefit, now);
            return (
              <div
                key={benefit.id}
                onClick={() => onOpenBenefitModal(benefit)}
                className={cn(
                  'cursor-pointer rounded-2xl p-4 border transition-all',
                  appliesToday
                    ? 'bg-emerald-500/10 border-emerald-500/35 shadow-lg shadow-emerald-500/10'
                    : 'bg-white/[0.02] border-white/5 hover:border-indigo-500/30'
                )}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="bg-emerald-500/15 text-emerald-400 text-[10px] font-black px-2 py-0.5 rounded-full border border-emerald-500/20">
                      {benefit.discount}% OFF
                    </span>
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                      {benefit.bank}
                    </span>
                  </div>
                  {appliesToday && (
                    <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full bg-emerald-500 text-slate-950">
                      Hoy
                    </span>
                  )}
                </div>
                <h4 className="text-xs font-black text-white uppercase tracking-tight mb-1">
                  {benefit.title}
                </h4>
                <p className="text-[11px] text-slate-400 leading-relaxed mb-3">
                  {benefit.description}
                </p>
                <div className="flex flex-wrap gap-1">
                  {benefit.days.map((day) => {
                    const isTodayTag = normalizeText(day) === normalizeText(todayDayName);
                    return (
                      <span
                        key={day}
                        className={cn(
                          'text-[9px] font-black px-2 py-0.5 rounded uppercase border',
                          isTodayTag
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                            : 'bg-white/5 text-slate-500 border-white/5'
                        )}
                      >
                        {day}
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {supermarketBenefits.length === 0 && (
            <div className="col-span-full text-center py-8 text-xs text-slate-500">
              No tienes beneficios activos en categoría Supermercado.
            </div>
          )}
        </div>
      </CardWrapper>

      {/* Current month supermarket purchases */}
      {currentMonthTxs.length > 0 && (
        <CardWrapper title="Compras de Supermercado del Mes">
          <div className="divide-y divide-white/5">
            {currentMonthTxs.map((tx) => (
              <div
                key={tx.id}
                onClick={() => onOpenTransactionModal(tx)}
                className="py-3 flex items-center justify-between gap-4 cursor-pointer hover:bg-white/[0.02] px-2 rounded-xl transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate uppercase tracking-tight">
                    {tx.description}
                  </p>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-[10px] font-bold text-slate-500 uppercase">
                      {format(parseISO(tx.date), 'dd/MM/yyyy')}
                    </span>
                    {tx.merchant && (
                      <span className="text-[9px] font-black text-indigo-300 bg-indigo-500/15 border border-indigo-500/20 px-1.5 py-0.5 rounded uppercase">
                        {tx.merchant}
                      </span>
                    )}
                  </div>
                </div>
                <span className="text-sm font-black text-white shrink-0">
                  - {formatGs(Math.abs(tx.amount))}
                </span>
              </div>
            ))}
          </div>
        </CardWrapper>
      )}
    </motion.div>
  );
};

export default SupermarketTab;
