import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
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
import { db, storage } from './firebase';
import type {
  Account,
  Benefit,
  Card,
  DeletableCollection,
  Envelope,
  PendingTransaction,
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

  console.error(`Firestore Error (${operationType}${path ? ` - ${path}` : ''}):`, code || message);
  onErrorMessage?.(`Error en la operación (${operationType}): no se pudo completar la solicitud.`);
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

  const initialCards: Array<Omit<Card, 'id'>> = [
    { name: 'Itaú Visa', dueDate: '2026-04-15', limit: 10000000, currentBalance: 3500000, ownerId: uid },
    { name: 'Continental MC', dueDate: '2026-04-20', limit: 15000000, currentBalance: 1200000, ownerId: uid },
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
  limit: number;
  currentBalance: number;
}

export async function saveCard(
  uid: string,
  payload: CardPayload,
  existingId?: string
): Promise<void> {
  const data: Omit<Card, 'id'> = {
    name: payload.name.slice(0, 100),
    dueDate: payload.dueDate,
    limit: payload.limit,
    currentBalance: payload.currentBalance,
    ownerId: uid,
  };

  if (existingId) {
    await updateDoc(doc(db, 'cards', existingId), data);
  } else {
    await addDoc(collection(db, 'cards'), data);
  }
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

export async function uploadReceiptImage(uid: string, file: File): Promise<string> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-60);
  const receiptRef = ref(storage, `receipts/${uid}/${Date.now()}-${safeName}`);
  await uploadBytes(receiptRef, file, { contentType: file.type });
  return getDownloadURL(receiptRef);
}

export interface TransactionPayload {
  amount: number; // already signed (+ income, - expense)
  description: string;
  category: string;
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

  if (editingItem) {
    const oldAmount = Number(editingItem.amount);
    const oldAccountId = editingItem.accountId;

    const updateData: Record<string, unknown> = {
      amount: payload.amount,
      description: payload.description.slice(0, 200),
      category: payload.category.slice(0, 100),
      type: payload.type,
      accountId: payload.accountId,
      tags: payload.tags.slice(0, 10),
    };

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
      date: new Date().toISOString(),
      type: payload.type,
      accountId: payload.accountId,
      ownerId: uid,
      tags: payload.tags.slice(0, 10),
    };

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
    const tx = allTransactions.find((t) => t.id === id);
    const batch = writeBatch(db);
    if (tx) {
      if (accounts.some((a) => a.id === tx.accountId)) {
        batch.update(doc(db, 'accounts', tx.accountId), {
          balance: increment(-tx.amount),
        });
      } else if (cards.some((c) => c.id === tx.accountId)) {
        batch.update(doc(db, 'cards', tx.accountId), {
          currentBalance: increment(tx.amount),
        });
      }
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
}

export async function confirmPendingTransaction(
  uid: string,
  pending: PendingTransaction,
  options: ConfirmPendingOptions
): Promise<void> {
  const batch = writeBatch(db);
  const txRef = doc(collection(db, 'transactions'));

  batch.set(txRef, {
    amount: options.amount,
    description: (pending.rawText || 'Movimiento detectado').slice(0, 200),
    category: (options.category || 'Varios').slice(0, 100),
    accountId: options.targetId,
    date: pending.date,
    type: options.amount > 0 ? 'income' : 'expense',
    ownerId: uid,
    tags: [],
    confirmedAt: new Date().toISOString(),
  });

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
  detectedAccountId?: string;
  detectedCardId?: string;
}

export async function createManualPendingTransaction(
  uid: string,
  payload: ManualPendingPayload
): Promise<void> {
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

  if (payload.detectedAccountId) {
    pendingPayload.detectedAccountId = payload.detectedAccountId;
  }
  if (payload.detectedCardId) {
    pendingPayload.detectedCardId = payload.detectedCardId;
  }

  await addDoc(collection(db, 'pending_transactions'), pendingPayload);
}
