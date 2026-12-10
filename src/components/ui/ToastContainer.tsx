import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, Check, Info, X } from 'lucide-react';
import type { ToastMessage } from '../../types';
import { cn } from '../../lib/format';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => (
  <div
    aria-live="polite"
    className="fixed top-4 right-4 z-[130] flex flex-col gap-2 w-[calc(100%-2rem)] max-w-sm pointer-events-none"
  >
    <AnimatePresence>
      {toasts.map((toast) => (
        <motion.div
          key={toast.id}
          initial={{ opacity: 0, y: -12, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -12, scale: 0.96 }}
          className={cn(
            'pointer-events-auto flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-semibold shadow-2xl backdrop-blur-xl',
            toast.variant === 'success' &&
              'bg-slate-900/95 border-emerald-500/30 text-emerald-300',
            toast.variant === 'error' &&
              'bg-slate-900/95 border-rose-500/30 text-rose-300',
            toast.variant === 'info' &&
              'bg-slate-900/95 border-indigo-500/30 text-indigo-200'
          )}
        >
          <div className="flex items-center gap-2.5">
            {toast.variant === 'success' && <Check size={16} className="shrink-0 text-emerald-400" />}
            {toast.variant === 'error' && <AlertCircle size={16} className="shrink-0 text-rose-400" />}
            {toast.variant === 'info' && <Info size={16} className="shrink-0 text-indigo-400" />}
            <span className="leading-snug">{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
            aria-label="Cerrar aviso"
          >
            <X size={14} />
          </button>
        </motion.div>
      ))}
    </AnimatePresence>
  </div>
);
