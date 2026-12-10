import React from 'react';
import { motion } from 'motion/react';
import { Plus, ShieldCheck } from 'lucide-react';
import type { Envelope } from '../../types';
import { cn, formatGs } from '../../lib/format';
import { CardWrapper } from '../ui/CardWrapper';
import { Button } from '../ui/Button';

interface EnvelopesTabProps {
  envelopes: Envelope[];
  onOpenEnvelopeModal: (envelope?: Envelope | null) => void;
}

export const EnvelopesTab: React.FC<EnvelopesTabProps> = ({ envelopes, onOpenEnvelopeModal }) => (
  <motion.div
    key="envelopes"
    initial={{ opacity: 0, x: 20 }}
    animate={{ opacity: 1, x: 0 }}
    exit={{ opacity: 0, x: -20 }}
    className="space-y-6"
  >
    <div className="bg-white/5 border border-white/10 rounded-3xl p-6 mb-8 backdrop-blur-3xl relative overflow-hidden group">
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
                  <p className="text-2xl font-bold text-slate-900">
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

              <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden">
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
                <span className={cn(ratio >= 1 ? 'text-emerald-600' : 'text-indigo-600')}>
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
        <span className="font-bold uppercase tracking-widest text-sm">Nuevo Sobre de Blindaje</span>
      </button>
    </div>
  </motion.div>
);
