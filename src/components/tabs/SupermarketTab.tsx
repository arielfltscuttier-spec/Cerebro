import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUp,
  Camera,
  Check,
  Loader2,
  Package,
  Plus,
  ShoppingCart,
  Store,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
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
import type {
  Account,
  Benefit,
  Card,
  CurrencyCode,
  FxRates,
  GroceryReceipt,
  GroceryReceiptItem,
  ParsedReceiptResponse,
  Transaction,
} from '../../types';
import type { SaveGroceryReceiptPayload } from '../../lib/services';
import { doesBenefitApplyToday, getSpanishDayName, normalizeText } from '../../lib/alerts';
import { cn, formatGs, formatMoney, normalizeCurrency, toPYG } from '../../lib/format';
import { CardWrapper } from '../ui/CardWrapper';
import { Button } from '../ui/Button';

interface SupermarketTabProps {
  allTransactions: Transaction[];
  groceryReceipts: GroceryReceipt[];
  accounts: Account[];
  cards: Card[];
  benefits: Benefit[];
  fxRates: FxRates;
  onBack: () => void;
  onScanReceipt: (imageBase64: string, mimeType: string) => Promise<ParsedReceiptResponse>;
  onSaveGroceryReceipt: (payload: SaveGroceryReceiptPayload, file: File) => Promise<boolean>;
  onOpenBenefitModal: (benefit?: Benefit | null) => void;
  onOpenTransactionModal: (tx?: Transaction | null) => void;
  onNotify: (message: string, variant?: 'success' | 'error' | 'info') => void;
}

interface ResizedReceiptImage {
  file: File;
  base64: string;
  mimeType: string;
}

interface DraftReceiptState {
  merchant: string;
  date: string;
  total: number;
  currency: CurrencyCode;
  accountId: string;
  items: GroceryReceiptItem[];
  serverWarning: boolean;
  file: File;
}

interface ProductSummary {
  normalizedName: string;
  displayName: string;
  count: number;
  lastPricePYG: number;
  lastPriceOrig: number;
  lastCurrency: CurrencyCode;
  avgPricePYG: number;
  lastDate: string;
  lastMerchant: string;
  increasePct: number;
  isPriceUp: boolean;
}

async function resizeImageToMaxWidth(file: File, maxWidth = 1600): Promise<ResizedReceiptImage> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
      image.src = objectUrl;
    });

    const scale = img.width > maxWidth ? maxWidth / img.width : 1;
    const targetWidth = Math.max(1, Math.round(img.width * scale));
    const targetHeight = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el procesador de imagen del navegador.');
    }
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const mimeType = 'image/jpeg';
    const dataUrl = canvas.toDataURL(mimeType, 0.82);
    const base64 = dataUrl.split(',')[1] || '';
    if (!base64) {
      throw new Error('Error al comprimir la imagen del ticket.');
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('No se pudo generar el archivo comprimido.'))),
        mimeType,
        0.82
      );
    });

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'ticket';
    const resizedFile = new File([blob], `${baseName}.jpg`, { type: mimeType });

    return {
      file: resizedFile,
      base64,
      mimeType,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const SupermarketTab: React.FC<SupermarketTabProps> = ({
  allTransactions,
  groceryReceipts,
  accounts,
  cards,
  benefits,
  fxRates,
  onBack,
  onScanReceipt,
  onSaveGroceryReceipt,
  onOpenBenefitModal,
  onOpenTransactionModal,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isScanningReceipt, setIsScanningReceipt] = useState(false);
  const [isSavingReceipt, setIsSavingReceipt] = useState(false);
  const [draftReceipt, setDraftReceipt] = useState<DraftReceiptState | null>(null);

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
        const pygAmount = toPYG(Math.abs(tx.amount), tx.currency, fxRates);

        if (y === currentYear && m === currentMonth) {
          currTxs.push(tx);
          currSum += pygAmount;
          const merchantLabel = tx.merchant?.trim() || 'Sin comercio';
          byMerchant[merchantLabel] = (byMerchant[merchantLabel] || 0) + pygAmount;
        } else if (y === prevYear && m === prevMonth) {
          prevSum += pygAmount;
        }
      } catch {
        // Ignore malformed dates
      }
    }

    const chartData = Object.entries(byMerchant)
      .map(([merchant, total]) => ({ merchant, total: Math.round(total) }))
      .sort((a, b) => b.total - a.total);

    const pct = prevSum > 0 ? Math.round(((currSum - prevSum) / prevSum) * 100) : null;

    return {
      currentMonthTxs: currTxs,
      currentTotal: currSum,
      prevTotal: prevSum,
      diffPct: pct,
      merchantChartData: chartData,
    };
  }, [allTransactions, currentYear, currentMonth, prevYear, prevMonth, fxRates]);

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

  // Top 20 most purchased products from grocery_receipts
  const topProducts = useMemo<ProductSummary[]>(() => {
    const sortedReceipts = [...groceryReceipts].sort((a, b) => a.date.localeCompare(b.date));
    const map = new Map<
      string,
      {
        displayName: string;
        count: number;
        sumPricePYG: number;
        lastPricePYG: number;
        lastPriceOrig: number;
        lastCurrency: CurrencyCode;
        lastDate: string;
        lastMerchant: string;
      }
    >();

    for (const receipt of sortedReceipts) {
      const cur = normalizeCurrency(receipt.currency);
      for (const item of receipt.items || []) {
        const key = (item.normalizedName || item.name || '').trim().toLowerCase();
        if (!key) continue;

        const unitOrig =
          Number.isFinite(item.unitPrice) && item.unitPrice > 0
            ? item.unitPrice
            : item.quantity > 0 && item.lineTotal > 0
              ? item.lineTotal / item.quantity
              : 0;
        if (unitOrig <= 0) continue;

        const unitPYG = toPYG(unitOrig, cur, fxRates);
        const existing = map.get(key);
        if (existing) {
          existing.count += 1;
          existing.sumPricePYG += unitPYG;
          if (receipt.date >= existing.lastDate) {
            existing.lastDate = receipt.date;
            existing.lastPricePYG = unitPYG;
            existing.lastPriceOrig = unitOrig;
            existing.lastCurrency = cur;
            existing.lastMerchant = receipt.merchant;
            existing.displayName = item.name || existing.displayName;
          }
        } else {
          map.set(key, {
            displayName: item.name || key,
            count: 1,
            sumPricePYG: unitPYG,
            lastPricePYG: unitPYG,
            lastPriceOrig: unitOrig,
            lastCurrency: cur,
            lastDate: receipt.date,
            lastMerchant: receipt.merchant,
          });
        }
      }
    }

    return Array.from(map.entries())
      .map(([normalizedName, entry]) => {
        const avgPricePYG = entry.count > 0 ? entry.sumPricePYG / entry.count : 0;
        const increasePct =
          avgPricePYG > 0 ? Math.round(((entry.lastPricePYG - avgPricePYG) / avgPricePYG) * 100) : 0;
        const isPriceUp = avgPricePYG > 0 && entry.lastPricePYG > avgPricePYG * 1.1;

        return {
          normalizedName,
          displayName: entry.displayName,
          count: entry.count,
          lastPricePYG: Math.round(entry.lastPricePYG),
          lastPriceOrig: entry.lastPriceOrig,
          lastCurrency: entry.lastCurrency,
          avgPricePYG: Math.round(avgPricePYG),
          lastDate: entry.lastDate,
          lastMerchant: entry.lastMerchant,
          increasePct,
          isPriceUp,
        };
      })
      .sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        return b.lastDate.localeCompare(a.lastDate);
      })
      .slice(0, 20);
  }, [groceryReceipts, fxRates]);

  const handleReceiptFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    e.target.value = '';
    if (!selectedFile) return;

    if (!selectedFile.type.startsWith('image/')) {
      onNotify('Selecciona una imagen válida del ticket.', 'error');
      return;
    }

    setIsScanningReceipt(true);
    try {
      const resized = await resizeImageToMaxWidth(selectedFile, 1600);
      const parsed = await onScanReceipt(resized.base64, resized.mimeType);

      const defaultSourceId = accounts[0]?.id || cards[0]?.id || '';
      setDraftReceipt({
        merchant: parsed.merchant || 'Supermercado',
        date: parsed.date || format(new Date(), 'yyyy-MM-dd'),
        total: parsed.total || 0,
        currency: normalizeCurrency(parsed.currency),
        accountId: defaultSourceId,
        items:
          parsed.items.length > 0
            ? parsed.items
            : [
                {
                  name: '',
                  normalizedName: '',
                  quantity: 1,
                  unitPrice: parsed.total || 0,
                  lineTotal: parsed.total || 0,
                },
              ],
        serverWarning: parsed.warning,
        file: resized.file,
      });

      if (parsed.warning) {
        onNotify(
          'Ticket leído con diferencia mayor al 5% entre los ítems y el total. Revisa la tabla antes de guardar.',
          'info'
        );
      } else {
        onNotify(
          `Ticket de ${parsed.merchant} leído (${parsed.items.length} ítems). Revisa y guarda.`,
          'success'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo leer el ticket.';
      onNotify(msg, 'error');
    } finally {
      setIsScanningReceipt(false);
    }
  };

  const handleUpdateDraftItem = (
    index: number,
    field: keyof GroceryReceiptItem,
    value: string | number
  ) => {
    setDraftReceipt((prev) => {
      if (!prev) return prev;
      const nextItems = prev.items.map((item, idx) => {
        if (idx !== index) return item;
        const updated = { ...item, [field]: value };
        if (field === 'quantity' || field === 'unitPrice') {
          const qty = Number(updated.quantity) || 0;
          const unit = Number(updated.unitPrice) || 0;
          updated.lineTotal = Math.round(qty * unit * 100) / 100;
        }
        return updated;
      });
      return { ...prev, items: nextItems };
    });
  };

  const handleAddDraftRow = () => {
    setDraftReceipt((prev) => {
      if (!prev || prev.items.length >= 200) return prev;
      return {
        ...prev,
        items: [
          ...prev.items,
          { name: '', normalizedName: '', quantity: 1, unitPrice: 0, lineTotal: 0 },
        ],
      };
    });
  };

  const handleRemoveDraftRow = (index: number) => {
    setDraftReceipt((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.filter((_, idx) => idx !== index),
      };
    });
  };

  const handleSaveDraftReceipt = async () => {
    if (!draftReceipt || isSavingReceipt) return;
    if (!draftReceipt.accountId) {
      onNotify('Selecciona una cuenta o tarjeta para registrar el gasto.', 'error');
      return;
    }

    setIsSavingReceipt(true);
    try {
      const ok = await onSaveGroceryReceipt(
        {
          merchant: draftReceipt.merchant,
          date: draftReceipt.date,
          total: draftReceipt.total,
          currency: draftReceipt.currency,
          accountId: draftReceipt.accountId,
          items: draftReceipt.items,
        },
        draftReceipt.file
      );
      if (ok) {
        setDraftReceipt(null);
      }
    } finally {
      setIsSavingReceipt(false);
    }
  };

  const draftItemsSum = useMemo(
    () =>
      draftReceipt
        ? Math.round(
            draftReceipt.items.reduce((acc, item) => acc + (Number(item.lineTotal) || 0), 0) * 100
          ) / 100
        : 0,
    [draftReceipt]
  );

  const draftHasMismatch = useMemo(() => {
    if (!draftReceipt) return false;
    if (draftReceipt.total > 0) {
      return Math.abs(draftItemsSum - draftReceipt.total) / draftReceipt.total > 0.05;
    }
    return draftReceipt.serverWarning || draftItemsSum > 0;
  }, [draftReceipt, draftItemsSum]);

  const diffGs = currentTotal - prevTotal;

  return (
    <motion.div
      key="supermarket"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="space-y-6"
    >
      {/* Hidden camera/file input for receipt scanning */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleReceiptFileChange}
        className="hidden"
      />

      {/* Top action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="ghost"
          icon={ArrowLeft}
          onClick={onBack}
          className="text-xs font-black uppercase tracking-widest border border-white/5"
        >
          Volver al Dashboard
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="zap"
            icon={isScanningReceipt ? Loader2 : Camera}
            disabled={isScanningReceipt}
            onClick={() => fileInputRef.current?.click()}
            className="text-xs font-black uppercase tracking-widest py-2"
          >
            {isScanningReceipt ? 'Analizando ticket...' : 'Escanear ticket'}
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
      </div>

      {/* Editable Scanned Receipt Preview */}
      {draftReceipt && (
        <CardWrapper
          title="Revisar Ticket Escaneado"
          subtitle="Edita comercio, ítems y precios antes de guardar"
          className="border-indigo-500/30 bg-slate-900/80"
        >
          {draftHasMismatch && (
            <div className="mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-xs text-amber-200">
              <div className="flex items-start gap-2.5">
                <AlertTriangle size={16} className="shrink-0 text-amber-400 mt-0.5" />
                <div>
                  <p className="font-black uppercase tracking-wider text-amber-300">
                    Diferencia mayor al 5% entre ítems y total
                  </p>
                  <p className="text-amber-200/80 mt-0.5">
                    Suma de líneas: {formatMoney(draftItemsSum, draftReceipt.currency)} · Total del
                    ticket: {formatMoney(draftReceipt.total, draftReceipt.currency)}. Verifica los
                    montos antes de confirmar.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDraftReceipt((prev) => (prev ? { ...prev, total: draftItemsSum } : prev))
                }
                className="shrink-0 text-[10px] font-black uppercase tracking-widest px-3 py-1.5 rounded-xl bg-amber-400/20 text-amber-200 hover:bg-amber-400/30 border border-amber-400/30 transition-colors"
              >
                Usar suma ({formatMoney(draftItemsSum, draftReceipt.currency)})
              </button>
            </div>
          )}

          {/* Receipt Header Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mb-5">
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
                Comercio
              </label>
              <input
                type="text"
                value={draftReceipt.merchant}
                onChange={(e) =>
                  setDraftReceipt((prev) => (prev ? { ...prev, merchant: e.target.value } : prev))
                }
                placeholder="Ej: Superseis"
                className="w-full bg-slate-950/70 border border-white/10 rounded-xl px-3 py-2.5 text-xs text-white font-bold focus:outline-none focus:border-indigo-500/60"
              />
            </div>

            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
                Fecha
              </label>
              <input
                type="date"
                value={draftReceipt.date}
                onChange={(e) =>
                  setDraftReceipt((prev) => (prev ? { ...prev, date: e.target.value } : prev))
                }
                className="w-full bg-slate-950/70 border border-white/10 rounded-xl px-3 py-2.5 text-xs text-white font-bold focus:outline-none focus:border-indigo-500/60"
              />
            </div>

            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
                Total
              </label>
              <input
                type="number"
                step="any"
                value={draftReceipt.total}
                onChange={(e) =>
                  setDraftReceipt((prev) =>
                    prev ? { ...prev, total: Number(e.target.value) || 0 } : prev
                  )
                }
                className="w-full bg-slate-950/70 border border-white/10 rounded-xl px-3 py-2.5 text-xs text-white font-bold focus:outline-none focus:border-indigo-500/60"
              />
            </div>

            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
                Moneda
              </label>
              <select
                value={draftReceipt.currency}
                onChange={(e) =>
                  setDraftReceipt((prev) =>
                    prev ? { ...prev, currency: normalizeCurrency(e.target.value) } : prev
                  )
                }
                className="w-full bg-slate-950/70 border border-white/10 rounded-xl px-3 py-2.5 text-xs text-white font-bold focus:outline-none focus:border-indigo-500/60"
              >
                <option value="PYG" className="bg-slate-900">
                  PYG (Gs)
                </option>
                <option value="USD" className="bg-slate-900">
                  USD (US$)
                </option>
                <option value="BRL" className="bg-slate-900">
                  BRL (R$)
                </option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">
                Cuenta / Tarjeta
              </label>
              <select
                value={draftReceipt.accountId}
                onChange={(e) =>
                  setDraftReceipt((prev) => (prev ? { ...prev, accountId: e.target.value } : prev))
                }
                className="w-full bg-slate-950/70 border border-white/10 rounded-xl px-3 py-2.5 text-xs text-white font-bold focus:outline-none focus:border-indigo-500/60"
              >
                {accounts.length === 0 && cards.length === 0 && (
                  <option value="" className="bg-slate-900">
                    Sin cuentas/tarjetas
                  </option>
                )}
                {accounts.length > 0 && (
                  <optgroup label="Cuentas" className="bg-slate-900">
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id} className="bg-slate-900 text-white">
                        {acc.name} ({formatMoney(acc.balance, acc.currency)})
                      </option>
                    ))}
                  </optgroup>
                )}
                {cards.length > 0 && (
                  <optgroup label="Tarjetas" className="bg-slate-900">
                    {cards.map((card) => (
                      <option key={card.id} value={card.id} className="bg-slate-900 text-white">
                        Tarjeta: {card.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
          </div>

          {/* Editable Items Table */}
          <div className="overflow-x-auto rounded-2xl border border-white/5 bg-slate-950/40">
            <table className="w-full text-left border-collapse min-w-[640px]">
              <thead>
                <tr className="border-b border-white/5 text-[10px] font-black text-slate-500 uppercase tracking-widest">
                  <th className="py-2.5 px-3">Producto (ticket)</th>
                  <th className="py-2.5 px-3">Nombre normalizado</th>
                  <th className="py-2.5 px-2 w-20 text-right">Cant.</th>
                  <th className="py-2.5 px-2 w-28 text-right">P. Unit.</th>
                  <th className="py-2.5 px-2 w-28 text-right">Subtotal</th>
                  <th className="py-2.5 px-2 w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {draftReceipt.items.map((item, idx) => (
                  <tr key={idx} className="hover:bg-white/[0.02]">
                    <td className="p-2">
                      <input
                        type="text"
                        value={item.name}
                        onChange={(e) => handleUpdateDraftItem(idx, 'name', e.target.value)}
                        placeholder="Descripción"
                        className="w-full bg-slate-900/70 border border-white/5 rounded-lg px-2.5 py-1.5 text-xs text-white font-semibold focus:outline-none focus:border-indigo-500/60"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="text"
                        value={item.normalizedName}
                        onChange={(e) =>
                          handleUpdateDraftItem(idx, 'normalizedName', e.target.value)
                        }
                        placeholder="ej: leche entera"
                        className="w-full bg-slate-900/70 border border-white/5 rounded-lg px-2.5 py-1.5 text-xs text-slate-300 focus:outline-none focus:border-indigo-500/60"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        step="any"
                        min={0}
                        value={item.quantity}
                        onChange={(e) =>
                          handleUpdateDraftItem(idx, 'quantity', Number(e.target.value) || 0)
                        }
                        className="w-full text-right bg-slate-900/70 border border-white/5 rounded-lg px-2 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-indigo-500/60"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        step="any"
                        min={0}
                        value={item.unitPrice}
                        onChange={(e) =>
                          handleUpdateDraftItem(idx, 'unitPrice', Number(e.target.value) || 0)
                        }
                        className="w-full text-right bg-slate-900/70 border border-white/5 rounded-lg px-2 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-indigo-500/60"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        step="any"
                        min={0}
                        value={item.lineTotal}
                        onChange={(e) =>
                          handleUpdateDraftItem(idx, 'lineTotal', Number(e.target.value) || 0)
                        }
                        className="w-full text-right bg-slate-900/70 border border-white/5 rounded-lg px-2 py-1.5 text-xs text-emerald-300 font-mono font-bold focus:outline-none focus:border-indigo-500/60"
                      />
                    </td>
                    <td className="p-2 text-center">
                      <button
                        type="button"
                        onClick={() => handleRemoveDraftRow(idx)}
                        aria-label="Eliminar ítem"
                        className="p-1.5 text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                icon={Plus}
                onClick={handleAddDraftRow}
                disabled={draftReceipt.items.length >= 200}
                className="text-[10px] font-black uppercase tracking-widest py-1.5 border border-white/5"
              >
                Agregar ítem
              </Button>
              <span className="text-[11px] font-bold text-slate-400">
                Suma ítems:{' '}
                <span className="text-white font-black">
                  {formatMoney(draftItemsSum, draftReceipt.currency)}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                icon={X}
                disabled={isSavingReceipt}
                onClick={() => setDraftReceipt(null)}
                className="text-xs font-black uppercase tracking-widest border border-white/5"
              >
                Cancelar
              </Button>
              <Button
                variant="success"
                icon={isSavingReceipt ? Loader2 : Check}
                disabled={isSavingReceipt || !draftReceipt.accountId}
                onClick={handleSaveDraftReceipt}
                className="text-xs font-black uppercase tracking-widest"
              >
                {isSavingReceipt ? 'Guardando...' : 'Guardar ticket y gasto'}
              </Button>
            </div>
          </div>
        </CardWrapper>
      )}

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
              Al cargar una compra o escanear un ticket, indica el comercio (ej: Superseis, Stock,
              Biggie) para comparar aquí.
            </p>
          </div>
        )}
      </CardWrapper>

      {/* Mis productos (Top 20 from grocery_receipts) */}
      <CardWrapper
        title="Mis productos"
        subtitle="Top 20 más comprados en tus tickets escaneados"
      >
        {topProducts.length > 0 ? (
          <div className="divide-y divide-white/5">
            {topProducts.map((product) => (
              <div
                key={product.normalizedName}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-2 rounded-xl hover:bg-white/[0.02] transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-black text-white uppercase tracking-tight truncate">
                      {product.normalizedName}
                    </p>
                    <span className="text-[9px] font-black text-indigo-300 bg-indigo-500/15 border border-indigo-500/20 px-2 py-0.5 rounded-full uppercase">
                      {product.count} {product.count === 1 ? 'compra' : 'compras'}
                    </span>
                    {product.isPriceUp && (
                      <span
                        title={`Subió ${product.increasePct}% respecto al promedio`}
                        className="inline-flex items-center gap-0.5 text-[9px] font-black text-rose-400 bg-rose-500/15 border border-rose-500/25 px-2 py-0.5 rounded-full uppercase"
                      >
                        <ArrowUp size={11} className="text-rose-400" />+{product.increasePct}%
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mt-0.5 truncate">
                    Último: {product.lastMerchant} · {product.lastDate}
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-6 shrink-0">
                  <div className="text-right">
                    <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest">
                      Promedio
                    </p>
                    <p className="text-xs font-bold text-slate-300">
                      {formatGs(product.avgPricePYG)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest">
                      Último precio
                    </p>
                    <div className="flex items-center justify-end gap-1">
                      {product.isPriceUp && (
                        <ArrowUp size={13} className="text-rose-400 shrink-0" />
                      )}
                      <p
                        className={cn(
                          'text-sm font-black',
                          product.isPriceUp ? 'text-rose-400' : 'text-white'
                        )}
                      >
                        {formatGs(product.lastPricePYG)}
                      </p>
                    </div>
                    {product.lastCurrency !== 'PYG' && (
                      <p className="text-[10px] font-bold text-slate-400">
                        ({formatMoney(product.lastPriceOrig, product.lastCurrency)})
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-10">
            <Package size={30} className="mx-auto mb-3 text-slate-600" />
            <p className="text-sm font-bold text-slate-400">
              Todavía no tienes productos registrados desde tickets.
            </p>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Usa "Escanear ticket" para guardar tus compras con detalle y rastrear subas de precios.
            </p>
            <Button
              variant="secondary"
              icon={Camera}
              disabled={isScanningReceipt}
              onClick={() => fileInputRef.current?.click()}
              className="mx-auto text-xs font-bold"
            >
              Escanear primer ticket
            </Button>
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
            {currentMonthTxs.map((tx) => {
              const cur = normalizeCurrency(tx.currency);
              const pygVal = toPYG(Math.abs(tx.amount), cur, fxRates);
              return (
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
                  <div className="text-right shrink-0">
                    <span className="text-sm font-black text-white">- {formatGs(pygVal)}</span>
                    {cur !== 'PYG' && (
                      <p className="text-[10px] font-bold text-slate-400">
                        ({formatMoney(Math.abs(tx.amount), cur)})
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardWrapper>
      )}
    </motion.div>
  );
};

export default SupermarketTab;
