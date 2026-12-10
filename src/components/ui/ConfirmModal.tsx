import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle } from 'lucide-react';
import type { ConfirmDialogState } from '../../types';
import { Button } from './Button';

interface ConfirmModalProps {
  dialog: ConfirmDialogState | null;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({ dialog, onCancel }) => {
  const [isConfirming, setIsConfirming] = useState(false);

  const handleConfirm = async () => {
    if (!dialog || isConfirming) return;
    setIsConfirming(true);
    try {
      await dialog.onConfirm();
    } finally {
      setIsConfirming(false);
    }
  };

  return (
    <AnimatePresence>
      {dialog && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={isConfirming ? undefined : onCancel}
            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 16 }}
            className="relative bg-slate-900/95 backdrop-blur-2xl border border-white/10 shadow-2xl w-full max-w-md rounded-3xl p-6 space-y-5"
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-2xl bg-rose-500/10 text-rose-400 border border-rose-500/20 shrink-0">
                <AlertCircle size={20} />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">{dialog.title}</h3>
                <p className="text-sm text-slate-400 mt-1 leading-relaxed">{dialog.message}</p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <Button variant="secondary" onClick={onCancel} disabled={isConfirming} className="text-xs font-bold">
                Cancelar
              </Button>
              <Button
                variant={dialog.variant === 'primary' ? 'primary' : 'danger'}
                onClick={handleConfirm}
                disabled={isConfirming}
                className="text-xs font-bold"
              >
                {isConfirming ? 'Procesando...' : dialog.confirmLabel || 'Confirmar'}
              </Button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
