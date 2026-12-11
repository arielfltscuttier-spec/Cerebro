import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { differenceInCalendarDays, isValid, parseISO, startOfDay } from 'date-fns';
import type { Card, CurrencyCode, FxRates } from '../types';

export const CURRENCIES: readonly CurrencyCode[] = ['PYG', 'USD', 'BRL'] as const;

export const DEFAULT_FX_RATES: FxRates = {
  USD: 7800,
  BRL: 1350,
  updatedAt: '',
};

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function normalizeCurrency(currency?: string | null): CurrencyCode {
  if (currency === 'USD' || currency === 'BRL') return currency;
  return 'PYG';
}

const pyCurrencyFormatter = new Intl.NumberFormat('es-PY', {
  maximumFractionDigits: 0,
});

const usdCurrencyFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const brlCurrencyFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatGs(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Gs ${pyCurrencyFormatter.format(safe)}`;
}

export function formatMoney(amount: number, currency: CurrencyCode = 'PYG'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const cur = normalizeCurrency(currency);
  if (cur === 'USD') {
    return `US$ ${usdCurrencyFormatter.format(safe)}`;
  }
  if (cur === 'BRL') {
    return `R$ ${brlCurrencyFormatter.format(safe)}`;
  }
  return formatGs(safe);
}

export function toPYG(
  amount: number,
  currency: CurrencyCode | undefined,
  rates: Pick<FxRates, 'USD' | 'BRL'> = DEFAULT_FX_RATES
): number {
  const safe = Number.isFinite(amount) ? amount : 0;
  const cur = normalizeCurrency(currency);
  if (cur === 'USD') {
    const rate = Number.isFinite(rates.USD) && rates.USD > 0 ? rates.USD : DEFAULT_FX_RATES.USD;
    return safe * rate;
  }
  if (cur === 'BRL') {
    const rate = Number.isFinite(rates.BRL) && rates.BRL > 0 ? rates.BRL : DEFAULT_FX_RATES.BRL;
    return safe * rate;
  }
  return safe;
}

export function convertAmount(
  amount: number,
  from: CurrencyCode | undefined,
  to: CurrencyCode | undefined,
  rates: Pick<FxRates, 'USD' | 'BRL'> = DEFAULT_FX_RATES
): number {
  const safe = Number.isFinite(amount) ? amount : 0;
  const fromCur = normalizeCurrency(from);
  const toCur = normalizeCurrency(to);
  if (fromCur === toCur) return safe;

  const amountInPYG = toPYG(safe, fromCur, rates);
  if (amountInPYG === 0) return 0;

  const sign = amountInPYG < 0 ? -1 : 1;
  const absPYG = Math.abs(amountInPYG);

  if (toCur === 'PYG') {
    return sign * Math.round(absPYG);
  }

  const targetRate =
    toCur === 'USD'
      ? Number.isFinite(rates.USD) && rates.USD > 0
        ? rates.USD
        : DEFAULT_FX_RATES.USD
      : Number.isFinite(rates.BRL) && rates.BRL > 0
        ? rates.BRL
        : DEFAULT_FX_RATES.BRL;

  return sign * (Math.round((absPYG / targetRate) * 100) / 100);
}

export function parseStrictAmount(
  raw: FormDataEntryValue | string | null,
  options: { allowZero?: boolean; allowNegative?: boolean } = {}
): number | null {
  if (raw === null) return null;
  const str = String(raw).trim();
  if (str === '') return null;
  const num = Number(str);
  if (!Number.isFinite(num)) return null;
  if (!options.allowZero && num === 0) return null;
  if (!options.allowNegative && num < 0) return null;
  return num;
}

export function clampDayInMonth(year: number, monthIndex: number, day: number): Date {
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  const safeDay = Math.min(Math.max(Math.trunc(day), 1), lastDay);
  return new Date(year, monthIndex, safeDay);
}

export function currentMonthDueDate(dueDay: number, referenceDate: Date = new Date()): Date {
  return clampDayInMonth(referenceDate.getFullYear(), referenceDate.getMonth(), dueDay);
}

export function nextDueDate(
  card: Pick<Card, 'dueDay' | 'dueDate'>,
  referenceDate: Date = new Date()
): Date | null {
  const today = startOfDay(referenceDate);

  if (
    typeof card.dueDay === 'number' &&
    Number.isInteger(card.dueDay) &&
    card.dueDay >= 1 &&
    card.dueDay <= 31
  ) {
    const thisMonth = clampDayInMonth(today.getFullYear(), today.getMonth(), card.dueDay);
    if (differenceInCalendarDays(thisMonth, today) >= 0) {
      return thisMonth;
    }
    return clampDayInMonth(today.getFullYear(), today.getMonth() + 1, card.dueDay);
  }

  if (card.dueDate) {
    const parsed = parseISO(card.dueDate);
    if (isValid(parsed)) {
      return startOfDay(parsed);
    }
  }

  return null;
}
