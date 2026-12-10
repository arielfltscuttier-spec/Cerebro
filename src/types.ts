export interface UserProfile {
  uid: string;
  email: string;
  displayName?: string;
  currency: string;
  radarToken?: string;
  gmailConnected?: boolean;
}

export interface Account {
  id: string;
  name: string;
  balance: number;
  type: 'bank' | 'savings' | 'wallet' | 'cash';
  ownerId: string;
}

export interface WarrantyInfo {
  expiryDate: string;
  provider: string;
  notes?: string;
}

export interface Transaction {
  id: string;
  amount: number;
  description: string;
  category: string;
  merchant?: string;
  accountId: string;
  date: string;
  type: 'income' | 'expense';
  ownerId: string;
  tags?: string[];
  receiptUrl?: string;
  warranty?: WarrantyInfo;
  confirmedAt?: string;
}

export interface PendingTransaction {
  id: string;
  amount: number;
  rawText: string;
  detectedCategory: string;
  detectedAccount: string;
  merchant?: string;
  date: string;
  ownerId: string;
  status: 'pending' | 'confirmed' | 'rejected';
  source?: 'webhook' | 'email' | 'Manual';
  detectedAccountId?: string;
  detectedCardId?: string;
}

export interface Card {
  id: string;
  name: string;
  dueDate: string;
  closingDay?: number;
  dueDay?: number;
  limit: number;
  currentBalance: number;
  ownerId: string;
}

export interface RecurringPayment {
  id: string;
  name: string;
  amount: number;
  dueDay: number; // 1-31
  category: string;
  accountId?: string;
  isActive: boolean;
  lastPaidMonth?: string; // yyyy-MM
  ownerId: string;
}

export interface Envelope {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  category: string;
  ownerId: string;
}

export interface Benefit {
  id: string;
  title: string;
  bank: string;
  description: string;
  discount: number;
  days: string[]; // ['Lunes', 'Viernes']
  category: string;
  ownerId: string;
  isActive: boolean;
}

export interface Budget {
  id: string;
  category: string;
  monthlyLimit: number;
  ownerId: string;
}

export interface ActiveWarranty extends WarrantyInfo {
  item: string;
  transactionId: string;
  datePurchased: string;
}

export type ActiveTab =
  | 'dashboard'
  | 'supermarket'
  | 'radar'
  | 'strategy'
  | 'control'
  | 'history'
  | 'envelopes'
  | 'settings';

export type ModalState =
  | { type: 'account'; item: Account | null }
  | { type: 'card'; item: Card | null }
  | { type: 'envelope'; item: Envelope | null }
  | { type: 'transaction'; item: Transaction | null }
  | { type: 'benefit'; item: Benefit | null }
  | { type: 'recurring'; item: RecurringPayment | null }
  | { type: 'budget'; item: Budget | null }
  | null;

export interface ToastMessage {
  id: string;
  message: string;
  variant: 'success' | 'error' | 'info';
}

export interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel?: string;
  variant?: 'danger' | 'primary';
  onConfirm: () => Promise<void> | void;
}

export type DeletableCollection =
  | 'accounts'
  | 'cards'
  | 'envelopes'
  | 'transactions'
  | 'benefits'
  | 'recurring_payments'
  | 'budgets';
