import { format, getDaysInMonth, parseISO, startOfDay } from 'date-fns';
import type {
  Account,
  Card,
  Debt,
  FxRates,
  RecurringPayment,
  Transaction,
} from '../types';
import { normalizeText } from './alerts';
import { DEFAULT_FX_RATES, nextDueDate, toPYG } from './format';

export interface EndOfMonthProjection {
  projectedBalancePYG: number;
  lastDayOfMonth: number;
  daysElapsed: number;
  daysRemaining: number;
  currentAccountsPYG: number;
  pendingRecurringAndDebtsPYG: number;
  pendingCardsDueThisMonthPYG: number;
  expectedRecurringIncomePYG: number;
  variableSpendThisMonthPYG: number;
  dailyVariableAvgPYG: number;
  projectedRemainingVariableSpendPYG: number;
}

const FIXED_EXPENSE_TAGS = new Set(['recurrente', 'deuda', 'ahorro']);
const NON_VARIABLE_CATEGORIES = new Set(['transferencia', 'ahorro', 'deudas', 'deuda']);

function getMonthIndex(date: Date): number {
  return date.getFullYear() * 12 + date.getMonth();
}

/**
 * Estimates recurring income expected later this month:
 * 1. Pending monthly loan collections (debts owed_to_me with dueDay not yet collected this month).
 * 2. Historical recurring income (e.g. Salario, or income sources appearing in >= 2 of the previous 3 months)
 *    that have not yet been recorded in the current calendar month.
 */
function estimatePendingRecurringIncomePYG(
  allTransactions: Transaction[],
  debts: Debt[],
  rates: Pick<FxRates, 'USD' | 'BRL'>,
  today: Date,
  currentMonthKey: string
): number {
  let expectedPYG = 0;

  // 1. Loans owed to the user with monthly installments due this month
  for (const debt of debts) {
    if (debt.direction !== 'owed_to_me') continue;
    if (debt.balance <= 0 || debt.dueDay === undefined) continue;
    if (debt.lastPaidMonth === currentMonthKey) continue;

    const installment =
      debt.installmentAmount && debt.installmentAmount > 0
        ? Math.min(debt.installmentAmount, debt.balance)
        : debt.balance;
    expectedPYG += toPYG(installment, debt.currency, rates);
  }

  // 2. Recurring income from transaction history (previous 3 calendar months)
  const currentIdx = getMonthIndex(today);
  const currentMonthIncomeKeys = new Set<string>();
  const historicalGroups = new Map<
    string,
    { isSalary: boolean; months: Set<number>; latestIdx: number; latestAmountPYG: number }
  >();

  for (const tx of allTransactions) {
    const isIncome = tx.type === 'income' || tx.amount > 0;
    if (!isIncome) continue;

    let d: Date;
    try {
      d = parseISO(tx.date);
      if (Number.isNaN(d.getTime())) continue;
    } catch {
      continue;
    }

    const idx = getMonthIndex(d);
    const catNorm = normalizeText(tx.category || '');
    const key =
      catNorm === 'salario'
        ? 'cat:salario'
        : tx.merchant?.trim()
          ? `m:${normalizeText(tx.merchant)}`
          : `d:${normalizeText(tx.description || '').slice(0, 40)}`;
    if (!key || key === 'd:') continue;

    if (idx === currentIdx) {
      currentMonthIncomeKeys.add(key);
      continue;
    }

    // Look back 3 full months prior to current month
    if (idx < currentIdx - 3 || idx >= currentIdx) continue;

    const amountPYG = toPYG(Math.abs(tx.amount), tx.currency, rates);
    if (!Number.isFinite(amountPYG) || amountPYG <= 0) continue;

    const existing = historicalGroups.get(key);
    if (existing) {
      existing.months.add(idx);
      if (idx >= existing.latestIdx) {
        existing.latestIdx = idx;
        existing.latestAmountPYG = amountPYG;
      }
    } else {
      historicalGroups.set(key, {
        isSalary: catNorm === 'salario',
        months: new Set([idx]),
        latestIdx: idx,
        latestAmountPYG: amountPYG,
      });
    }
  }

  for (const [key, group] of historicalGroups.entries()) {
    if (currentMonthIncomeKeys.has(key)) continue;
    // Count Salario if seen in the prior month or any of the last 3 months; other incomes require >= 2 prior months
    const isKnownRecurring =
      (group.isSalary && group.months.size >= 1) || group.months.size >= 2;
    if (isKnownRecurring) {
      expectedPYG += group.latestAmountPYG;
    }
  }

  return Math.round(expectedPYG);
}

export function calculateEndOfMonthProjection(params: {
  accounts: Account[];
  cards: Card[];
  recurringPayments: RecurringPayment[];
  debts: Debt[];
  allTransactions: Transaction[];
  fxRates?: Pick<FxRates, 'USD' | 'BRL'>;
  referenceDate?: Date;
}): EndOfMonthProjection {
  const {
    accounts,
    cards,
    recurringPayments,
    debts,
    allTransactions,
    fxRates = DEFAULT_FX_RATES,
    referenceDate = new Date(),
  } = params;

  const today = startOfDay(referenceDate);
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth();
  const currentMonthKey = format(today, 'yyyy-MM');
  const lastDayOfMonth = getDaysInMonth(today);
  const daysElapsed = Math.max(1, today.getDate());
  const daysRemaining = Math.max(0, lastDayOfMonth - today.getDate());

  // 1. Current account balances in PYG
  const currentAccountsPYG = accounts.reduce(
    (sum, acc) => sum + toPYG(acc.balance, acc.currency, fxRates),
    0
  );

  // 2. Pending recurring payments & debt installments (i_owe) for this month
  let pendingRecurringAndDebtsPYG = 0;
  const paidRecurringNames = new Set<string>();

  for (const rp of recurringPayments) {
    if (!rp.isActive) continue;
    if (rp.lastPaidMonth === currentMonthKey) {
      paidRecurringNames.add(normalizeText(rp.name));
      continue;
    }
    pendingRecurringAndDebtsPYG += toPYG(Math.abs(rp.amount), rp.currency, fxRates);
  }

  for (const debt of debts) {
    if (debt.direction !== 'i_owe') continue;
    if (debt.balance <= 0 || debt.dueDay === undefined) continue;
    if (debt.lastPaidMonth === currentMonthKey) continue;

    const installment =
      debt.installmentAmount && debt.installmentAmount > 0
        ? Math.min(debt.installmentAmount, debt.balance)
        : debt.balance;
    pendingRecurringAndDebtsPYG += toPYG(installment, debt.currency, fxRates);
  }

  // 3. Credit card due amounts falling within this month
  let pendingCardsDueThisMonthPYG = 0;
  for (const card of cards) {
    if (card.currentBalance <= 0) continue;
    const due = nextDueDate(card, today);
    if (!due) continue;
    if (due.getFullYear() === currentYear && due.getMonth() === currentMonth) {
      pendingCardsDueThisMonthPYG += toPYG(card.currentBalance, card.currency, fxRates);
    }
  }

  // 4. Known recurring income not yet received this month
  const expectedRecurringIncomePYG = estimatePendingRecurringIncomePYG(
    allTransactions,
    debts,
    fxRates,
    today,
    currentMonthKey
  );

  // 5. Average daily variable spend this month * remaining days
  const cardIds = new Set(cards.map((c) => c.id));
  let variableSpendThisMonthPYG = 0;
  for (const tx of allTransactions) {
    if (tx.type !== 'expense' && tx.amount >= 0) continue;
    if (cardIds.has(tx.accountId)) continue;

    let d: Date;
    try {
      d = parseISO(tx.date);
      if (Number.isNaN(d.getTime())) continue;
    } catch {
      continue;
    }

    if (d.getFullYear() !== currentYear || d.getMonth() !== currentMonth) continue;

    const catNorm = normalizeText(tx.category || '');
    if (NON_VARIABLE_CATEGORIES.has(catNorm)) continue;

    const hasFixedTag = (tx.tags || []).some((tag) =>
      FIXED_EXPENSE_TAGS.has(normalizeText(tag))
    );
    if (hasFixedTag) continue;

    const descNorm = normalizeText(tx.description || '');
    if (descNorm && paidRecurringNames.has(descNorm)) continue;

    variableSpendThisMonthPYG += toPYG(Math.abs(tx.amount), tx.currency, fxRates);
  }

  const dailyVariableAvgPYG = variableSpendThisMonthPYG / daysElapsed;
  const projectedRemainingVariableSpendPYG = dailyVariableAvgPYG * daysRemaining;

  const projectedBalancePYG = Math.round(
    currentAccountsPYG -
      pendingRecurringAndDebtsPYG -
      pendingCardsDueThisMonthPYG +
      expectedRecurringIncomePYG -
      projectedRemainingVariableSpendPYG
  );

  return {
    projectedBalancePYG,
    lastDayOfMonth,
    daysElapsed,
    daysRemaining,
    currentAccountsPYG: Math.round(currentAccountsPYG),
    pendingRecurringAndDebtsPYG: Math.round(pendingRecurringAndDebtsPYG),
    pendingCardsDueThisMonthPYG: Math.round(pendingCardsDueThisMonthPYG),
    expectedRecurringIncomePYG: Math.round(expectedRecurringIncomePYG),
    variableSpendThisMonthPYG: Math.round(variableSpendThisMonthPYG),
    dailyVariableAvgPYG: Math.round(dailyVariableAvgPYG),
    projectedRemainingVariableSpendPYG: Math.round(projectedRemainingVariableSpendPYG),
  };
}
