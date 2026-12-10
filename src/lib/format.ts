import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { differenceInCalendarDays, isValid, parseISO, startOfDay } from 'date-fns';
import type { Card } from '../types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const pyCurrencyFormatter = new Intl.NumberFormat('es-PY', {
  maximumFractionDigits: 0,
});

export function formatGs(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Gs ${pyCurrencyFormatter.format(safe)}`;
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
