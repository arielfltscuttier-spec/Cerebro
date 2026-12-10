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
  type: 'bank' | 'savings' | 'wallet';
  ownerId: string;
}

export interface Transaction {
  id: string;
  amount: number;
  description: string;
  category: string;
  accountId: string;
  date: string;
  type: 'income' | 'expense';
  ownerId: string;
  tags?: string[];
  receiptUrl?: string;
  warranty?: {
    expiryDate: string;
    provider: string;
    notes?: string;
  };
}

export interface PendingTransaction {
  id: string;
  amount: number;
  rawText: string;
  detectedCategory: string;
  detectedAccount: string;
  date: string;
  ownerId: string;
  status: 'pending' | 'confirmed' | 'rejected';
  source?: 'webhook' | 'email';
}

export interface Card {
  id: string;
  name: string;
  dueDate: string;
  limit: number;
  currentBalance: number;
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
