import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Loader2, MessageCircle, Send, Sparkles, Trash2, User as UserIcon } from 'lucide-react';
import type { FinanceChatMessage } from '../../types';
import { cn } from '../../lib/format';

const Markdown = lazy(() => import('react-markdown'));
import { CardWrapper } from '../ui/CardWrapper';
import { Button } from '../ui/Button';

interface AskTabProps {
  messages: FinanceChatMessage[];
  isSending: boolean;
  onSendMessage: (text: string) => Promise<void>;
  onClearChat: () => void;
}

const SUGGESTED_QUESTIONS = [
  '¿Cuánto gasté en combustible este año?',
  '¿Cuál es mi categoría con más gasto este mes?',
  '¿Cuánto gasté en supermercado por comercio?',
  '¿Cómo están mis deudas, tarjetas y metas de ahorro?',
];

const AskTab: React.FC<AskTabProps> = ({
  messages,
  isSending,
  onSendMessage,
  onClearChat,
}) => {
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isSending) return;
    setInput('');
    await onSendMessage(trimmed);
  };

  const handleSuggestionClick = async (question: string) => {
    if (isSending) return;
    setInput('');
    await onSendMessage(question);
  };

  return (
    <motion.div
      key="ask"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="space-y-6"
    >
      <CardWrapper className="bg-slate-900/60 border-white/5 flex flex-col min-h-[68vh] max-h-[78vh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-4 mb-4 border-b border-white/5 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-indigo-500/15 text-indigo-400 border border-indigo-500/20">
              <MessageCircle size={20} />
            </div>
            <div>
              <h3 className="text-xs font-black text-white uppercase tracking-[0.2em]">
                Chat con tus <span className="font-light text-indigo-300">Finanzas</span>
              </h3>
              <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-0.5">
                Basado en tus últimos 12 meses · Historial solo en memoria
              </p>
            </div>
          </div>

          {messages.length > 0 && (
            <Button
              variant="ghost"
              icon={Trash2}
              disabled={isSending}
              onClick={onClearChat}
              className="py-1.5 px-3 text-[10px] font-black uppercase tracking-widest border border-white/5"
            >
              Limpiar
            </Button>
          )}
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          {messages.length === 0 ? (
            <div className="py-8 flex flex-col items-center justify-center text-center space-y-6">
              <div className="p-4 rounded-3xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
                <Sparkles size={28} />
              </div>
              <div className="max-w-md space-y-1.5">
                <h4 className="text-base font-black text-white tracking-tight">
                  Pregunta lo que quieras sobre tu dinero
                </h4>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Consulto en tiempo real tus cuentas, tarjetas, movimientos de los últimos 12
                  meses, presupuestos, metas, deudas y pagos recurrentes para responderte en
                  guaraníes.
                </p>
              </div>

              <div className="w-full max-w-2xl grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={isSending}
                    onClick={() => handleSuggestionClick(q)}
                    className="text-left p-3.5 rounded-2xl bg-white/[0.03] hover:bg-indigo-500/10 border border-white/5 hover:border-indigo-500/30 text-xs font-bold text-slate-300 hover:text-white transition-all disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={`${msg.role}-${idx}`}
                  className={cn('flex items-start gap-3', isUser ? 'justify-end' : 'justify-start')}
                >
                  {!isUser && (
                    <div className="p-2 rounded-xl bg-indigo-500/15 text-indigo-400 border border-indigo-500/20 shrink-0 mt-0.5">
                      <Sparkles size={15} />
                    </div>
                  )}

                  <div
                    className={cn(
                      'max-w-[85%] sm:max-w-[78%] rounded-2xl px-4 py-3 text-sm leading-relaxed',
                      isUser
                        ? 'bg-indigo-600 text-white font-semibold rounded-tr-sm'
                        : 'bg-slate-950/70 border border-white/10 text-slate-200 rounded-tl-sm'
                    )}
                  >
                    {isUser ? (
                      <p className="whitespace-pre-wrap">{msg.text}</p>
                    ) : (
                      <div className="space-y-2 text-sm text-slate-200">
                        <Suspense fallback={<p className="whitespace-pre-wrap">{msg.text}</p>}>
                          <Markdown
                            components={{
                              p: ({ children }) => <p className="leading-relaxed">{children}</p>,
                              ul: ({ children }) => (
                                <ul className="list-disc pl-5 space-y-1 text-slate-300">{children}</ul>
                              ),
                              ol: ({ children }) => (
                                <ol className="list-decimal pl-5 space-y-1 text-slate-300">
                                  {children}
                                </ol>
                              ),
                              li: ({ children }) => <li>{children}</li>,
                              strong: ({ children }) => (
                                <strong className="font-black text-white">{children}</strong>
                              ),
                              h1: ({ children }) => (
                                <h1 className="text-base font-black text-white mt-2">{children}</h1>
                              ),
                              h2: ({ children }) => (
                                <h2 className="text-sm font-black text-indigo-300 uppercase tracking-wider mt-3">
                                  {children}
                                </h2>
                              ),
                              h3: ({ children }) => (
                                <h3 className="text-xs font-black text-white uppercase tracking-wider mt-2">
                                  {children}
                                </h3>
                              ),
                              code: ({ children }) => (
                                <code className="px-1.5 py-0.5 rounded bg-white/10 text-indigo-300 font-mono text-xs">
                                  {children}
                                </code>
                              ),
                              table: ({ children }) => (
                                <div className="overflow-x-auto my-2">
                                  <table className="w-full text-xs border-collapse border border-white/10">
                                    {children}
                                  </table>
                                </div>
                              ),
                              th: ({ children }) => (
                                <th className="border border-white/10 bg-white/5 px-2.5 py-1.5 text-left font-black text-white">
                                  {children}
                                </th>
                              ),
                              td: ({ children }) => (
                                <td className="border border-white/10 px-2.5 py-1.5 text-slate-300">
                                  {children}
                                </td>
                              ),
                            }}
                          >
                            {msg.text}
                          </Markdown>
                        </Suspense>
                      </div>
                    )}
                  </div>

                  {isUser && (
                    <div className="p-2 rounded-xl bg-white/5 text-slate-400 border border-white/10 shrink-0 mt-0.5">
                      <UserIcon size={15} />
                    </div>
                  )}
                </div>
              );
            })
          )}

          {isSending && (
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-indigo-500/15 text-indigo-400 border border-indigo-500/20 shrink-0">
                <Loader2 size={15} className="animate-spin" />
              </div>
              <div className="rounded-2xl rounded-tl-sm px-4 py-3 bg-slate-950/70 border border-white/10 text-xs font-bold text-slate-400">
                Analizando tus datos financieros...
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Input Form */}
        <form
          onSubmit={handleSubmit}
          className="mt-4 pt-4 border-t border-white/5 flex items-center gap-2 shrink-0"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={isSending}
            maxLength={2000}
            placeholder="Ej: ¿Cuánto gasté en combustible este año?"
            className="flex-1 bg-slate-950/70 border border-white/10 rounded-2xl px-4 py-3 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-medium"
          />
          <Button
            type="submit"
            variant="primary"
            icon={isSending ? Loader2 : Send}
            disabled={isSending || !input.trim()}
            className="py-3 px-4 text-xs font-black uppercase tracking-widest shrink-0"
          >
            Enviar
          </Button>
        </form>
      </CardWrapper>
    </motion.div>
  );
};

export default AskTab;
