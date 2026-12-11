import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import type { User } from 'firebase/auth';
import { addMonths, format, setDate } from 'date-fns';
import { db, storage } from './firebase';
import { normalizeCurrency } from './format';
import type {
  Account,
  Asset,
  AssetType,
  Benefit,
  Budget,
  Card,
  CurrencyCode,
  Debt,
  DebtDirection,
  DeletableCollection,
  Envelope,
  GroceryReceiptItem,
  NetWorthSnapshot,
  PendingTransaction,
  RecurringPayment,
  SavingsGoal,
  Transaction,
  UserProfile,
  WarrantyInfo,
} from '../types';

export interface FirestoreErrorInfo {
  error: string;
  operationType: 'create' | 'update' | 'delete' | 'list' | 'get' | 'write';
  path: string | null;
  authInfo: {
    userId: string;
    emailVerified: boolean;
    isAnonymous: boolean;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: FirestoreErrorInfo['operationType'],
  path: string | null,
  user: User | null,
  onErrorMessage?: (message: string) => void
): void {
  const errObj = error as { code?: string; message?: string } | null;
  const code = errObj?.code || '';
  const message = error instanceof Error ? error.message : String(error);

  if (code === 'permission-denied') {
    const errorInfo: FirestoreErrorInfo = {
      error: message,
      operationType,
      path,
      authInfo: {
        userId: user?.uid || 'none',
        emailVerified: !!user?.emailVerified,
        isAnonymous: !!user?.isAnonymous,
      },
    };
    console.error('Firestore Permission Denied:', JSON.stringify(errorInfo));
    onErrorMessage?.(
      `Permiso denegado al acceder a ${path || 'Firestore'}. Verifica tu sesión o los datos ingresados.`
    );
    return;
  }

  if (error instanceof ServiceValidationError) {
    console.error(`Service Validation Error (${operationType}${path ? ` - ${path}` : ''}):`, message);
    onErrorMessage?.(error.message);
    return;
  }

  console.error(`Firestore Error (${operationType}${path ? ` - ${path}` : ''}):`, code || message);
  onErrorMessage?.(`Error en la operación (${operationType}): no se pudo completar la solicitud.`);
}

export class ServiceValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ServiceValidationError';
  }
}

export async function createUserProfile(user: User): Promise<void> {
  const newProfile: UserProfile = {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || 'Usuario',
    currency: 'Gs',
    radarToken: crypto.randomUUID(),
    gmailConnected: false,
  };
  await setDoc(doc(db, 'users', user.uid), newProfile);
}

export async function regenerateUserRadarToken(uid: string): Promise<string> {
  const newToken = crypto.randomUUID();
  await setDoc(doc(db, 'users', uid), { radarToken: newToken }, { merge: true });
  return newToken;
}

export async function loadSampleUserData(uid: string): Promise<boolean> {
  const existingAccounts = await getDocs(
    query(collection(db, 'accounts'), where('ownerId', '==', uid), limit(1))
  );
  if (!existingAccounts.empty) {
    return false;
  }

  const batch = writeBatch(db);

  const initialAccounts: Array<Omit<Account, 'id'>> = [
    { name: 'BNF (Salario)', balance: 15000000, type: 'bank', ownerId: uid },
    { name: 'UENO (Super)', balance: 2500000, type: 'wallet', ownerId: uid },
    { name: 'Itaú (Operativo)', balance: 5000000, type: 'bank', ownerId: uid },
    { name: 'Coomecipar (Ahorro)', balance: 12000000, type: 'savings', ownerId: uid },
  ];
  for (const acc of initialAccounts) {
    batch.set(doc(collection(db, 'accounts')), acc);
  }

  const nextMonth = addMonths(new Date(), 1);
  const dueDate15 = format(setDate(nextMonth, 15), 'yyyy-MM-dd');
  const dueDate20 = format(setDate(nextMonth, 20), 'yyyy-MM-dd');

  const initialCards: Array<Omit<Card, 'id'>> = [
    { name: 'Itaú Visa', dueDate: dueDate15, limit: 10000000, currentBalance: 3500000, ownerId: uid },
    { name: 'Continental MC', dueDate: dueDate20, limit: 15000000, currentBalance: 1200000, ownerId: uid },
  ];
  for (const card of initialCards) {
    batch.set(doc(collection(db, 'cards')), card);
  }

  const initialEnvelopes: Array<Omit<Envelope, 'id'>> = [
    { name: 'Fondo Jimena/Valentina', targetAmount: 3000000, currentAmount: 1500000, category: 'Educación', ownerId: uid },
    { name: 'Impuestos Directos', targetAmount: 1500000, currentAmount: 500000, category: 'Salud/Varios', ownerId: uid },
    { name: 'Seguro Camionetas', targetAmount: 2000000, currentAmount: 2000000, category: 'Varios', ownerId: uid },
  ];
  for (const env of initialEnvelopes) {
    batch.set(doc(collection(db, 'envelopes')), env);
  }

  batch.set(doc(collection(db, 'pending_transactions')), {
    amount: 15000000,
    rawText: 'Depósito de Gs 15.000.000 en BNF - Salario Uninter',
    detectedCategory: 'Salario',
    detectedAccount: 'BNF',
    date: new Date().toISOString(),
    ownerId: uid,
    status: 'pending',
  });

  const initialBenefits: Array<Omit<Benefit, 'id'>> = [
    {
      title: '25% Reintegro Combustible',
      bank: 'Continental',
      description: 'Todos los viernes en estaciones Energy con tarjetas de crédito.',
      discount: 25,
      days: ['Viernes'],
      category: 'Combustible',
      isActive: true,
      ownerId: uid,
    },
    {
      title: '20% Ahorro en Supermercados',
      bank: 'Itaú',
      description: 'Los martes en Superseis y Stock con tarjetas Visa.',
      discount: 20,
      days: ['Martes'],
      category: 'Supermercado',
      isActive: true,
      ownerId: uid,
    },
    {
      title: '30% en Gastronomía',
      bank: 'Ueno',
      description: 'Sábados y domingos en locales adheridos pagando con QR.',
      discount: 30,
      days: ['Sábado', 'Domingo'],
      category: 'Restaurantes',
      isActive: true,
      ownerId: uid,
    },
  ];
  for (const benefit of initialBenefits) {
    batch.set(doc(collection(db, 'benefits')), benefit);
  }

  await batch.commit();
  return true;
}

export interface AccountPayload {
  name: string;
  balance: number;
  type: Account['type'];
  currency?: CurrencyCode;
}

export async function saveAccount(
  uid: string,
  payload: AccountPayload,
  existingId?: string
): Promise<void> {
  const data: Omit<Account, 'id'> = {
    name: payload.name.slice(0, 100),
    balance: payload.balance,
    type: payload.type,
    currency: normalizeCurrency(payload.currency),
    ownerId: uid,
  };

  if (existingId) {
    await updateDoc(doc(db, 'accounts', existingId), data);
  } else {
    await addDoc(collection(db, 'accounts'), data);
  }
}

export interface CardPayload {
  name: string;
  dueDate: string;
  closingDay?: number;
  dueDay?: number;
  limit: number;
  currentBalance: number;
  currency?: CurrencyCode;
}

export async function saveCard(
  uid: string,
  payload: CardPayload,
  existingItem?: Card | null
): Promise<void> {
  const data: Record<string, unknown> = {
    name: payload.name.slice(0, 100),
    dueDate: payload.dueDate,
    limit: payload.limit,
    currentBalance: payload.currentBalance,
    currency: normalizeCurrency(payload.currency),
    ownerId: uid,
  };

  if (typeof payload.closingDay === 'number') {
    data.closingDay = payload.closingDay;
  } else if (existingItem?.closingDay !== undefined) {
    data.closingDay = deleteField();
  }

  if (typeof payload.dueDay === 'number') {
    data.dueDay = payload.dueDay;
  } else if (existingItem?.dueDay !== undefined) {
    data.dueDay = deleteField();
  }

  if (existingItem) {
    await updateDoc(doc(db, 'cards', existingItem.id), data);
  } else {
    await addDoc(collection(db, 'cards'), data);
  }
}

export interface RecurringPaymentPayload {
  name: string;
  amount: number;
  dueDay: number;
  category: string;
  currency?: CurrencyCode;
  accountId?: string;
  isActive: boolean;
}

export async function saveRecurringPayment(
  uid: string,
  payload: RecurringPaymentPayload,
  existingItem?: RecurringPayment | null
): Promise<void> {
  const data: Record<string, unknown> = {
    name: payload.name.slice(0, 100),
    amount: payload.amount,
    dueDay: payload.dueDay,
    category: payload.category.slice(0, 100),
    currency: normalizeCurrency(payload.currency),
    isActive: payload.isActive,
    ownerId: uid,
  };

  if (payload.accountId) {
    data.accountId = payload.accountId;
  } else if (existingItem?.accountId) {
    data.accountId = deleteField();
  }

  if (existingItem) {
    await updateDoc(doc(db, 'recurring_payments', existingItem.id), data);
  } else {
    await addDoc(collection(db, 'recurring_payments'), data);
  }
}

export async function markRecurringPaymentPaid(
  uid: string,
  payment: RecurringPayment,
  accountId: string,
  accounts: Account[],
  referenceDate: Date = new Date()
): Promise<void> {
  if (!accountId || !accounts.some((a) => a.id === accountId)) {
    throw new ServiceValidationError('Selecciona una cuenta válida para registrar el pago.');
  }

  const paidAmount = Math.abs(payment.amount);
  const currentMonth = format(referenceDate, 'yyyy-MM');
  const batch = writeBatch(db);
  const txRef = doc(collection(db, 'transactions'));

  batch.set(txRef, {
    amount: -paidAmount,
    description: payment.name.slice(0, 200),
    category: payment.category.slice(0, 100),
    currency: normalizeCurrency(payment.currency),
    date: referenceDate.toISOString(),
    type: 'expense',
    accountId,
    ownerId: uid,
    tags: ['Recurrente'],
  });

  batch.update(doc(db, 'accounts', accountId), {
    balance: increment(-paidAmount),
  });

  const recurringUpdate: Record<string, unknown> = {
    lastPaidMonth: currentMonth,
  };
  if (payment.accountId && !accounts.some((a) => a.id === payment.accountId)) {
    recurringUpdate.accountId = accountId;
  }

  batch.update(doc(db, 'recurring_payments', payment.id), recurringUpdate);

  await batch.commit();
}

export interface EnvelopePayload {
  name: string;
  targetAmount: number;
  currentAmount: number;
  category: string;
}

export async function saveEnvelope(
  uid: string,
  payload: EnvelopePayload,
  existingId?: string
): Promise<void> {
  const data: Omit<Envelope, 'id'> = {
    name: payload.name.slice(0, 100),
    targetAmount: payload.targetAmount,
    currentAmount: payload.currentAmount,
    category: payload.category,
    ownerId: uid,
  };

  if (existingId) {
    await updateDoc(doc(db, 'envelopes', existingId), data);
  } else {
    await addDoc(collection(db, 'envelopes'), data);
  }
}

export interface BenefitPayload {
  title: string;
  bank: string;
  description: string;
  discount: number;
  days: string[];
  category: string;
}

export async function saveBenefit(
  uid: string,
  payload: BenefitPayload,
  existingId?: string
): Promise<void> {
  const data: Omit<Benefit, 'id'> = {
    title: payload.title.slice(0, 200),
    bank: payload.bank,
    description: payload.description.slice(0, 500),
    discount: payload.discount,
    days: payload.days.slice(0, 7),
    category: payload.category || 'General',
    isActive: true,
    ownerId: uid,
  };

  if (existingId) {
    await updateDoc(doc(db, 'benefits', existingId), data);
  } else {
    await addDoc(collection(db, 'benefits'), data);
  }
}

export interface BudgetPayload {
  category: string;
  monthlyLimit: number;
}

export async function saveBudget(
  uid: string,
  payload: BudgetPayload,
  existingItem?: Budget | null
): Promise<void> {
  const data: Omit<Budget, 'id'> = {
    category: payload.category.trim().slice(0, 100),
    monthlyLimit: payload.monthlyLimit,
    ownerId: uid,
  };

  if (existingItem) {
    await updateDoc(doc(db, 'budgets', existingItem.id), data);
  } else {
    await addDoc(collection(db, 'budgets'), data);
  }
}

export interface AssetPayload {
  name: string;
  type: AssetType;
  value: number;
  currency: CurrencyCode;
}

export async function saveAsset(
  uid: string,
  payload: AssetPayload,
  existingItem?: Asset | null
): Promise<void> {
  const data: Omit<Asset, 'id'> = {
    name: payload.name.trim().slice(0, 100),
    type: payload.type,
    value: payload.value,
    currency: normalizeCurrency(payload.currency),
    ownerId: uid,
  };

  if (existingItem) {
    await updateDoc(doc(db, 'assets', existingItem.id), data);
  } else {
    await addDoc(collection(db, 'assets'), data);
  }
}

export async function ensureCurrentMonthNetWorthSnapshot(
  uid: string,
  month: string,
  netWorth: number
): Promise<boolean> {
  const snapId = `${uid}_${month}`;
  const snapRef = doc(db, 'net_worth_snapshots', snapId);
  const existingSnap = await getDoc(snapRef);
  if (existingSnap.exists()) {
    return false;
  }

  const data: Omit<NetWorthSnapshot, 'id'> = {
    month,
    netWorth: Math.round(netWorth),
    ownerId: uid,
  };
  await setDoc(snapRef, data);
  return true;
}

export interface SavingsGoalPayload {
  name: string;
  targetAmount: number;
  currentAmount: number;
  currency: CurrencyCode;
  targetDate: string; // yyyy-MM-dd
  accountId?: string;
}

export async function saveSavingsGoal(
  uid: string,
  payload: SavingsGoalPayload,
  existingItem?: SavingsGoal | null
): Promise<void> {
  const data: Record<string, unknown> = {
    name: payload.name.trim().slice(0, 100),
    targetAmount: payload.targetAmount,
    currentAmount: payload.currentAmount,
    currency: normalizeCurrency(payload.currency),
    targetDate: payload.targetDate,
    ownerId: uid,
  };

  if (payload.accountId) {
    data.accountId = payload.accountId;
  } else if (existingItem?.accountId) {
    data.accountId = deleteField();
  }

  if (existingItem) {
    await updateDoc(doc(db, 'savings_goals', existingItem.id), data);
  } else {
    await addDoc(collection(db, 'savings_goals'), data);
  }
}

export async function contributeToSavingsGoal(
  uid: string,
  goal: SavingsGoal,
  amount: number,
  accounts: Account[],
  referenceDate: Date = new Date()
): Promise<void> {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ServiceValidationError('Ingresa un monto de aporte mayor a cero.');
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'savings_goals', goal.id), {
    currentAmount: increment(amount),
  });

  if (goal.accountId) {
    if (!accounts.some((a) => a.id === goal.accountId)) {
      throw new ServiceValidationError(
        'La cuenta vinculada a esta meta ya no existe. Edita la meta y elige una cuenta válida.'
      );
    }

    const txRef = doc(collection(db, 'transactions'));
    batch.set(txRef, {
      amount: -amount,
      description: `Aporte a meta: ${goal.name}`.slice(0, 200),
      category: 'Ahorro',
      currency: normalizeCurrency(goal.currency),
      date: referenceDate.toISOString(),
      type: 'expense',
      accountId: goal.accountId,
      ownerId: uid,
      tags: ['Ahorro'],
    });

    batch.update(doc(db, 'accounts', goal.accountId), {
      balance: increment(-amount),
    });
  }

  await batch.commit();
}

export interface DebtPayload {
  name: string;
  direction: DebtDirection;
  counterparty: string;
  principal: number;
  balance: number;
  currency: CurrencyCode;
  interestRate?: number;
  installmentAmount?: number;
  installmentsTotal?: number;
  installmentsPaid?: number;
  dueDay?: number;
  notes?: string;
}

export async function saveDebt(
  uid: string,
  payload: DebtPayload,
  existingItem?: Debt | null
): Promise<void> {
  const data: Record<string, unknown> = {
    name: payload.name.trim().slice(0, 100),
    direction: payload.direction,
    counterparty: payload.counterparty.trim().slice(0, 100),
    principal: payload.principal,
    balance: payload.balance,
    currency: normalizeCurrency(payload.currency),
    ownerId: uid,
  };

  if (typeof payload.interestRate === 'number') {
    data.interestRate = payload.interestRate;
  } else if (existingItem?.interestRate !== undefined) {
    data.interestRate = deleteField();
  }

  if (typeof payload.installmentAmount === 'number') {
    data.installmentAmount = payload.installmentAmount;
  } else if (existingItem?.installmentAmount !== undefined) {
    data.installmentAmount = deleteField();
  }

  if (typeof payload.installmentsTotal === 'number') {
    data.installmentsTotal = Math.round(payload.installmentsTotal);
  } else if (existingItem?.installmentsTotal !== undefined) {
    data.installmentsTotal = deleteField();
  }

  if (typeof payload.installmentsPaid === 'number') {
    data.installmentsPaid = Math.round(payload.installmentsPaid);
  } else if (existingItem?.installmentsPaid !== undefined) {
    data.installmentsPaid = deleteField();
  }

  if (typeof payload.dueDay === 'number') {
    data.dueDay = Math.round(payload.dueDay);
  } else if (existingItem?.dueDay !== undefined) {
    data.dueDay = deleteField();
  }

  const cleanNotes = payload.notes?.trim().slice(0, 500) || '';
  if (cleanNotes) {
    data.notes = cleanNotes;
  } else if (existingItem?.notes) {
    data.notes = deleteField();
  }

  if (existingItem) {
    await updateDoc(doc(db, 'debts', existingItem.id), data);
  } else {
    await addDoc(collection(db, 'debts'), data);
  }
}

export async function recordDebtPayment(
  uid: string,
  debt: Debt,
  amount: number,
  accountId: string,
  accounts: Account[],
  referenceDate: Date = new Date()
): Promise<void> {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ServiceValidationError('Ingresa un monto válido mayor a cero.');
  }
  if (!accountId || !accounts.some((a) => a.id === accountId)) {
    throw new ServiceValidationError('Selecciona una cuenta válida para registrar el movimiento.');
  }

  const paidAmount = Math.abs(amount);
  const newBalance = Math.max(0, Math.round((debt.balance - paidAmount) * 100) / 100);
  const debtUpdate: Record<string, unknown> = {
    balance: newBalance,
  };

  if (
    debt.installmentsTotal !== undefined ||
    debt.installmentsPaid !== undefined ||
    debt.installmentAmount !== undefined
  ) {
    const currentPaid = typeof debt.installmentsPaid === 'number' ? debt.installmentsPaid : 0;
    const rawNext = currentPaid + 1;
    const cappedTotal =
      typeof debt.installmentsTotal === 'number' && debt.installmentsTotal > 0
        ? Math.min(rawNext, debt.installmentsTotal)
        : rawNext;
    debtUpdate.installmentsPaid = Math.min(cappedTotal, 600);
  }

  if (debt.dueDay !== undefined) {
    debtUpdate.lastPaidMonth = format(referenceDate, 'yyyy-MM');
  }

  const isExpense = debt.direction === 'i_owe';
  const signedAmount = isExpense ? -paidAmount : paidAmount;
  const cleanCounterparty = debt.counterparty.trim().slice(0, 100);

  const batch = writeBatch(db);
  batch.update(doc(db, 'debts', debt.id), debtUpdate);

  const txRef = doc(collection(db, 'transactions'));
  const txData: Record<string, unknown> = {
    amount: signedAmount,
    description: `${isExpense ? 'Pago deuda' : 'Cobro préstamo'}: ${debt.name}`.slice(0, 200),
    category: isExpense ? 'Varios' : 'Otros ingresos',
    currency: normalizeCurrency(debt.currency),
    date: referenceDate.toISOString(),
    type: isExpense ? 'expense' : 'income',
    accountId,
    ownerId: uid,
    tags: [isExpense ? 'Deuda' : 'Cobro'],
  };
  if (cleanCounterparty) {
    txData.merchant = cleanCounterparty;
  }

  batch.set(txRef, txData);

  batch.update(doc(db, 'accounts', accountId), {
    balance: increment(signedAmount),
  });

  await batch.commit();
}

export async function uploadReceiptImage(uid: string, file: File): Promise<string> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-60);
  const receiptRef = ref(storage, `receipts/${uid}/${Date.now()}-${safeName}`);
  await uploadBytes(receiptRef, file, { contentType: file.type });
  return getDownloadURL(receiptRef);
}

export interface SaveGroceryReceiptPayload {
  merchant: string;
  date: string; // yyyy-MM-dd
  total: number;
  currency: CurrencyCode;
  accountId: string;
  items: GroceryReceiptItem[];
}

export async function saveGroceryReceipt(
  uid: string,
  payload: SaveGroceryReceiptPayload,
  receiptFile: File,
  accounts: Account[],
  cards: Card[]
): Promise<void> {
  const cleanMerchant = payload.merchant.trim().slice(0, 100);
  if (!cleanMerchant) {
    throw new ServiceValidationError('Ingresa el nombre del comercio o supermercado.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.date)) {
    throw new ServiceValidationError('Ingresa una fecha válida (AAAA-MM-DD).');
  }
  const absTotal = Math.round(Math.abs(payload.total) * 100) / 100;
  if (!Number.isFinite(absTotal) || absTotal <= 0) {
    throw new ServiceValidationError('El total del ticket debe ser mayor a cero.');
  }

  const isAccount = accounts.some((a) => a.id === payload.accountId);
  const isCard = cards.some((c) => c.id === payload.accountId);
  if (!payload.accountId || (!isAccount && !isCard)) {
    throw new ServiceValidationError('Selecciona una cuenta o tarjeta válida para registrar el gasto.');
  }

  const sanitizedItems: GroceryReceiptItem[] = payload.items
    .filter((item) => item.name.trim().length > 0)
    .slice(0, 200)
    .map((item) => {
      const name = item.name.trim().slice(0, 120);
      const normalizedName =
        (item.normalizedName.trim() || name).toLowerCase().replace(/\s+/g, ' ').slice(0, 100);
      const quantity = Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 1;
      const unitPrice = Number.isFinite(item.unitPrice) && item.unitPrice >= 0 ? item.unitPrice : 0;
      const lineTotal =
        Number.isFinite(item.lineTotal) && item.lineTotal >= 0
          ? item.lineTotal
          : Math.round(quantity * unitPrice * 100) / 100;
      return { name, normalizedName, quantity, unitPrice, lineTotal };
    });

  const receiptUrl = await uploadReceiptImage(uid, receiptFile);
  const currency = normalizeCurrency(payload.currency);

  const batch = writeBatch(db);
  const txRef = doc(collection(db, 'transactions'));
  const receiptRef = doc(collection(db, 'grocery_receipts'));

  batch.set(txRef, {
    amount: -absTotal,
    description: `Supermercado: ${cleanMerchant}`.slice(0, 200),
    category: 'Supermercado',
    merchant: cleanMerchant,
    currency,
    date: `${payload.date}T12:00:00.000Z`,
    type: 'expense',
    accountId: payload.accountId,
    ownerId: uid,
    tags: ['Supermercado', 'Ticket'],
    receiptUrl,
  });

  batch.set(receiptRef, {
    merchant: cleanMerchant,
    date: payload.date,
    total: absTotal,
    currency,
    items: sanitizedItems,
    receiptUrl,
    transactionId: txRef.id,
    ownerId: uid,
  });

  if (isAccount) {
    batch.update(doc(db, 'accounts', payload.accountId), {
      balance: increment(-absTotal),
    });
  } else {
    batch.update(doc(db, 'cards', payload.accountId), {
      currentBalance: increment(absTotal),
    });
  }

  await batch.commit();
}

export interface TransactionPayload {
  amount: number; // already signed (+ income, - expense)
  description: string;
  category: string;
  merchant?: string;
  currency?: CurrencyCode;
  type: 'income' | 'expense';
  accountId: string;
  tags: string[];
  receiptUrl?: string;
  warranty?: WarrantyInfo;
}

export async function saveTransaction(
  uid: string,
  payload: TransactionPayload,
  editingItem: Transaction | null,
  accounts: Account[],
  cards: Card[]
): Promise<void> {
  const batch = writeBatch(db);
  const accountIds = new Set(accounts.map((a) => a.id));
  const cardIds = new Set(cards.map((c) => c.id));
  const cleanMerchant = payload.merchant?.trim().slice(0, 100) || '';
  const currency = normalizeCurrency(payload.currency);

  if (editingItem) {
    const oldAmount = Number(editingItem.amount);
    const oldAccountId = editingItem.accountId;

    const updateData: Record<string, unknown> = {
      amount: payload.amount,
      description: payload.description.slice(0, 200),
      category: payload.category.slice(0, 100),
      currency,
      type: payload.type,
      accountId: payload.accountId,
      tags: payload.tags.slice(0, 10),
    };

    if (cleanMerchant) {
      updateData.merchant = cleanMerchant;
    } else if (editingItem.merchant) {
      updateData.merchant = deleteField();
    }

    if (payload.receiptUrl) {
      updateData.receiptUrl = payload.receiptUrl;
    }
    if (payload.warranty) {
      updateData.warranty = payload.warranty;
    } else if (editingItem.warranty) {
      updateData.warranty = deleteField();
    }

    batch.update(doc(db, 'transactions', editingItem.id), updateData);

    if (oldAccountId === payload.accountId) {
      const delta = payload.amount - oldAmount;
      if (delta !== 0) {
        if (accountIds.has(payload.accountId)) {
          batch.update(doc(db, 'accounts', payload.accountId), { balance: increment(delta) });
        } else if (cardIds.has(payload.accountId)) {
          batch.update(doc(db, 'cards', payload.accountId), { currentBalance: increment(-delta) });
        }
      }
    } else {
      if (oldAccountId) {
        if (accountIds.has(oldAccountId)) {
          batch.update(doc(db, 'accounts', oldAccountId), { balance: increment(-oldAmount) });
        } else if (cardIds.has(oldAccountId)) {
          batch.update(doc(db, 'cards', oldAccountId), { currentBalance: increment(oldAmount) });
        }
      }
      if (accountIds.has(payload.accountId)) {
        batch.update(doc(db, 'accounts', payload.accountId), { balance: increment(payload.amount) });
      } else if (cardIds.has(payload.accountId)) {
        batch.update(doc(db, 'cards', payload.accountId), { currentBalance: increment(-payload.amount) });
      }
    }
  } else {
    const txRef = doc(collection(db, 'transactions'));
    const createData: Record<string, unknown> = {
      amount: payload.amount,
      description: payload.description.slice(0, 200),
      category: payload.category.slice(0, 100),
      currency,
      date: new Date().toISOString(),
      type: payload.type,
      accountId: payload.accountId,
      ownerId: uid,
      tags: payload.tags.slice(0, 10),
    };

    if (cleanMerchant) {
      createData.merchant = cleanMerchant;
    }
    if (payload.receiptUrl) {
      createData.receiptUrl = payload.receiptUrl;
    }
    if (payload.warranty) {
      createData.warranty = payload.warranty;
    }

    batch.set(txRef, createData);

    if (accountIds.has(payload.accountId)) {
      batch.update(doc(db, 'accounts', payload.accountId), { balance: increment(payload.amount) });
    } else if (cardIds.has(payload.accountId)) {
      batch.update(doc(db, 'cards', payload.accountId), { currentBalance: increment(-payload.amount) });
    }
  }

  await batch.commit();
}

export async function accountHasTransactions(
  uid: string,
  accountId: string,
  allTransactions: Transaction[]
): Promise<{ hasAny: boolean; knownCount: number }> {
  const localMatches = allTransactions.filter((t) => t.accountId === accountId);
  if (localMatches.length > 0) {
    return { hasAny: true, knownCount: localMatches.length };
  }

  // Also check Firestore in case there are older transactions beyond the latest 100
  const snap = await getDocs(
    query(
      collection(db, 'transactions'),
      where('ownerId', '==', uid),
      where('accountId', '==', accountId),
      limit(1)
    )
  );
  return { hasAny: !snap.empty, knownCount: snap.empty ? 0 : 1 };
}

export async function deleteRecord(
  collectionName: DeletableCollection,
  id: string,
  allTransactions: Transaction[],
  accounts: Account[],
  cards: Card[]
): Promise<void> {
  if (collectionName === 'transactions') {
    let tx: Transaction | undefined = allTransactions.find((t) => t.id === id);

    if (!tx) {
      const txSnap = await getDoc(doc(db, 'transactions', id));
      if (!txSnap.exists()) {
        throw new ServiceValidationError('No se encontró la transacción para revertir el saldo.');
      }
      tx = { id: txSnap.id, ...txSnap.data() } as Transaction;
    }

    if (typeof tx.amount !== 'number' || !Number.isFinite(tx.amount) || !tx.accountId) {
      throw new ServiceValidationError(
        'La transacción no tiene datos válidos de cuenta o monto para revertir el saldo.'
      );
    }

    const batch = writeBatch(db);
    let reverted = false;

    if (accounts.some((a) => a.id === tx.accountId)) {
      batch.update(doc(db, 'accounts', tx.accountId), {
        balance: increment(-tx.amount),
      });
      reverted = true;
    } else if (cards.some((c) => c.id === tx.accountId)) {
      batch.update(doc(db, 'cards', tx.accountId), {
        currentBalance: increment(tx.amount),
      });
      reverted = true;
    } else {
      const [accSnap, cardSnap] = await Promise.all([
        getDoc(doc(db, 'accounts', tx.accountId)),
        getDoc(doc(db, 'cards', tx.accountId)),
      ]);
      if (accSnap.exists()) {
        batch.update(doc(db, 'accounts', tx.accountId), {
          balance: increment(-tx.amount),
        });
        reverted = true;
      } else if (cardSnap.exists()) {
        batch.update(doc(db, 'cards', tx.accountId), {
          currentBalance: increment(tx.amount),
        });
        reverted = true;
      }
    }

    if (!reverted) {
      throw new ServiceValidationError(
        'No se puede eliminar la transacción porque la cuenta o tarjeta asociada no existe para revertir el saldo.'
      );
    }

    batch.delete(doc(db, 'transactions', id));
    await batch.commit();
    return;
  }

  await deleteDoc(doc(db, collectionName, id));
}

export interface ConfirmPendingOptions {
  targetType: 'account' | 'card';
  targetId: string;
  amount: number; // signed: >0 income, <0 expense
  category: string;
  merchant?: string;
}

export async function confirmPendingTransaction(
  uid: string,
  pending: PendingTransaction,
  options: ConfirmPendingOptions
): Promise<void> {
  const batch = writeBatch(db);
  const txRef = doc(collection(db, 'transactions'));
  const cleanMerchant = (options.merchant ?? pending.merchant ?? '').trim().slice(0, 100);

  const txData: Record<string, unknown> = {
    amount: options.amount,
    description: (pending.rawText || 'Movimiento detectado').slice(0, 200),
    category: (options.category || 'Varios').slice(0, 100),
    accountId: options.targetId,
    date: pending.date,
    type: options.amount > 0 ? 'income' : 'expense',
    ownerId: uid,
    tags: [],
    confirmedAt: new Date().toISOString(),
  };

  if (cleanMerchant) {
    txData.merchant = cleanMerchant;
  }

  batch.set(txRef, txData);

  if (options.targetType === 'account') {
    batch.update(doc(db, 'accounts', options.targetId), {
      balance: increment(options.amount),
    });
  } else {
    batch.update(doc(db, 'cards', options.targetId), {
      currentBalance: increment(-options.amount),
    });
  }

  batch.update(doc(db, 'pending_transactions', pending.id), {
    status: 'confirmed',
  });

  await batch.commit();
}

export async function rejectPendingTransaction(id: string): Promise<void> {
  await updateDoc(doc(db, 'pending_transactions', id), {
    status: 'rejected',
  });
}

export interface ManualPendingPayload {
  amount: number;
  rawText: string;
  detectedAccount: string;
  detectedCategory: string;
  merchant?: string;
  detectedAccountId?: string;
  detectedCardId?: string;
}

export async function createManualPendingTransaction(
  uid: string,
  payload: ManualPendingPayload
): Promise<void> {
  const cleanMerchant = payload.merchant?.trim().slice(0, 100) || '';
  const pendingPayload: Record<string, unknown> = {
    amount: payload.amount,
    rawText: payload.rawText.trim().slice(0, 1000),
    detectedAccount: payload.detectedAccount,
    detectedCategory: payload.detectedCategory,
    date: new Date().toISOString(),
    ownerId: uid,
    status: 'pending',
    source: 'Manual',
  };

  if (cleanMerchant) {
    pendingPayload.merchant = cleanMerchant;
  }
  if (payload.detectedAccountId) {
    pendingPayload.detectedAccountId = payload.detectedAccountId;
  }
  if (payload.detectedCardId) {
    pendingPayload.detectedCardId = payload.detectedCardId;
  }

  await addDoc(collection(db, 'pending_transactions'), pendingPayload);
}
