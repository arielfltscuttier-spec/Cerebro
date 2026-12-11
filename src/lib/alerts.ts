import {
  addMonths,
  differenceInCalendarDays,
  format,
  parseISO,
  startOfDay,
  subMonths,
} from 'date-fns';
import type {
  Benefit,
  Budget,
  Card,
  CurrencyCode,
  Debt,
  FxRates,
  RecurringPayment,
  Transaction,
  WalletDocument,
} from '../types';
import {
  currentMonthDueDate,
  DEFAULT_FX_RATES,
  formatGs,
  nextDueDate,
  normalizeCurrency,
  toPYG,
} from './format';
import { DOCUMENT_TYPE_LABELS } from './wallet';

export type DueAlertSeverity = 'overdue' | 'urgent' | 'upcoming';

export interface DueAlert {
  id: string;
  kind: 'card' | 'recurring' | 'debt' | 'document';
  sourceId: string;
  title: string;
  amount: number; // in PYG (0 for documents)
  originalAmount?: number;
  currency?: CurrencyCode;
  dueDate: Date;
  dueDateStr: string;
  daysUntil: number;
  severity: DueAlertSeverity;
  subtitle: string;
}

export interface BudgetAlert {
  id: string;
  budgetId: string;
  category: string;
  spent: number;
  limit: number;
  percent: number;
  severity: 'warning' | 'exceeded';
}

export interface DailyTip {
  kind: 'spike' | 'benefit' | 'neutral';
  title: string;
  message: string;
  badge?: string;
  actionLabel?: string;
  actionTarget?: 'supermarket' | 'envelopes' | 'radar' | 'history';
}

const SPANISH_DAYS = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;

const BROWSER_NOTIF_ENABLED_KEY = 'cerebro_browser_notifications_enabled';
const BROWSER_NOTIF_LAST_DATE_KEY = 'cerebro_browser_notifications_last_date';

export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export function getSpanishDayName(referenceDate: Date = new Date()): string {
  return SPANISH_DAYS[referenceDate.getDay()];
}

export function doesBenefitApplyToday(
  benefit: Benefit,
  referenceDate: Date = new Date()
): boolean {
  if (!benefit.isActive) return false;
  const todayNorm = normalizeText(getSpanishDayName(referenceDate));
  return benefit.days.some((d) => normalizeText(d) === todayNorm);
}

export function getMonthlyExpensesByCategory(
  transactions: Transaction[],
  year: number,
  month: number,
  rates: Pick<FxRates, 'USD' | 'BRL'> = DEFAULT_FX_RATES
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const tx of transactions) {
    if (tx.type !== 'expense' && tx.amount >= 0) continue;
    if (normalizeText(tx.category || '') === 'ahorro') continue;
    try {
      const d = parseISO(tx.date);
      if (d.getFullYear() !== year || d.getMonth() !== month) continue;
      const cat = tx.category || 'Varios';
      totals[cat] = (totals[cat] || 0) + toPYG(Math.abs(tx.amount), tx.currency, rates);
    } catch {
      // Ignore malformed dates
    }
  }
  return totals;
}

export function getMonthlyExpensesByMerchant(
  transactions: Transaction[],
  year: number,
  month: number,
  rates: Pick<FxRates, 'USD' | 'BRL'> = DEFAULT_FX_RATES
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const tx of transactions) {
    if (tx.type !== 'expense' && tx.amount >= 0) continue;
    if (normalizeText(tx.category || '') === 'ahorro') continue;
    try {
      const d = parseISO(tx.date);
      if (d.getFullYear() !== year || d.getMonth() !== month) continue;
      const merchant = tx.merchant?.trim();
      if (!merchant) continue;
      totals[merchant] = (totals[merchant] || 0) + toPYG(Math.abs(tx.amount), tx.currency, rates);
    } catch {
      // Ignore malformed dates
    }
  }
  return totals;
}

export function getBudgetAlerts(
  budgets: Budget[],
  transactions: Transaction[],
  rates: Pick<FxRates, 'USD' | 'BRL'> = DEFAULT_FX_RATES,
  referenceDate: Date = new Date()
): BudgetAlert[] {
  const spentByCategory = getMonthlyExpensesByCategory(
    transactions,
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    rates
  );

  const alerts: BudgetAlert[] = [];
  for (const budget of budgets) {
    if (normalizeText(budget.category || '') === 'ahorro') continue;
    if (!budget.monthlyLimit || budget.monthlyLimit <= 0) continue;
    const spent = spentByCategory[budget.category] || 0;
    const percent = (spent / budget.monthlyLimit) * 100;
    if (percent >= 80) {
      alerts.push({
        id: `budget:${budget.id}`,
        budgetId: budget.id,
        category: budget.category,
        spent,
        limit: budget.monthlyLimit,
        percent,
        severity: percent >= 100 ? 'exceeded' : 'warning',
      });
    }
  }

  return alerts.sort((a, b) => b.percent - a.percent);
}

export function getDailyTip(
  transactions: Transaction[],
  benefits: Benefit[],
  rates: Pick<FxRates, 'USD' | 'BRL'> = DEFAULT_FX_RATES,
  referenceDate: Date = new Date()
): DailyTip {
  const prevMonthDate = subMonths(referenceDate, 1);
  const currByCat = getMonthlyExpensesByCategory(
    transactions,
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    rates
  );
  const prevByCat = getMonthlyExpensesByCategory(
    transactions,
    prevMonthDate.getFullYear(),
    prevMonthDate.getMonth(),
    rates
  );

  let topSpike: {
    category: string;
    curr: number;
    prev: number;
    diff: number;
    pct: number;
  } | null = null;

  for (const [category, curr] of Object.entries(currByCat)) {
    const prev = prevByCat[category] || 0;
    if (prev > 0 && curr > prev) {
      const diff = curr - prev;
      const pct = Math.round((diff / prev) * 100);
      if (!topSpike || pct > topSpike.pct || (pct === topSpike.pct && diff > topSpike.diff)) {
        topSpike = { category, curr, prev, diff, pct };
      }
    }
  }

  const todayName = getSpanishDayName(referenceDate);
  const activeToday = benefits
    .filter((b) => doesBenefitApplyToday(b, referenceDate))
    .sort((a, b) => b.discount - a.discount);

  if (topSpike) {
    const isSuper = normalizeText(topSpike.category) === 'supermercado';
    return {
      kind: 'spike',
      title: `${topSpike.category} subió +${topSpike.pct}% vs. el mes pasado`,
      message: `Llevas ${formatGs(topSpike.curr)} este mes frente a ${formatGs(topSpike.prev)} el mes anterior (+${formatGs(topSpike.diff)}). Revisa tus compras o define un tope mensual.`,
      badge: `+${topSpike.pct}%`,
      actionLabel: isSuper ? 'Ver Supermercado' : 'Ver Presupuestos',
      actionTarget: isSuper ? 'supermarket' : 'envelopes',
    };
  }

  if (activeToday.length > 0) {
    const best = activeToday[0];
    const isSuper = normalizeText(best.category).includes('supermercado');
    return {
      kind: 'benefit',
      title: `Hoy ${todayName.toLowerCase()}: ${best.discount}% con ${best.bank}`,
      message: `${best.title}${best.description ? ` — ${best.description}` : ''}`,
      badge: `${best.discount}% OFF`,
      actionLabel: isSuper ? 'Ver Supermercado' : 'Ver Beneficios',
      actionTarget: isSuper ? 'supermarket' : 'radar',
    };
  }

  const topCurrent = Object.entries(currByCat).sort((a, b) => b[1] - a[1])[0];
  if (topCurrent) {
    return {
      kind: 'neutral',
      title: `Tu mayor gasto del mes es ${topCurrent[0]}`,
      message: `Acumulas ${formatGs(topCurrent[1])} en ${topCurrent[0]} este mes. Configurar un presupuesto te avisará al pasar el 80%.`,
      actionLabel: 'Configurar Presupuestos',
      actionTarget: 'envelopes',
    };
  }

  return {
    kind: 'neutral',
    title: 'Registra tus gastos con comercio',
    message:
      'Indicar el comercio en tus compras de Supermercado y definir presupuestos mensuales te permitirá detectar dónde ahorrar cada semana.',
    actionLabel: 'Ver Presupuestos',
    actionTarget: 'envelopes',
  };
}

function getSeverity(daysUntil: number): DueAlertSeverity {
  if (daysUntil < 0) return 'overdue';
  if (daysUntil <= 2) return 'urgent';
  return 'upcoming';
}

export function getDueAlerts(
  cards: Card[],
  recurringPayments: RecurringPayment[],
  rates: Pick<FxRates, 'USD' | 'BRL'> = DEFAULT_FX_RATES,
  referenceDate: Date = new Date(),
  debts: Debt[] = [],
  walletDocuments: WalletDocument[] = []
): DueAlert[] {
  const today = startOfDay(referenceDate);
  const currentMonthKey = format(today, 'yyyy-MM');
  const alerts: DueAlert[] = [];

  for (const card of cards) {
    if (card.currentBalance <= 0) continue;
    const due = nextDueDate(card, today);
    if (!due) continue;
    const daysUntil = differenceInCalendarDays(due, today);
    const currency = normalizeCurrency(card.currency);
    if (daysUntil <= 5) {
      alerts.push({
        id: `card:${card.id}`,
        kind: 'card',
        sourceId: card.id,
        title: card.name,
        amount: toPYG(card.currentBalance, currency, rates),
        originalAmount: currency !== 'PYG' ? card.currentBalance : undefined,
        currency,
        dueDate: due,
        dueDateStr: format(due, 'yyyy-MM-dd'),
        daysUntil,
        severity: getSeverity(daysUntil),
        subtitle: 'Tarjeta de crédito',
      });
    }
  }

  for (const payment of recurringPayments) {
    if (!payment.isActive) continue;
    const currency = normalizeCurrency(payment.currency);
    const amountPyg = toPYG(payment.amount, currency, rates);

    if (payment.lastPaidMonth !== currentMonthKey) {
      const thisMonthDue = currentMonthDueDate(payment.dueDay, today);
      const daysUntil = differenceInCalendarDays(thisMonthDue, today);
      if (daysUntil <= 5) {
        alerts.push({
          id: `recurring:${payment.id}:${currentMonthKey}`,
          kind: 'recurring',
          sourceId: payment.id,
          title: payment.name,
          amount: amountPyg,
          originalAmount: currency !== 'PYG' ? payment.amount : undefined,
          currency,
          dueDate: thisMonthDue,
          dueDateStr: format(thisMonthDue, 'yyyy-MM-dd'),
          daysUntil,
          severity: getSeverity(daysUntil),
          subtitle: payment.category,
        });
      }
    } else {
      const nextMonthRef = addMonths(today, 1);
      const nextMonthKey = format(nextMonthRef, 'yyyy-MM');
      if (payment.lastPaidMonth !== nextMonthKey) {
        const nextMonthDue = currentMonthDueDate(payment.dueDay, nextMonthRef);
        const daysUntil = differenceInCalendarDays(nextMonthDue, today);
        if (daysUntil >= 0 && daysUntil <= 5) {
          alerts.push({
            id: `recurring:${payment.id}:${nextMonthKey}`,
            kind: 'recurring',
            sourceId: payment.id,
            title: payment.name,
            amount: amountPyg,
            originalAmount: currency !== 'PYG' ? payment.amount : undefined,
            currency,
            dueDate: nextMonthDue,
            dueDateStr: format(nextMonthDue, 'yyyy-MM-dd'),
            daysUntil,
            severity: getSeverity(daysUntil),
            subtitle: payment.category,
          });
        }
      }
    }
  }

  for (const debt of debts) {
    if (!debt.dueDay || debt.balance <= 0) continue;
    const currency = normalizeCurrency(debt.currency);
    const rawAmount =
      debt.installmentAmount && debt.installmentAmount > 0
        ? Math.min(debt.installmentAmount, debt.balance)
        : debt.balance;
    const amountPyg = toPYG(rawAmount, currency, rates);
    const subtitle =
      debt.direction === 'i_owe'
        ? `Cuota deuda · ${debt.counterparty}`
        : `Cobro préstamo · ${debt.counterparty}`;

    if (debt.lastPaidMonth !== currentMonthKey) {
      const thisMonthDue = currentMonthDueDate(debt.dueDay, today);
      const daysUntil = differenceInCalendarDays(thisMonthDue, today);
      if (daysUntil <= 5) {
        alerts.push({
          id: `debt:${debt.id}:${currentMonthKey}`,
          kind: 'debt',
          sourceId: debt.id,
          title: debt.name,
          amount: amountPyg,
          originalAmount: currency !== 'PYG' ? rawAmount : undefined,
          currency,
          dueDate: thisMonthDue,
          dueDateStr: format(thisMonthDue, 'yyyy-MM-dd'),
          daysUntil,
          severity: getSeverity(daysUntil),
          subtitle,
        });
      }
    } else {
      const nextMonthRef = addMonths(today, 1);
      const nextMonthKey = format(nextMonthRef, 'yyyy-MM');
      if (debt.lastPaidMonth !== nextMonthKey) {
        const nextMonthDue = currentMonthDueDate(debt.dueDay, nextMonthRef);
        const daysUntil = differenceInCalendarDays(nextMonthDue, today);
        if (daysUntil >= 0 && daysUntil <= 5) {
          alerts.push({
            id: `debt:${debt.id}:${nextMonthKey}`,
            kind: 'debt',
            sourceId: debt.id,
            title: debt.name,
            amount: amountPyg,
            originalAmount: currency !== 'PYG' ? rawAmount : undefined,
            currency,
            dueDate: nextMonthDue,
            dueDateStr: format(nextMonthDue, 'yyyy-MM-dd'),
            daysUntil,
            severity: getSeverity(daysUntil),
            subtitle,
          });
        }
      }
    }
  }

  for (const docItem of walletDocuments) {
    if (!docItem.expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(docItem.expiryDate)) continue;
    try {
      const due = startOfDay(parseISO(docItem.expiryDate));
      if (Number.isNaN(due.getTime())) continue;
      const daysUntil = differenceInCalendarDays(due, today);
      if (daysUntil <= 30) {
        const docSeverity: DueAlertSeverity =
          daysUntil < 0 ? 'overdue' : daysUntil <= 7 ? 'urgent' : 'upcoming';
        const typeLabel = DOCUMENT_TYPE_LABELS[docItem.type] || 'Documento';
        alerts.push({
          id: `document:${docItem.id}`,
          kind: 'document',
          sourceId: docItem.id,
          title: docItem.title,
          amount: 0,
          dueDate: due,
          dueDateStr: docItem.expiryDate,
          daysUntil,
          severity: docSeverity,
          subtitle: `${typeLabel} · ${docItem.holderName}`,
        });
      }
    } catch {
      // Ignore malformed expiryDate
    }
  }

  return alerts.sort((a, b) => a.daysUntil - b.daysUntil);
}

export function isBrowserNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export function isBrowserNotificationsEnabled(): boolean {
  if (!isBrowserNotificationSupported()) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    return window.localStorage.getItem(BROWSER_NOTIF_ENABLED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setBrowserNotificationsEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(BROWSER_NOTIF_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage failures
  }
}

export function notifyTodayAndTomorrowDues(
  alerts: DueAlert[],
  referenceDate: Date = new Date()
): number {
  if (!isBrowserNotificationsEnabled()) return 0;

  const todayKey = format(referenceDate, 'yyyy-MM-dd');
  try {
    if (window.localStorage.getItem(BROWSER_NOTIF_LAST_DATE_KEY) === todayKey) {
      return 0;
    }
  } catch {
    return 0;
  }

  const dueSoon = alerts.filter((a) => a.daysUntil === 0 || a.daysUntil === 1);
  if (dueSoon.length === 0) return 0;

  let sent = 0;
  for (const item of dueSoon) {
    const when = item.daysUntil === 0 ? 'Vence hoy' : 'Vence mañana';
    try {
      new Notification(`${when}: ${item.title}`, {
        body:
          item.kind === 'document'
            ? item.subtitle
            : `${formatGs(item.amount)} · ${item.subtitle}`,
      });
      sent += 1;
    } catch {
      // Ignore notification errors in restricted contexts
    }
  }

  if (sent > 0) {
    try {
      window.localStorage.setItem(BROWSER_NOTIF_LAST_DATE_KEY, todayKey);
    } catch {
      // Ignore storage failures
    }
  }

  return sent;
}
