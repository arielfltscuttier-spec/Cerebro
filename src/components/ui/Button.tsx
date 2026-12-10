import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/format';

interface ButtonProps {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'zap';
  className?: string;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
  icon?: LucideIcon;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  onClick,
  variant = 'primary',
  className,
  disabled,
  type = 'button',
  icon: Icon,
}) => {
  const variants = {
    primary: 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-indigo-200',
    secondary:
      'bg-slate-800/50 text-slate-300 hover:bg-slate-800 hover:text-white border border-white/5 shadow-none',
    ghost: 'bg-transparent text-slate-400 hover:bg-slate-800/50 hover:text-white',
    danger:
      'bg-rose-500/10 text-rose-400 hover:bg-rose-500 hover:text-white border border-rose-500/20 shadow-none',
    success:
      'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500 hover:text-white border border-emerald-500/20 shadow-none',
    zap: 'bg-amber-400 text-slate-950 hover:bg-amber-500 shadow-amber-900/20 font-bold',
  };

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      type={type}
      className={cn(
        'flex items-center justify-center gap-2 px-4 py-2 rounded-xl transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none shadow-sm',
        variants[variant],
        className
      )}
    >
      {Icon && <Icon size={18} />}
      {children}
    </button>
  );
};
