import React, { Suspense, lazy } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  CreditCard,
  PiggyBank,
  Plus,
  TrendingDown,
  TrendingUp,
  Wallet,
  Zap,
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import type { Account, Benefit, Transaction } from '../../types';
import { cn, formatGs } from '../../lib/format';
import { CardWrapper } from '../ui/CardWrapper';
import { Button } from '../ui/Button';

const DashboardChart = lazy(() => import('./DashboardChart'));

interface DashboardTabProps {
  accounts: Account[];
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
}

export const DashboardTab: React.FC<DashboardTabProps> = ({
  accounts,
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
}) => {
  const today = format(new Date(), 'EEEE');
  const dayMap: Record<string, string> = {
    Monday: 'Lunes',
    Tuesday: 'Martes',
    Wednesday: 'Miércoles',
    Thursday: 'Jueves',
    Friday: 'Viernes',
    Saturday: 'Sábado',
    Sunday: 'Domingo',
  };
  const activeToday = benefits.filter((b) => b.days.includes(dayMap[today] || today));

  return (
    <motion.div
      key="dashboard"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="space-y-6"
    >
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
            <span>Vencimiento Inminente (3d)</span>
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
                          : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                    )}
                  >
                    {acc.type === 'bank' ? (
                      <Wallet size={18} />
                    ) : acc.type === 'savings' ? (
                      <PiggyBank size={18} />
                    ) : (
                      <CreditCard size={18} />
                    )}
                  </div>
                  <div>
                    <p className="font-black text-white group-hover:text-indigo-400 transition-colors uppercase text-[11px] tracking-widest">
                      {acc.name}
                    </p>
                    <p className="text-[9px] text-slate-500 uppercase font-bold tracking-tighter">
                      {acc.type}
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
