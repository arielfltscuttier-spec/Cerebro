export type CurrencyCode = 'PYG' | 'USD' | 'BRL';

export interface FxRates {
  USD: number;
  BRL: number;
  updatedAt: string;
}

export interface CustomWalletShortcut {
  id: string;
  name: string;
  url: string;
}

export interface WalletShortcutsConfig {
  googleWalletUrl?: string;
  portalParaguayUrl?: string;
  customLinks?: CustomWalletShortcut[];
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName?: string;
  currency: string;
  radarToken?: string;
  gmailConnected?: boolean;
  walletShortcuts?: WalletShortcutsConfig;
}

export type AccountKind = 'savings' | 'checking';

export interface Account {
  id: string;
  name: string;
  balance: number;
  type: 'bank' | 'savings' | 'wallet' | 'cash';
  currency?: CurrencyCode;
  bank?: string;
  accountKind?: AccountKind;
  last4?: string;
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
  accountAmount?: number;
  description: string;
  category: string;
  merchant?: string;
  currency?: CurrencyCode;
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
  needsAmount?: boolean;
  inboundMessageId?: string;
}

export type InboundMessageSource = 'sms' | 'notification' | 'email' | 'manual';

export type InboundMessageStatus =
  | 'processed'
  | 'needs_amount'
  | 'not_understood'
  | 'ignored'
  | 'duplicate';

export interface InboundMessage {
  id: string;
  source: InboundMessageSource;
  sender?: string;
  text: string;
  receivedAt: string; // ISO
  status: InboundMessageStatus;
  pendingId?: string;
  ownerId: string;
}

export type CardBrand = 'visa' | 'mastercard' | 'amex' | 'other';

export interface Card {
  id: string;
  name: string;
  dueDate: string;
  closingDay?: number;
  dueDay?: number;
  limit: number;
  currentBalance: number;
  currency?: CurrencyCode;
  bank?: string;
  brand?: CardBrand;
  last4?: string;
  expiryMonth?: number;
  expiryYear?: number;
  ownerId: string;
}

export interface RecurringPayment {
  id: string;
  name: string;
  amount: number;
  dueDay: number; // 1-31
  category: string;
  currency?: CurrencyCode;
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

export type AssetType = 'investment' | 'property' | 'vehicle' | 'other';

export interface Asset {
  id: string;
  name: string;
  type: AssetType;
  value: number;
  currency?: CurrencyCode;
  ownerId: string;
}

export interface NetWorthSnapshot {
  id: string;
  month: string; // yyyy-MM
  netWorth: number;
  ownerId: string;
}

export interface SavingsGoal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  fundedFromAccounts?: number;
  currency?: CurrencyCode;
  targetDate: string; // yyyy-MM-dd
  accountId?: string;
  ownerId: string;
}

export type DebtDirection = 'i_owe' | 'owed_to_me';

export interface Debt {
  id: string;
  name: string;
  direction: DebtDirection;
  counterparty: string;
  principal: number;
  balance: number;
  currency?: CurrencyCode;
  interestRate?: number; // % anual
  installmentAmount?: number;
  installmentsTotal?: number;
  installmentsPaid?: number;
  dueDay?: number; // 1-31
  notes?: string;
  lastPaidMonth?: string; // yyyy-MM
  ownerId: string;
}

export interface GroceryReceiptItem {
  name: string;
  normalizedName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface GroceryReceipt {
  id: string;
  merchant: string;
  date: string; // yyyy-MM-dd
  total: number;
  currency: CurrencyCode;
  items: GroceryReceiptItem[];
  receiptUrl: string;
  transactionId: string;
  ownerId: string;
}

export interface ParsedReceiptResponse {
  merchant: string;
  date: string; // yyyy-MM-dd
  total: number;
  currency: CurrencyCode;
  items: GroceryReceiptItem[];
  warning: boolean;
}

export interface ActiveWarranty extends WarrantyInfo {
  item: string;
  transactionId: string;
  datePurchased: string;
}

export interface FinanceChatMessage {
  role: 'user' | 'model';
  text: string;
}

export type DocumentType =
  | 'cedula'
  | 'licencia'
  | 'habilitacion'
  | 'carnet'
  | 'seguro'
  | 'otro';

export type BarcodeFormat =
  | 'code_128'
  | 'code_39'
  | 'ean_13'
  | 'itf'
  | 'qr_code'
  | 'pdf417';

export interface WalletDocument {
  id: string;
  type: DocumentType;
  title: string;
  holderName: string;
  documentNumber?: string;
  expiryDate?: string; // yyyy-MM-dd
  frontPath: string;
  backPath?: string;
  barcodeValue?: string;
  barcodeFormat?: BarcodeFormat;
  isFavorite: boolean;
  notes?: string;
  ownerId: string;
}

export type PhotoKind = 'receipt' | 'document_front' | 'document_back';

export interface PhotoDocument {
  id: string;
  ownerId: string;
  kind: PhotoKind;
  mimeType: 'image/jpeg';
  data: string;
  createdAt: string;
}

export type ActiveTab =
  | 'dashboard'
  | 'supermarket'
  | 'radar'
  | 'strategy'
  | 'ask'
  | 'control'
  | 'debts'
  | 'wallet'
  | 'history'
  | 'envelopes'
  | 'settings';

export type ModalState =
  | { type: 'account'; item: Account | null }
  | { type: 'asset'; item: Asset | null }
  | { type: 'card'; item: Card | null }
  | { type: 'envelope'; item: Envelope | null }
  | { type: 'savings_goal'; item: SavingsGoal | null }
  | { type: 'debt'; item: Debt | null }
  | { type: 'document'; item: WalletDocument | null }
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

export interface ImportedFinancialAccount {
  bank: string | null;
  name: string | null;
  accountKind: AccountKind | null;
  last4: string | null;
  currency: CurrencyCode;
  balance: number | null;
}

export interface ImportedFinancialCard {
  bank: string | null;
  name: string | null;
  brand: CardBrand | null;
  last4: string | null;
  currency: CurrencyCode;
  limit: number | null;
  currentBalance: number | null;
  closingDay: number | null;
  dueDay: number | null;
  dueDate: string | null;
  expiryMonth: number | null;
  expiryYear: number | null;
}

export interface ImportedFinancialLoan {
  bank: string | null;
  name: string | null;
  currency: CurrencyCode;
  principal: number | null;
  balance: number | null;
  installmentAmount: number | null;
  installmentsTotal: number | null;
  installmentsPaid: number | null;
  dueDay: number | null;
  interestRate: number | null;
}

export interface ImportFinancialResponse {
  accounts: ImportedFinancialAccount[];
  cards: ImportedFinancialCard[];
  loans: ImportedFinancialLoan[];
  warnings: string[];
}

export type DeletableCollection =
  | 'accounts'
  | 'assets'
  | 'cards'
  | 'envelopes'
  | 'savings_goals'
  | 'debts'
  | 'documents'
  | 'transactions'
  | 'benefits'
  | 'recurring_payments'
  | 'budgets'
  | 'grocery_receipts'
  | 'inbound_messages';
