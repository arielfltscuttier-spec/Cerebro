import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Image as ImageIcon, Plus } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import type { Account, Card, FxRates, Transaction } from '../../types';
import { cn, formatGs, formatMoney, normalizeCurrency, toPYG } from '../../lib/format';
import { CardWrapper } from '../ui/CardWrapper';
import { Button } from '../ui/Button';

interface HistoryTabProps {
  allTransactions: Transaction[];
  accounts: Account[];
  cards: Card[];
  fxRates: FxRates;
  hasMoreTransactions?: boolean;
  isLoadingMoreTransactions?: boolean;
  onLoadMoreTransactions?: () => void;
  onOpenTransactionModal: (tx?: Transaction | null) => void;
  onViewReceipt: (url: string) => void;
}

export const HistoryTab: React.FC<HistoryTabProps> = ({
  allTransactions,
  accounts,
  cards,
  fxRates,
  hasMoreTransactions = false,
  isLoadingMoreTransactions = false,
  onLoadMoreTransactions,
  onOpenTransactionModal,
  onViewReceipt,
}) => {
  const [historyFilter, setHistoryFilter] = useState<'all' | 'income' | 'expense'>('all');

  const filteredHistory = useMemo(() => {
    if (historyFilter === 'all') return allTransactions;
    return allTransactions.filter((t) => t.type === historyFilter);
  }, [allTransactions, historyFilter]);

  const resolveSourceName = (accountId: string): string => {
    const acc = accounts.find((a) => a.id === accountId);
    if (acc) return acc.name;
    const card = cards.find((c) => c.id === accountId);
    if (card) return `Tarjeta: ${card.name}`;
    return 'Cuenta';
  };

  return (
    <motion.div
      key="history"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <div className="flex gap-2">
          <Button
            variant={historyFilter === 'all' ? 'primary' : 'secondary'}
            onClick={() => setHistoryFilter('all')}
            className="py-1.5 px-3 text-xs"
          >
            Todos
          </Button>
          <Button
            variant={historyFilter === 'income' ? 'primary' : 'secondary'}
            onClick={() => setHistoryFilter('income')}
            className="py-1.5 px-3 text-xs"
          >
            Ingresos
          </Button>
          <Button
            variant={historyFilter === 'expense' ? 'primary' : 'secondary'}
            onClick={() => setHistoryFilter('expense')}
            className="py-1.5 px-3 text-xs"
          >
            Gastos
          </Button>
        </div>
        <Button
          variant="zap"
          className="py-1.5 px-4 text-xs font-bold"
          icon={Plus}
          onClick={() => onOpenTransactionModal(null)}
        >
          Registro Manual
        </Button>
      </div>

      <CardWrapper>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-white/5">
                <th className="pb-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">
                  Fecha
                </th>
                <th className="pb-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">
                  Descripción
                </th>
                <th className="pb-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">
                  Categoría
                </th>
                <th className="pb-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">
                  Cuenta
                </th>
                <th className="pb-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">
                  Monto
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.02]">
              {filteredHistory.map((tx) => (
                <tr
                  key={tx.id}
                  onClick={() => onOpenTransactionModal(tx)}
                  className="group hover:bg-white/[0.02] transition-colors cursor-pointer"
                >
                  <td className="py-4 text-xs font-medium text-slate-400 whitespace-nowrap">
                    {format(parseISO(tx.date), 'dd/MM/yyyy')}
                  </td>
                  <td className="py-4">
                    <p className="text-sm font-bold text-white group-hover:text-indigo-400 transition-colors uppercase tracking-tight">
                      {tx.description}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      {tx.merchant && (
                        <span className="text-[9px] font-black text-slate-300 bg-white/10 px-1.5 py-0.5 rounded uppercase tracking-tighter border border-white/10">
                          {tx.merchant}
                        </span>
                      )}
                      {tx.tags && tx.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {tx.tags.map((tag) => (
                            <span
                              key={tag}
                              className="text-[9px] font-black text-indigo-400 bg-indigo-500/10 px-1 rounded uppercase tracking-tighter border border-indigo-500/10"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                      {tx.receiptUrl && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onViewReceipt(tx.receiptUrl!);
                          }}
                          className="flex items-center gap-1 text-[9px] font-bold text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded uppercase hover:bg-emerald-500/20 transition-colors border border-emerald-500/10"
                        >
                          <ImageIcon size={10} />
                          Ticket
                        </button>
                      )}
                    </div>
                  </td>
                  <td className="py-4">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black bg-white/5 text-slate-400 uppercase tracking-widest border border-white/5">
                      {tx.category}
                    </span>
                  </td>
                  <td className="py-4 text-xs font-bold text-slate-500 uppercase">
                    {resolveSourceName(tx.accountId)}
                  </td>
                  <td
                    className={cn(
                      'py-4 text-sm font-bold text-right whitespace-nowrap',
                      tx.type === 'income' ? 'text-emerald-400' : 'text-white'
                    )}
                  >
                    {(() => {
                      const cur = normalizeCurrency(tx.currency);
                      const absAmt = Math.abs(tx.amount);
                      const pygVal = toPYG(absAmt, cur, fxRates);
                      return (
                        <div>
                          <span>
                            {tx.type === 'income' ? '+' : '-'} {formatGs(pygVal)}
                          </span>
                          {cur !== 'PYG' && (
                            <p className="text-[10px] font-bold text-slate-400">
                              ({formatMoney(absAmt, cur)})
                            </p>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filteredHistory.length === 0 && (
            <div className="text-center py-20 text-slate-400">Sin registros que mostrar.</div>
          )}
        </div>
        {hasMoreTransactions && onLoadMoreTransactions && (
          <div className="pt-6 mt-4 border-t border-white/5 flex justify-center">
            <Button
              variant="secondary"
              onClick={onLoadMoreTransactions}
              disabled={isLoadingMoreTransactions}
              className="py-2 px-6 text-xs font-bold uppercase tracking-widest"
            >
              {isLoadingMoreTransactions ? 'Cargando...' : 'Cargar más'}
            </Button>
          </div>
        )}
      </CardWrapper>
    </motion.div>
  );
};
