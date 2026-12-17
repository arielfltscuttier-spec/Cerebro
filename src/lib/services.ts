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
  orderBy,
  query,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { addMonths, format, setDate } from 'date-fns';
import { db } from './firebase';
import { convertAmount, DEFAULT_FX_RATES, normalizeCurrency } from './format';
import {
  base64ToBlob,
  compressPhotoToBase64,
  extractPhotoId,
  toPhotoRef,
} from './photos';
import { isSafeShortcutUrl, SUPPORTED_BARCODE_FORMATS } from './wallet';
import type {
  Account,
  Asset,
  AssetType,
  BarcodeFormat,
  Benefit,
  Budget,
  Card,
  CurrencyCode,
  Debt,
  DebtDirection,
  DeletableCollection,
  DocumentType,
  Envelope,
  FxRates,
  GroceryReceipt,
  GroceryReceiptItem,
  NetWorthSnapshot,
  PendingTransaction,
  PhotoDocument,
  PhotoKind,
  RecurringPayment,
  SavingsGoal,
  Transaction,
  UserProfile,
  WalletDocument,
  WalletShortcutsConfig,
  WarrantyInfo,
} from '../types';

const NET_WORTH_SNAPSHOT_STORAGE_PREFIX = 'cerebro_nw_snapshot_meta_';

function resolveTargetCurrency(
  targetId: string,
  accounts: Account[],
  cards: Card[]
): CurrencyCode | null {
  const acc = accounts.find((a) => a.id === targetId);
  if (acc) return normalizeCurrency(acc.currency);
  const card = cards.find((c) => c.id === targetId);
  if (card) return normalizeCurrency(card.currency);
  return null;
}

function computeSignedAccountAmount(
  signedTxAmount: number,
  txCurrency: CurrencyCode | undefined,
  targetCurrency: CurrencyCode | null,
  fxRates: Pick<FxRates, 'USD' | 'BRL'> = DEFAULT_FX_RATES
): { accountAmount: number; isConverted: boolean } {
  const fromCur = normalizeCurrency(txCurrency);
  const toCur = targetCurrency ?? fromCur;
  if (fromCur === toCur) {
    return { accountAmount: signedTxAmount, isConverted: false };
  }
  return {
    accountAmount: convertAmount(signedTxAmount, fromCur, toCur, fxRates),
    isConverted: true,
  };
}

function getStoredAccountAmount(tx: Pick<Transaction, 'amount' | 'accountAmount'>): number {
  if (typeof tx.accountAmount === 'number' && Number.isFinite(tx.accountAmount)) {
    return tx.accountAmount;
  }
  return Number(tx.amount);
}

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

export async function saveWalletShortcuts(
  uid: string,
  shortcuts: WalletShortcutsConfig
): Promise<void> {
  const cleanGoogleWallet = shortcuts.googleWalletUrl?.trim() || '';
  const cleanPortalParaguay = shortcuts.portalParaguayUrl?.trim() || '';

  if (cleanGoogleWallet && !isSafeShortcutUrl(cleanGoogleWallet)) {
    throw new ServiceValidationError(
      'La URL de Google Wallet debe empezar con https://, http:// o intent://.'
    );
  }
  if (cleanPortalParaguay && !isSafeShortcutUrl(cleanPortalParaguay)) {
    throw new ServiceValidationError(
      'La URL de Portal Paraguay debe empezar con https://, http:// o intent://.'
    );
  }

  const cleanCustomLinks: Array<{ id: string; name: string; url: string }> = [];
  for (const item of shortcuts.customLinks || []) {
    const name = item.name.trim().slice(0, 80);
    const url = item.url.trim();
    if (!name && !url) continue;
    if (!name || !isSafeShortcutUrl(url)) {
      throw new ServiceValidationError(
        `El acceso "${name || 'sin nombre'}" necesita un nombre y una URL válida (https://, http:// o intent://).`
      );
    }
    cleanCustomLinks.push({
      id: item.id || crypto.randomUUID(),
      name,
      url,
    });
  }

  const payload: WalletShortcutsConfig = {
    googleWalletUrl: cleanGoogleWallet,
    portalParaguayUrl: cleanPortalParaguay,
    customLinks: cleanCustomLinks.slice(0, 20),
  };

  await setDoc(doc(db, 'users', uid), { walletShortcuts: payload }, { merge: true });
}

export interface WalletDocumentPayload {
  type: DocumentType;
  title: string;
  holderName: string;
  documentNumber?: string;
  expiryDate?: string;
  barcodeValue?: string;
  barcodeFormat?: BarcodeFormat;
  isFavorite: boolean;
  notes?: string;
  frontFile?: File | null;
  backFile?: File | null;
  removeBackPhoto?: boolean;
}

export async function savePhoto(
  uid: string,
  file: File | Blob,
  kind: PhotoKind
): Promise<string> {
  let data: string;
  try {
    data = await compressPhotoToBase64(file);
  } catch (err) {
    throw new ServiceValidationError(
      err instanceof Error && err.message ? err.message : 'La foto es demasiado grande'
    );
  }
  const photoRef = doc(collection(db, 'photos'));
  await setDoc(photoRef, {
    ownerId: uid,
    kind,
    mimeType: 'image/jpeg',
    data,
    createdAt: new Date().toISOString(),
  });
  return photoRef.id;
}

export async function getPhotoObjectUrl(photoIdOrRef: string): Promise<string> {
  const cleanId = extractPhotoId(photoIdOrRef) ?? photoIdOrRef.trim();
  if (!cleanId || !/^[A-Za-z0-9]{1,128}$/.test(cleanId)) {
    throw new Error('Identificador de foto inválido.');
  }
  const snap = await getDoc(doc(db, 'photos', cleanId));
  if (!snap.exists()) {
    throw new Error('La foto solicitada no existe.');
  }
  const photo = snap.data() as Partial<PhotoDocument>;
  if (typeof photo.data !== 'string' || !photo.data) {
    throw new Error('La foto no contiene datos de imagen válidos.');
  }
  const blob = base64ToBlob(photo.data, photo.mimeType || 'image/jpeg');
  return URL.createObjectURL(blob);
}

export async function deletePhoto(photoIdOrRef: string): Promise<void> {
  const cleanId = extractPhotoId(photoIdOrRef) ?? photoIdOrRef.trim();
  if (!cleanId || !/^[A-Za-z0-9]{1,128}$/.test(cleanId)) return;
  const photoRef = doc(db, 'photos', cleanId);
  const snap = await getDoc(photoRef);
  if (!snap.exists()) return;
  await deleteDoc(photoRef);
}

async function deletePhotoRefIfPresent(photoRef?: string | null): Promise<void> {
  const photoId = extractPhotoId(photoRef);
  if (!photoId) return;
  try {
    await deletePhoto(photoId);
  } catch (err) {
    console.warn('Could not delete photo document:', photoId, err);
  }
}

export async function saveWalletDocument(
  uid: string,
  payload: WalletDocumentPayload,
  existingItem?: WalletDocument | null
): Promise<string> {
  const title = payload.title.trim().slice(0, 100);
  const holderName = payload.holderName.trim().slice(0, 100);
  if (!title) {
    throw new ServiceValidationError('Ingresa un título para el documento.');
  }
  if (!holderName) {
    throw new ServiceValidationError('Ingresa el nombre del titular.');
  }
  if (!existingItem && !payload.frontFile) {
    throw new ServiceValidationError('Debes cargar la foto de frente del documento.');
  }

  const docRef = existingItem
    ? doc(db, 'documents', existingItem.id)
    : doc(collection(db, 'documents'));
  const docId = docRef.id;

  const newlyCreatedPhotoIds: string[] = [];
  const oldPhotoRefsToDelete: string[] = [];

  try {
    let frontPath = existingItem?.frontPath || '';
    if (payload.frontFile) {
      const frontPhotoId = await savePhoto(uid, payload.frontFile, 'document_front');
      newlyCreatedPhotoIds.push(frontPhotoId);
      frontPath = toPhotoRef(frontPhotoId);
      if (existingItem?.frontPath) {
        oldPhotoRefsToDelete.push(existingItem.frontPath);
      }
    }

    let backPath = existingItem?.backPath || '';
    if (payload.backFile) {
      const backPhotoId = await savePhoto(uid, payload.backFile, 'document_back');
      newlyCreatedPhotoIds.push(backPhotoId);
      backPath = toPhotoRef(backPhotoId);
      if (existingItem?.backPath) {
        oldPhotoRefsToDelete.push(existingItem.backPath);
      }
    } else if (payload.removeBackPhoto && existingItem?.backPath) {
      oldPhotoRefsToDelete.push(existingItem.backPath);
      backPath = '';
    }

    const data: Record<string, unknown> = {
      type: payload.type,
      title,
      holderName,
      frontPath,
      isFavorite: Boolean(payload.isFavorite),
      ownerId: uid,
    };

    const cleanDocNumber = payload.documentNumber?.trim().slice(0, 100) || '';
    if (cleanDocNumber) {
      data.documentNumber = cleanDocNumber;
    } else if (existingItem?.documentNumber) {
      data.documentNumber = deleteField();
    }

    const cleanExpiry = payload.expiryDate?.trim() || '';
    if (cleanExpiry) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanExpiry)) {
        throw new ServiceValidationError(
          'La fecha de vencimiento debe tener el formato AAAA-MM-DD.'
        );
      }
      data.expiryDate = cleanExpiry;
    } else if (existingItem?.expiryDate) {
      data.expiryDate = deleteField();
    }

    if (backPath) {
      data.backPath = backPath;
    } else if (existingItem?.backPath) {
      data.backPath = deleteField();
    }

    const cleanBarcodeValue = payload.barcodeValue?.trim().slice(0, 200) || '';
    if (cleanBarcodeValue) {
      data.barcodeValue = cleanBarcodeValue;
      const fmt =
        payload.barcodeFormat && SUPPORTED_BARCODE_FORMATS.includes(payload.barcodeFormat)
          ? payload.barcodeFormat
          : 'code_128';
      data.barcodeFormat = fmt;
    } else {
      if (existingItem?.barcodeValue) data.barcodeValue = deleteField();
      if (existingItem?.barcodeFormat) data.barcodeFormat = deleteField();
    }

    const cleanNotes = payload.notes?.trim().slice(0, 500) || '';
    if (cleanNotes) {
      data.notes = cleanNotes;
    } else if (existingItem?.notes) {
      data.notes = deleteField();
    }

    if (existingItem) {
      await updateDoc(docRef, data);
    } else {
      await setDoc(docRef, data);
    }

    if (oldPhotoRefsToDelete.length > 0) {
      await Promise.all(oldPhotoRefsToDelete.map((refPath) => deletePhotoRefIfPresent(refPath)));
    }

    return docId;
  } catch (err) {
    if (newlyCreatedPhotoIds.length > 0) {
      await Promise.all(
        newlyCreatedPhotoIds.map((photoId) => deletePhoto(photoId).catch(() => {}))
      );
    }
    throw err;
  }
}

export async function deleteWalletDocument(documentItem: WalletDocument): Promise<void> {
  await Promise.all([
    deletePhotoRefIfPresent(documentItem.frontPath),
    deletePhotoRefIfPresent(documentItem.backPath),
  ]);
  await deleteDoc(doc(db, 'documents', documentItem.id));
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
  bank?: string;
  accountKind?: Account['accountKind'];
  last4?: string;
}

function sanitizeOptionalBank(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/\b\d{8,}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

function sanitizeOptionalLast4(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (/^[0-9]{4}$/.test(trimmed)) return trimmed;
  return undefined;
}

export async function saveAccount(
  uid: string,
  payload: AccountPayload,
  existingId?: string
): Promise<void> {
  const data: Record<string, unknown> = {
    name: payload.name.replace(/\b\d{8,}\b/g, '').trim().slice(0, 100),
    balance: payload.balance,
    type: payload.type,
    currency: normalizeCurrency(payload.currency),
    ownerId: uid,
  };

  const cleanBank = sanitizeOptionalBank(payload.bank);
  if (cleanBank) {
    data.bank = cleanBank;
  } else if (existingId) {
    data.bank = deleteField();
  }

  if (payload.accountKind === 'savings' || payload.accountKind === 'checking') {
    data.accountKind = payload.accountKind;
  } else if (existingId) {
    data.accountKind = deleteField();
  }

  const cleanLast4 = sanitizeOptionalLast4(payload.last4);
  if (cleanLast4) {
    data.last4 = cleanLast4;
  } else if (existingId) {
    data.last4 = deleteField();
  }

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
  bank?: string;
  brand?: Card['brand'];
  last4?: string;
  expiryMonth?: number;
  expiryYear?: number;
}

export async function saveCard(
  uid: string,
  payload: CardPayload,
  existingItem?: Card | null
): Promise<void> {
  const data: Record<string, unknown> = {
    name: payload.name.replace(/\b\d{8,}\b/g, '').trim().slice(0, 100),
    dueDate: payload.dueDate,
    limit: payload.limit,
    currentBalance: payload.currentBalance,
    currency: normalizeCurrency(payload.currency),
    ownerId: uid,
  };

  if (typeof payload.closingDay === 'number') {
    data.closingDay = Math.round(payload.closingDay);
  } else if (existingItem?.closingDay !== undefined) {
    data.closingDay = deleteField();
  }

  if (typeof payload.dueDay === 'number') {
    data.dueDay = Math.round(payload.dueDay);
  } else if (existingItem?.dueDay !== undefined) {
    data.dueDay = deleteField();
  }

  const cleanBank = sanitizeOptionalBank(payload.bank);
  if (cleanBank) {
    data.bank = cleanBank;
  } else if (existingItem?.bank !== undefined) {
    data.bank = deleteField();
  }

  if (
    payload.brand === 'visa' ||
    payload.brand === 'mastercard' ||
    payload.brand === 'amex' ||
    payload.brand === 'other'
  ) {
    data.brand = payload.brand;
  } else if (existingItem?.brand !== undefined) {
    data.brand = deleteField();
  }

  const cleanLast4 = sanitizeOptionalLast4(payload.last4);
  if (cleanLast4) {
    data.last4 = cleanLast4;
  } else if (existingItem?.last4 !== undefined) {
    data.last4 = deleteField();
  }

  if (
    typeof payload.expiryMonth === 'number' &&
    Number.isInteger(payload.expiryMonth) &&
    payload.expiryMonth >= 1 &&
    payload.expiryMonth <= 12
  ) {
    data.expiryMonth = payload.expiryMonth;
  } else if (existingItem?.expiryMonth !== undefined) {
    data.expiryMonth = deleteField();
  }

  if (
    typeof payload.expiryYear === 'number' &&
    Number.isInteger(payload.expiryYear) &&
    payload.expiryYear >= 2020 &&
    payload.expiryYear <= 2100
  ) {
    data.expiryYear = payload.expiryYear;
  } else if (existingItem?.expiryYear !== undefined) {
    data.expiryYear = deleteField();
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
  fxRates: Pick<FxRates, 'USD' | 'BRL'> = DEFAULT_FX_RATES,
  referenceDate: Date = new Date()
): Promise<void> {
  const targetAccount = accounts.find((a) => a.id === accountId);
  if (!accountId || !targetAccount) {
    throw new ServiceValidationError('Selecciona una cuenta válida para registrar el pago.');
  }

  const paidAmount = Math.abs(payment.amount);
  const txCurrency = normalizeCurrency(payment.currency);
  const signedTxAmount = -paidAmount;
  const { accountAmount, isConverted } = computeSignedAccountAmount(
    signedTxAmount,
    txCurrency,
    normalizeCurrency(targetAccount.currency),
    fxRates
  );

  const currentMonth = format(referenceDate, 'yyyy-MM');
  const batch = writeBatch(db);
  const txRef = doc(collection(db, 'transactions'));

  const txData: Record<string, unknown> = {
    amount: signedTxAmount,
    description: payment.name.slice(0, 200),
    category: payment.category.slice(0, 100),
    currency: txCurrency,
    date: referenceDate.toISOString(),
    type: 'expense',
    accountId,
    ownerId: uid,
    tags: ['Recurrente'],
  };
  if (isConverted) {
    txData.accountAmount = accountAmount;
  }

  batch.set(txRef, txData);

  batch.update(doc(db, 'accounts', accountId), {
    balance: increment(accountAmount),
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
  netWorth: number,
  existingSnapshotNetWorth?: number,
  referenceDate: Date = new Date()
): Promise<boolean> {
  const roundedNetWorth = Math.round(netWorth);
  const todayKey = format(referenceDate, 'yyyy-MM-dd');
  const storageKey = `${NET_WORTH_SNAPSHOT_STORAGE_PREFIX}${uid}`;

  let storedMeta: { date?: string; month?: string; netWorth?: number } | null = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        storedMeta = JSON.parse(raw) as { date?: string; month?: string; netWorth?: number };
      }
    }
  } catch {
    storedMeta = null;
  }

  // Update at most once per calendar day within the same month
  if (storedMeta?.month === month && storedMeta?.date === todayKey) {
    return false;
  }

  // Skip write if snapshot for this month already has the same rounded net worth
  const knownNetWorth =
    typeof existingSnapshotNetWorth === 'number' && Number.isFinite(existingSnapshotNetWorth)
      ? Math.round(existingSnapshotNetWorth)
      : storedMeta?.month === month && typeof storedMeta.netWorth === 'number'
        ? Math.round(storedMeta.netWorth)
        : undefined;

  if (knownNetWorth !== undefined && knownNetWorth === roundedNetWorth) {
    return false;
  }

  const snapId = `${uid}_${month}`;
  const snapRef = doc(db, 'net_worth_snapshots', snapId);
  const data: Omit<NetWorthSnapshot, 'id'> = {
    month,
    netWorth: roundedNetWorth,
    ownerId: uid,
  };

  await setDoc(snapRef, data);

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        storageKey,
        JSON.stringify({ date: todayKey, month, netWorth: roundedNetWorth })
      );
    }
  } catch {
    // Ignore storage failures
  }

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
  fxRates: Pick<FxRates, 'USD' | 'BRL'> = DEFAULT_FX_RATES,
  referenceDate: Date = new Date()
): Promise<void> {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ServiceValidationError('Ingresa un monto de aporte mayor a cero.');
  }

  const batch = writeBatch(db);
  const goalUpdate: Record<string, unknown> = {
    currentAmount: increment(amount),
  };

  if (goal.accountId) {
    const targetAccount = accounts.find((a) => a.id === goal.accountId);
    if (!targetAccount) {
      throw new ServiceValidationError(
        'La cuenta vinculada a esta meta ya no existe. Edita la meta y elige una cuenta válida.'
      );
    }

    goalUpdate.fundedFromAccounts = increment(amount);

    const goalCurrency = normalizeCurrency(goal.currency);
    const signedTxAmount = -amount;
    const { accountAmount, isConverted } = computeSignedAccountAmount(
      signedTxAmount,
      goalCurrency,
      normalizeCurrency(targetAccount.currency),
      fxRates
    );

    const txRef = doc(collection(db, 'transactions'));
    const txData: Record<string, unknown> = {
      amount: signedTxAmount,
      description: `Aporte a meta: ${goal.name}`.slice(0, 200),
      category: 'Ahorro',
      currency: goalCurrency,
      date: referenceDate.toISOString(),
      type: 'expense',
      accountId: goal.accountId,
      ownerId: uid,
      tags: ['Ahorro'],
    };
    if (isConverted) {
      txData.accountAmount = accountAmount;
    }

    batch.set(txRef, txData);

    batch.update(doc(db, 'accounts', goal.accountId), {
      balance: increment(accountAmount),
    });
  }

  batch.update(doc(db, 'savings_goals', goal.id), goalUpdate);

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
  fxRates: Pick<FxRates, 'USD' | 'BRL'> = DEFAULT_FX_RATES,
  referenceDate: Date = new Date()
): Promise<void> {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ServiceValidationError('Ingresa un monto válido mayor a cero.');
  }
  const targetAccount = accounts.find((a) => a.id === accountId);
  if (!accountId || !targetAccount) {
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
  const debtCurrency = normalizeCurrency(debt.currency);
  const signedAmount = isExpense ? -paidAmount : paidAmount;
  const { accountAmount, isConverted } = computeSignedAccountAmount(
    signedAmount,
    debtCurrency,
    normalizeCurrency(targetAccount.currency),
    fxRates
  );
  const cleanCounterparty = debt.counterparty.trim().slice(0, 100);

  const batch = writeBatch(db);
  batch.update(doc(db, 'debts', debt.id), debtUpdate);

  const txRef = doc(collection(db, 'transactions'));
  const txData: Record<string, unknown> = {
    amount: signedAmount,
    description: `${isExpense ? 'Pago deuda' : 'Cobro préstamo'}: ${debt.name}`.slice(0, 200),
    category: isExpense ? 'Deudas' : 'Otros ingresos',
    currency: debtCurrency,
    date: referenceDate.toISOString(),
    type: isExpense ? 'expense' : 'income',
    accountId,
    ownerId: uid,
    tags: [isExpense ? 'Deuda' : 'Cobro'],
  };
  if (isConverted) {
    txData.accountAmount = accountAmount;
  }
  if (cleanCounterparty) {
    txData.merchant = cleanCounterparty;
  }

  batch.set(txRef, txData);

  batch.update(doc(db, 'accounts', accountId), {
    balance: increment(accountAmount),
  });

  await batch.commit();
}

export async function uploadReceiptImage(uid: string, file: File): Promise<string> {
  const photoId = await savePhoto(uid, file, 'receipt');
  return toPhotoRef(photoId);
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
  cards: Card[],
  fxRates: Pick<FxRates, 'USD' | 'BRL'> = DEFAULT_FX_RATES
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
  const targetCurrency = resolveTargetCurrency(payload.accountId, accounts, cards);
  const signedTxAmount = -absTotal;
  const { accountAmount, isConverted } = computeSignedAccountAmount(
    signedTxAmount,
    currency,
    targetCurrency,
    fxRates
  );

  const batch = writeBatch(db);
  const txRef = doc(collection(db, 'transactions'));
  const receiptRef = doc(collection(db, 'grocery_receipts'));

  const txData: Record<string, unknown> = {
    amount: signedTxAmount,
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
  };
  if (isConverted) {
    txData.accountAmount = accountAmount;
  }

  batch.set(txRef, txData);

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
      balance: increment(accountAmount),
    });
  } else {
    batch.update(doc(db, 'cards', payload.accountId), {
      currentBalance: increment(-accountAmount),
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
  cards: Card[],
  fxRates: Pick<FxRates, 'USD' | 'BRL'> = DEFAULT_FX_RATES
): Promise<void> {
  const batch = writeBatch(db);
  const accountIds = new Set(accounts.map((a) => a.id));
  const cardIds = new Set(cards.map((c) => c.id));
  const cleanMerchant = payload.merchant?.trim().slice(0, 100) || '';
  const currency = normalizeCurrency(payload.currency);
  const targetCurrency = resolveTargetCurrency(payload.accountId, accounts, cards);
  const { accountAmount: newAccountAmount, isConverted } = computeSignedAccountAmount(
    payload.amount,
    currency,
    targetCurrency,
    fxRates
  );

  if (editingItem) {
    const oldAccountAmount = getStoredAccountAmount(editingItem);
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

    if (isConverted) {
      updateData.accountAmount = newAccountAmount;
    } else if (editingItem.accountAmount !== undefined) {
      updateData.accountAmount = deleteField();
    }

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
      const delta = newAccountAmount - oldAccountAmount;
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
          batch.update(doc(db, 'accounts', oldAccountId), {
            balance: increment(-oldAccountAmount),
          });
        } else if (cardIds.has(oldAccountId)) {
          batch.update(doc(db, 'cards', oldAccountId), {
            currentBalance: increment(oldAccountAmount),
          });
        }
      }
      if (accountIds.has(payload.accountId)) {
        batch.update(doc(db, 'accounts', payload.accountId), {
          balance: increment(newAccountAmount),
        });
      } else if (cardIds.has(payload.accountId)) {
        batch.update(doc(db, 'cards', payload.accountId), {
          currentBalance: increment(-newAccountAmount),
        });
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

    if (isConverted) {
      createData.accountAmount = newAccountAmount;
    }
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
      batch.update(doc(db, 'accounts', payload.accountId), {
        balance: increment(newAccountAmount),
      });
    } else if (cardIds.has(payload.accountId)) {
      batch.update(doc(db, 'cards', payload.accountId), {
        currentBalance: increment(-newAccountAmount),
      });
    }
  }

  await batch.commit();
}

export async function fetchOlderTransactionsPage(
  uid: string,
  beforeDate: string,
  cursor: QueryDocumentSnapshot<DocumentData> | null,
  pageSize = 100
): Promise<{
  transactions: Transaction[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}> {
  const constraints: QueryConstraint[] = [
    where('ownerId', '==', uid),
    where('date', '<', beforeDate),
    orderBy('date', 'desc'),
  ];
  if (cursor) {
    constraints.push(startAfter(cursor));
  }
  constraints.push(limit(pageSize));

  const snap = await getDocs(query(collection(db, 'transactions'), ...constraints));
  const transactions = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Transaction);
  const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : cursor;
  return {
    transactions,
    lastDoc,
    hasMore: snap.docs.length === pageSize,
  };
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

  // Also check Firestore in case there are older transactions beyond the active window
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

    const revertAmount = getStoredAccountAmount(tx);
    const batch = writeBatch(db);

    if (accounts.some((a) => a.id === tx.accountId)) {
      batch.update(doc(db, 'accounts', tx.accountId), {
        balance: increment(-revertAmount),
      });
    } else if (cards.some((c) => c.id === tx.accountId)) {
      batch.update(doc(db, 'cards', tx.accountId), {
        currentBalance: increment(revertAmount),
      });
    } else {
      const [accSnap, cardSnap] = await Promise.all([
        getDoc(doc(db, 'accounts', tx.accountId)),
        getDoc(doc(db, 'cards', tx.accountId)),
      ]);
      if (accSnap.exists()) {
        batch.update(doc(db, 'accounts', tx.accountId), {
          balance: increment(-revertAmount),
        });
      } else if (cardSnap.exists()) {
        batch.update(doc(db, 'cards', tx.accountId), {
          currentBalance: increment(revertAmount),
        });
      }
      // If neither exists, the account/card was already deleted; allow deleting the orphaned transaction.
    }

    batch.delete(doc(db, 'transactions', id));
    await batch.commit();
    if (tx.receiptUrl) {
      await deletePhotoRefIfPresent(tx.receiptUrl);
    }
    return;
  }

  if (collectionName === 'grocery_receipts') {
    const receiptSnap = await getDoc(doc(db, 'grocery_receipts', id));
    if (receiptSnap.exists()) {
      const data = receiptSnap.data() as Partial<GroceryReceipt>;
      if (data.receiptUrl) {
        await deletePhotoRefIfPresent(data.receiptUrl);
      }
    }
    await deleteDoc(doc(db, 'grocery_receipts', id));
    return;
  }

  if (collectionName === 'documents') {
    const docSnap = await getDoc(doc(db, 'documents', id));
    if (docSnap.exists()) {
      const data = docSnap.data() as Partial<WalletDocument>;
      await Promise.all([
        deletePhotoRefIfPresent(data.frontPath),
        deletePhotoRefIfPresent(data.backPath),
      ]);
    }
    await deleteDoc(doc(db, 'documents', id));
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
  currency?: CurrencyCode;
}

export async function confirmPendingTransaction(
  uid: string,
  pending: PendingTransaction,
  options: ConfirmPendingOptions,
  accounts: Account[] = [],
  cards: Card[] = [],
  fxRates: Pick<FxRates, 'USD' | 'BRL'> = DEFAULT_FX_RATES
): Promise<void> {
  const batch = writeBatch(db);
  const txRef = doc(collection(db, 'transactions'));
  const cleanMerchant = (options.merchant ?? pending.merchant ?? '').trim().slice(0, 100);
  const txCurrency = normalizeCurrency(options.currency);
  const targetCurrency = resolveTargetCurrency(options.targetId, accounts, cards);
  const { accountAmount, isConverted } = computeSignedAccountAmount(
    options.amount,
    txCurrency,
    targetCurrency,
    fxRates
  );

  const txData: Record<string, unknown> = {
    amount: options.amount,
    description: (pending.rawText || 'Movimiento detectado').slice(0, 200),
    category: (options.category || 'Varios').slice(0, 100),
    currency: txCurrency,
    accountId: options.targetId,
    date: pending.date,
    type: options.amount > 0 ? 'income' : 'expense',
    ownerId: uid,
    tags: [],
    confirmedAt: new Date().toISOString(),
  };

  if (isConverted) {
    txData.accountAmount = accountAmount;
  }
  if (cleanMerchant) {
    txData.merchant = cleanMerchant;
  }

  batch.set(txRef, txData);

  if (options.targetType === 'account') {
    batch.update(doc(db, 'accounts', options.targetId), {
      balance: increment(accountAmount),
    });
  } else {
    batch.update(doc(db, 'cards', options.targetId), {
      currentBalance: increment(-accountAmount),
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
  needsAmount?: boolean;
  inboundMessageId?: string;
}

export async function createManualPendingTransaction(
  uid: string,
  payload: ManualPendingPayload
): Promise<string> {
  const cleanMerchant = payload.merchant?.trim().slice(0, 100) || '';
  const pendingPayload: Record<string, unknown> = {
    amount: payload.needsAmount ? 0 : payload.amount,
    rawText: payload.rawText.trim().slice(0, 1000),
    detectedAccount: payload.detectedAccount.trim().slice(0, 100) || 'Otro',
    detectedCategory: payload.detectedCategory.trim().slice(0, 100) || 'Varios',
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
  if (payload.needsAmount) {
    pendingPayload.needsAmount = true;
  }
  if (payload.inboundMessageId) {
    pendingPayload.inboundMessageId = payload.inboundMessageId.slice(0, 128);
  }

  const ref = await addDoc(collection(db, 'pending_transactions'), pendingPayload);
  return ref.id;
}

export async function discardInboundMessage(id: string): Promise<void> {
  await updateDoc(doc(db, 'inbound_messages', id), {
    status: 'ignored',
  });
}
