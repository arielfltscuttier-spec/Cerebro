import React from 'react';
import { motion } from 'motion/react';
import { BrainCircuit, Zap } from 'lucide-react';
import { CardWrapper } from '../ui/CardWrapper';
import { Button } from '../ui/Button';

interface StrategyTabProps {
  aiStrategy: string | null;
  isGeneratingStrategy: boolean;
  onGenerateStrategy: () => void;
}

const StrategyTab: React.FC<StrategyTabProps> = ({
  aiStrategy,
  isGeneratingStrategy,
  onGenerateStrategy,
}) => (
  <motion.div
    key="strategy"
    initial={{ opacity: 0, x: 20 }}
    animate={{ opacity: 1, x: 0 }}
    exit={{ opacity: 0, x: -20 }}
    className="space-y-6"
  >
    <CardWrapper className="bg-slate-900 shadow-indigo-500/5 overflow-hidden relative border-white/5">
      <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-8">
        <div className="max-w-md">
          <div className="flex items-center gap-3 mb-6">
            <div className="bg-indigo-500/20 p-3 rounded-2xl text-indigo-400 border border-indigo-500/20 shadow-xl">
              <BrainCircuit size={28} />
            </div>
            <div>
              <h3 className="text-sm font-black text-white uppercase tracking-[0.2em]">
                Cerebro <span className="font-light">Financiero IA</span>
              </h3>
              <p className="text-[10px] text-indigo-400/60 font-black uppercase tracking-widest">
                Analítica Predictiva
              </p>
            </div>
          </div>
          <p className="text-slate-400 text-sm leading-relaxed font-medium">
            Analizo tu historia clínica financiera para proyectar la mejor distribución logística de
            tus fondos este mes basada en el{' '}
            <span className="text-white">Escenario de Blindaje</span>.
          </p>
        </div>
        <Button
          variant="zap"
          icon={Zap}
          onClick={onGenerateStrategy}
          disabled={isGeneratingStrategy}
          className="md:h-14 md:px-8 text-xs font-black uppercase tracking-[0.2em]"
        >
          {isGeneratingStrategy ? 'Calculando...' : 'Desplegar Estrategia'}
        </Button>
      </div>
      <div className="absolute top-0 right-0 w-80 h-80 bg-indigo-500/5 blur-[120px] rounded-full -mr-32 -mt-32" />
    </CardWrapper>

    {aiStrategy && (
      <CardWrapper className="border-white/5 bg-slate-950/40">
        <div className="flex items-center justify-between mb-8 border-b border-white/5 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-1 h-4 bg-indigo-500 rounded-full" />
            <h4 className="text-[10px] font-black text-white uppercase tracking-[0.2em]">
              Hoja de <span className="font-light">Ruta</span>
            </h4>
          </div>
          <span className="text-[9px] font-black text-slate-600 uppercase tracking-widest">
            Sincronizado: Justo Ahora
          </span>
        </div>
        <div className="text-slate-400 text-sm whitespace-pre-wrap leading-loose font-medium font-mono">
          {aiStrategy}
        </div>
      </CardWrapper>
    )}
  </motion.div>
);

export default StrategyTab;
