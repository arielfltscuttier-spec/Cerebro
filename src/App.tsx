/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { 
  collection, 
  query, 
  where, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  setDoc,
  doc, 
  deleteDoc, 
  getDocs,
  orderBy,
  limit,
  Timestamp,
  getDocFromServer
} from 'firebase/firestore';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut,
  User
} from 'firebase/auth';
import { 
  LayoutDashboard, 
  Radar, 
  BrainCircuit, 
  Calendar, 
  Settings, 
  Plus, 
  Check, 
  X, 
  TrendingUp, 
  TrendingDown, 
  Wallet, 
  CreditCard, 
  PiggyBank,
  Bell,
  Zap,
  LogOut,
  ChevronRight,
  PieChart as PieChartIcon,
  AlertCircle,
  Camera,
  Image as ImageIcon,
  Eye,
  ShieldCheck,
  Mail
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  AreaChart, 
  Area,
  PieChart,
  Cell,
  Pie
} from 'recharts';
import { format, parseISO, isAfter, addDays, startOfMonth, endOfMonth } from 'date-fns';
import { db, auth } from './lib/firebase';
import { Account, Transaction, PendingTransaction, Card, UserProfile, Envelope, Benefit } from './types';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface FirestoreErrorInfo {
  error: string;
  operationType: 'create' | 'update' | 'delete' | 'list' | 'get' | 'write';
  path: string | null;
  authInfo: {
    userId: string;
    email: string;
    emailVerified: boolean;
    isAnonymous: boolean;
  }
}

const handleFirestoreError = (error: any, operationType: FirestoreErrorInfo['operationType'], path: string | null, user: User | null) => {
  if (error.code === 'permission-denied') {
    const errorInfo: FirestoreErrorInfo = {
      error: error.message,
      operationType,
      path,
      authInfo: {
        userId: user?.uid || 'none',
        email: user?.email || 'none',
        emailVerified: !!user?.emailVerified,
        isAnonymous: !!user?.isAnonymous,
      }
    };
    console.error("CRITICAL: Firestore Permission Denied", JSON.stringify(errorInfo, null, 2));
    throw new Error(JSON.stringify(errorInfo));
  }
  console.error(`Firestore Error (${operationType}):`, error);
};

// --- Components ---

const CardWrapper = ({ children, className, title, subtitle }: { children: React.ReactNode, className?: string, title?: string, subtitle?: string }) => (
  <motion.div 
    initial={{ opacity: 0, y: 15 }}
    animate={{ opacity: 1, y: 0 }}
    className={cn(
      "bg-slate-900/40 backdrop-blur-xl border border-white/5 rounded-2xl p-6 shadow-2xl overflow-hidden",
      "hover:border-white/10 transition-all duration-300 relative",
      className
    )}
  >
    {title && (
      <div className="mb-6 flex items-start gap-3">
        <div className="w-[2px] h-4 bg-indigo-500 rounded-full mt-0.5"></div>
        <div>
          <h3 className="text-xs font-black uppercase tracking-[0.2em] text-slate-400">
            {title.includes(' ') ? (
              <>
                <span className="text-white">{title.split(' ')[0]}</span>{' '}
                <span className="font-light">{title.split(' ').slice(1).join(' ')}</span>
              </>
            ) : title}
          </h3>
          {subtitle && <p className="text-[10px] text-slate-500 mt-1 font-bold uppercase tracking-widest leading-none">{subtitle}</p>}
        </div>
      </div>
    )}
    {children}
  </motion.div>
);

const Button = ({ 
  children, 
  onClick, 
  variant = 'primary', 
  className,
  disabled,
  type = 'button',
  icon: Icon
}: { 
  children: React.ReactNode, 
  onClick?: () => void, 
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'zap',
  className?: string,
  disabled?: boolean,
  type?: 'button' | 'submit' | 'reset',
  icon?: any
}) => {
  const variants = {
    primary: "bg-indigo-600 text-white hover:bg-indigo-700 shadow-indigo-200",
    secondary: "bg-slate-800/50 text-slate-300 hover:bg-slate-800 hover:text-white border border-white/5 shadow-none",
    ghost: "bg-transparent text-slate-400 hover:bg-slate-800/50 hover:text-white",
    danger: "bg-rose-500/10 text-rose-400 hover:bg-rose-500 hover:text-white border border-rose-500/20 shadow-none",
    success: "bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500 hover:text-white border border-emerald-500/20 shadow-none",
    zap: "bg-amber-400 text-slate-950 hover:bg-amber-500 shadow-amber-900/20 font-bold"
  };

  return (
    <button 
      onClick={onClick}
      disabled={disabled}
      type={type}
      className={cn(
        "flex items-center justify-center gap-2 px-4 py-2 rounded-xl transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none shadow-sm",
        variants[variant],
        className
      )}
    >
      {Icon && <Icon size={18} />}
      {children}
    </button>
  );
};

// --- Main App ---

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'radar' | 'strategy' | 'control' | 'history' | 'envelopes' | 'settings'>('dashboard');
  
  // UI State
  const [isModalOpen, setIsModalOpen] = useState<'account' | 'card' | 'envelope' | 'transaction' | 'benefit' | null>(null);
  const [viewingReceipt, setViewingReceipt] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<any>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);

  // Data State
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [allTransactions, setAllTransactions] = useState<Transaction[]>([]); // For full history
  const [pendingTransactions, setPendingTransactions] = useState<PendingTransaction[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [envelopes, setEnvelopes] = useState<Envelope[]>([]);
  const [benefits, setBenefits] = useState<Benefit[]>([]);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [aiStrategy, setAiStrategy] = useState<string | null>(null);
  const [isGeneratingStrategy, setIsGeneratingStrategy] = useState(false);
  const [manualScanText, setManualScanText] = useState('');
  const [isScanningManual, setIsScanningManual] = useState(false);

  const activeWarranties = useMemo(() => {
    const today = new Date();
    return allTransactions
      .filter(tx => tx.warranty && isAfter(parseISO(tx.warranty.expiryDate), today))
      .map(tx => ({
        ...tx.warranty!,
        item: tx.description,
        transactionId: tx.id,
        datePurchased: tx.date
      }));
  }, [allTransactions]);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setIsAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Firestore Listeners
  useEffect(() => {
    if (!user) return;

    // Monitor User Profile
    const unsubProfile = onSnapshot(doc(db, 'users', user.uid), (docSnap) => {
      if (docSnap.exists()) {
        setUserProfile({ uid: user.uid, ...docSnap.data() } as UserProfile);
      } else {
        const newProfile: UserProfile = {
          uid: user.uid,
          email: user.email!,
          displayName: user.displayName || 'Ariel',
          currency: 'Gs',
          radarToken: Math.random().toString(36).substring(2, 15),
          gmailConnected: false
        };
        setDoc(doc(db, 'users', user.uid), newProfile)
          .then(() => console.log("Profile created"))
          .catch(err => console.error("Error creating profile:", err));
      }
    }, (error) => handleFirestoreError(error, 'get', 'profile', user));

    const qAccounts = query(collection(db, 'accounts'), where('ownerId', '==', user.uid));
    const qTransactions = query(collection(db, 'transactions'), where('ownerId', '==', user.uid), orderBy('date', 'desc'), limit(10));
    const qAllTransactions = query(collection(db, 'transactions'), where('ownerId', '==', user.uid), orderBy('date', 'desc'), limit(100));
    const qPending = query(collection(db, 'pending_transactions'), where('ownerId', '==', user.uid), where('status', '==', 'pending'));
    const qCards = query(collection(db, 'cards'), where('ownerId', '==', user.uid));
    const qEnvelopes = query(collection(db, 'envelopes'), where('ownerId', '==', user.uid));
    const qBenefits = query(collection(db, 'benefits'), where('ownerId', '==', user.uid));

    const unsubAccounts = onSnapshot(qAccounts, (snapshot) => {
      setAccounts(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Account)));
    }, (error) => handleFirestoreError(error, 'list', 'accounts', user));

    const unsubTransactions = onSnapshot(qTransactions, (snapshot) => {
      setTransactions(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Transaction)));
    }, (error) => handleFirestoreError(error, 'list', 'transactions', user));

    const unsubAllTransactions = onSnapshot(qAllTransactions, (snapshot) => {
      setAllTransactions(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Transaction)));
    }, (error) => handleFirestoreError(error, 'list', 'transactions_history', user));

    const unsubPending = onSnapshot(qPending, (snapshot) => {
      setPendingTransactions(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as PendingTransaction)));
    }, (error) => handleFirestoreError(error, 'list', 'pending_transactions', user));

    const unsubCards = onSnapshot(qCards, (snapshot) => {
      setCards(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Card)));
    }, (error) => handleFirestoreError(error, 'list', 'cards', user));

    const unsubEnvelopes = onSnapshot(qEnvelopes, (snapshot) => {
      setEnvelopes(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Envelope)));
    }, (error) => handleFirestoreError(error, 'list', 'envelopes', user));

    const unsubBenefits = onSnapshot(qBenefits, (snapshot) => {
      setBenefits(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Benefit)));
    }, (error) => handleFirestoreError(error, 'list', 'benefits', user));

    return () => {
      unsubAccounts();
      unsubTransactions();
      unsubAllTransactions();
      unsubPending();
      unsubCards();
      unsubEnvelopes();
      unsubBenefits();
    };
  }, [user]);

  // Initial Data Setup (if empty)
  useEffect(() => {
    if (user && accounts.length === 0 && isAuthReady) {
      const setupInitialData = async () => {
        const initialAccounts = [
          { name: 'BNF (Salario)', balance: 15000000, type: 'bank', ownerId: user.uid },
          { name: 'UENO (Super)', balance: 2500000, type: 'wallet', ownerId: user.uid },
          { name: 'Itaú (Operativo)', balance: 5000000, type: 'bank', ownerId: user.uid },
          { name: 'Coomecipar (Ahorro)', balance: 12000000, type: 'savings', ownerId: user.uid }
        ];
        for (const acc of initialAccounts) {
          await addDoc(collection(db, 'accounts'), acc);
        }

        const initialCards = [
          { name: 'Itaú Visa', dueDate: '2026-04-15', limit: 10000000, currentBalance: 3500000, ownerId: user.uid },
          { name: 'Continental MC', dueDate: '2026-04-20', limit: 15000000, currentBalance: 1200000, ownerId: user.uid }
        ];
        for (const card of initialCards) {
          await addDoc(collection(db, 'cards'), card);
        }

        const initialEnvelopes = [
          { name: 'Fondo Jimena/Valentina', targetAmount: 3000000, currentAmount: 1500000, category: 'Educación', ownerId: user.uid },
          { name: 'Impuestos Directos', targetAmount: 1500000, currentAmount: 500000, category: 'Salud/Varios', ownerId: user.uid },
          { name: 'Seguro Camionetas', targetAmount: 2000000, currentAmount: 2000000, category: 'Varios', ownerId: user.uid },
        ];
        for (const env of initialEnvelopes) {
          await addDoc(collection(db, 'envelopes'), env);
        }

        // Add a fake pending transaction to demonstrate the radar
        await addDoc(collection(db, 'pending_transactions'), {
          amount: 15000000,
          rawText: "Depósito de Gs 15.000.000 en BNF - Salario Uninter",
          detectedCategory: "Salario",
          detectedAccount: "BNF",
          date: new Date().toISOString(),
          ownerId: user.uid,
          status: 'pending'
        });

        const initialBenefits = [
          { title: '25% Reintegro Combustible', bank: 'Continental', description: 'Todos los viernes en estaciones Energy con tarjetas de crédito.', discount: 25, days: ['Viernes'], category: 'Combustible', isActive: true, ownerId: user.uid },
          { title: '20% Ahorro en Supermercados', bank: 'Itaú', description: 'Los martes en Superseis y Stock con tarjetas Visa.', discount: 20, days: ['Martes'], category: 'Supermercado', isActive: true, ownerId: user.uid },
          { title: '30% en Gastronomía', bank: 'Ueno', description: 'Sábados y domingos en locales adheridos pagando con QR.', discount: 30, days: ['Sábado', 'Domingo'], category: 'Restaurantes', isActive: true, ownerId: user.uid },
        ];
        for (const benefit of initialBenefits) {
          await addDoc(collection(db, 'benefits'), benefit);
        }
      };
      
      // Check if data already exists before adding
      const checkData = async () => {
        const snapshot = await getDocs(query(collection(db, 'accounts'), where('ownerId', '==', user.uid)));
        if (snapshot.empty) {
          setupInitialData();
        }
      };
      checkData();
    }
  }, [user, accounts.length, isAuthReady]);

  const handleLogin = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error("Login failed", error);
    }
  };

  const handleLogout = () => signOut(auth);

  const openModal = (type: 'account' | 'card' | 'envelope' | 'transaction' | 'benefit', item: any = null) => {
    setEditingItem(item);
    setIsModalOpen(type);
  };

  const closeModal = () => {
    setIsModalOpen(null);
    setEditingItem(null);
  };

  const handleSaveAccount = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const data = {
      name: formData.get('name') as string,
      balance: Number(formData.get('balance')),
      type: formData.get('type') as Account['type'],
      ownerId: user?.uid
    };

    try {
      if (editingItem) {
        await updateDoc(doc(db, 'accounts', editingItem.id), data);
      } else {
        await addDoc(collection(db, 'accounts'), data);
      }
      closeModal();
    } catch (err) {
      handleFirestoreError(err, 'write', 'accounts', user);
    }
  };

  const handleSaveCard = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const data = {
      name: formData.get('name') as string,
      dueDate: formData.get('dueDate') as string,
      limit: Number(formData.get('limit')),
      currentBalance: Number(formData.get('currentBalance')),
      ownerId: user?.uid
    };

    try {
      if (editingItem) {
        await updateDoc(doc(db, 'cards', editingItem.id), data);
      } else {
        await addDoc(collection(db, 'cards'), data);
      }
      closeModal();
    } catch (err) {
      handleFirestoreError(err, 'write', 'cards', user);
    }
  };

  const handleSaveEnvelope = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const data = {
      name: formData.get('name') as string,
      targetAmount: Number(formData.get('targetAmount')),
      currentAmount: Number(formData.get('currentAmount')),
      category: formData.get('category') as string,
      ownerId: user?.uid
    };

    try {
      if (editingItem) {
        await updateDoc(doc(db, 'envelopes', editingItem.id), data);
      } else {
        await addDoc(collection(db, 'envelopes'), data);
      }
      closeModal();
    } catch (err) {
      handleFirestoreError(err, 'write', 'envelopes', user);
    }
  };

  const handleSaveBenefit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const daysString = formData.get('days') as string; // Comma separated: Lunes,Viernes
    const data = {
      title: formData.get('title') as string,
      bank: formData.get('bank') as string,
      description: formData.get('description') as string,
      discount: Number(formData.get('discount')),
      days: daysString.split(',').map(d => d.trim()).filter(d => d !== ''),
      category: formData.get('category') as string,
      isActive: true,
      ownerId: user?.uid
    };

    try {
      if (editingItem) {
        await updateDoc(doc(db, 'benefits', editingItem.id), data);
      } else {
        await addDoc(collection(db, 'benefits'), data);
      }
      closeModal();
    } catch (err) {
      handleFirestoreError(err, 'write', 'benefits', user);
    }
  };

  const handleSaveTransaction = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const type = formData.get('type') as 'income' | 'expense';
    const amount = Number(formData.get('amount'));
    const accountId = formData.get('accountId') as string;
    const hasWarranty = formData.get('hasWarranty') === 'on';

    const tagsString = formData.get('tags') as string;
    const tags = tagsString.split(',').map(t => t.trim()).filter(t => t !== '');

    const receiptFile = (e.currentTarget.elements.namedItem('receipt') as HTMLInputElement).files?.[0];
    let receiptUrl = editingItem?.receiptUrl || '';

    if (receiptFile) {
      setUploadingReceipt(true);
      try {
        const reader = new FileReader();
        receiptUrl = await new Promise((resolve) => {
          reader.onload = (e) => resolve(e.target?.result as string);
          reader.readAsDataURL(receiptFile);
        });
      } catch (err) {
        console.error("Failed to process image", err);
      } finally {
        setUploadingReceipt(false);
      }
    }

    const numericAmount = type === 'income' ? amount : -amount;
    const data: any = {
      amount: numericAmount,
      description: formData.get('description') as string,
      category: formData.get('category') as string,
      date: editingItem?.date || new Date().toISOString(),
      type,
      accountId,
      ownerId: user?.uid,
      tags,
      receiptUrl
    };

    if (hasWarranty) {
      data.warranty = {
        expiryDate: formData.get('warrantyExpiry') as string,
        provider: formData.get('warrantyProvider') as string,
        notes: formData.get('warrantyNotes') as string
      };
    }

    try {
      if (editingItem) {
        // Handle changes in balance
        const oldAmount = editingItem.amount;
        const oldAccountId = editingItem.accountId;
        
        await updateDoc(doc(db, 'transactions', editingItem.id), data);
        
        // Adjust balances
        if (oldAccountId === accountId) {
          const account = accounts.find(a => a.id === accountId);
          if (account) {
            await updateDoc(doc(db, 'accounts', accountId), {
              balance: account.balance - oldAmount + numericAmount
            });
          }
        } else {
          const oldAccount = accounts.find(a => a.id === oldAccountId);
          const newAccount = accounts.find(a => a.id === accountId);
          if (oldAccount) {
            await updateDoc(doc(db, 'accounts', oldAccountId), {
              balance: oldAccount.balance - oldAmount
            });
          }
          if (newAccount) {
            await updateDoc(doc(db, 'accounts', accountId), {
              balance: newAccount.balance + numericAmount
            });
          }
        }
      } else {
        await addDoc(collection(db, 'transactions'), data);
        const account = accounts.find(a => a.id === accountId);
        if (account) {
          await updateDoc(doc(db, 'accounts', accountId), {
            balance: account.balance + numericAmount
          });
        }
      }
      closeModal();
    } catch (err) {
      handleFirestoreError(err, 'write', 'transactions', user);
    }
  };

  const handleDelete = async (collectionName: string, id: string) => {
    if (!confirm('¿Estás seguro de eliminar este registro?')) return;
    try {
      if (collectionName === 'transactions') {
        const tx = transactions.find(t => t.id === id);
        if (tx) {
          const account = accounts.find(a => a.id === tx.accountId);
          if (account) {
            await updateDoc(doc(db, 'accounts', tx.accountId), {
              balance: account.balance - tx.amount
            });
          }
        }
      }
      await deleteDoc(doc(db, collectionName, id));
      closeModal();
    } catch (err) {
      handleFirestoreError(err, 'delete', collectionName, user);
    }
  };

  const confirmTransaction = async (pending: PendingTransaction) => {
    try {
      // Find the account using a more flexible match (case insensitive)
      const account = accounts.find(a => 
        a.name.toLowerCase().includes(pending.detectedAccount.toLowerCase()) || 
        pending.detectedAccount.toLowerCase().includes(a.name.toLowerCase())
      );
      
      if (!account) {
        alert(`Error: No se encontró una cuenta que coincida con "${pending.detectedAccount}". Verifica los nombres de tus cuentas en Ajustes.`);
        return;
      }

      // Execute as a Batch if possible for atomicity
      // (For this simple version we keep standard calls but add data validation)
      if (pending.status !== 'pending') return;

      // 1. Add to confirmed transactions
      await addDoc(collection(db, 'transactions'), {
        amount: pending.amount,
        description: pending.rawText,
        category: pending.detectedCategory,
        accountId: account.id,
        date: pending.date,
        type: pending.amount > 0 ? 'income' : 'expense',
        ownerId: user!.uid,
        confirmedAt: new Date().toISOString()
      });

      // 2. Update account balance (Calculated locally first to avoid UI lag)
      await updateDoc(doc(db, 'accounts', account.id), {
        balance: account.balance + pending.amount
      });

      // 3. Mark pending as confirmed (Removal or Status update)
      await updateDoc(doc(db, 'pending_transactions', pending.id), {
        status: 'confirmed'
      });
      
      // Optional: Visual feedback trigger
    } catch (error) {
      console.error("Confirmation failed", error);
      alert("Error crítico en la validación. El Cerebro Financiero ha bloqueado la operación por seguridad.");
    }
  };

  const rejectTransaction = async (id: string) => {
    try {
      await updateDoc(doc(db, 'pending_transactions', id), {
        status: 'rejected'
      });
    } catch (error) {
      console.error("Rejection failed", error);
      alert("Error al rechazar el movimiento.");
    }
  };

  const generateAIStrategy = async () => {
    setIsGeneratingStrategy(true);
    setAiStrategy(null);
    try {
      // 1. Prepare context
      const context = {
        accounts: accounts.map(a => ({ name: a.name, balance: a.balance })),
        cards: cards.map(c => ({ name: c.name, due: c.dueDate, balance: c.currentBalance })),
        benefits: benefits.map(b => ({ title: b.title, bank: b.bank, days: b.days })),
        totalPatrimonio,
        totalDeuda,
        recentTransactions: transactions.slice(0, 10).map(t => ({ 
          desc: t.description, 
          amount: t.amount, 
          category: t.category,
          tags: t.tags || []
        })),
        activeWarranties: activeWarranties.map(w => ({ item: w.item, expires: w.expiryDate }))
      };

      // 2. Call Server-side AI (Handles Vertex or Standard Gemini)
      const response = await fetch('/api/ai/strategy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ context })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || `Error del servidor: ${response.status}`);
      }

      const data = await response.json();
      setAiStrategy(data.strategy || "El cerebro financiero está pensando, pero no pudo emitir una respuesta clara.");
    } catch (error: any) {
      console.error("AI Generation failed", error);
      let userMessage = error.message;
      
      // Handle the specific "RESOURCE_EXHAUSTED" / billing error
      if (userMessage.includes("RESOURCE_EXHAUSTED") || userMessage.includes("prepayment credits are depleted")) {
        userMessage = "¡Clave detectada, pero sin saldo! Google dice que tus créditos de prepago se agotaron. Entra en https://aistudio.google.com/app/billing para recargar. Tip: Si tienes saldo en Google Cloud normal, a veces tarda en pasar a AI Studio.";
      } else if (userMessage.includes("API key not valid")) {
        userMessage = "La clave API no es válida. Revisa que esté bien copiada en 'Secrets'.";
      }
      
      setAiStrategy(`Error en el Cerebro Financiero: ${userMessage}`);
    } finally {
      setIsGeneratingStrategy(false);
    }
  };

  const handleManualScan = async () => {
    if (!manualScanText.trim() || !user) return;
    setIsScanningManual(true);
    try {
      const response = await fetch('/api/ai/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: manualScanText })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Error al procesar el texto");
      }

      const parsed = await response.json();
      
      await addDoc(collection(db, 'pending_transactions'), {
        amount: parsed.amount,
        rawText: manualScanText,
        detectedAccount: parsed.detectedAccount,
        detectedCategory: parsed.detectedCategory,
        date: new Date().toISOString(),
        ownerId: user.uid,
        status: 'pending',
        source: 'Manual'
      });

      setManualScanText('');
      alert("Escaneo completado. Revisa la lista de pendientes.");
    } catch (error: any) {
      console.error("Manual Scan failed", error);
      alert("Error al escanear: " + error.message);
    } finally {
      setIsScanningManual(false);
    }
  };

  const [historyFilter, setHistoryFilter] = useState<'all' | 'income' | 'expense'>('all');
  const filteredHistory = useMemo(() => {
    if (historyFilter === 'all') return allTransactions;
    return allTransactions.filter(t => t.type === historyFilter);
  }, [allTransactions, historyFilter]);

  // --- Renderers ---

  if (!isAuthReady) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <motion.div 
          animate={{ scale: [1, 1.1, 1] }}
          transition={{ repeat: Infinity, duration: 2 }}
          className="bg-indigo-600 p-4 rounded-3xl shadow-2xl shadow-indigo-500/20"
        >
          <Zap className="text-white fill-white" size={32} />
        </motion.div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 text-center relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--color-indigo-500)_0%,_transparent_70%)] opacity-[0.03]" />
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-md relative z-10"
        >
          <div className="bg-indigo-600 w-20 h-20 rounded-[2rem] flex items-center justify-center mx-auto mb-8 shadow-2xl shadow-indigo-500/20 rotate-3">
            <Zap className="text-white fill-white" size={40} />
          </div>
          <h1 className="text-4xl font-display font-bold text-white mb-4 tracking-tight">Mapa Maestro</h1>
          <p className="text-slate-400 mb-10 text-lg font-medium">Tu Cerebro Financiero para la Libertad Mental. Toma el control de tu fortaleza financiera.</p>
          <Button onClick={handleLogin} className="w-full py-4 text-lg font-bold shadow-indigo-500/10" icon={TrendingUp}>
            Iniciar Sesión con Google
          </Button>
        </motion.div>
      </div>
    );
  }

  const totalPatrimonio = accounts.reduce((acc, curr) => acc + curr.balance, 0);
  const totalDeuda = cards.reduce((acc, curr) => acc + curr.currentBalance, 0);
  const totalReservado = envelopes.reduce((acc, curr) => acc + curr.currentAmount, 0);
  const saldoLibreReal = totalPatrimonio - totalReservado;

  return (
    <div className="min-h-screen bg-slate-950 pb-24 md:pb-0 md:pl-64 text-slate-200 selection:bg-indigo-500/30 transition-colors duration-500">
      {/* Sidebar Desktop */}
      <aside className="hidden md:flex flex-col fixed left-0 top-0 bottom-0 w-64 bg-slate-900/40 backdrop-blur-2xl border-r border-white/5 p-6 z-50">
        <div className="flex items-center gap-3 mb-10">
          <div className="bg-indigo-600 p-2.5 rounded-2xl shadow-lg shadow-indigo-500/20 rotate-3">
            <Zap className="text-white fill-white" size={24} />
          </div>
          <span className="font-display font-bold text-xl text-white tracking-tight">Mapa Maestro</span>
        </div>

        <nav className="flex-1 space-y-2">
          <NavItem active={activeTab === 'dashboard'} onClick={() => setActiveTab('dashboard')} icon={LayoutDashboard} label="Dashboard" />
          <NavItem active={activeTab === 'radar'} onClick={() => setActiveTab('radar')} icon={Radar} label="Radar" badge={pendingTransactions.length} />
          <NavItem active={activeTab === 'envelopes'} onClick={() => setActiveTab('envelopes')} icon={PiggyBank} label="Sobres" />
          <NavItem active={activeTab === 'history'} onClick={() => setActiveTab('history')} icon={TrendingUp} label="Historial" />
          <NavItem active={activeTab === 'strategy'} onClick={() => setActiveTab('strategy')} icon={BrainCircuit} label="Estrategia IA" />
          <NavItem active={activeTab === 'control'} onClick={() => setActiveTab('control')} icon={Calendar} label="Control" />
          <NavItem active={activeTab === 'settings'} onClick={() => setActiveTab('settings')} icon={Settings} label="Ajustes" />
        </nav>

        <div className="pt-6 border-t border-white/5">
          <div className="flex items-center gap-3 mb-6 bg-white/5 p-3 rounded-2xl border border-white/5">
            <img src={user.photoURL || ''} className="w-10 h-10 rounded-full border-2 border-indigo-500/30" alt="Avatar" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-white truncate">{user.displayName}</p>
              <p className="text-[10px] text-slate-500 truncate">{user.email}</p>
            </div>
          </div>
          <Button variant="ghost" onClick={handleLogout} className="w-full justify-start text-rose-400 hover:text-rose-300 hover:bg-rose-500/10" icon={LogOut}>
            Cerrar Sesión
          </Button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="p-4 md:p-10 max-w-6xl mx-auto">
        <header className="flex items-center justify-between mb-10">
          <div className="flex items-start gap-4">
            <div className="w-1 h-12 bg-indigo-600 rounded-full shadow-[0_0_15px_rgba(79,70,229,0.5)]"></div>
            <div>
              <h2 className="text-2xl font-black text-white tracking-[0.15em] leading-none">
                {activeTab === 'dashboard' && <><span className="text-indigo-400">MI</span> <span className="font-light">FORTALEZA</span></>}
                {activeTab === 'radar' && <><span className="text-indigo-400">RADAR</span> <span className="font-light">DE DETECCIÓN</span></>}
                {activeTab === 'envelopes' && <><span className="text-indigo-400">SOBRES</span> <span className="font-light">DIGITALES</span></>}
                {activeTab === 'history' && <><span className="text-indigo-400">LIBRO</span> <span className="font-light">DIARIO</span></>}
                {activeTab === 'strategy' && <><span className="text-indigo-400">CEREBRO</span> <span className="font-light">FINANCIERO</span></>}
                {activeTab === 'control' && <><span className="text-indigo-400">CONTROL</span> <span className="font-light">DE VENCIMIENTOS</span></>}
                {activeTab === 'settings' && <><span className="text-indigo-400">CONFIGU</span><span className="font-light">RACIÓN</span></>}
              </h2>
              <p className="text-[10px] font-black text-slate-500 uppercase tracking-[0.3em] mt-2 flex items-center gap-2">
                <span className="w-1 h-1 bg-slate-500 rounded-full"></span>
                {format(new Date(), "EEEE, d 'de' MMMM", { locale: undefined })}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button className="relative p-2.5 text-slate-400 hover:text-white bg-white/5 hover:bg-white/10 rounded-2xl border border-white/5 transition-all">
              <Bell size={20} />
              {pendingTransactions.length > 0 && (
                <span className="absolute top-2.5 right-2.5 w-2 h-2 bg-rose-500 rounded-full shadow-[0_0_8px_rgba(244,63,94,0.6)] border border-slate-950"></span>
              )}
            </button>
            <button onClick={() => openModal('transaction')} className="p-2.5 bg-indigo-600 text-white rounded-2xl shadow-lg shadow-indigo-500/20 hover:bg-indigo-700 transition-all">
              <Plus size={20} />
            </button>
          </div>
        </header>

        <AnimatePresence mode="wait">
          {activeTab === 'dashboard' && (
            <motion.div 
              key="dashboard"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-6"
            >
              {/* Daily Briefing (Benefits) */}
              {benefits.length > 0 && (() => {
                const today = format(new Date(), 'EEEE', { locale: undefined }); // 'Friday' for example
                // Mapping English day names to Spanish for the demo, since the initial data is in Spanish
                const dayMap: { [key: string]: string } = {
                  'Monday': 'Lunes', 'Tuesday': 'Martes', 'Wednesday': 'Miércoles',
                  'Thursday': 'Jueves', 'Friday': 'Viernes', 'Saturday': 'Sábado', 'Sunday': 'Domingo'
                };
                const activeToday = benefits.filter(b => b.days.includes(dayMap[today] || today));
                
                if (activeToday.length === 0) return null;

                return (
                  <motion.div 
                    initial={{ opacity: 0, y: -20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-emerald-500/10 border border-emerald-500/20 rounded-3xl p-4 flex items-center justify-between mb-2 shadow-2xl shadow-emerald-500/10 backdrop-blur-xl"
                  >
                    <div className="flex items-center gap-3">
                      <div className="bg-emerald-500 p-2 rounded-xl text-white shadow-lg shadow-emerald-500/30">
                        <Zap size={20} className="fill-white" />
                      </div>
                      <div>
                        <h4 className="font-bold text-white text-sm">Oportunidades de Hoy</h4>
                        <p className="text-xs text-emerald-400">Tienes <span className="font-bold">{activeToday.length} promociones</span> activas para ahorrar.</p>
                      </div>
                    </div>
                    <div className="flex -space-x-2">
                       {activeToday.slice(0, 3).map((b, i) => (
                         <div key={b.id} title={b.title} className="w-8 h-8 rounded-full bg-slate-900 border-2 border-emerald-500/30 flex items-center justify-center text-[10px] font-bold text-emerald-400 shadow-sm">
                           {b.discount}%
                         </div>
                       ))}
                    </div>
                  </motion.div>
                );
              })()}

              {/* Stats Grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <CardWrapper className="bg-slate-900/60 border-white/5 shadow-indigo-500/5 overflow-hidden relative group">
                  <div className="absolute -top-10 -right-10 w-40 h-40 bg-indigo-500/10 rounded-full blur-3xl group-hover:scale-110 transition-transform duration-700" />
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-1 h-3 bg-indigo-500 rounded-full"></div>
                    <p className="text-slate-500 text-[10px] font-black uppercase tracking-widest">Patrimonio <span className="font-light">Total</span></p>
                  </div>
                  <h3 className="text-3xl font-black text-white mb-4 tracking-tight">Gs {totalPatrimonio.toLocaleString()}</h3>
                  <div className="flex items-center gap-2 text-indigo-400 text-[10px] font-black uppercase tracking-[0.15em] bg-white/5 px-3 py-1.5 rounded-xl border border-white/5 backdrop-blur-md">
                    <Zap size={14} className="fill-indigo-400" />
                    <span>Libre Real: Gs {saldoLibreReal.toLocaleString()}</span>
                  </div>
                </CardWrapper>

                <CardWrapper className="bg-slate-900/60 border-white/5">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-1 h-3 bg-rose-500 rounded-full"></div>
                    <p className="text-slate-500 text-[10px] font-black uppercase tracking-widest">Deuda <span className="font-light">Exigible</span></p>
                  </div>
                  <h3 className="text-3xl font-black text-rose-500 mb-4 tracking-tight">Gs {totalDeuda.toLocaleString()}</h3>
                  <div className="flex items-center gap-2 text-rose-400/80 text-[10px] font-black uppercase tracking-[0.1em]">
                    <AlertCircle size={14} />
                    <span>Vencimiento Inminente (3d)</span>
                  </div>
                </CardWrapper>

                <CardWrapper className="bg-slate-900/60 border-white/5 shadow-emerald-500/5 overflow-hidden relative group">
                  <div className="absolute -top-10 -right-10 w-40 h-40 bg-emerald-500/10 rounded-full blur-3xl group-hover:scale-110 transition-transform duration-700" />
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-1 h-3 bg-emerald-500 rounded-full"></div>
                    <p className="text-slate-500 text-[10px] font-black uppercase tracking-widest">Capacidad <span className="font-light">Ocio</span></p>
                  </div>
                  <h3 className="text-3xl font-black text-emerald-400 mb-4 tracking-tight">Gs {(totalPatrimonio * 0.1).toLocaleString()}</h3>
                  <div className="w-full bg-white/5 h-1.5 rounded-full overflow-hidden border border-white/5">
                    <div className="bg-emerald-500 h-full w-[10%] shadow-[0_0_15px_rgba(16,185,129,0.4)]"></div>
                  </div>
                </CardWrapper>
              </div>

              {/* Accounts & Chart */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <CardWrapper title="Tus Cuentas">
                  <div className="flex justify-between items-center mb-6">
                    <div className="flex items-center gap-2">
                       <span className="w-1 h-3 bg-slate-700 rounded-full"></span>
                       <p className="text-[10px] text-slate-500 font-black uppercase tracking-[0.2em]">Saldos <span className="font-light">Actuales</span></p>
                    </div>
                    <Button variant="ghost" className="scale-75 py-1 uppercase tracking-widest text-[9px] font-black border border-white/5" icon={Plus} onClick={() => openModal('account')}>Añadir</Button>
                  </div>
                  <div className="space-y-3">
                    {accounts.map(acc => (
                      <div key={acc.id} onClick={() => openModal('account', acc)} className="flex items-center justify-between p-4 rounded-2xl bg-white/[0.02] border border-white/[0.05] hover:bg-white/[0.05] hover:border-indigo-500/30 transition-all cursor-pointer group">
                        <div className="flex items-center gap-4">
                          <div className={cn(
                            "p-2.5 rounded-xl transition-all shadow-xl group-hover:scale-110",
                            acc.type === 'bank' ? "bg-indigo-500/10 text-indigo-400 border border-indigo-500/20" : 
                            acc.type === 'savings' ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" : 
                            "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                          )}>
                            {acc.type === 'bank' ? <Wallet size={18} /> : acc.type === 'savings' ? <PiggyBank size={18} /> : <CreditCard size={18} />}
                          </div>
                          <div>
                            <p className="font-black text-white group-hover:text-indigo-400 transition-colors uppercase text-[11px] tracking-widest">{acc.name}</p>
                            <p className="text-[9px] text-slate-500 uppercase font-bold tracking-tighter">{acc.type}</p>
                          </div>
                        </div>
                        <p className="font-bold text-slate-200 text-sm">Gs {acc.balance.toLocaleString()}</p>
                      </div>
                    ))}
                  </div>
                </CardWrapper>

                <CardWrapper title="Evolución de Patrimonio">
                  <div className="h-[250px] w-full relative">
                    <div className="absolute inset-0 opacity-[0.03] pointer-events-none" style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, #fff 1px, transparent 0)', backgroundSize: '24px 24px' }}></div>
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={[
                        { name: 'Ene', val: 25000000 },
                        { name: 'Feb', val: 28000000 },
                        { name: 'Mar', val: 31000000 },
                        { name: 'Abr', val: totalPatrimonio },
                      ]}>
                        <defs>
                          <linearGradient id="colorVal" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#818cf8" stopOpacity={0.2}/>
                            <stop offset="100%" stopColor="#4f46e5" stopOpacity={0}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="0" vertical={false} stroke="rgba(255,255,255,0.03)" />
                        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fill: '#475569', fontSize: 10, fontWeight: 'bold'}} />
                        <YAxis hide />
                        <Tooltip 
                          contentStyle={{ borderRadius: '16px', backgroundColor: '#0f172a', border: '1px solid rgba(255,255,255,0.1)', backdropFilter: 'blur(10px)', boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.5)' }}
                          itemStyle={{ color: '#818cf8', fontWeight: 'bold', fontSize: '12px' }}
                          formatter={(value: number) => [`Gs ${value.toLocaleString()}`, 'PATRIMONIO']}
                        />
                        <Area 
                          type="monotone" 
                          dataKey="val" 
                          stroke="#6366f1" 
                          strokeWidth={4} 
                          fillOpacity={1} 
                          fill="url(#colorVal)" 
                          className="glow-line"
                          animationDuration={2000}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </CardWrapper>
              </div>

              {/* Recent Activity */}
              <CardWrapper title="Actividad Reciente">
                <div className="space-y-4">
                  {transactions.map(tx => (
                      <div key={tx.id} className="flex items-center justify-between py-2 border-b border-white/5 last:border-0 group">
                      <div className="flex items-center gap-3">
                        <div className={cn(
                          "p-2 rounded-full",
                          tx.type === 'income' ? "bg-emerald-500/10 text-emerald-400" : "bg-rose-500/10 text-rose-400"
                        )}>
                          {tx.type === 'income' ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
                        </div>
                        <div>
                          <p className="font-bold text-white text-sm group-hover:text-indigo-400 transition-colors uppercase tracking-tight italic">{tx.description}</p>
                          <p className="text-[10px] text-slate-500 font-bold uppercase tracking-tighter">{format(parseISO(tx.date), "d MMM, HH:mm")}</p>
                        </div>
                      </div>
                      <p className={cn("font-bold text-sm", tx.type === 'income' ? "text-emerald-400" : "text-white")}>
                        {tx.type === 'income' ? '+' : '-'} Gs {Math.abs(tx.amount).toLocaleString()}
                      </p>
                    </div>
                  ))}
                  {transactions.length === 0 && <p className="text-center text-slate-400 py-10">Sin movimientos recientes.</p>}
                </div>
              </CardWrapper>
            </motion.div>
          )}

          {activeTab === 'radar' && (
            <motion.div 
              key="radar"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-6"
            >
              <div className="bg-amber-400/5 border border-amber-400/10 rounded-3xl p-6 flex items-start gap-5 backdrop-blur-2xl relative overflow-hidden group">
                <div className="absolute top-0 left-0 w-1 h-full bg-amber-400"></div>
                <div className="bg-amber-400/20 p-3 rounded-2xl text-amber-400 shadow-[0_0_15px_rgba(251,191,36,0.2)]">
                  <Radar size={24} className="fill-amber-400/30" />
                </div>
                <div>
                  <h3 className="font-black text-amber-400 uppercase tracking-[0.2em] text-xs mb-1">Radar <span className="font-light">Sincronizado</span></h3>
                  <p className="text-slate-400 text-sm leading-relaxed">He detectado movimientos en tu flujo de datos asíncronos. <span className="text-white font-bold">Valida estas transacciones</span> para auditar tu patrimonio en tiempo real.</p>
                </div>
              </div>

              {/* Manual Scan Section */}
              <div className="bg-slate-900/40 backdrop-blur-xl border border-white/5 rounded-3xl p-6">
                <div className="flex items-center gap-3 mb-4">
                  <div className="bg-indigo-600/20 p-2 rounded-xl text-indigo-400 border border-indigo-600/20">
                    <Zap size={20} />
                  </div>
                  <h3 className="font-black text-white uppercase tracking-[0.2em] text-xs">Escaneo <span className="font-light">Manual de Texto</span></h3>
                </div>
                <div className="flex flex-col gap-3">
                  <textarea 
                    value={manualScanText}
                    onChange={(e) => setManualScanText(e.target.value)}
                    placeholder="Pega aquí el texto de tu SMS o notificación..."
                    className="w-full h-24 bg-slate-950 border border-white/5 rounded-2xl p-4 text-sm text-slate-300 focus:outline-none focus:border-indigo-500/50 transition-all resize-none"
                  />
                  <Button 
                    variant="zap" 
                    icon={isScanningManual ? undefined : Zap} 
                    onClick={handleManualScan}
                    disabled={isScanningManual || !manualScanText.trim()}
                    className="w-full"
                  >
                    {isScanningManual ? "Procesando con IA..." : "Detectar Movimiento"}
                  </Button>
                </div>
              </div>

              <div className="space-y-4">
                {pendingTransactions.map(pending => (
                  <CardWrapper key={pending.id} className="border-l-4 border-l-amber-400 group">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="bg-amber-400/20 text-amber-400 text-[10px] font-black px-2 py-0.5 rounded uppercase tracking-widest border border-amber-400/20">Pendiente</span>
                          <span className="text-slate-500 text-[10px] font-bold uppercase tracking-widest">{format(parseISO(pending.date), "HH:mm")}</span>
                        </div>
                        <h4 className="text-xl font-black text-white mb-1 uppercase tracking-tight">Gs {pending.amount.toLocaleString()}</h4>
                        <p className="text-indigo-400/60 font-bold text-xs uppercase tracking-widest">{pending.rawText}</p>
                        <div className="flex items-center gap-4 mt-4">
                          <div className="flex items-center gap-1 text-slate-500 text-[10px] font-bold uppercase tracking-tighter">
                            <Zap size={12} className={cn(pending.source === 'email' ? 'text-rose-400' : 'text-amber-400')} />
                            <span>Vía: {pending.source || 'Manual'}</span>
                          </div>
                          <div className="flex items-center gap-1 text-slate-500 text-[10px] font-bold uppercase tracking-tighter">
                            <Wallet size={12} />
                            <span>Cuenta: {pending.detectedAccount}</span>
                          </div>
                          <div className="flex items-center gap-1 text-slate-500 text-[10px] font-bold uppercase tracking-tighter">
                            <PieChartIcon size={12} />
                            <span>Categoría: {pending.detectedCategory}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <Button variant="ghost" icon={X} className="text-rose-400 hover:bg-rose-500/10" onClick={() => rejectTransaction(pending.id)}>Rechazar</Button>
                        <Button variant="zap" icon={Zap} onClick={() => confirmTransaction(pending)}>
                          Confirmar con Rayo
                        </Button>
                      </div>
                    </div>
                  </CardWrapper>
                ))}
                {pendingTransactions.length === 0 && (
                  <div className="text-center py-20">
                    <div className="bg-slate-100 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 text-slate-400">
                      <Check size={32} />
                    </div>
                    <h3 className="text-xl font-bold text-slate-800">Todo al día</h3>
                    <p className="text-slate-500">No hay transacciones pendientes de validación.</p>
                  </div>
                )}
              </div>

              <div className="pt-10 border-t border-white/5">
                <div className="flex items-center justify-between mb-8">
                  <div className="flex items-center gap-3">
                    <div className="w-1 h-5 bg-emerald-500 rounded-full"></div>
                    <div>
                      <h3 className="text-xs font-black text-white uppercase tracking-[0.2em]">Logística <span className="font-light">de Beneficios</span></h3>
                      <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">Oportunidades de ahorro técnico</p>
                    </div>
                  </div>
                  <Button variant="ghost" className="text-[10px] font-black uppercase tracking-widest py-1 border border-white/5" icon={Plus} onClick={() => openModal('benefit')}>Insertar</Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {benefits.map(benefit => (
                    <motion.div 
                      key={benefit.id}
                      whileHover={{ y: -5, borderColor: 'rgba(99, 102, 241, 0.4)' }}
                      onClick={() => openModal('benefit', benefit)}
                      className="cursor-pointer bg-slate-900/40 backdrop-blur-xl border border-white/5 rounded-3xl p-5 shadow-2xl transition-all relative overflow-hidden group"
                    >
                      <div className="absolute top-0 right-0 w-20 h-20 bg-emerald-500/10 rounded-bl-[60px] flex items-start justify-end p-4">
                        <Zap className="text-emerald-500/20 fill-emerald-500/10" size={24} />
                      </div>
                      
                      <div className="flex items-center gap-2 mb-3">
                        <span className="bg-emerald-500/10 text-emerald-400 text-[10px] font-black px-2 py-1 rounded-full border border-emerald-500/10">{benefit.discount}% OFF</span>
                        <span className="text-slate-500 text-[10px] font-black uppercase tracking-widest">{benefit.bank}</span>
                      </div>
                      
                      <h4 className="font-black text-white mb-1 group-hover:text-indigo-400 transition-colors uppercase tracking-[0.05em] text-xs leading-tight">{benefit.title}</h4>
                      <p className="text-[11px] text-slate-400 line-clamp-2 mb-4 leading-relaxed">{benefit.description}</p>
                      
                      <div className="flex flex-wrap gap-1 mt-auto">
                        {benefit.days.map(day => (
                          <span key={day} className="text-[8px] font-black bg-white/5 text-slate-500 px-1.5 py-0.5 rounded uppercase border border-white/5">{day}</span>
                        ))}
                      </div>
                    </motion.div>
                  ))}
                  {benefits.length === 0 && (
                    <div className="col-span-full text-center py-10 bg-slate-50 rounded-3xl border-2 border-dashed border-slate-200">
                      <p className="text-slate-400 text-sm">No tienes beneficios cargados. ¡Aprovecha los descuentos de tus tarjetas!</p>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}

          {activeTab === 'strategy' && (
            <motion.div 
              key="strategy"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-6"
            >
              <CardWrapper className="bg-slate-900 shadow-indigo-500/5 overflow-hidden relative border-white/5">
                <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-8">
                  <div className="max-w-md">
                    <div className="flex items-center gap-3 mb-6">
                      <div className="bg-indigo-500/20 p-3 rounded-2xl text-indigo-400 border border-indigo-500/20 shadow-xl">
                        <BrainCircuit size={28} />
                      </div>
                      <div>
                        <h3 className="text-sm font-black text-white uppercase tracking-[0.2em]">Cerebro <span className="font-light">Financiero IA</span></h3>
                        <p className="text-[10px] text-indigo-400/60 font-black uppercase tracking-widest">Analítica Predictiva</p>
                      </div>
                    </div>
                    <p className="text-slate-400 text-sm leading-relaxed font-medium">Analizo tu historia clínica financiera para proyectar la mejor distribución logística de tus fondos este mes basada en el <span className="text-white">Escenario de Blindaje</span>.</p>
                  </div>
                  <Button 
                    variant="zap" 
                    icon={Zap} 
                    onClick={generateAIStrategy}
                    disabled={isGeneratingStrategy}
                    className="md:h-14 md:px-8 text-xs font-black uppercase tracking-[0.2em]"
                  >
                    {isGeneratingStrategy ? "Calculando..." : "Desplegar Estrategia"}
                  </Button>
                </div>
                <div className="absolute top-0 right-0 w-80 h-80 bg-indigo-500/5 blur-[120px] rounded-full -mr-32 -mt-32"></div>
              </CardWrapper>

              {aiStrategy && (
                <CardWrapper className="border-white/5 bg-slate-950/40">
                  <div className="flex items-center justify-between mb-8 border-b border-white/5 pb-4">
                    <div className="flex items-center gap-3">
                       <div className="w-1 h-4 bg-indigo-500 rounded-full"></div>
                       <h4 className="text-[10px] font-black text-white uppercase tracking-[0.2em]">Hoja de <span className="font-light">Ruta</span></h4>
                    </div>
                    <span className="text-[9px] font-black text-slate-600 uppercase tracking-widest">Sincronizado: Justo Ahora</span>
                  </div>
                  <div className="text-slate-400 text-sm whitespace-pre-wrap leading-loose font-medium font-mono">
                    {aiStrategy}
                  </div>
                </CardWrapper>
              )}
            </motion.div>
          )}

          {activeTab === 'envelopes' && (
            <motion.div 
              key="envelopes"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-6"
            >
              <div className="bg-white/5 border border-white/10 rounded-3xl p-6 mb-8 backdrop-blur-3xl relative overflow-hidden group">
                <div className="absolute top-0 left-0 w-1 h-full bg-indigo-600"></div>
                <div className="flex items-center gap-3 mb-4">
                  <div className="bg-indigo-600/20 p-2 rounded-xl text-indigo-400 border border-indigo-600/20">
                    <ShieldCheck size={20} />
                  </div>
                  <h3 className="font-black text-white uppercase tracking-[0.2em] text-xs">Protocolo <span className="font-light">Base Cero: El Blindaje</span></h3>
                </div>
                <p className="text-slate-400 text-sm leading-relaxed">Estos fondos ya están comprometidos para obligaciones contractuales e imprevistos. El <span className="text-indigo-400 font-bold uppercase tracking-widest text-[10px]">Patrimonio Libre</span> que visualizas es la liquidez real disponible para el ciclo actual.</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {envelopes.map(env => (
                  <CardWrapper key={env.id} title={env.name}>
                    <div className="space-y-4">
                      <div className="flex justify-between items-end">
                        <div>
                          <p className="text-xs text-slate-400 uppercase font-bold tracking-tighter">Reservado</p>
                          <p className="text-2xl font-bold text-slate-900">Gs {env.currentAmount.toLocaleString()}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-slate-400 uppercase font-bold tracking-tighter">Meta Mensual</p>
                          <p className="text-lg font-bold text-slate-400">Gs {env.targetAmount.toLocaleString()}</p>
                        </div>
                      </div>
                      
                      <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden">
                        <motion.div 
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.min((env.currentAmount / env.targetAmount) * 100, 100)}%` }}
                          className={cn(
                            "h-full transition-all duration-1000",
                            (env.currentAmount / env.targetAmount) >= 1 ? "bg-emerald-500" : "bg-indigo-500"
                          )}
                        />
                      </div>

                      <div className="flex justify-between text-xs font-bold">
                        <span className={cn(
                          (env.currentAmount / env.targetAmount) >= 1 ? "text-emerald-600" : "text-indigo-600"
                        )}>
                          {Math.round((env.currentAmount / env.targetAmount) * 100)}% Completado
                        </span>
                        <span className="text-slate-400">Restan Gs {Math.max(env.targetAmount - env.currentAmount, 0).toLocaleString()}</span>
                      </div>

                      <div className="pt-4 flex gap-2">
                        <Button variant="secondary" className="flex-1 py-2 text-xs" onClick={() => openModal('envelope', env)}>Editar</Button>
                        <Button variant="primary" className="flex-1 py-2 text-xs" icon={Plus} onClick={() => openModal('envelope', env)}>Cargar</Button>
                      </div>
                    </div>
                  </CardWrapper>
                ))}
                
                <button 
                  onClick={() => openModal('envelope')}
                  className="border-2 border-dashed border-white/5 rounded-2xl p-10 flex flex-col items-center justify-center text-slate-500 hover:text-indigo-400 hover:border-indigo-500/50 transition-all group bg-white/5 backdrop-blur-xl"
                >
                  <div className="p-4 bg-slate-900 rounded-full mb-4 group-hover:bg-indigo-600 transition-colors shadow-2xl">
                    <Plus size={32} />
                  </div>
                  <span className="font-bold uppercase tracking-widest text-sm">Nuevo Sobre de Blindaje</span>
                </button>
              </div>
            </motion.div>
          )}

          {activeTab === 'history' && (
            <motion.div 
              key="history"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                <div className="flex gap-2">
                  <Button 
                    variant={historyFilter === 'all' ? 'primary' : 'secondary'} 
                    onClick={() => setHistoryFilter('all')}
                    className="py-1.5 px-3 text-xs"
                  >
                    Todos
                  </Button>
                  <Button 
                    variant={historyFilter === 'income' ? 'primary' : 'secondary'} 
                    onClick={() => setHistoryFilter('income')}
                    className="py-1.5 px-3 text-xs"
                  >
                    Ingresos
                  </Button>
                  <Button 
                    variant={historyFilter === 'expense' ? 'primary' : 'secondary'} 
                    onClick={() => setHistoryFilter('expense')}
                    className="py-1.5 px-3 text-xs"
                  >
                    Gastos
                  </Button>
                </div>
                <Button variant="zap" className="py-1.5 px-4 text-xs font-bold" icon={Plus} onClick={() => openModal('transaction')}>
                  Registro Manual
                </Button>
              </div>

              <CardWrapper>
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b border-white/5">
                        <th className="pb-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Fecha</th>
                        <th className="pb-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Descripción</th>
                        <th className="pb-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Categoría</th>
                        <th className="pb-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Cuenta</th>
                        <th className="pb-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">Monto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.02]">
                      {filteredHistory.map(tx => (
                        <tr key={tx.id} onClick={() => openModal('transaction', tx)} className="group hover:bg-white/[0.02] transition-colors cursor-pointer">
                          <td className="py-4 text-xs font-medium text-slate-400 whitespace-nowrap">
                            {format(parseISO(tx.date), "dd/MM/yyyy")}
                          </td>
                          <td className="py-4">
                            <p className="text-sm font-bold text-white group-hover:text-indigo-400 transition-colors uppercase tracking-tight">{tx.description}</p>
                            <div className="flex items-center gap-2 mt-1">
                              {tx.tags && tx.tags.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {tx.tags.map(tag => (
                                    <span key={tag} className="text-[9px] font-black text-indigo-400 bg-indigo-500/10 px-1 rounded uppercase tracking-tighter border border-indigo-500/10">
                                      {tag}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {tx.receiptUrl && (
                                <button 
                                  onClick={() => setViewingReceipt(tx.receiptUrl!)}
                                  className="flex items-center gap-1 text-[9px] font-bold text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded uppercase hover:bg-emerald-500/20 transition-colors border border-emerald-500/10"
                                >
                                  <ImageIcon size={10} />
                                  Ticket
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-4">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black bg-white/5 text-slate-400 uppercase tracking-widest border border-white/5">
                              {tx.category}
                            </span>
                          </td>
                          <td className="py-4 text-xs font-bold text-slate-500 uppercase">
                            {accounts.find(a => a.id === tx.accountId)?.name || 'Cuenta'}
                          </td>
                          <td className={cn(
                            "py-4 text-sm font-bold text-right whitespace-nowrap",
                            tx.type === 'income' ? "text-emerald-400" : "text-white"
                          )}>
                            {tx.type === 'income' ? '+' : '-'} Gs {Math.abs(tx.amount).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {filteredHistory.length === 0 && (
                    <div className="text-center py-20 text-slate-400">
                      Sin registros que mostrar.
                    </div>
                  )}
                </div>
              </CardWrapper>
            </motion.div>
          )}
          {activeTab === 'control' && (
            <motion.div 
              key="control"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-6"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <CardWrapper className="bg-slate-900 text-white border-none">
                  <p className="text-slate-400 text-xs font-bold uppercase tracking-widest mb-1">Capacidad Total de Crédito</p>
                  <h3 className="text-3xl font-bold font-mono">Gs {cards.reduce((acc, c) => acc + c.limit, 0).toLocaleString()}</h3>
                  <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
                    <span>Deuda Total: Gs {cards.reduce((acc, c) => acc + c.currentBalance, 0).toLocaleString()}</span>
                    <span className="text-emerald-400">Disponible: Gs {(cards.reduce((acc, c) => acc + c.limit, 0) - cards.reduce((acc, c) => acc + c.currentBalance, 0)).toLocaleString()}</span>
                  </div>
                </CardWrapper>

                <CardWrapper className="border-white/5 bg-indigo-500/5 backdrop-blur-3xl">
                  <p className="text-indigo-400/60 text-[10px] font-black uppercase tracking-[0.2em] mb-2">Costo de Deuda <span className="font-light">Mensual</span></p>
                  <h3 className="text-3xl font-black text-white tracking-tight">Gs {(cards.reduce((acc, c) => acc + c.currentBalance, 0) * 0.05).toLocaleString()}</h3>
                  <p className="text-[9px] text-indigo-400 font-bold mt-2 opacity-60">*Estimación basada en pago mínimo (5%)</p>
                </CardWrapper>
              </div>

              <CardWrapper title="Estado de Líneas de Crédito">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {cards.map(card => {
                    const usagePercent = Math.min((card.currentBalance / card.limit) * 100, 100);
                    const available = card.limit - card.currentBalance;
                    
                    return (
                      <div 
                        key={card.id} 
                        onClick={() => openModal('card', card)} 
                        className="cursor-pointer bg-slate-900/40 backdrop-blur-xl border border-white/5 rounded-3xl p-5 hover:border-indigo-500/30 transition-all relative group overflow-hidden"
                      >
                        <div className="flex justify-between items-start mb-4">
                          <div>
                            <p className="text-xs font-black text-white uppercase tracking-tight">{card.name}</p>
                            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest leading-none mt-1">{card.dueDate ? `Vence: ${format(parseISO(card.dueDate), "d MMM")}` : 'Sin fecha'}</p>
                          </div>
                          <div className={cn(
                            "p-2.5 rounded-xl",
                            usagePercent > 80 ? "bg-rose-500/10 text-rose-400 border border-rose-500/20 shadow-xl shadow-rose-900/10" : "bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 shadow-xl shadow-indigo-900/10"
                          )}>
                            <CreditCard size={18} />
                          </div>
                        </div>

                        <div className="space-y-4">
                          <div>
                            <div className="flex justify-between text-[10px] font-bold mb-2">
                              <span className="text-slate-500 uppercase tracking-widest">UTILIZACIÓN</span>
                              <span className={usagePercent > 80 ? "text-rose-400" : "text-indigo-400"}>{usagePercent.toFixed(1)}%</span>
                            </div>
                            <div className="w-full bg-white/5 h-2 rounded-full overflow-hidden border border-white/5">
                              <motion.div 
                                initial={{ width: 0 }}
                                animate={{ width: `${usagePercent}%` }}
                                className={cn(
                                  "h-full transition-all duration-1000",
                                  usagePercent > 80 ? "bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.4)]" : "bg-indigo-500 shadow-[0_0_10px_rgba(79,70,229,0.4)]"
                                )}
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-4 pt-4 border-t border-white/5">
                            <div>
                              <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest">Disponible</p>
                              <p className="text-sm font-black text-emerald-400">Gs {available.toLocaleString()}</p>
                            </div>
                            <div className="text-right">
                              <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest">Deuda</p>
                              <p className="text-sm font-black text-white">Gs {card.currentBalance.toLocaleString()}</p>
                            </div>
                          </div>
                        </div>

                        {usagePercent > 90 && (
                          <div className="absolute top-0 left-0 w-full h-1 bg-rose-500"></div>
                        )}
                      </div>
                    );
                  })}

                  <button 
                    onClick={() => openModal('card')}
                    className="border-2 border-dashed border-slate-200 rounded-2xl p-8 flex flex-col items-center justify-center text-slate-400 hover:text-indigo-500 hover:border-indigo-200 transition-all group min-h-[160px]"
                  >
                    <Plus size={32} className="mb-2" />
                    <span className="font-bold text-sm">Nueva Tarjeta</span>
                  </button>
                </div>
              </CardWrapper>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <CardWrapper title="Próximos Vencimientos Críticos">
                  <div className="space-y-3">
                    {cards.sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || '')).map(card => {
                      const isEmergency = isAfter(addDays(new Date(), 5), parseISO(card.dueDate || '2099-01-01'));
                      if (card.currentBalance === 0) return null;
                      
                      return (
                        <div key={card.id} className={cn(
                          "flex items-center gap-4 p-4 rounded-2xl border transition-all",
                          isEmergency ? "bg-rose-500/5 border-rose-500/20 shadow-2xl shadow-rose-500/5" : "bg-white/[0.02] border-white/5 opacity-50"
                        )}>
                          <Calendar className={isEmergency ? "text-rose-400" : "text-slate-600"} size={20} />
                          <div className="flex-1">
                            <p className={cn("font-black text-xs uppercase tracking-tight", isEmergency ? "text-white" : "text-slate-500")}>{card.name}</p>
                            <p className={cn("text-[9px] font-bold uppercase tracking-widest", isEmergency ? "text-rose-400" : "text-slate-600")}>Vence el {card.dueDate ? format(parseISO(card.dueDate), "dd/MM") : 'N/A'}</p>
                          </div>
                          <div className="text-right">
                            <p className={cn("font-bold text-sm", isEmergency ? "text-rose-400" : "text-slate-400")}>Gs {card.currentBalance.toLocaleString()}</p>
                            <p className="text-[8px] font-black text-slate-600 uppercase tracking-widest">Total Auditable</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </CardWrapper>

                <CardWrapper title="Estrategia de Alivio (Radar)">
                  <div className="p-5 bg-white/[0.02] rounded-3xl border border-white/5 relative overflow-hidden group">
                    <div className="absolute top-0 left-0 w-1 h-full bg-indigo-600"></div>
                    <div className="flex items-center gap-3 mb-4">
                      <div className="bg-indigo-600/20 p-2 rounded-xl text-indigo-400 border border-indigo-600/20">
                        <BrainCircuit size={20} />
                      </div>
                      <h4 className="font-black text-white uppercase tracking-[0.2em] text-[10px]">IA: <span className="font-light">Método Avalancha</span></h4>
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      El Radar detecta que la tarjeta <span className="text-white font-bold underline decoration-indigo-500/50">Itaú Visa</span> tiene la mayor tasa de interés proyectada. 
                      Tu saldo en BNF permite liquidar el 100% de esta deuda hoy mismo, liberando <span className="font-bold uppercase tracking-[0.2em] text-[10px] text-indigo-400">Capacidad de Blindaje</span> técnico.
                    </p>
                    <Button variant="zap" className="w-full mt-5 text-[10px] font-black uppercase tracking-widest py-2.5 shadow-indigo-500/20" onClick={() => setActiveTab('strategy')}>Ver Plan Maestro</Button>
                  </div>
                </CardWrapper>
              </div>
            </motion.div>
          )}

          {activeTab === 'settings' && (
            <motion.div 
              key="settings"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-6 pb-10"
            >
              <CardWrapper title="Conexiones Maestro" subtitle="Sincronización en Tiempo Real">
                <div className="space-y-6">
                  {/* Webhook Radar Section */}
                  <div className="p-6 bg-white/5 rounded-3xl border border-white/5 border-dashed relative overflow-hidden group">
                    <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                      <Radar size={120} className="text-indigo-400" />
                    </div>
                    
                    <div className="relative z-10">
                      <div className="flex items-center gap-3 mb-4">
                        <div className="bg-indigo-600 p-2.5 rounded-2xl shadow-lg">
                          <Radar size={20} className="text-white" />
                        </div>
                        <div>
                          <h4 className="font-bold text-white text-lg italic">Radar Webhook (SMS/Apps)</h4>
                          <p className="text-xs text-slate-400 font-medium">Conecta Tasker o MacroDroid para sincronizar tu S25 Ultra.</p>
                        </div>
                      </div>

                      <div className="bg-slate-950 p-4 rounded-2xl border border-white/5 mb-4">
                        <p className="text-[10px] text-slate-500 font-black uppercase tracking-widest mb-2">Tu Webhook URL Personal</p>
                        <div className="flex items-center gap-2">
                          <code className="text-[11px] text-indigo-300 font-mono break-all flex-1">
                            {`${window.location.origin}/api/webhook/radar`}
                          </code>
                          <button 
                            onClick={() => {
                              navigator.clipboard.writeText(`${window.location.origin}/api/webhook/radar`);
                              alert("URL Copiada");
                            }}
                            className="p-2 bg-white/5 hover:bg-white/10 rounded-xl transition-all"
                          >
                            <Plus size={16} />
                          </button>
                        </div>
                      </div>

                      <div className="bg-slate-950 p-4 rounded-2xl border border-white/5">
                        <p className="text-[10px] text-slate-500 font-black uppercase tracking-widest mb-2">Tu Radar Token</p>
                        <div className="flex items-center gap-3">
                          <p className="text-lg font-black text-white tracking-widest">
                            {userProfile?.radarToken || "••••••••"}
                          </p>
                          <button className="text-[10px] py-1 px-3 bg-white/5 hover:bg-white/10 rounded-lg text-slate-400" onClick={() => {
                            navigator.clipboard.writeText(userProfile?.radarToken || "");
                            alert("Token Copiado");
                          }}>Copiar</button>
                        </div>
                      </div>

                      <div className="mt-6 space-y-3">
                        <p className="text-xs text-slate-400 leading-relaxed font-medium">
                          1. Instala **MacroDroid** o **Tasker** en tu Android.<br/>
                          2. Disparador: Notificación recibida de tus apps de banco.<br/>
                          3. Acción: Solicitud HTTP POST al URL de arriba.<br/>
                          4. Body (JSON): <code className="text-indigo-400">{`{"text": "[notificación]", "token": "${userProfile?.radarToken}"}`}</code>
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Email Webhook Section */}
                  <div className="p-6 bg-white/5 rounded-3xl border border-white/5 border-dashed relative overflow-hidden group">
                    <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                      <Mail size={120} className="text-rose-400" />
                    </div>
                    
                    <div className="relative z-10">
                      <div className="flex items-center gap-3 mb-4">
                        <div className="bg-rose-600 p-2.5 rounded-2xl shadow-lg">
                          <Mail size={20} className="text-white" />
                        </div>
                        <div>
                          <h4 className="font-bold text-white text-lg italic">Radar de Correos (Webhook)</h4>
                          <p className="text-xs text-slate-400 font-medium">Reenvía tus correos de banco para detección automática.</p>
                        </div>
                      </div>

                      <div className="bg-slate-950 p-4 rounded-2xl border border-white/5 mb-4">
                        <p className="text-[10px] text-slate-500 font-black uppercase tracking-widest mb-2">Email Webhook URL</p>
                        <div className="flex items-center gap-2">
                          <code className="text-[11px] text-rose-300 font-mono break-all flex-1">
                            {`${window.location.origin}/api/webhook/email`}
                          </code>
                          <button 
                            onClick={() => {
                              navigator.clipboard.writeText(`${window.location.origin}/api/webhook/email`);
                              alert("URL de Email Copiada");
                            }}
                            className="p-2 bg-white/5 hover:bg-white/10 rounded-xl transition-all"
                          >
                            <Plus size={16} />
                          </button>
                        </div>
                      </div>

                      <div className="mt-6 space-y-3">
                        <p className="text-xs text-slate-400 leading-relaxed font-medium shadow-none">
                          1. Usa un servicio de reenvío automático o reenvía manualmente.<br/>
                          2. Destino: La URL de arriba (POST).<br/>
                          3. JSON Body: <code className="text-rose-400">{`{"subject": "[asunto]", "body": "[cuerpo]", "token": "${userProfile?.radarToken}"}`}</code>
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Gmail Integration Section */}
                  <div className="p-6 bg-white/5 rounded-3xl border border-white/5 group">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="bg-rose-500 p-2.5 rounded-2xl shadow-lg">
                          <Mail size={20} className="text-white" />
                        </div>
                        <div>
                          <h4 className="font-bold text-white text-lg">Gmail Sync (Beta)</h4>
                          <p className="text-xs text-slate-400 font-medium">Lectura automática de correos de BNF e Itaú.</p>
                        </div>
                      </div>
                      <Button 
                        variant={userProfile?.gmailConnected ? "success" : "secondary"}
                        className="font-bold uppercase tracking-widest text-[10px]"
                        icon={userProfile?.gmailConnected ? ShieldCheck : ChevronRight}
                        onClick={() => alert("Función Gmail API: Requiere configurar OAuth en tu Google Cloud Console (En progreso).")}
                      >
                        {userProfile?.gmailConnected ? "Conectado" : "Conectar Gmail"}
                      </Button>
                    </div>
                  </div>
                </div>
              </CardWrapper>

              <CardWrapper title="Perfil Maestro">
                <div className="space-y-4">
                  <div className="flex items-center gap-4 p-4 bg-white/5 rounded-2xl border border-white/5">
                    <img src={user.photoURL || ''} className="w-16 h-16 rounded-3xl border-2 border-indigo-500/20" alt="Avatar" />
                    <div>
                      <h4 className="text-xl font-black text-white">{user.displayName}</h4>
                      <p className="text-sm text-slate-500">{user.email}</p>
                    </div>
                  </div>
                  <Button variant="danger" className="w-full py-4 font-bold uppercase tracking-widest text-xs" onClick={handleLogout} icon={LogOut}>
                    Cerrar Sesión del Maestro
                  </Button>
                </div>
              </CardWrapper>
            </motion.div>
          )}
        </AnimatePresence>

        {/* RECEIPT VIEWER */}
        <AnimatePresence>
          {viewingReceipt && (
            <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
              <motion.div 
                initial={{ opacity: 0 }} 
                animate={{ opacity: 1 }} 
                exit={{ opacity: 0 }} 
                onClick={() => setViewingReceipt(null)}
                className="absolute inset-0 bg-slate-900/90 backdrop-blur-md"
              />
              <motion.div 
                initial={{ opacity: 0, scale: 0.9, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: 20 }}
                className="relative bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col"
              >
                <div className="p-4 border-b border-white/5 flex items-center justify-between bg-slate-900">
                  <h3 className="font-bold text-white flex items-center gap-2 italic uppercase tracking-tighter">
                    <ImageIcon size={18} className="text-emerald-400" />
                    Comprobante de Pago
                  </h3>
                  <button onClick={() => setViewingReceipt(null)} className="p-2 hover:bg-white/5 rounded-xl transition-colors text-slate-400">
                    <X size={20} />
                  </button>
                </div>
                <div className="p-2 bg-slate-950 flex-1 overflow-auto flex items-center justify-center min-h-[400px]">
                  <img src={viewingReceipt} alt="Ticket" className="max-w-full h-auto rounded-lg shadow-2xl border border-white/5" referrerPolicy="no-referrer" />
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* MODALS */}
        <Modal isOpen={isModalOpen === 'account'} onClose={closeModal} title={editingItem ? 'Editar Cuenta' : 'Nueva Cuenta'}>
          <form onSubmit={handleSaveAccount} className="space-y-4">
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Nombre de la Cuenta</label>
              <input name="name" defaultValue={editingItem?.name} required placeholder="Ej: BNF Salario" className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold" />
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Saldo Actual (Gs)</label>
              <input type="number" name="balance" defaultValue={editingItem?.balance} required placeholder="Ej: 5000000" className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold" />
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Tipo de Activo</label>
              <select name="type" defaultValue={editingItem?.type || 'bank'} className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold appearance-none">
                <option value="bank" className="bg-slate-900 text-white">Banco (Operativo)</option>
                <option value="wallet" className="bg-slate-900 text-white">Billetera / Efectivo</option>
                <option value="savings" className="bg-slate-900 text-white">Ahorro / Cooperativa</option>
              </select>
            </div>
            <div className="pt-4 flex gap-2">
              {editingItem && (
                <Button variant="danger" type="button" onClick={() => handleDelete('accounts', editingItem.id)} className="flex-1">Eliminar</Button>
              )}
              <Button variant="primary" type="submit" className="flex-1 font-bold uppercase tracking-widest text-xs py-4">Guardar Activo</Button>
            </div>
          </form>
        </Modal>

        <Modal isOpen={isModalOpen === 'card'} onClose={closeModal} title={editingItem ? 'Editar Tarjeta' : 'Nueva Tarjeta'}>
          <form onSubmit={handleSaveCard} className="space-y-4">
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Nombre de la Tarjeta</label>
              <input name="name" defaultValue={editingItem?.name} required placeholder="Ej: Itaú Infinite" className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold" />
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Fecha de Vencimiento de Resumen</label>
              <input type="date" name="dueDate" defaultValue={editingItem?.dueDate} required className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Límite (Gs)</label>
                <input type="number" name="limit" defaultValue={editingItem?.limit} required placeholder="Ej: 10000000" className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold" />
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Deuda Actual (Gs)</label>
                <input type="number" name="currentBalance" defaultValue={editingItem?.currentBalance} required placeholder="Ej: 1500000" className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold" />
              </div>
            </div>
            <div className="pt-4 flex gap-2">
              {editingItem && (
                <Button variant="danger" type="button" onClick={() => handleDelete('cards', editingItem.id)} className="flex-1">Eliminar</Button>
              )}
              <Button variant="primary" type="submit" className="flex-1 font-bold uppercase tracking-widest text-xs py-4">Sincronizar Pasivo</Button>
            </div>
          </form>
        </Modal>

        <Modal isOpen={isModalOpen === 'envelope'} onClose={closeModal} title={editingItem ? 'Ajustar Sobre' : 'Nuevo Sobre'}>
          <form onSubmit={handleSaveEnvelope} className="space-y-4">
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Nombre del Objetivo</label>
              <input name="name" defaultValue={editingItem?.name} required placeholder="Ej: Educación hijas" className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Reservado (Gs)</label>
                <input type="number" name="currentAmount" defaultValue={editingItem?.currentAmount} required className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold" />
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Meta (Gs)</label>
                <input type="number" name="targetAmount" defaultValue={editingItem?.targetAmount} required className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold" />
              </div>
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Categoría</label>
              <input name="category" defaultValue={editingItem?.category} required className="w-full bg-slate-950/50 border border-white/5 rounded-2xl p-4 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-bold" />
            </div>
            <div className="pt-4 flex gap-2">
              {editingItem && (
                <Button variant="danger" type="button" onClick={() => handleDelete('envelopes', editingItem.id)} className="flex-1">Eliminar</Button>
              )}
              <Button variant="primary" type="submit" className="flex-1 font-bold uppercase tracking-widest text-xs py-4">Guardar Blindaje</Button>
            </div>
          </form>
        </Modal>

        <Modal isOpen={isModalOpen === 'transaction'} onClose={closeModal} title={editingItem ? 'Editar Movimiento' : 'Registro Manual'}>
          <form onSubmit={handleSaveTransaction} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase mb-1">Descripción</label>
              <input name="description" defaultValue={editingItem?.description} placeholder="Ej: Supermercado, Alquiler..." required className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase mb-1">Monto (Gs)</label>
                <input type="number" name="amount" defaultValue={editingItem ? Math.abs(editingItem.amount) : ''} required className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase mb-1">Tipo</label>
                <select name="type" defaultValue={editingItem?.type || 'expense'} className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500">
                  <option value="expense">Gasto</option>
                  <option value="income">Ingreso</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase mb-1">Cuenta</label>
                <select name="accountId" defaultValue={editingItem?.accountId} className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500">
                  {accounts.map(acc => (
                    <option key={acc.id} value={acc.id}>{acc.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase mb-1">Categoría</label>
                <input name="category" defaultValue={editingItem?.category} placeholder="Ej: Alimentación" required className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase mb-1">Etiquetas (Separadas por coma)</label>
              <input name="tags" defaultValue={editingItem?.tags?.join(', ')} placeholder="Ej: Vacaciones, Importante, Eficiencia" className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </div>

            <div className="border-t border-white/5 pt-4">
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-3">Documentación</label>
              
              <div className="grid grid-cols-1 gap-4">
                <label className="flex items-center gap-4 p-4 bg-white/5 border border-white/10 border-dashed rounded-2xl cursor-pointer hover:bg-white/10 hover:border-indigo-500/50 transition-all group">
                  <div className="p-3 bg-slate-950 rounded-xl text-slate-400 group-hover:text-indigo-400 transition-all shadow-xl group-hover:rotate-6">
                    <Camera size={20} />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-white uppercase tracking-tight">Capturar Ticket / Factura</p>
                    <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">Click para cámara o galería</p>
                  </div>
                  <input type="file" name="receipt" accept="image/*" capture="environment" className="hidden" />
                </label>

                <label className="flex items-center gap-3 cursor-pointer group p-2 rounded-xl hover:bg-white/5 transition-colors">
                  <input type="checkbox" name="hasWarranty" className="w-5 h-5 rounded-lg border-white/10 bg-white/5 text-indigo-500 focus:ring-indigo-500/50" />
                  <span className="text-sm font-bold text-slate-300 group-hover:text-white transition-colors">¿Activar Gestión de Garantía?</span>
                </label>
              </div>
              
              <div className="mt-4 space-y-4 hidden peer-checked:block has-[:checked]:block">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Vencimiento</label>
                    <input type="date" name="warrantyExpiry" className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Proveedor/Marca</label>
                    <input name="warrantyProvider" placeholder="Ej: Samsung" className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Notas de Garantía</label>
                  <input name="warrantyNotes" placeholder="Ej: En caja original con recibo" className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                </div>
              </div>
            </div>

            <div className="pt-4 flex gap-3">
              {editingItem && (
                <Button variant="danger" type="button" onClick={() => handleDelete('transactions', editingItem.id)} className="flex-1 py-4 uppercase font-black tracking-widest text-[10px]">Eliminar</Button>
              )}
              <Button variant="primary" type="submit" className="flex-[2] py-4 uppercase font-black tracking-widest text-[10px]" disabled={uploadingReceipt} icon={Check}>
                {uploadingReceipt ? "Procesando Imagen..." : (editingItem ? "Actualizar Registro" : "Registrar Operación")}
              </Button>
            </div>
          </form>
        </Modal>

        <Modal isOpen={isModalOpen === 'benefit'} onClose={closeModal} title={editingItem ? 'Editar Beneficio' : 'Nuevo Beneficio'}>
          <form onSubmit={handleSaveBenefit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase mb-1">Título de la Promo</label>
              <input name="title" defaultValue={editingItem?.title} placeholder="Ej: 25% Reintegro en Combustible" required className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase mb-1">Banco / Emisor</label>
                <input name="bank" defaultValue={editingItem?.bank} placeholder="Ej: Continental" required className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase mb-1">% Descuento</label>
                <input type="number" name="discount" defaultValue={editingItem?.discount} placeholder="25" required className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase mb-1">Días (Separados por coma)</label>
              <input name="days" defaultValue={editingItem?.days?.join(', ')} placeholder="Lunes, Viernes" className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase mb-1">Categoría</label>
              <input name="category" defaultValue={editingItem?.category} placeholder="Ej: Combustible, Super" className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase mb-1">Descripción Breve</label>
              <textarea name="description" defaultValue={editingItem?.description} placeholder="Detalles adicionales..." className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 h-20" />
            </div>
            <div className="pt-4 flex gap-2">
              {editingItem && (
                <Button variant="danger" type="button" onClick={() => handleDelete('benefits', editingItem.id)} className="flex-1">Eliminar</Button>
              )}
              <Button variant="primary" type="submit" className="flex-1">Guardar Beneficio</Button>
            </div>
          </form>
        </Modal>
      </main>

      {/* Bottom Navigation Mobile */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-slate-900/40 backdrop-blur-2xl border-t border-white/5 px-6 py-3 flex items-center justify-between z-50">
        <NavIconButton active={activeTab === 'dashboard'} onClick={() => setActiveTab('dashboard')} icon={LayoutDashboard} />
        <NavIconButton active={activeTab === 'radar'} onClick={() => setActiveTab('radar')} icon={Radar} badge={pendingTransactions.length} />
        <NavIconButton active={activeTab === 'envelopes'} onClick={() => setActiveTab('envelopes')} icon={PiggyBank} />
        <div className="relative -top-8">
          <button 
            onClick={() => setActiveTab('strategy')}
            className={cn(
              "w-14 h-14 rounded-full flex items-center justify-center shadow-2xl transition-all active:scale-90",
              activeTab === 'strategy' ? "bg-indigo-600 text-white shadow-indigo-500/40" : "bg-slate-900 text-slate-400 border border-white/10 backdrop-blur-xl"
            )}
          >
            <BrainCircuit size={28} />
          </button>
        </div>
        <NavIconButton active={activeTab === 'history'} onClick={() => setActiveTab('history')} icon={TrendingUp} />
        <NavIconButton active={activeTab === 'settings'} onClick={() => setActiveTab('settings')} icon={Settings} />
      </nav>
    </div>
  );
}

const NavItem = ({ active, onClick, icon: Icon, label, badge }: { active: boolean, onClick: () => void, icon: any, label: string, badge?: number }) => (
  <button 
    onClick={onClick}
    className={cn(
      "w-full flex items-center justify-between px-4 py-3 rounded-2xl transition-all group relative overflow-hidden",
      active ? "bg-indigo-600/10 text-white shadow-lg" : "text-slate-500 hover:text-slate-300 hover:bg-white/5"
    )}
  >
    {active && <div className="absolute left-0 top-0 bottom-0 w-1 bg-indigo-500 rounded-full" />}
    <div className="flex items-center gap-3">
      <Icon size={20} className={cn("transition-colors", active ? "text-indigo-400" : "text-slate-500 group-hover:text-slate-400")} />
      <span className={cn("text-sm font-bold tracking-tight", active ? "text-white" : "")}>{label}</span>
    </div>
    {badge ? (
      <span className="bg-indigo-600 text-[10px] font-black px-1.5 py-0.5 rounded-lg text-white shadow-xl">{badge}</span>
    ) : (
      <ChevronRight size={14} className={cn("opacity-0 transition-all", active ? "opacity-30" : "group-hover:opacity-20")} />
    )}
  </button>
);

const NavIconButton = ({ active, onClick, icon: Icon, badge }: { active: boolean, onClick: () => void, icon: any, badge?: number }) => (
  <button 
    onClick={onClick}
    className={cn(
      "relative p-3 rounded-2xl transition-all active:scale-95",
      active ? "text-indigo-400" : "text-slate-500 hover:text-slate-300"
    )}
  >
    <Icon size={24} />
    {badge ? (
      <span className="absolute top-2 right-2 w-2 h-2 bg-indigo-500 rounded-full border border-slate-950"></span>
    ) : null}
    {active && (
      <motion.div 
        layoutId="active-nav-bg"
        className="absolute inset-0 bg-indigo-500/10 -z-10 rounded-2xl"
      />
    )}
  </button>
);

const Modal = ({ isOpen, onClose, title, children }: { isOpen: boolean, onClose: () => void, title: string, children: React.ReactNode }) => (
  <AnimatePresence>
    {isOpen && (
          <div className="absolute inset-0 z-[100] flex items-center justify-center p-4">
        <motion.div 
          initial={{ opacity: 0 }} 
          animate={{ opacity: 1 }} 
          exit={{ opacity: 0 }} 
          onClick={onClose}
          className="absolute inset-0 bg-slate-950/60 backdrop-blur-md"
        />
        <motion.div 
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="relative bg-slate-900/40 backdrop-blur-2xl border border-white/5 shadow-2xl w-full max-w-md overflow-hidden rounded-3xl"
        >
          <div className="p-6 border-b border-white/5 flex items-center justify-between">
            <h3 className="text-xl font-bold text-white">{title}</h3>
            <button onClick={onClose} className="p-2 hover:bg-white/5 rounded-xl transition-colors text-slate-400 hover:text-white">
              <LogOut size={20} className="rotate-180" />
            </button>
          </div>
          <div className="p-6 max-h-[80vh] overflow-y-auto">
            {children}
          </div>
        </motion.div>
      </div>
    )}
  </AnimatePresence>
);
