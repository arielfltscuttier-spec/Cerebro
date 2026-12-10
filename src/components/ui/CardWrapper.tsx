import React from 'react';
import { motion } from 'motion/react';
import { cn } from '../../lib/format';

interface CardWrapperProps {
  children: React.ReactNode;
  className?: string;
  title?: string;
  subtitle?: string;
}

export const CardWrapper: React.FC<CardWrapperProps> = ({
  children,
  className,
  title,
  subtitle,
}) => (
  <motion.div
    initial={{ opacity: 0, y: 15 }}
    animate={{ opacity: 1, y: 0 }}
    className={cn(
      'bg-slate-900/40 backdrop-blur-xl border border-white/5 rounded-2xl p-6 shadow-2xl overflow-hidden',
      'hover:border-white/10 transition-all duration-300 relative',
      className
    )}
  >
    {title && (
      <div className="mb-6 flex items-start gap-3">
        <div className="w-[2px] h-4 bg-indigo-500 rounded-full mt-0.5" />
        <div>
          <h3 className="text-xs font-black uppercase tracking-[0.2em] text-slate-400">
            {title.includes(' ') ? (
              <>
                <span className="text-white">{title.split(' ')[0]}</span>{' '}
                <span className="font-light">{title.split(' ').slice(1).join(' ')}</span>
              </>
            ) : (
              title
            )}
          </h3>
          {subtitle && (
            <p className="text-[10px] text-slate-500 mt-1 font-bold uppercase tracking-widest leading-none">
              {subtitle}
            </p>
          )}
        </div>
      </div>
    )}
    {children}
  </motion.div>
);
