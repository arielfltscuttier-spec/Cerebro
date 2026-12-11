import { differenceInCalendarDays, parseISO } from 'date-fns';
import type { CurrencyCode, FxRates, Transaction } from '../types';
import { normalizeText } from './alerts';
import { DEFAULT_FX_RATES, normalizeCurrency, toPYG } from './format';

export interface DetectedSubscription {
  id: string;
  key: string;
  name: string;
  category: string;
  currency: CurrencyCode;
  monthlyAmount: number;
  monthlyAmountPYG: number;
  annualTotalPYG: number;
  previousAmount: number;
  previousAmountPYG: number;
  priceIncreasePct: number | null;
  hasPriceIncrease: boolean;
  suggestedDueDay: number;
  accountId?: string;
  monthsCount: number;
  lastDate: string;
}

interface ExpenseEntry {
  tx: Transaction;
  date: Date;
  monthIndex: number; // year * 12 + month
  monthKey: string; // yyyy-MM
  amountOrig: number;
  amountPYG: number;
  currency: CurrencyCode;
}

function getMonthIndex(date: Date): number {
  return date.getFullYear() * 12 + date.getMonth();
}

function getMonthKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function buildSubscriptionKey(tx: Transaction): { key: string; displayName: string } | null {
  const merchant = tx.merchant?.trim();
  if (merchant) {
    const key = normalizeText(merchant).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    if (key.length >= 2) {
      return { key, displayName: merchant };
    }
  }

  const desc = tx.description?.trim();
  if (!desc) return null;

  const cleaned = normalizeText(desc)
    .replace(/\b\d{1,2}[/-]\d{1,2}([/-]\d{2,4})?\b/g, ' ')
    .replace(/\b20\d{2}\b/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length < 2) return null;
  return { key: cleaned, displayName: desc.slice(0, 80) };
}

function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function amountsWithinTolerance(entries: ExpenseEntry[], tolerance = 0.15): boolean {
  if (entries.length < 3) return false;
  const values = entries.map((e) => e.amountPYG);
  const median = medianOf(values);
  if (median <= 0) return false;
  return values.every((v) => Math.abs(v - median) / median <= tolerance);
}

/**
 * Finds the longest contiguous chronological chain of distinct-month charges
 * where every consecutive interval is between 25 and 35 days and amounts stay within ±15%.
 */
function findValidMonthlyChain(entries: ExpenseEntry[]): ExpenseEntry[] | null {
  if (entries.length < 3) return null;

  // Deduplicate by calendar month keeping the charge closest to the group's median amount
  const overallMedian = medianOf(entries.map((e) => e.amountPYG));
  const byMonth = new Map<string, ExpenseEntry>();

  for (const entry of entries) {
    const existing = byMonth.get(entry.monthKey);
    if (!existing) {
      byMonth.set(entry.monthKey, entry);
    } else {
      const existingDiff = Math.abs(existing.amountPYG - overallMedian);
      const currentDiff = Math.abs(entry.amountPYG - overallMedian);
      if (currentDiff < existingDiff) {
        byMonth.set(entry.monthKey, entry);
      }
    }
  }

  const monthlyList = Array.from(byMonth.values()).sort(
    (a, b) => a.date.getTime() - b.date.getTime()
  );

  if (monthlyList.length < 3) return null;

  // Split into contiguous chains where consecutive intervals are between 25 and 35 days
  const chains: ExpenseEntry[][] = [];
  let currentChain: ExpenseEntry[] = [monthlyList[0]];

  for (let i = 1; i < monthlyList.length; i++) {
    const prev = monthlyList[i - 1];
    const curr = monthlyList[i];
    const diffDays = differenceInCalendarDays(curr.date, prev.date);

    if (diffDays >= 25 && diffDays <= 35) {
      currentChain.push(curr);
    } else {
      chains.push(currentChain);
      currentChain = [curr];
    }
  }
  chains.push(currentChain);

  // Pick the most recent chain with >= 3 months whose amounts are within ±15%
  for (let i = chains.length - 1; i >= 0; i--) {
    const chain = chains[i];
    if (chain.length < 3) continue;

    if (amountsWithinTolerance(chain, 0.15)) {
      return chain;
    }

    // If a 4-month chain has 1 outlier month at the start, check the latest 3-month window
    if (chain.length > 3) {
      const latestThree = chain.slice(-3);
      if (amountsWithinTolerance(latestThree, 0.15)) {
        return latestThree;
      }
    }
  }

  return null;
}

export function detectSubscriptions(
  allTransactions: Transaction[],
  rates: Pick<FxRates, 'USD' | 'BRL'> = DEFAULT_FX_RATES,
  referenceDate: Date = new Date()
): DetectedSubscription[] {
  const currentMonthIdx = getMonthIndex(referenceDate);
  const minMonthIdx = currentMonthIdx - 3; // last 4 calendar months inclusive

  const groups = new Map<string, { displayName: string; entries: ExpenseEntry[] }>();

  for (const tx of allTransactions) {
    if (tx.type !== 'expense' && tx.amount >= 0) continue;

    let parsedDate: Date;
    try {
      parsedDate = parseISO(tx.date);
      if (Number.isNaN(parsedDate.getTime())) continue;
    } catch {
      continue;
    }

    const monthIdx = getMonthIndex(parsedDate);
    if (monthIdx < minMonthIdx || monthIdx > currentMonthIdx) continue;

    const identity = buildSubscriptionKey(tx);
    if (!identity) continue;

    const amountOrig = Math.abs(tx.amount);
    if (!Number.isFinite(amountOrig) || amountOrig <= 0) continue;

    const currency = normalizeCurrency(tx.currency);
    const amountPYG = toPYG(amountOrig, currency, rates);

    const entry: ExpenseEntry = {
      tx,
      date: parsedDate,
      monthIndex: monthIdx,
      monthKey: getMonthKey(parsedDate),
      amountOrig,
      amountPYG,
      currency,
    };

    const existing = groups.get(identity.key);
    if (existing) {
      existing.entries.push(entry);
      // Prefer merchant display name when available
      if (tx.merchant?.trim()) {
        existing.displayName = tx.merchant.trim();
      }
    } else {
      groups.set(identity.key, {
        displayName: identity.displayName,
        entries: [entry],
      });
    }
  }

  const detected: DetectedSubscription[] = [];

  for (const [key, group] of groups.entries()) {
    const validChain = findValidMonthlyChain(group.entries);
    if (!validChain) continue;

    const latest = validChain[validChain.length - 1];
    const previous = validChain[validChain.length - 2];

    const hasPriceIncrease =
      previous.amountPYG > 0 && latest.amountPYG > previous.amountPYG * 1.05;
    const priceIncreasePct =
      previous.amountPYG > 0
        ? Math.round(((latest.amountPYG - previous.amountPYG) / previous.amountPYG) * 100)
        : null;

    detected.push({
      id: `sub:${key}`,
      key,
      name: group.displayName,
      category: latest.tx.category || 'Servicios',
      currency: latest.currency,
      monthlyAmount: latest.amountOrig,
      monthlyAmountPYG: Math.round(latest.amountPYG),
      annualTotalPYG: Math.round(latest.amountPYG * 12),
      previousAmount: previous.amountOrig,
      previousAmountPYG: Math.round(previous.amountPYG),
      priceIncreasePct,
      hasPriceIncrease,
      suggestedDueDay: Math.min(31, Math.max(1, latest.date.getDate())),
      accountId: latest.tx.accountId || undefined,
      monthsCount: validChain.length,
      lastDate: latest.tx.date,
    });
  }

  return detected.sort((a, b) => b.monthlyAmountPYG - a.monthlyAmountPYG);
}
