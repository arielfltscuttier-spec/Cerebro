import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { format, addMonths } from 'date-fns';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CreditCard,
  HandCoins,
  ImagePlus,
  Loader2,
  LogOut,
  ScanLine,
  ShieldAlert,
  Trash2,
  Wallet,
} from 'lucide-react';
import type {
  Account,
  AccountKind,
  Card,
  CardBrand,
  CurrencyCode,
  Debt,
  ImportFinancialResponse,
} from '../../types';
import type { AccountPayload, CardPayload, DebtPayload } from '../../lib/services';
import { compressPhotoToBase64 } from '../../lib/photos';
import { cn, nextDueDate, normalizeCurrency } from '../../lib/format';
import { normalizeText } from '../../lib/alerts';
import { Button } from '../ui/Button';

const MAX_IMAGES = 5;
const MAX_TOTAL_BASE64_CHARS = 7_500_000;

interface SelectedScreenshot {
  id: string;
  fileName: string;
  previewUrl: string;
  imageBase64: string;
  mimeType: 'image/jpeg';
}

interface EditableAccountDraft {
  id: string;
  selected: boolean;
  bank: string;
  name: string;
  accountKind: AccountKind | '';
  last4: string;
  currency: CurrencyCode;
  balance: string;
  duplicateMode: 'update' | 'create';
  error?: string;
}

interface EditableCardDraft {
  id: string;
  selected: boolean;
  bank: string;
  name: string;
  brand: CardBrand | '';
  last4: string;
  currency: CurrencyCode;
  limit: string;
  currentBalance: string;
  closingDay: string;
  dueDay: string;
  dueDate: string;
  expiryMonth: string;
  expiryYear: string;
  duplicateMode: 'update' | 'create';
  error?: string;
}

interface EditableLoanDraft {
  id: string;
  selected: boolean;
  bank: string;
  name: string;
  currency: CurrencyCode;
  principal: string;
  balance: string;
  installmentAmount: string;
  installmentsTotal: string;
  installmentsPaid: string;
  dueDay: string;
  interestRate: string;
  duplicateMode: 'update' | 'create';
  error?: string;
}

export interface ImportFromScreenshotModalProps {
  isOpen: boolean;
  accounts: Account[];
  cards: Card[];
  debts: Debt[];
  onClose: () => void;
  onAnalyze: (
    images: Array<{ imageBase64: string; mimeType: string }>
  ) => Promise<ImportFinancialResponse>;
  onSaveAccount: (payload: AccountPayload, existingId?: string) => Promise<void>;
  onSaveCard: (payload: CardPayload, existingItem?: Card | null) => Promise<void>;
  onSaveDebt: (payload: DebtPayload, existingItem?: Debt | null) => Promise<void>;
  onNotify: (message: string, variant?: 'success' | 'error' | 'info') => void;
}

const CARD_BRAND_LABELS: Record<CardBrand, string> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  amex: 'Amex',
  other: 'Tarjeta',
};

function makeLocalId(prefix: string, idx: number): string {
  return `${prefix}-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`;
}

function defaultAccountName(
  bank: string,
  accountKind: AccountKind | '',
  last4: string
): string {
  const kindLabel =
    accountKind === 'savings'
      ? 'Caja de ahorro'
      : accountKind === 'checking'
        ? 'Cuenta corriente'
        : 'Cuenta';
  const parts = [bank.trim() || null, kindLabel, last4 ? `****${last4}` : null].filter(Boolean);
  return parts.join(' ').slice(0, 100) || 'Cuenta bancaria';
}

function defaultCardName(bank: string, brand: CardBrand | '', last4: string): string {
  const brandLabel = brand ? CARD_BRAND_LABELS[brand] : null;
  const parts = [bank.trim() || null, brandLabel, last4 ? `****${last4}` : null].filter(Boolean);
  return parts.join(' ').slice(0, 100) || 'Tarjeta de crédito';
}

function defaultLoanName(bank: string): string {
  const cleanBank = bank.trim();
  return cleanBank ? `Préstamo ${cleanBank}`.slice(0, 100) : 'Préstamo bancario';
}

function resolveCardDueDate(dueDateStr: string, dueDayNum?: number): string {
  const cleanDate = dueDateStr.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return cleanDate;
  }
  if (typeof dueDayNum === 'number' && Number.isInteger(dueDayNum) && dueDayNum >= 1 && dueDayNum <= 31) {
    const next = nextDueDate({ dueDay: dueDayNum, dueDate: '' });
    if (next) return format(next, 'yyyy-MM-dd');
  }
  return format(addMonths(new Date(), 1), 'yyyy-MM-dd');
}

function parseNonNegativeInput(raw: string, defaultVal: number | null = null): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return defaultVal;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100) / 100;
}

function parseSignedInput(raw: string, defaultVal: number | null = null): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return defaultVal;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return null;
  return Math.round(num * 100) / 100;
}

function parseOptionalIntInput(
  raw: string,
  min: number,
  max: number
): { value?: number; valid: boolean } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true };
  const num = Number(trimmed);
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < min || num > max) {
    return { valid: false };
  }
  return { value: num, valid: true };
}

function findMatchingAccount(
  draft: EditableAccountDraft,
  existingAccounts: Account[]
): Account | null {
  const last4 = draft.last4.trim();
  if (!/^[0-9]{4}$/.test(last4)) return null;
  const draftBankNorm = normalizeText(draft.bank);

  return (
    existingAccounts.find((acc) => {
      if (acc.last4 !== last4) return false;
      const existingBankNorm = normalizeText(acc.bank || '');
      if (draftBankNorm && existingBankNorm && draftBankNorm !== existingBankNorm) {
        return false;
      }
      return true;
    }) || null
  );
}

function findMatchingCard(draft: EditableCardDraft, existingCards: Card[]): Card | null {
  const last4 = draft.last4.trim();
  if (!/^[0-9]{4}$/.test(last4)) return null;
  const draftBankNorm = normalizeText(draft.bank);

  return (
    existingCards.find((card) => {
      if (card.last4 !== last4) return false;
      const existingBankNorm = normalizeText(card.bank || '');
      if (draftBankNorm && existingBankNorm && draftBankNorm !== existingBankNorm) {
        return false;
      }
      return true;
    }) || null
  );
}

function findMatchingLoan(draft: EditableLoanDraft, existingDebts: Debt[]): Debt | null {
  const bankNorm = normalizeText(draft.bank);
  if (!bankNorm) return null;
  const principalVal = parseNonNegativeInput(draft.principal);
  const balanceVal = parseNonNegativeInput(draft.balance);
  const effectivePrincipal = principalVal && principalVal > 0 ? principalVal : balanceVal;
  if (!effectivePrincipal || effectivePrincipal <= 0) return null;

  return (
    existingDebts.find((debt) => {
      if (debt.direction !== 'i_owe') return false;
      const cpNorm = normalizeText(debt.counterparty || '');
      if (!cpNorm || cpNorm !== bankNorm) return false;
      return Math.round(debt.principal) === Math.round(effectivePrincipal);
    }) || null
  );
}

const INPUT_CLASS =
  'w-full bg-slate-950/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 font-semibold';
const LABEL_CLASS = 'block text-[9px] font-black text-slate-500 uppercase tracking-widest mb-1';

export const ImportFromScreenshotModal: React.FC<ImportFromScreenshotModalProps> = ({
  isOpen,
  accounts,
  cards,
  debts,
  onClose,
  onAnalyze,
  onSaveAccount,
  onSaveCard,
  onSaveDebt,
  onNotify,
}) => {
  const [step, setStep] = useState<'upload' | 'preview'>('upload');
  const [screenshots, setScreenshots] = useState<SelectedScreenshot[]>([]);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [partialErrors, setPartialErrors] = useState<string[]>([]);

  const [accountDrafts, setAccountDrafts] = useState<EditableAccountDraft[]>([]);
  const [cardDrafts, setCardDrafts] = useState<EditableCardDraft[]>([]);
  const [loanDrafts, setLoanDrafts] = useState<EditableLoanDraft[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const screenshotsRef = useRef<SelectedScreenshot[]>([]);
  screenshotsRef.current = screenshots;

  const clearScreenshotsFromMemory = () => {
    for (const item of screenshotsRef.current) {
      URL.revokeObjectURL(item.previewUrl);
    }
    screenshotsRef.current = [];
    setScreenshots([]);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Clear all sensitive in-memory images and drafts whenever modal closes or unmounts
  useEffect(() => {
    if (!isOpen) {
      clearScreenshotsFromMemory();
      setStep('upload');
      setError(null);
      setWarnings([]);
      setPartialErrors([]);
      setAccountDrafts([]);
      setCardDrafts([]);
      setLoanDrafts([]);
      setIsCompressing(false);
      setIsAnalyzing(false);
      setIsSaving(false);
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      for (const item of screenshotsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
      screenshotsRef.current = [];
    };
  }, []);

  const handleSelectFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    setError(null);
    const remainingSlots = MAX_IMAGES - screenshots.length;
    if (remainingSlots <= 0) {
      setError(`Solo puedes subir hasta ${MAX_IMAGES} capturas por análisis.`);
      e.target.value = '';
      return;
    }

    const files = Array.from(fileList).slice(0, remainingSlots);
    if (fileList.length > remainingSlots) {
      setError(`Se tomaron las primeras ${remainingSlots} capturas (máximo ${MAX_IMAGES} en total).`);
    }

    setIsCompressing(true);
    try {
      const currentTotal = screenshots.reduce((sum, s) => sum + s.imageBase64.length, 0);
      let runningTotal = currentTotal;
      const added: SelectedScreenshot[] = [];

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const base64 = await compressPhotoToBase64(file);
        if (runningTotal + base64.length > MAX_TOTAL_BASE64_CHARS) {
          setError('Las imágenes seleccionadas superan el tamaño total permitido.');
          break;
        }
        runningTotal += base64.length;
        const previewUrl = URL.createObjectURL(file);
        added.push({
          id: makeLocalId('img', i),
          fileName: file.name || `Captura ${screenshots.length + i + 1}`,
          previewUrl,
          imageBase64: base64,
          mimeType: 'image/jpeg',
        });
      }

      if (added.length > 0) {
        setScreenshots((prev) => [...prev, ...added]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo procesar una de las imágenes.');
    } finally {
      setIsCompressing(false);
      e.target.value = '';
    }
  };

  const handleRemoveScreenshot = (id: string) => {
    setScreenshots((prev) => {
      const target = prev.find((s) => s.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((s) => s.id !== id);
    });
    setError(null);
  };

  const handleAnalyze = async () => {
    if (screenshots.length === 0 || isAnalyzing || isCompressing) return;
    setError(null);
    setPartialErrors([]);
    setIsAnalyzing(true);

    try {
      const payload = screenshots.map((s) => ({
        imageBase64: s.imageBase64,
        mimeType: s.mimeType,
      }));
      const result = await onAnalyze(payload);

      // Discard screenshots from memory immediately after AI extraction
      clearScreenshotsFromMemory();

      setWarnings(Array.isArray(result.warnings) ? result.warnings : []);

      setAccountDrafts(
        (result.accounts || []).map((acc, idx) => {
          const bank = acc.bank || '';
          const accountKind = acc.accountKind || '';
          const last4 = acc.last4 || '';
          const name = acc.name || defaultAccountName(bank, accountKind, last4);
          return {
            id: makeLocalId('acc', idx),
            selected: true,
            bank,
            name,
            accountKind,
            last4,
            currency: normalizeCurrency(acc.currency),
            balance: acc.balance !== null && acc.balance !== undefined ? String(acc.balance) : '0',
            duplicateMode: 'update',
          };
        })
      );

      setCardDrafts(
        (result.cards || []).map((card, idx) => {
          const bank = card.bank || '';
          const brand = card.brand || '';
          const last4 = card.last4 || '';
          const name = card.name || defaultCardName(bank, brand, last4);
          const dueDayStr = card.dueDay !== null && card.dueDay !== undefined ? String(card.dueDay) : '';
          const dueDateStr =
            card.dueDate ||
            (card.dueDay ? resolveCardDueDate('', card.dueDay) : '');
          return {
            id: makeLocalId('card', idx),
            selected: true,
            bank,
            name,
            brand,
            last4,
            currency: normalizeCurrency(card.currency),
            limit: card.limit !== null && card.limit !== undefined ? String(card.limit) : '0',
            currentBalance:
              card.currentBalance !== null && card.currentBalance !== undefined
                ? String(card.currentBalance)
                : '0',
            closingDay:
              card.closingDay !== null && card.closingDay !== undefined
                ? String(card.closingDay)
                : '',
            dueDay: dueDayStr,
            dueDate: dueDateStr,
            expiryMonth:
              card.expiryMonth !== null && card.expiryMonth !== undefined
                ? String(card.expiryMonth)
                : '',
            expiryYear:
              card.expiryYear !== null && card.expiryYear !== undefined
                ? String(card.expiryYear)
                : '',
            duplicateMode: 'update',
          };
        })
      );

      setLoanDrafts(
        (result.loans || []).map((loan, idx) => {
          const bank = loan.bank || '';
          const name = loan.name || defaultLoanName(bank);
          const effectivePrincipal =
            loan.principal !== null && loan.principal !== undefined && loan.principal > 0
              ? loan.principal
              : loan.balance;
          const effectiveBalance =
            loan.balance !== null && loan.balance !== undefined ? loan.balance : loan.principal;
          return {
            id: makeLocalId('loan', idx),
            selected: true,
            bank,
            name,
            currency: normalizeCurrency(loan.currency),
            principal:
              effectivePrincipal !== null && effectivePrincipal !== undefined
                ? String(effectivePrincipal)
                : '',
            balance:
              effectiveBalance !== null && effectiveBalance !== undefined
                ? String(effectiveBalance)
                : '0',
            installmentAmount:
              loan.installmentAmount !== null && loan.installmentAmount !== undefined
                ? String(loan.installmentAmount)
                : '',
            installmentsTotal:
              loan.installmentsTotal !== null && loan.installmentsTotal !== undefined
                ? String(loan.installmentsTotal)
                : '',
            installmentsPaid:
              loan.installmentsPaid !== null && loan.installmentsPaid !== undefined
                ? String(loan.installmentsPaid)
                : '',
            dueDay:
              loan.dueDay !== null && loan.dueDay !== undefined ? String(loan.dueDay) : '',
            interestRate:
              loan.interestRate !== null && loan.interestRate !== undefined
                ? String(loan.interestRate)
                : '',
            duplicateMode: 'update',
          };
        })
      );

      setStep('preview');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudieron analizar las capturas de pantalla.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const selectedCount = useMemo(
    () =>
      accountDrafts.filter((a) => a.selected).length +
      cardDrafts.filter((c) => c.selected).length +
      loanDrafts.filter((l) => l.selected).length,
    [accountDrafts, cardDrafts, loanDrafts]
  );

  const totalDetectedCount = accountDrafts.length + cardDrafts.length + loanDrafts.length;

  const handleSaveSelected = async () => {
    if (isSaving || selectedCount === 0) return;
    setError(null);
    setPartialErrors([]);

    // Step A: Validate all selected items first
    let hasValidationError = false;

    const validatedAccounts = accountDrafts.map((draft) => {
      if (!draft.selected) return { ...draft, error: undefined };
      const balance = parseSignedInput(draft.balance, 0);
      const last4 = draft.last4.trim();
      if (balance === null) {
        hasValidationError = true;
        return { ...draft, error: 'El saldo debe ser un número válido.' };
      }
      if (last4 && !/^[0-9]{4}$/.test(last4)) {
        hasValidationError = true;
        return { ...draft, error: 'Los últimos dígitos deben ser exactamente 4 números.' };
      }
      return { ...draft, error: undefined };
    });

    const validatedCards = cardDrafts.map((draft) => {
      if (!draft.selected) return { ...draft, error: undefined };
      const limit = parseNonNegativeInput(draft.limit, 0);
      const currentBalance = parseNonNegativeInput(draft.currentBalance, 0);
      const last4 = draft.last4.trim();
      const closingParsed = parseOptionalIntInput(draft.closingDay, 1, 31);
      const dueDayParsed = parseOptionalIntInput(draft.dueDay, 1, 31);
      const expMonthParsed = parseOptionalIntInput(draft.expiryMonth, 1, 12);
      const expYearParsed = parseOptionalIntInput(draft.expiryYear, 2020, 2100);

      if (limit === null) {
        hasValidationError = true;
        return { ...draft, error: 'El límite debe ser un número mayor o igual a 0.' };
      }
      if (currentBalance === null) {
        hasValidationError = true;
        return { ...draft, error: 'La deuda actual debe ser un número mayor o igual a 0.' };
      }
      if (last4 && !/^[0-9]{4}$/.test(last4)) {
        hasValidationError = true;
        return { ...draft, error: 'Los últimos dígitos deben ser exactamente 4 números.' };
      }
      if (!closingParsed.valid) {
        hasValidationError = true;
        return { ...draft, error: 'El día de cierre debe estar entre 1 y 31.' };
      }
      if (!dueDayParsed.valid) {
        hasValidationError = true;
        return { ...draft, error: 'El día de vencimiento debe estar entre 1 y 31.' };
      }
      if (!expMonthParsed.valid) {
        hasValidationError = true;
        return { ...draft, error: 'El mes de vencimiento del plástico debe estar entre 1 y 12.' };
      }
      if (!expYearParsed.valid) {
        hasValidationError = true;
        return { ...draft, error: 'El año de vencimiento debe estar entre 2020 y 2100.' };
      }
      return { ...draft, error: undefined };
    });

    const validatedLoans = loanDrafts.map((draft) => {
      if (!draft.selected) return { ...draft, error: undefined };
      const balance = parseNonNegativeInput(draft.balance, 0);
      const rawPrincipal = parseNonNegativeInput(draft.principal);
      const effectivePrincipal =
        rawPrincipal !== null && rawPrincipal > 0 ? rawPrincipal : balance;
      const installmentAmount = parseNonNegativeInput(draft.installmentAmount);
      const totalParsed = parseOptionalIntInput(draft.installmentsTotal, 1, 600);
      const paidParsed = parseOptionalIntInput(draft.installmentsPaid, 0, 600);
      const dueDayParsed = parseOptionalIntInput(draft.dueDay, 1, 31);
      const interestRate = parseNonNegativeInput(draft.interestRate);

      if (balance === null) {
        hasValidationError = true;
        return { ...draft, error: 'El saldo pendiente debe ser mayor o igual a 0.' };
      }
      if (effectivePrincipal === null || effectivePrincipal <= 0) {
        hasValidationError = true;
        return { ...draft, error: 'El capital o saldo del préstamo debe ser mayor a 0.' };
      }
      if (draft.installmentAmount.trim() && (installmentAmount === null || installmentAmount <= 0)) {
        hasValidationError = true;
        return { ...draft, error: 'El monto de cuota debe ser mayor a 0.' };
      }
      if (!totalParsed.valid) {
        hasValidationError = true;
        return { ...draft, error: 'Total de cuotas inválido (1-600).' };
      }
      if (!paidParsed.valid) {
        hasValidationError = true;
        return { ...draft, error: 'Cuotas pagadas inválidas (0-600).' };
      }
      if (!dueDayParsed.valid) {
        hasValidationError = true;
        return { ...draft, error: 'El día de vencimiento debe estar entre 1 y 31.' };
      }
      if (draft.interestRate.trim() && (interestRate === null || interestRate > 1000)) {
        hasValidationError = true;
        return { ...draft, error: 'La tasa de interés debe estar entre 0 y 1000.' };
      }
      return { ...draft, error: undefined };
    });

    setAccountDrafts(validatedAccounts);
    setCardDrafts(validatedCards);
    setLoanDrafts(validatedLoans);

    if (hasValidationError) {
      setError('Revisa los campos marcados en rojo antes de guardar.');
      return;
    }

    // Step B: Save each selected item independently so partial failures don't block the rest
    setIsSaving(true);
    let savedAccounts = 0;
    let savedCards = 0;
    let savedLoans = 0;
    const failedMessages: string[] = [];
    const failedAccountIds = new Set<string>();
    const failedCardIds = new Set<string>();
    const failedLoanIds = new Set<string>();

    for (const draft of validatedAccounts) {
      if (!draft.selected) continue;
      const match = findMatchingAccount(draft, accounts);
      const isUpdate = Boolean(match && draft.duplicateMode === 'update');
      const balance = parseSignedInput(draft.balance, 0) ?? 0;
      const cleanBank = draft.bank.trim().slice(0, 60);
      const cleanLast4 = draft.last4.trim();
      const accountKind: AccountKind | undefined =
        draft.accountKind === 'savings' || draft.accountKind === 'checking'
          ? draft.accountKind
          : undefined;

      const payload: AccountPayload =
        isUpdate && match
          ? {
              name: match.name,
              balance,
              type: match.type,
              currency: match.currency || draft.currency,
              bank: match.bank || cleanBank || undefined,
              accountKind: match.accountKind || accountKind,
              last4: match.last4 || cleanLast4 || undefined,
            }
          : {
              name:
                draft.name.trim().slice(0, 100) ||
                defaultAccountName(cleanBank, draft.accountKind, cleanLast4),
              balance,
              type: accountKind === 'savings' ? 'savings' : 'bank',
              currency: draft.currency,
              bank: cleanBank || undefined,
              accountKind,
              last4: cleanLast4 || undefined,
            };

      try {
        await onSaveAccount(payload, isUpdate && match ? match.id : undefined);
        savedAccounts += 1;
      } catch (err) {
        failedAccountIds.add(draft.id);
        failedMessages.push(
          `Cuenta "${payload.name}": ${err instanceof Error ? err.message : 'error al guardar'}`
        );
      }
    }

    for (const draft of validatedCards) {
      if (!draft.selected) continue;
      const match = findMatchingCard(draft, cards);
      const isUpdate = Boolean(match && draft.duplicateMode === 'update');
      const limit = parseNonNegativeInput(draft.limit, 0) ?? 0;
      const currentBalance = parseNonNegativeInput(draft.currentBalance, 0) ?? 0;
      const cleanBank = draft.bank.trim().slice(0, 60);
      const cleanLast4 = draft.last4.trim();
      const brand: CardBrand | undefined =
        draft.brand === 'visa' ||
        draft.brand === 'mastercard' ||
        draft.brand === 'amex' ||
        draft.brand === 'other'
          ? draft.brand
          : undefined;
      const closingDay = parseOptionalIntInput(draft.closingDay, 1, 31).value;
      const dueDay = parseOptionalIntInput(draft.dueDay, 1, 31).value;
      const expiryMonth = parseOptionalIntInput(draft.expiryMonth, 1, 12).value;
      const expiryYear = parseOptionalIntInput(draft.expiryYear, 2020, 2100).value;

      const payload: CardPayload =
        isUpdate && match
          ? {
              name: match.name,
              dueDate:
                draft.dueDate.trim() ||
                (dueDay !== undefined ? resolveCardDueDate('', dueDay) : match.dueDate) ||
                resolveCardDueDate('', match.dueDay),
              closingDay: closingDay ?? match.closingDay,
              dueDay: dueDay ?? match.dueDay,
              limit: limit > 0 ? limit : match.limit,
              currentBalance,
              currency: match.currency || draft.currency,
              bank: match.bank || cleanBank || undefined,
              brand: match.brand || brand,
              last4: match.last4 || cleanLast4 || undefined,
              expiryMonth: expiryMonth ?? match.expiryMonth,
              expiryYear: expiryYear ?? match.expiryYear,
            }
          : {
              name:
                draft.name.trim().slice(0, 100) ||
                defaultCardName(cleanBank, draft.brand, cleanLast4),
              dueDate: resolveCardDueDate(draft.dueDate, dueDay),
              closingDay,
              dueDay,
              limit,
              currentBalance,
              currency: draft.currency,
              bank: cleanBank || undefined,
              brand,
              last4: cleanLast4 || undefined,
              expiryMonth,
              expiryYear,
            };

      try {
        await onSaveCard(payload, isUpdate && match ? match : null);
        savedCards += 1;
      } catch (err) {
        failedCardIds.add(draft.id);
        failedMessages.push(
          `Tarjeta "${payload.name}": ${err instanceof Error ? err.message : 'error al guardar'}`
        );
      }
    }

    for (const draft of validatedLoans) {
      if (!draft.selected) continue;
      const match = findMatchingLoan(draft, debts);
      const isUpdate = Boolean(match && draft.duplicateMode === 'update');
      const balance = parseNonNegativeInput(draft.balance, 0) ?? 0;
      const rawPrincipal = parseNonNegativeInput(draft.principal);
      const principal = rawPrincipal !== null && rawPrincipal > 0 ? rawPrincipal : balance;
      const cleanBank = draft.bank.trim().slice(0, 60);
      const installmentAmount = parseNonNegativeInput(draft.installmentAmount) ?? undefined;
      const installmentsTotal = parseOptionalIntInput(draft.installmentsTotal, 1, 600).value;
      const installmentsPaid = parseOptionalIntInput(draft.installmentsPaid, 0, 600).value;
      const dueDay = parseOptionalIntInput(draft.dueDay, 1, 31).value;
      const interestRate = parseNonNegativeInput(draft.interestRate) ?? undefined;

      const payload: DebtPayload =
        isUpdate && match
          ? {
              name: match.name,
              direction: 'i_owe',
              counterparty: match.counterparty,
              principal: match.principal,
              balance,
              currency: match.currency || draft.currency,
              interestRate: match.interestRate ?? interestRate,
              installmentAmount: match.installmentAmount ?? installmentAmount,
              installmentsTotal: match.installmentsTotal ?? installmentsTotal,
              installmentsPaid: installmentsPaid ?? match.installmentsPaid,
              dueDay: dueDay ?? match.dueDay,
              notes: match.notes,
            }
          : {
              name: draft.name.trim().slice(0, 100) || defaultLoanName(cleanBank),
              direction: 'i_owe',
              counterparty: cleanBank || 'Banco',
              principal,
              balance,
              currency: draft.currency,
              interestRate,
              installmentAmount:
                installmentAmount !== undefined && installmentAmount > 0
                  ? installmentAmount
                  : undefined,
              installmentsTotal,
              installmentsPaid,
              dueDay,
            };

      try {
        await onSaveDebt(payload, isUpdate && match ? match : null);
        savedLoans += 1;
      } catch (err) {
        failedLoanIds.add(draft.id);
        failedMessages.push(
          `Préstamo "${payload.name}": ${err instanceof Error ? err.message : 'error al guardar'}`
        );
      }
    }

    setIsSaving(false);

    const totalSaved = savedAccounts + savedCards + savedLoans;
    if (totalSaved > 0) {
      onNotify(
        `Se importaron ${savedAccounts} cuentas, ${savedCards} tarjetas y ${savedLoans} préstamos`,
        failedMessages.length > 0 ? 'info' : 'success'
      );
    }

    if (failedMessages.length === 0) {
      onClose();
    } else {
      // Uncheck already-saved items so the user can retry only failed ones
      setAccountDrafts((prev) =>
        prev.map((a) => (a.selected && !failedAccountIds.has(a.id) ? { ...a, selected: false } : a))
      );
      setCardDrafts((prev) =>
        prev.map((c) => (c.selected && !failedCardIds.has(c.id) ? { ...c, selected: false } : c))
      );
      setLoanDrafts((prev) =>
        prev.map((l) => (l.selected && !failedLoanIds.has(l.id) ? { ...l, selected: false } : l))
      );
      setPartialErrors(failedMessages);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              if (!isAnalyzing && !isSaving) onClose();
            }}
            className="absolute inset-0 bg-slate-950/70 backdrop-blur-md"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 16 }}
            className="relative bg-slate-900/95 backdrop-blur-2xl border border-white/10 shadow-2xl w-full max-w-3xl overflow-hidden rounded-3xl flex flex-col max-h-[90vh]"
          >
            {/* Header */}
            <div className="p-5 sm:p-6 border-b border-white/5 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2.5 rounded-xl bg-indigo-500/15 text-indigo-400 border border-indigo-500/25 shrink-0">
                  <ScanLine size={20} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg sm:text-xl font-bold text-white truncate">
                    Importar desde captura
                  </h3>
                  <p className="text-[11px] text-slate-400 truncate">
                    {step === 'upload'
                      ? 'Sube 1 a 5 capturas de tu app bancaria (cuentas, tarjetas o préstamos)'
                      : 'Revisa y edita los datos detectados antes de guardar'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!isAnalyzing && !isSaving) onClose();
                }}
                disabled={isAnalyzing || isSaving}
                className="p-2 hover:bg-white/5 rounded-xl transition-colors text-slate-400 hover:text-white disabled:opacity-40"
                aria-label="Cerrar modal"
              >
                <LogOut size={20} className="rotate-180" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
              {error && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-200">
                  <AlertCircle size={16} className="shrink-0 text-rose-400 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {partialErrors.length > 0 && (
                <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 space-y-1.5">
                  <p className="text-xs font-black uppercase tracking-wider text-rose-300 flex items-center gap-2">
                    <AlertCircle size={15} /> Algunos elementos no pudieron guardarse
                  </p>
                  <ul className="list-disc pl-5 text-xs text-rose-200/90 space-y-1">
                    {partialErrors.map((msg, i) => (
                      <li key={i}>{msg}</li>
                    ))}
                  </ul>
                </div>
              )}

              {step === 'upload' ? (
                <div className="space-y-5">
                  {/* Mandatory Security Warning */}
                  <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
                    <ShieldAlert size={20} className="shrink-0 text-amber-400 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-amber-200">
                        Tapa o recorta el número completo de la tarjeta y el código de seguridad. Con los últimos 4 dígitos alcanza.
                      </p>
                      <p className="text-[11px] text-amber-300/80">
                        Las capturas no se guardan en ningún lado: se envían solo para extraer los datos y se descartan al instante.
                      </p>
                    </div>
                  </div>

                  {/* File Picker */}
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleSelectFiles}
                      disabled={isCompressing || isAnalyzing || screenshots.length >= MAX_IMAGES}
                      className="hidden"
                      id="import-financial-files"
                    />
                    <label
                      htmlFor="import-financial-files"
                      className={cn(
                        'flex flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed p-8 text-center transition-all',
                        screenshots.length >= MAX_IMAGES || isCompressing || isAnalyzing
                          ? 'border-white/5 bg-white/[0.01] opacity-50 cursor-not-allowed'
                          : 'border-indigo-500/30 bg-indigo-500/[0.04] hover:border-indigo-400/60 hover:bg-indigo-500/[0.08] cursor-pointer'
                      )}
                    >
                      <div className="p-3 rounded-2xl bg-indigo-500/15 text-indigo-400 border border-indigo-500/20">
                        {isCompressing ? (
                          <Loader2 size={24} className="animate-spin" />
                        ) : (
                          <ImagePlus size={24} />
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-white">
                          {isCompressing
                            ? 'Optimizando imágenes...'
                            : 'Seleccionar capturas de pantalla'}
                        </p>
                        <p className="text-xs text-slate-400 mt-1">
                          Puedes elegir entre 1 y {MAX_IMAGES} imágenes ({screenshots.length}/{MAX_IMAGES} cargadas)
                        </p>
                      </div>
                    </label>
                  </div>

                  {/* Selected Thumbnails */}
                  {screenshots.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                      {screenshots.map((shot) => (
                        <div
                          key={shot.id}
                          className="relative group rounded-2xl overflow-hidden border border-white/10 bg-slate-950 aspect-[3/4]"
                        >
                          <img
                            src={shot.previewUrl}
                            alt={shot.fileName}
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveScreenshot(shot.id)}
                            disabled={isAnalyzing}
                            className="absolute top-2 right-2 p-1.5 rounded-xl bg-slate-950/80 text-rose-300 hover:bg-rose-500 hover:text-white transition-colors"
                            aria-label="Quitar captura"
                          >
                            <Trash2 size={14} />
                          </button>
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 to-transparent px-2 py-1.5">
                            <p className="text-[10px] text-slate-200 truncate font-medium">
                              {shot.fileName}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-6">
                  {/* AI Warnings Banner */}
                  {warnings.length > 0 && (
                    <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-1.5">
                      <p className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-2">
                        <AlertTriangle size={15} /> Avisos del análisis
                      </p>
                      <ul className="list-disc pl-5 text-xs text-amber-200/90 space-y-1">
                        {warnings.map((w, idx) => (
                          <li key={idx}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {totalDetectedCount === 0 && (
                    <div className="text-center py-10 border-2 border-dashed border-white/10 rounded-3xl space-y-3">
                      <p className="text-sm font-bold text-slate-300">
                        No se detectaron cuentas, tarjetas ni préstamos en las capturas.
                      </p>
                      <p className="text-xs text-slate-500">
                        Prueba con una captura más nítida donde se vean los saldos o el resumen de productos.
                      </p>
                    </div>
                  )}

                  {/* Section 1: Cuentas */}
                  {accountDrafts.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <Wallet size={16} className="text-indigo-400" />
                        <h4 className="text-xs font-black uppercase tracking-[0.2em] text-white">
                          Cuentas ({accountDrafts.length})
                        </h4>
                      </div>
                      <div className="space-y-3">
                        {accountDrafts.map((draft) => {
                          const match = findMatchingAccount(draft, accounts);
                          return (
                            <div
                              key={draft.id}
                              className={cn(
                                'rounded-2xl border p-4 space-y-3 transition-all',
                                draft.selected
                                  ? 'bg-slate-950/60 border-white/10'
                                  : 'bg-slate-950/20 border-white/5 opacity-60'
                              )}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={draft.selected}
                                    onChange={(e) =>
                                      setAccountDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, selected: e.target.checked }
                                            : item
                                        )
                                      )
                                    }
                                    className="w-4 h-4 rounded accent-indigo-500"
                                  />
                                  <span className="text-xs font-bold text-white">Importar</span>
                                </label>

                                {match && (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-[10px] font-bold text-amber-300 bg-amber-500/15 border border-amber-500/30 px-2.5 py-1 rounded-full">
                                      Ya existe: {match.name}
                                    </span>
                                    <div className="inline-flex rounded-xl bg-slate-900 border border-white/10 p-0.5 text-[10px] font-bold">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setAccountDrafts((prev) =>
                                            prev.map((item) =>
                                              item.id === draft.id
                                                ? { ...item, duplicateMode: 'update' }
                                                : item
                                            )
                                          )
                                        }
                                        className={cn(
                                          'px-2.5 py-1 rounded-lg transition-colors',
                                          draft.duplicateMode === 'update'
                                            ? 'bg-indigo-600 text-white'
                                            : 'text-slate-400 hover:text-white'
                                        )}
                                      >
                                        Actualizar existente
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setAccountDrafts((prev) =>
                                            prev.map((item) =>
                                              item.id === draft.id
                                                ? { ...item, duplicateMode: 'create' }
                                                : item
                                            )
                                          )
                                        }
                                        className={cn(
                                          'px-2.5 py-1 rounded-lg transition-colors',
                                          draft.duplicateMode === 'create'
                                            ? 'bg-indigo-600 text-white'
                                            : 'text-slate-400 hover:text-white'
                                        )}
                                      >
                                        Crear nueva
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>

                              {draft.error && (
                                <p className="text-[11px] font-semibold text-rose-400">
                                  {draft.error}
                                </p>
                              )}

                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                  <label className={LABEL_CLASS}>Nombre</label>
                                  <input
                                    value={draft.name}
                                    onChange={(e) =>
                                      setAccountDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, name: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    maxLength={100}
                                    disabled={Boolean(match && draft.duplicateMode === 'update')}
                                    className={cn(
                                      INPUT_CLASS,
                                      match && draft.duplicateMode === 'update' && 'opacity-50'
                                    )}
                                  />
                                </div>
                                <div>
                                  <label className={LABEL_CLASS}>Banco</label>
                                  <input
                                    value={draft.bank}
                                    onChange={(e) =>
                                      setAccountDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, bank: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    maxLength={60}
                                    placeholder="Ej: Itaú"
                                    className={INPUT_CLASS}
                                  />
                                </div>
                                <div>
                                  <label className={LABEL_CLASS}>Tipo</label>
                                  <select
                                    value={draft.accountKind}
                                    onChange={(e) =>
                                      setAccountDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? {
                                                ...item,
                                                accountKind: e.target.value as AccountKind | '',
                                              }
                                            : item
                                        )
                                      )
                                    }
                                    className={INPUT_CLASS}
                                  >
                                    <option value="" className="bg-slate-900">
                                      Sin especificar
                                    </option>
                                    <option value="savings" className="bg-slate-900">
                                      Caja de ahorro
                                    </option>
                                    <option value="checking" className="bg-slate-900">
                                      Cuenta corriente
                                    </option>
                                  </select>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                  <label className={LABEL_CLASS}>Últimos 4 dígitos</label>
                                  <input
                                    value={draft.last4}
                                    inputMode="numeric"
                                    maxLength={4}
                                    onChange={(e) =>
                                      setAccountDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? {
                                                ...item,
                                                last4: e.target.value.replace(/\D/g, '').slice(0, 4),
                                              }
                                            : item
                                        )
                                      )
                                    }
                                    placeholder="1234"
                                    className={cn(INPUT_CLASS, 'tracking-widest')}
                                  />
                                </div>
                                <div>
                                  <label className={LABEL_CLASS}>Moneda</label>
                                  <select
                                    value={draft.currency}
                                    onChange={(e) =>
                                      setAccountDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? {
                                                ...item,
                                                currency: normalizeCurrency(e.target.value),
                                              }
                                            : item
                                        )
                                      )
                                    }
                                    className={INPUT_CLASS}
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
                                  <label className={LABEL_CLASS}>Saldo</label>
                                  <input
                                    type="number"
                                    step="any"
                                    value={draft.balance}
                                    onChange={(e) =>
                                      setAccountDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, balance: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    className={INPUT_CLASS}
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Section 2: Tarjetas */}
                  {cardDrafts.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <CreditCard size={16} className="text-indigo-400" />
                        <h4 className="text-xs font-black uppercase tracking-[0.2em] text-white">
                          Tarjetas ({cardDrafts.length})
                        </h4>
                      </div>
                      <div className="space-y-3">
                        {cardDrafts.map((draft) => {
                          const match = findMatchingCard(draft, cards);
                          return (
                            <div
                              key={draft.id}
                              className={cn(
                                'rounded-2xl border p-4 space-y-3 transition-all',
                                draft.selected
                                  ? 'bg-slate-950/60 border-white/10'
                                  : 'bg-slate-950/20 border-white/5 opacity-60'
                              )}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={draft.selected}
                                    onChange={(e) =>
                                      setCardDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, selected: e.target.checked }
                                            : item
                                        )
                                      )
                                    }
                                    className="w-4 h-4 rounded accent-indigo-500"
                                  />
                                  <span className="text-xs font-bold text-white">Importar</span>
                                </label>

                                {match && (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-[10px] font-bold text-amber-300 bg-amber-500/15 border border-amber-500/30 px-2.5 py-1 rounded-full">
                                      Ya existe: {match.name}
                                    </span>
                                    <div className="inline-flex rounded-xl bg-slate-900 border border-white/10 p-0.5 text-[10px] font-bold">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setCardDrafts((prev) =>
                                            prev.map((item) =>
                                              item.id === draft.id
                                                ? { ...item, duplicateMode: 'update' }
                                                : item
                                            )
                                          )
                                        }
                                        className={cn(
                                          'px-2.5 py-1 rounded-lg transition-colors',
                                          draft.duplicateMode === 'update'
                                            ? 'bg-indigo-600 text-white'
                                            : 'text-slate-400 hover:text-white'
                                        )}
                                      >
                                        Actualizar existente
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setCardDrafts((prev) =>
                                            prev.map((item) =>
                                              item.id === draft.id
                                                ? { ...item, duplicateMode: 'create' }
                                                : item
                                            )
                                          )
                                        }
                                        className={cn(
                                          'px-2.5 py-1 rounded-lg transition-colors',
                                          draft.duplicateMode === 'create'
                                            ? 'bg-indigo-600 text-white'
                                            : 'text-slate-400 hover:text-white'
                                        )}
                                      >
                                        Crear nueva
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>

                              {draft.error && (
                                <p className="text-[11px] font-semibold text-rose-400">
                                  {draft.error}
                                </p>
                              )}

                              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                                <div className="sm:col-span-2">
                                  <label className={LABEL_CLASS}>Nombre</label>
                                  <input
                                    value={draft.name}
                                    onChange={(e) =>
                                      setCardDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, name: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    maxLength={100}
                                    disabled={Boolean(match && draft.duplicateMode === 'update')}
                                    className={cn(
                                      INPUT_CLASS,
                                      match && draft.duplicateMode === 'update' && 'opacity-50'
                                    )}
                                  />
                                </div>
                                <div>
                                  <label className={LABEL_CLASS}>Banco</label>
                                  <input
                                    value={draft.bank}
                                    onChange={(e) =>
                                      setCardDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, bank: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    maxLength={60}
                                    placeholder="Ej: Itaú"
                                    className={INPUT_CLASS}
                                  />
                                </div>
                                <div>
                                  <label className={LABEL_CLASS}>Marca</label>
                                  <select
                                    value={draft.brand}
                                    onChange={(e) =>
                                      setCardDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, brand: e.target.value as CardBrand | '' }
                                            : item
                                        )
                                      )
                                    }
                                    className={INPUT_CLASS}
                                  >
                                    <option value="" className="bg-slate-900">
                                      Sin especificar
                                    </option>
                                    <option value="visa" className="bg-slate-900">
                                      Visa
                                    </option>
                                    <option value="mastercard" className="bg-slate-900">
                                      Mastercard
                                    </option>
                                    <option value="amex" className="bg-slate-900">
                                      Amex
                                    </option>
                                    <option value="other" className="bg-slate-900">
                                      Otra
                                    </option>
                                  </select>
                                </div>
                              </div>

                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                <div>
                                  <label className={LABEL_CLASS}>Últimos 4</label>
                                  <input
                                    value={draft.last4}
                                    inputMode="numeric"
                                    maxLength={4}
                                    onChange={(e) =>
                                      setCardDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? {
                                                ...item,
                                                last4: e.target.value.replace(/\D/g, '').slice(0, 4),
                                              }
                                            : item
                                        )
                                      )
                                    }
                                    placeholder="1234"
                                    className={cn(INPUT_CLASS, 'tracking-widest')}
                                  />
                                </div>
                                <div>
                                  <label className={LABEL_CLASS}>Moneda</label>
                                  <select
                                    value={draft.currency}
                                    onChange={(e) =>
                                      setCardDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? {
                                                ...item,
                                                currency: normalizeCurrency(e.target.value),
                                              }
                                            : item
                                        )
                                      )
                                    }
                                    className={INPUT_CLASS}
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
                                  <label className={LABEL_CLASS}>Límite</label>
                                  <input
                                    type="number"
                                    step="any"
                                    min={0}
                                    value={draft.limit}
                                    onChange={(e) =>
                                      setCardDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, limit: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    className={INPUT_CLASS}
                                  />
                                </div>
                                <div>
                                  <label className={LABEL_CLASS}>Deuda actual</label>
                                  <input
                                    type="number"
                                    step="any"
                                    min={0}
                                    value={draft.currentBalance}
                                    onChange={(e) =>
                                      setCardDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, currentBalance: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    className={INPUT_CLASS}
                                  />
                                </div>
                              </div>

                              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                                <div>
                                  <label className={LABEL_CLASS}>Cierre (día)</label>
                                  <input
                                    type="number"
                                    min={1}
                                    max={31}
                                    value={draft.closingDay}
                                    onChange={(e) =>
                                      setCardDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, closingDay: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    placeholder="25"
                                    className={INPUT_CLASS}
                                  />
                                </div>
                                <div>
                                  <label className={LABEL_CLASS}>Vto. pago (día)</label>
                                  <input
                                    type="number"
                                    min={1}
                                    max={31}
                                    value={draft.dueDay}
                                    onChange={(e) =>
                                      setCardDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, dueDay: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    placeholder="10"
                                    className={INPUT_CLASS}
                                  />
                                </div>
                                <div>
                                  <label className={LABEL_CLASS}>Fecha pago</label>
                                  <input
                                    type="date"
                                    value={draft.dueDate}
                                    onChange={(e) =>
                                      setCardDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, dueDate: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    className={INPUT_CLASS}
                                  />
                                </div>
                                <div>
                                  <label className={LABEL_CLASS}>Plástico Mes</label>
                                  <input
                                    type="number"
                                    min={1}
                                    max={12}
                                    value={draft.expiryMonth}
                                    onChange={(e) =>
                                      setCardDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, expiryMonth: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    placeholder="08"
                                    className={INPUT_CLASS}
                                  />
                                </div>
                                <div>
                                  <label className={LABEL_CLASS}>Plástico Año</label>
                                  <input
                                    type="number"
                                    min={2020}
                                    max={2100}
                                    value={draft.expiryYear}
                                    onChange={(e) =>
                                      setCardDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, expiryYear: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    placeholder="2029"
                                    className={INPUT_CLASS}
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Section 3: Préstamos */}
                  {loanDrafts.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <HandCoins size={16} className="text-rose-400" />
                        <h4 className="text-xs font-black uppercase tracking-[0.2em] text-white">
                          Préstamos ({loanDrafts.length})
                        </h4>
                      </div>
                      <div className="space-y-3">
                        {loanDrafts.map((draft) => {
                          const match = findMatchingLoan(draft, debts);
                          return (
                            <div
                              key={draft.id}
                              className={cn(
                                'rounded-2xl border p-4 space-y-3 transition-all',
                                draft.selected
                                  ? 'bg-slate-950/60 border-white/10'
                                  : 'bg-slate-950/20 border-white/5 opacity-60'
                              )}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={draft.selected}
                                    onChange={(e) =>
                                      setLoanDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, selected: e.target.checked }
                                            : item
                                        )
                                      )
                                    }
                                    className="w-4 h-4 rounded accent-indigo-500"
                                  />
                                  <span className="text-xs font-bold text-white">Importar</span>
                                </label>

                                {match && (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-[10px] font-bold text-amber-300 bg-amber-500/15 border border-amber-500/30 px-2.5 py-1 rounded-full">
                                      Ya existe: {match.name}
                                    </span>
                                    <div className="inline-flex rounded-xl bg-slate-900 border border-white/10 p-0.5 text-[10px] font-bold">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setLoanDrafts((prev) =>
                                            prev.map((item) =>
                                              item.id === draft.id
                                                ? { ...item, duplicateMode: 'update' }
                                                : item
                                            )
                                          )
                                        }
                                        className={cn(
                                          'px-2.5 py-1 rounded-lg transition-colors',
                                          draft.duplicateMode === 'update'
                                            ? 'bg-indigo-600 text-white'
                                            : 'text-slate-400 hover:text-white'
                                        )}
                                      >
                                        Actualizar existente
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setLoanDrafts((prev) =>
                                            prev.map((item) =>
                                              item.id === draft.id
                                                ? { ...item, duplicateMode: 'create' }
                                                : item
                                            )
                                          )
                                        }
                                        className={cn(
                                          'px-2.5 py-1 rounded-lg transition-colors',
                                          draft.duplicateMode === 'create'
                                            ? 'bg-indigo-600 text-white'
                                            : 'text-slate-400 hover:text-white'
                                        )}
                                      >
                                        Crear nueva
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>

                              {draft.error && (
                                <p className="text-[11px] font-semibold text-rose-400">
                                  {draft.error}
                                </p>
                              )}

                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                  <label className={LABEL_CLASS}>Nombre</label>
                                  <input
                                    value={draft.name}
                                    onChange={(e) =>
                                      setLoanDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, name: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    maxLength={100}
                                    disabled={Boolean(match && draft.duplicateMode === 'update')}
                                    className={cn(
                                      INPUT_CLASS,
                                      match && draft.duplicateMode === 'update' && 'opacity-50'
                                    )}
                                  />
                                </div>
                                <div>
                                  <label className={LABEL_CLASS}>Banco / Entidad</label>
                                  <input
                                    value={draft.bank}
                                    onChange={(e) =>
                                      setLoanDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, bank: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    maxLength={60}
                                    placeholder="Ej: BNF"
                                    className={INPUT_CLASS}
                                  />
                                </div>
                                <div>
                                  <label className={LABEL_CLASS}>Moneda</label>
                                  <select
                                    value={draft.currency}
                                    onChange={(e) =>
                                      setLoanDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? {
                                                ...item,
                                                currency: normalizeCurrency(e.target.value),
                                              }
                                            : item
                                        )
                                      )
                                    }
                                    className={INPUT_CLASS}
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
                              </div>

                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                                <div>
                                  <label className={LABEL_CLASS}>Capital inicial</label>
                                  <input
                                    type="number"
                                    step="any"
                                    min={0}
                                    value={draft.principal}
                                    onChange={(e) =>
                                      setLoanDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, principal: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    className={INPUT_CLASS}
                                  />
                                </div>
                                <div>
                                  <label className={LABEL_CLASS}>Saldo pendiente</label>
                                  <input
                                    type="number"
                                    step="any"
                                    min={0}
                                    value={draft.balance}
                                    onChange={(e) =>
                                      setLoanDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, balance: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    className={INPUT_CLASS}
                                  />
                                </div>
                                <div>
                                  <label className={LABEL_CLASS}>Cuota mensual</label>
                                  <input
                                    type="number"
                                    step="any"
                                    min={0}
                                    value={draft.installmentAmount}
                                    onChange={(e) =>
                                      setLoanDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, installmentAmount: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    className={INPUT_CLASS}
                                  />
                                </div>
                              </div>

                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                <div>
                                  <label className={LABEL_CLASS}>Cuotas totales</label>
                                  <input
                                    type="number"
                                    min={1}
                                    max={600}
                                    value={draft.installmentsTotal}
                                    onChange={(e) =>
                                      setLoanDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, installmentsTotal: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    className={INPUT_CLASS}
                                  />
                                </div>
                                <div>
                                  <label className={LABEL_CLASS}>Cuotas pagadas</label>
                                  <input
                                    type="number"
                                    min={0}
                                    max={600}
                                    value={draft.installmentsPaid}
                                    onChange={(e) =>
                                      setLoanDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, installmentsPaid: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    className={INPUT_CLASS}
                                  />
                                </div>
                                <div>
                                  <label className={LABEL_CLASS}>Día vto. (1-31)</label>
                                  <input
                                    type="number"
                                    min={1}
                                    max={31}
                                    value={draft.dueDay}
                                    onChange={(e) =>
                                      setLoanDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, dueDay: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    className={INPUT_CLASS}
                                  />
                                </div>
                                <div>
                                  <label className={LABEL_CLASS}>Tasa anual (%)</label>
                                  <input
                                    type="number"
                                    step="any"
                                    min={0}
                                    max={1000}
                                    value={draft.interestRate}
                                    onChange={(e) =>
                                      setLoanDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? { ...item, interestRate: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    className={INPUT_CLASS}
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-5 sm:p-6 border-t border-white/5 flex flex-wrap items-center justify-between gap-3 shrink-0 bg-slate-950/40">
              {step === 'upload' ? (
                <>
                  <Button
                    variant="ghost"
                    type="button"
                    onClick={onClose}
                    disabled={isAnalyzing}
                    className="text-xs font-bold"
                  >
                    Cancelar
                  </Button>
                  <Button
                    variant="primary"
                    type="button"
                    onClick={handleAnalyze}
                    disabled={screenshots.length === 0 || isCompressing || isAnalyzing}
                    className="text-xs font-black uppercase tracking-widest px-6 py-3"
                  >
                    {isAnalyzing ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        Analizando capturas...
                      </>
                    ) : (
                      <>
                        <ScanLine size={16} />
                        Analizar
                      </>
                    )}
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    variant="ghost"
                    type="button"
                    icon={ArrowLeft}
                    onClick={() => {
                      setStep('upload');
                      setError(null);
                      setPartialErrors([]);
                    }}
                    disabled={isSaving}
                    className="text-xs font-bold"
                  >
                    Subir otras capturas
                  </Button>
                  <Button
                    variant="primary"
                    type="button"
                    onClick={handleSaveSelected}
                    disabled={isSaving || selectedCount === 0}
                    className="text-xs font-black uppercase tracking-widest px-6 py-3"
                  >
                    {isSaving ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        Guardando...
                      </>
                    ) : (
                      <>
                        <Check size={16} />
                        Guardar seleccionados ({selectedCount})
                      </>
                    )}
                  </Button>
                </>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
