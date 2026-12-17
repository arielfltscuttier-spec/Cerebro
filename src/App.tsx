import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Bell,
  BrainCircuit,
  Calendar,
  ChevronRight,
  HandCoins,
  LayoutDashboard,
  Loader2,
  LogOut,
  MessageCircle,
  PiggyBank,
  Plus,
  Radar,
  Settings,
  TrendingUp,
  Wallet,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { format, parseISO, startOfMonth, subMonths } from 'date-fns';
import { auth, db } from './lib/firebase';
import { cn, DEFAULT_FX_RATES, nextDueDate, normalizeCurrency, toPYG } from './lib/format';
import {
  getBrowserNotificationPermission,
  getBudgetAlerts,
  getDailyTip,
  getDueAlerts,
  getMonthlyExpensesByCategory,
  getMonthlyExpensesByMerchant,
  isBrowserNotificationsEnabled,
  isBrowserNotificationSupported,
  normalizeText,
  notifyTodayAndTomorrowDues,
  setBrowserNotificationsEnabled,
} from './lib/alerts';
import { detectSubscriptions, type DetectedSubscription } from './lib/subscriptions';
import { calculateEndOfMonthProjection } from './lib/projection';
import {
  accountHasTransactions,
  confirmPendingTransaction,
  contributeToSavingsGoal,
  createManualPendingTransaction,
  createUserProfile,
  deletePhoto,
  deleteRecord,
  discardInboundMessage,
  ensureCurrentMonthNetWorthSnapshot,
  fetchOlderTransactionsPage,
  handleFirestoreError,
  loadSampleUserData,
  markRecurringPaymentPaid,
  recordDebtPayment,
  regenerateUserRadarToken,
  rejectPendingTransaction,
  saveAccount,
  saveAsset,
  saveBenefit,
  saveBudget,
  saveCard,
  saveDebt,
  saveEnvelope,
  saveGroceryReceipt,
  saveRecurringPayment,
  saveSavingsGoal,
  saveTransaction,
  saveWalletDocument,
  saveWalletShortcuts,
  uploadReceiptImage,
  type AccountPayload,
  type AssetPayload,
  type BenefitPayload,
  type BudgetPayload,
  type CardPayload,
  type ConfirmPendingOptions,
  type DebtPayload,
  type EnvelopePayload,
  type RecurringPaymentPayload,
  type SaveGroceryReceiptPayload,
  type SavingsGoalPayload,
  type TransactionPayload,
  type WalletDocumentPayload,
} from './lib/services';
import type {
  Account,
  ActiveTab,
  ActiveWarranty,
  Asset,
  Benefit,
  Budget,
  Card,
  ConfirmDialogState,
  Debt,
  DebtDirection,
  DeletableCollection,
  Envelope,
  FinanceChatMessage,
  FxRates,
  GroceryReceipt,
  ImportFinancialResponse,
  InboundMessage,
  ModalState,
  NetWorthSnapshot,
  ParsedReceiptResponse,
  PendingTransaction,
  RecurringPayment,
  SavingsGoal,
  ToastMessage,
  Transaction,
  UserProfile,
  WalletDocument,
  WalletShortcutsConfig,
} from './types';
import { Button } from './components/ui/Button';
import { ToastContainer } from './components/ui/ToastContainer';
import { ConfirmModal } from './components/ui/ConfirmModal';
import { MobileNav } from './components/ui/MobileNav';
import { DashboardTab } from './components/tabs/DashboardTab';
import { AccountModal } from './components/modals/AccountModal';
import { AssetModal } from './components/modals/AssetModal';
import { CardModal } from './components/modals/CardModal';
import { EnvelopeModal } from './components/modals/EnvelopeModal';
import { BudgetModal } from './components/modals/BudgetModal';
import { BenefitModal } from './components/modals/BenefitModal';
import { RecurringPaymentModal } from './components/modals/RecurringPaymentModal';
import { ReceiptViewerModal } from './components/modals/ReceiptViewerModal';

const RadarTab = lazy(() =>
  import('./components/tabs/RadarTab').then((m) => ({ default: m.RadarTab }))
);
const EnvelopesTab = lazy(() =>
  import('./components/tabs/EnvelopesTab').then((m) => ({ default: m.EnvelopesTab }))
);
const HistoryTab = lazy(() =>
  import('./components/tabs/HistoryTab').then((m) => ({ default: m.HistoryTab }))
);
const ControlTab = lazy(() =>
  import('./components/tabs/ControlTab').then((m) => ({ default: m.ControlTab }))
);
const DebtsTab = lazy(() =>
  import('./components/tabs/DebtsTab').then((m) => ({ default: m.DebtsTab }))
);
const SettingsTab = lazy(() =>
  import('./components/tabs/SettingsTab').then((m) => ({ default: m.SettingsTab }))
);
const StrategyTab = lazy(() => import('./components/tabs/StrategyTab'));
const SupermarketTab = lazy(() => import('./components/tabs/SupermarketTab'));
const AskTab = lazy(() => import('./components/tabs/AskTab'));
const WalletTab = lazy(() => import('./components/tabs/WalletTab'));

const SavingsGoalModal = lazy(() =>
  import('./components/modals/SavingsGoalModal').then((m) => ({ default: m.SavingsGoalModal }))
);
const DebtModal = lazy(() =>
  import('./components/modals/DebtModal').then((m) => ({ default: m.DebtModal }))
);
const TransactionModal = lazy(() =>
  import('./components/modals/TransactionModal').then((m) => ({ default: m.TransactionModal }))
);
const DocumentModal = lazy(() =>
  import('./components/modals/DocumentModal').then((m) => ({ default: m.DocumentModal }))
);
const DocumentPhotoViewerModal = lazy(() =>
  import('./components/modals/DocumentPhotoViewerModal').then((m) => ({
    default: m.DocumentPhotoViewerModal,
  }))
);
const BarcodeFullscreenModal = lazy(() =>
  import('./components/modals/BarcodeFullscreenModal').then((m) => ({
    default: m.BarcodeFullscreenModal,
  }))
);
const ImportFromScreenshotModal = lazy(() =>
  import('./components/modals/ImportFromScreenshotModal').then((m) => ({
    default: m.ImportFromScreenshotModal,
  }))
);

const TabLoadingFallback: React.FC<{ label?: string }> = ({ label = 'Cargando...' }) => (
  <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-500">
    <Loader2 size={22} className="animate-spin text-indigo-400" />
    <span className="text-xs font-black uppercase tracking-widest">{label}</span>
  </div>
);

const ModalLoadingFallback: React.FC = () => (
  <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 backdrop-blur-sm">
    <div className="flex items-center gap-2.5 rounded-2xl bg-slate-900/90 border border-white/10 px-5 py-3 text-xs font-black uppercase tracking-widest text-slate-300 shadow-2xl">
      <Loader2 size={16} className="animate-spin text-indigo-400" />
      <span>Cargando...</span>
    </div>
  </div>
);

function formatAuthError(error: unknown): string {
  const errObj = error as { code?: string; message?: string } | null;
  const code = errObj?.code || '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Se cerró la ventana de inicio de sesión antes de completar el acceso.';
    case 'auth/popup-blocked':
      return 'El navegador bloqueó la ventana emergente. Habilita las ventanas emergentes e intenta nuevamente.';
    case 'auth/cancelled-popup-request':
      return 'Ya hay una solicitud de inicio de sesión en curso. Intenta nuevamente.';
    case 'auth/network-request-failed':
      return 'No se pudo conectar con Google. Verifica tu conexión a internet.';
    case 'auth/unauthorized-domain':
      return 'Este dominio no está autorizado para iniciar sesión con Google.';
    default:
      return errObj?.message
        ? `No se pudo iniciar sesión: ${errObj.message}`
        : 'Ocurrió un error inesperado al iniciar sesión con Google.';
  }
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');

  // Data States
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [netWorthSnapshots, setNetWorthSnapshots] = useState<NetWorthSnapshot[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [envelopes, setEnvelopes] = useState<Envelope[]>([]);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [windowTransactions, setWindowTransactions] = useState<Transaction[]>([]);
  const [olderTransactions, setOlderTransactions] = useState<Transaction[]>([]);
  const [olderTransactionsCursor, setOlderTransactionsCursor] =
    useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMoreOlderTransactions, setHasMoreOlderTransactions] = useState(true);
  const [isLoadingMoreTransactions, setIsLoadingMoreTransactions] = useState(false);
  const [pendingTransactions, setPendingTransactions] = useState<PendingTransaction[]>([]);
  const [inboundMessages, setInboundMessages] = useState<InboundMessage[]>([]);
  const [benefits, setBenefits] = useState<Benefit[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [recurringPayments, setRecurringPayments] = useState<RecurringPayment[]>([]);
  const [groceryReceipts, setGroceryReceipts] = useState<GroceryReceipt[]>([]);
  const [walletDocuments, setWalletDocuments] = useState<WalletDocument[]>([]);
  const [fxRates, setFxRates] = useState<FxRates>(DEFAULT_FX_RATES);
  const [accountsLoaded, setAccountsLoaded] = useState(false);
  const [assetsLoaded, setAssetsLoaded] = useState(false);
  const [debtsLoaded, setDebtsLoaded] = useState(false);
  const [documentsLoaded, setDocumentsLoaded] = useState(false);
  const [savingsGoalsLoaded, setSavingsGoalsLoaded] = useState(false);
  const [snapshotsLoaded, setSnapshotsLoaded] = useState(false);
  const [cardsLoaded, setCardsLoaded] = useState(false);
  const [recurringLoaded, setRecurringLoaded] = useState(false);
  const [fxLoaded, setFxLoaded] = useState(false);
  const [isLoadingSampleData, setIsLoadingSampleData] = useState(false);
  const [sampleDataLoaded, setSampleDataLoaded] = useState(false);
  const [isRegeneratingToken, setIsRegeneratingToken] = useState(false);
  const snapshotCheckedRef = useRef<string | null>(null);
  const handledShowParamRef = useRef(false);

  // Browser notification state
  const [browserNotificationsEnabled, setBrowserNotificationsEnabledState] = useState<boolean>(() =>
    isBrowserNotificationsEnabled()
  );
  const [browserNotificationPermission, setBrowserNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => getBrowserNotificationPermission());

  // UI & Notification States
  const [appError, setAppError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [modalState, setModalState] = useState<ModalState>(null);
  const [mountedLazyModals, setMountedLazyModals] = useState<
    Partial<Record<'savings_goal' | 'debt' | 'transaction' | 'document', boolean>>
  >({});
  const [recurringPrefill, setRecurringPrefill] = useState<Partial<RecurringPaymentPayload> | null>(
    null
  );
  const [debtDefaultDirection, setDebtDefaultDirection] = useState<DebtDirection>('i_owe');
  const [viewingReceipt, setViewingReceipt] = useState<string | null>(null);
  const [viewingDocumentPhotos, setViewingDocumentPhotos] = useState<WalletDocument | null>(null);
  const [fullscreenBarcodeDoc, setFullscreenBarcodeDoc] = useState<WalletDocument | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  useEffect(() => {
    const type = modalState?.type;
    if (
      type === 'savings_goal' ||
      type === 'debt' ||
      type === 'transaction' ||
      type === 'document'
    ) {
      setMountedLazyModals((prev) => (prev[type] ? prev : { ...prev, [type]: true }));
    }
  }, [modalState?.type]);

  // AI States
  const [aiStrategy, setAiStrategy] = useState<string | null>(null);
  const [isGeneratingStrategy, setIsGeneratingStrategy] = useState(false);
  const [chatMessages, setChatMessages] = useState<FinanceChatMessage[]>([]);
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [manualScanText, setManualScanText] = useState('');
  const [isScanningManual, setIsScanningManual] = useState(false);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, variant: ToastMessage['variant'] = 'info') => {
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`;
      setToasts((prev) => [...prev, { id, message, variant }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const closeModal = useCallback(() => {
    setModalState(null);
    setRecurringPrefill(null);
  }, []);

  // Active 3-month transaction window start (1st day of the month 3 months ago)
  const transactionsWindowStart = useMemo(
    () => format(startOfMonth(subMonths(new Date(), 3)), 'yyyy-MM-dd'),
    []
  );

  // Merge live 3-month window transactions with paginated older transactions (deduplicated)
  const allTransactions = useMemo(() => {
    if (olderTransactions.length === 0) return windowTransactions;
    const seen = new Set(windowTransactions.map((t) => t.id));
    const merged = [...windowTransactions];
    for (const tx of olderTransactions) {
      if (!seen.has(tx.id)) {
        seen.add(tx.id);
        merged.push(tx);
      }
    }
    return merged;
  }, [windowTransactions, olderTransactions]);

  // Derived data (derive recent 10 via slice)
  const recentTransactions = useMemo(() => allTransactions.slice(0, 10), [allTransactions]);

  const activeWarranties = useMemo<ActiveWarranty[]>(
    () =>
      allTransactions
        .filter((t): t is Transaction & { warranty: NonNullable<Transaction['warranty']> } =>
          Boolean(t.warranty?.expiryDate)
        )
        .map((t) => ({
          ...t.warranty,
          item: t.description,
          transactionId: t.id,
          datePurchased: t.date,
        })),
    [allTransactions]
  );

  const dueAlerts = useMemo(
    () => getDueAlerts(cards, recurringPayments, fxRates, new Date(), debts, walletDocuments),
    [cards, recurringPayments, fxRates, debts, walletDocuments]
  );

  const financialDueAlertsCount = useMemo(
    () => dueAlerts.filter((a) => a.kind !== 'document').length,
    [dueAlerts]
  );

  const documentDueAlertsCount = useMemo(
    () => dueAlerts.filter((a) => a.kind === 'document').length,
    [dueAlerts]
  );

  const favoriteDocument = useMemo(
    () =>
      walletDocuments.find((d) => d.isFavorite && Boolean(d.barcodeValue?.trim())) ||
      walletDocuments.find((d) => d.isFavorite) ||
      null,
    [walletDocuments]
  );

  const budgetAlerts = useMemo(
    () => getBudgetAlerts(budgets, allTransactions, fxRates),
    [budgets, allTransactions, fxRates]
  );

  const detectedSubscriptions = useMemo(
    () => detectSubscriptions(allTransactions, fxRates),
    [allTransactions, fxRates]
  );

  const subscriptionAlerts = useMemo(
    () => detectedSubscriptions.filter((sub) => sub.hasPriceIncrease),
    [detectedSubscriptions]
  );

  const dailyTip = useMemo(
    () => getDailyTip(allTransactions, benefits, fxRates),
    [allTransactions, benefits, fxRates]
  );

  const endOfMonthProjection = useMemo(
    () =>
      calculateEndOfMonthProjection({
        accounts,
        cards,
        recurringPayments,
        debts,
        allTransactions,
        fxRates,
      }),
    [accounts, cards, recurringPayments, debts, allTransactions, fxRates]
  );

  // Daily browser notifications on app open for today/tomorrow dues
  useEffect(() => {
    if (
      !user ||
      !cardsLoaded ||
      !recurringLoaded ||
      !debtsLoaded ||
      !documentsLoaded ||
      !browserNotificationsEnabled
    ) {
      return;
    }
    notifyTodayAndTomorrowDues(dueAlerts);
  }, [
    user,
    cardsLoaded,
    recurringLoaded,
    debtsLoaded,
    documentsLoaded,
    browserNotificationsEnabled,
    dueAlerts,
  ]);

  // Handle direct deep-link ?show=doc-{id} to open barcode fullscreen immediately
  useEffect(() => {
    if (!user || !documentsLoaded || handledShowParamRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const showParam = params.get('show');
    if (!showParam || !showParam.startsWith('doc-')) return;

    handledShowParamRef.current = true;
    const targetId = showParam.slice(4).trim();
    if (!targetId) return;

    const matched = walletDocuments.find((d) => d.id === targetId);
    if (!matched) {
      showToast('No se encontró el documento indicado en el acceso directo.', 'info');
      return;
    }

    if (matched.barcodeValue?.trim()) {
      setFullscreenBarcodeDoc(matched);
    } else {
      setViewingDocumentPhotos(matched);
    }
  }, [user, documentsLoaded, walletDocuments, showToast]);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setIsAuthReady(true);
      if (currentUser) {
        setLoginError(null);
      } else {
        setUserProfile(null);
        setAccounts([]);
        setAssets([]);
        setNetWorthSnapshots([]);
        setCards([]);
        setEnvelopes([]);
        setSavingsGoals([]);
        setDebts([]);
        setWindowTransactions([]);
        setOlderTransactions([]);
        setOlderTransactionsCursor(null);
        setHasMoreOlderTransactions(true);
        setIsLoadingMoreTransactions(false);
        setPendingTransactions([]);
        setInboundMessages([]);
        setBenefits([]);
        setBudgets([]);
        setRecurringPayments([]);
        setGroceryReceipts([]);
        setWalletDocuments([]);
        setFxRates(DEFAULT_FX_RATES);
        setAccountsLoaded(false);
        setAssetsLoaded(false);
        setDebtsLoaded(false);
        setDocumentsLoaded(false);
        setSavingsGoalsLoaded(false);
        setSnapshotsLoaded(false);
        setCardsLoaded(false);
        setRecurringLoaded(false);
        setFxLoaded(false);
        setSampleDataLoaded(false);
        setChatMessages([]);
        setViewingDocumentPhotos(null);
        setFullscreenBarcodeDoc(null);
        snapshotCheckedRef.current = null;
        handledShowParamRef.current = false;
      }
    });
    return () => unsubscribe();
  }, []);

  // Fetch FX rates once per session when authenticated
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setFxLoaded(false);

    (async () => {
      try {
        const idToken = await user.getIdToken();
        const res = await fetch('/api/fx', {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (!res.ok) return;
        const data = (await res.json()) as Partial<FxRates>;
        if (
          !cancelled &&
          typeof data.USD === 'number' &&
          Number.isFinite(data.USD) &&
          data.USD > 0 &&
          typeof data.BRL === 'number' &&
          Number.isFinite(data.BRL) &&
          data.BRL > 0
        ) {
          setFxRates({
            USD: data.USD,
            BRL: data.BRL,
            updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
          });
        }
      } catch (err) {
        console.error('FX fetch failed:', err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled) {
          setFxLoaded(true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user]);

  // Firestore Real-time Sync (deduplicated transactions subscription)
  useEffect(() => {
    if (!user) return;
    setAppError(null);
    setAccountsLoaded(false);
    setAssetsLoaded(false);
    setDebtsLoaded(false);
    setDocumentsLoaded(false);
    setSavingsGoalsLoaded(false);
    setSnapshotsLoaded(false);
    setCardsLoaded(false);
    setRecurringLoaded(false);
    setOlderTransactions([]);
    setOlderTransactionsCursor(null);
    setHasMoreOlderTransactions(true);
    setIsLoadingMoreTransactions(false);

    const qAccounts = query(collection(db, 'accounts'), where('ownerId', '==', user.uid));
    const qAssets = query(collection(db, 'assets'), where('ownerId', '==', user.uid));
    const qSnapshots = query(
      collection(db, 'net_worth_snapshots'),
      where('ownerId', '==', user.uid)
    );
    const qCards = query(collection(db, 'cards'), where('ownerId', '==', user.uid));
    const qEnvelopes = query(collection(db, 'envelopes'), where('ownerId', '==', user.uid));
    const qSavingsGoals = query(collection(db, 'savings_goals'), where('ownerId', '==', user.uid));
    const qDebts = query(collection(db, 'debts'), where('ownerId', '==', user.uid));
    const qAllTransactions = query(
      collection(db, 'transactions'),
      where('ownerId', '==', user.uid),
      where('date', '>=', transactionsWindowStart),
      orderBy('date', 'desc')
    );
    const qPending = query(
      collection(db, 'pending_transactions'),
      where('ownerId', '==', user.uid),
      where('status', '==', 'pending')
    );
    const qBenefits = query(collection(db, 'benefits'), where('ownerId', '==', user.uid));
    const qBudgets = query(collection(db, 'budgets'), where('ownerId', '==', user.uid));
    const qRecurring = query(
      collection(db, 'recurring_payments'),
      where('ownerId', '==', user.uid)
    );
    const qGroceryReceipts = query(
      collection(db, 'grocery_receipts'),
      where('ownerId', '==', user.uid)
    );
    const qDocuments = query(collection(db, 'documents'), where('ownerId', '==', user.uid));
    const qInboundMessages = query(
      collection(db, 'inbound_messages'),
      where('ownerId', '==', user.uid),
      orderBy('receivedAt', 'desc'),
      limit(50)
    );
    const userDocRef = doc(db, 'users', user.uid);

    const unsubProfile = onSnapshot(
      userDocRef,
      (snap) => {
        if (snap.exists()) {
          setUserProfile(snap.data() as UserProfile);
        } else {
          createUserProfile(user).catch((err) =>
            handleFirestoreError(err, 'create', `users/${user.uid}`, user, setAppError)
          );
        }
      },
      (err) => handleFirestoreError(err, 'get', `users/${user.uid}`, user, setAppError)
    );

    const unsubAccounts = onSnapshot(
      qAccounts,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Account);
        setAccounts(list);
        setAccountsLoaded(true);
      },
      (err) => {
        setAccountsLoaded(true);
        handleFirestoreError(err, 'list', 'accounts', user, setAppError);
      }
    );

    const unsubAssets = onSnapshot(
      qAssets,
      (snap) => {
        setAssets(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Asset));
        setAssetsLoaded(true);
      },
      (err) => {
        setAssetsLoaded(true);
        handleFirestoreError(err, 'list', 'assets', user, setAppError);
      }
    );

    const unsubSnapshots = onSnapshot(
      qSnapshots,
      (snap) => {
        setNetWorthSnapshots(
          snap.docs.map((d) => ({ id: d.id, ...d.data() }) as NetWorthSnapshot)
        );
        setSnapshotsLoaded(true);
      },
      (err) => {
        setSnapshotsLoaded(true);
        handleFirestoreError(err, 'list', 'net_worth_snapshots', user, setAppError);
      }
    );

    const unsubCards = onSnapshot(
      qCards,
      (snap) => {
        setCards(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Card));
        setCardsLoaded(true);
      },
      (err) => {
        setCardsLoaded(true);
        handleFirestoreError(err, 'list', 'cards', user, setAppError);
      }
    );

    const unsubEnvelopes = onSnapshot(
      qEnvelopes,
      (snap) => setEnvelopes(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Envelope)),
      (err) => handleFirestoreError(err, 'list', 'envelopes', user, setAppError)
    );

    const unsubSavingsGoals = onSnapshot(
      qSavingsGoals,
      (snap) => {
        setSavingsGoals(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as SavingsGoal));
        setSavingsGoalsLoaded(true);
      },
      (err) => {
        setSavingsGoalsLoaded(true);
        handleFirestoreError(err, 'list', 'savings_goals', user, setAppError);
      }
    );

    const unsubDebts = onSnapshot(
      qDebts,
      (snap) => {
        setDebts(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Debt));
        setDebtsLoaded(true);
      },
      (err) => {
        setDebtsLoaded(true);
        handleFirestoreError(err, 'list', 'debts', user, setAppError);
      }
    );

    const unsubAllTransactions = onSnapshot(
      qAllTransactions,
      (snap) =>
        setWindowTransactions(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Transaction)),
      (err) => handleFirestoreError(err, 'list', 'transactions', user, setAppError)
    );

    const unsubPending = onSnapshot(
      qPending,
      (snap) =>
        setPendingTransactions(
          snap.docs.map((d) => ({ id: d.id, ...d.data() }) as PendingTransaction)
        ),
      (err) => handleFirestoreError(err, 'list', 'pending_transactions', user, setAppError)
    );

    const unsubBenefits = onSnapshot(
      qBenefits,
      (snap) => setBenefits(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Benefit)),
      (err) => handleFirestoreError(err, 'list', 'benefits', user, setAppError)
    );

    const unsubBudgets = onSnapshot(
      qBudgets,
      (snap) => setBudgets(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Budget)),
      (err) => handleFirestoreError(err, 'list', 'budgets', user, setAppError)
    );

    const unsubRecurring = onSnapshot(
      qRecurring,
      (snap) => {
        setRecurringPayments(
          snap.docs.map((d) => ({ id: d.id, ...d.data() }) as RecurringPayment)
        );
        setRecurringLoaded(true);
      },
      (err) => {
        setRecurringLoaded(true);
        handleFirestoreError(err, 'list', 'recurring_payments', user, setAppError);
      }
    );

    const unsubGroceryReceipts = onSnapshot(
      qGroceryReceipts,
      (snap) => {
        setGroceryReceipts(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as GroceryReceipt));
      },
      (err) => handleFirestoreError(err, 'list', 'grocery_receipts', user, setAppError)
    );

    const unsubDocuments = onSnapshot(
      qDocuments,
      (snap) => {
        setWalletDocuments(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as WalletDocument));
        setDocumentsLoaded(true);
      },
      (err) => {
        setDocumentsLoaded(true);
        handleFirestoreError(err, 'list', 'documents', user, setAppError);
      }
    );

    const unsubInboundMessages = onSnapshot(
      qInboundMessages,
      (snap) => {
        setInboundMessages(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as InboundMessage));
      },
      (err) => handleFirestoreError(err, 'list', 'inbound_messages', user, setAppError)
    );

    return () => {
      unsubProfile();
      unsubAccounts();
      unsubAssets();
      unsubSnapshots();
      unsubCards();
      unsubEnvelopes();
      unsubSavingsGoals();
      unsubDebts();
      unsubAllTransactions();
      unsubPending();
      unsubBenefits();
      unsubBudgets();
      unsubRecurring();
      unsubGroceryReceipts();
      unsubDocuments();
      unsubInboundMessages();
    };
  }, [user, transactionsWindowStart]);

  const handleLoadMoreTransactions = async () => {
    if (!user || isLoadingMoreTransactions || !hasMoreOlderTransactions) return;
    setIsLoadingMoreTransactions(true);
    try {
      const page = await fetchOlderTransactionsPage(
        user.uid,
        transactionsWindowStart,
        olderTransactionsCursor,
        100
      );
      setOlderTransactions((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        const next = [...prev];
        for (const tx of page.transactions) {
          if (!seen.has(tx.id)) {
            seen.add(tx.id);
            next.push(tx);
          }
        }
        return next;
      });
      setOlderTransactionsCursor(page.lastDoc);
      setHasMoreOlderTransactions(page.hasMore);
      if (page.transactions.length === 0) {
        showToast('No hay más transacciones anteriores para cargar.', 'info');
      }
    } catch (err) {
      handleFirestoreError(err, 'list', 'transactions', user, (msg) => {
        setAppError(msg);
        showToast(msg, 'error');
      });
    } finally {
      setIsLoadingMoreTransactions(false);
    }
  };

  // Auth Actions
  const handleLogin = async () => {
    if (isLoggingIn) return;
    setLoginError(null);
    setIsLoggingIn(true);
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      setLoginError(formatAuthError(error));
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      setActiveTab('dashboard');
    } catch (error) {
      showToast(formatAuthError(error), 'error');
    }
  };

  // Profile & Sample Data Actions
  const handleRegenerateRadarToken = async () => {
    if (!user || isRegeneratingToken) return;
    setIsRegeneratingToken(true);
    setAppError(null);
    try {
      await regenerateUserRadarToken(user.uid);
      showToast('Token del Radar regenerado correctamente.', 'success');
    } catch (err) {
      handleFirestoreError(err, 'update', `users/${user.uid}`, user, (msg) => {
        setAppError(msg);
        showToast(msg, 'error');
      });
    } finally {
      setIsRegeneratingToken(false);
    }
  };

  const handleSaveWalletShortcuts = async (shortcuts: WalletShortcutsConfig) => {
    if (!user) return;
    setAppError(null);
    try {
      await saveWalletShortcuts(user.uid, shortcuts);
      showToast('Accesos rápidos de Billetera guardados.', 'success');
    } catch (err) {
      handleFirestoreError(err, 'update', `users/${user.uid}`, user, (msg) => {
        setAppError(msg);
        showToast(msg, 'error');
      });
    }
  };

  const handleSaveDocument = async (
    payload: WalletDocumentPayload,
    existingItem?: WalletDocument | null
  ): Promise<string | null> => {
    if (!user) return 'Sesión no disponible.';
    try {
      await saveWalletDocument(user.uid, payload, existingItem);
      closeModal();
      showToast(existingItem ? 'Documento actualizado.' : 'Documento guardado.', 'success');
      return null;
    } catch (err) {
      let msg = 'No se pudo guardar el documento.';
      handleFirestoreError(err, 'write', 'documents', user, (m) => {
        msg = m;
      });
      return msg;
    }
  };

  const handleLoadSampleData = async () => {
    if (!user || isLoadingSampleData || sampleDataLoaded || accounts.length > 0) return;
    setIsLoadingSampleData(true);
    setAppError(null);
    try {
      const created = await loadSampleUserData(user.uid);
      setSampleDataLoaded(true);
      if (created) {
        showToast('Datos de ejemplo cargados en tu fortaleza.', 'success');
      }
    } catch (err) {
      handleFirestoreError(err, 'write', 'sample_data', user, (msg) => {
        setAppError(msg);
        showToast(msg, 'error');
      });
    } finally {
      setIsLoadingSampleData(false);
    }
  };

  // CRUD Save Handlers (delegated to services.ts)
  const handleSaveAccount = async (
    payload: AccountPayload,
    existingId?: string
  ): Promise<string | null> => {
    if (!user) return 'Sesión no disponible.';
    try {
      await saveAccount(user.uid, payload, existingId);
      closeModal();
      showToast(existingId ? 'Cuenta actualizada.' : 'Cuenta creada.', 'success');
      return null;
    } catch (err) {
      let msg = 'No se pudo guardar la cuenta.';
      handleFirestoreError(err, 'write', 'accounts', user, (m) => {
        msg = m;
      });
      return msg;
    }
  };

  const handleSaveAsset = async (
    payload: AssetPayload,
    existingItem?: Asset | null
  ): Promise<string | null> => {
    if (!user) return 'Sesión no disponible.';
    try {
      await saveAsset(user.uid, payload, existingItem);
      closeModal();
      showToast(existingItem ? 'Activo actualizado.' : 'Activo guardado.', 'success');
      return null;
    } catch (err) {
      let msg = 'No se pudo guardar el activo.';
      handleFirestoreError(err, 'write', 'assets', user, (m) => {
        msg = m;
      });
      return msg;
    }
  };

  const handleToggleBrowserNotifications = async () => {
    if (!isBrowserNotificationSupported()) {
      showToast('Este navegador no soporta notificaciones.', 'error');
      return;
    }

    if (browserNotificationsEnabled) {
      setBrowserNotificationsEnabled(false);
      setBrowserNotificationsEnabledState(false);
      showToast('Notificaciones del navegador desactivadas.', 'info');
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      setBrowserNotificationPermission(permission);
      if (permission === 'granted') {
        setBrowserNotificationsEnabled(true);
        setBrowserNotificationsEnabledState(true);
        const sent = notifyTodayAndTomorrowDues(dueAlerts);
        showToast(
          sent > 0
            ? `Notificaciones activadas (${sent} aviso${sent === 1 ? '' : 's'} enviado${sent === 1 ? '' : 's'} hoy).`
            : 'Notificaciones del navegador activadas.',
          'success'
        );
      } else if (permission === 'denied') {
        setBrowserNotificationsEnabled(false);
        setBrowserNotificationsEnabledState(false);
        showToast('Permiso de notificaciones denegado por el navegador.', 'error');
      } else {
        showToast('No se otorgó permiso para notificaciones.', 'info');
      }
    } catch {
      showToast('No se pudo solicitar el permiso de notificaciones.', 'error');
    }
  };

  const handleSaveCard = async (
    payload: CardPayload,
    existingItem?: Card | null
  ): Promise<string | null> => {
    if (!user) return 'Sesión no disponible.';
    try {
      await saveCard(user.uid, payload, existingItem);
      closeModal();
      showToast(existingItem ? 'Tarjeta actualizada.' : 'Tarjeta registrada.', 'success');
      return null;
    } catch (err) {
      let msg = 'No se pudo guardar la tarjeta.';
      handleFirestoreError(err, 'write', 'cards', user, (m) => {
        msg = m;
      });
      return msg;
    }
  };

  const handleSaveRecurringPayment = async (
    payload: RecurringPaymentPayload,
    existingItem?: RecurringPayment | null
  ): Promise<string | null> => {
    if (!user) return 'Sesión no disponible.';
    try {
      await saveRecurringPayment(user.uid, payload, existingItem);
      closeModal();
      showToast(
        existingItem ? 'Pago recurrente actualizado.' : 'Pago recurrente guardado.',
        'success'
      );
      return null;
    } catch (err) {
      let msg = 'No se pudo guardar el pago recurrente.';
      handleFirestoreError(err, 'write', 'recurring_payments', user, (m) => {
        msg = m;
      });
      return msg;
    }
  };

  const handleMarkRecurringPaid = async (
    payment: RecurringPayment,
    accountId: string
  ): Promise<void> => {
    if (!user) return;
    setAppError(null);
    try {
      await markRecurringPaymentPaid(user.uid, payment, accountId, accounts, fxRates);
      showToast(`"${payment.name}" marcado como pagado y descontado de la cuenta.`, 'success');
    } catch (err) {
      handleFirestoreError(err, 'write', 'recurring_payments', user, (msg) => {
        setAppError(msg);
        showToast(msg, 'error');
      });
    }
  };

  const handleSaveEnvelope = async (
    payload: EnvelopePayload,
    existingId?: string
  ): Promise<string | null> => {
    if (!user) return 'Sesión no disponible.';
    try {
      await saveEnvelope(user.uid, payload, existingId);
      closeModal();
      showToast(existingId ? 'Sobre actualizado.' : 'Sobre creado.', 'success');
      return null;
    } catch (err) {
      let msg = 'No se pudo guardar el sobre.';
      handleFirestoreError(err, 'write', 'envelopes', user, (m) => {
        msg = m;
      });
      return msg;
    }
  };

  const handleSaveSavingsGoal = async (
    payload: SavingsGoalPayload,
    existingItem?: SavingsGoal | null
  ): Promise<string | null> => {
    if (!user) return 'Sesión no disponible.';
    try {
      await saveSavingsGoal(user.uid, payload, existingItem);
      closeModal();
      showToast(existingItem ? 'Meta actualizada.' : 'Meta de ahorro creada.', 'success');
      return null;
    } catch (err) {
      let msg = 'No se pudo guardar la meta de ahorro.';
      handleFirestoreError(err, 'write', 'savings_goals', user, (m) => {
        msg = m;
      });
      return msg;
    }
  };

  const handleContributeSavingsGoal = async (goal: SavingsGoal, amount: number): Promise<void> => {
    if (!user) return;
    setAppError(null);
    try {
      await contributeToSavingsGoal(user.uid, goal, amount, accounts, fxRates);
      showToast(
        goal.accountId
          ? `Aporte registrado en "${goal.name}" y descontado de la cuenta.`
          : `Aporte registrado en "${goal.name}".`,
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, 'write', 'savings_goals', user, (msg) => {
        setAppError(msg);
        showToast(msg, 'error');
      });
    }
  };

  const handleSaveDebt = async (
    payload: DebtPayload,
    existingItem?: Debt | null
  ): Promise<string | null> => {
    if (!user) return 'Sesión no disponible.';
    try {
      await saveDebt(user.uid, payload, existingItem);
      closeModal();
      showToast(existingItem ? 'Deuda actualizada.' : 'Registro guardado.', 'success');
      return null;
    } catch (err) {
      let msg = 'No se pudo guardar la deuda.';
      handleFirestoreError(err, 'write', 'debts', user, (m) => {
        msg = m;
      });
      return msg;
    }
  };

  const handleRecordDebtPayment = async (
    debt: Debt,
    amount: number,
    accountId: string
  ): Promise<void> => {
    if (!user) return;
    setAppError(null);
    try {
      await recordDebtPayment(user.uid, debt, amount, accountId, accounts, fxRates);
      showToast(
        debt.direction === 'i_owe'
          ? `Pago registrado en "${debt.name}" y descontado de la cuenta.`
          : `Cobro registrado en "${debt.name}" y acreditado en la cuenta.`,
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, 'write', 'debts', user, (msg) => {
        setAppError(msg);
        showToast(msg, 'error');
      });
    }
  };

  const handleSaveBenefit = async (
    payload: BenefitPayload,
    existingId?: string
  ): Promise<string | null> => {
    if (!user) return 'Sesión no disponible.';
    try {
      await saveBenefit(user.uid, payload, existingId);
      closeModal();
      showToast(existingId ? 'Beneficio actualizado.' : 'Beneficio guardado.', 'success');
      return null;
    } catch (err) {
      let msg = 'No se pudo guardar el beneficio.';
      handleFirestoreError(err, 'write', 'benefits', user, (m) => {
        msg = m;
      });
      return msg;
    }
  };

  const handleSaveBudget = async (
    payload: BudgetPayload,
    existingItem?: Budget | null
  ): Promise<string | null> => {
    if (!user) return 'Sesión no disponible.';
    try {
      await saveBudget(user.uid, payload, existingItem);
      closeModal();
      showToast(existingItem ? 'Presupuesto actualizado.' : 'Presupuesto guardado.', 'success');
      return null;
    } catch (err) {
      let msg = 'No se pudo guardar el presupuesto.';
      handleFirestoreError(err, 'write', 'budgets', user, (m) => {
        msg = m;
      });
      return msg;
    }
  };

  const handleSaveTransaction = async (
    payload: Omit<TransactionPayload, 'receiptUrl'> & {
      receiptFile?: File;
      existingReceiptUrl?: string;
    },
    editingItem: Transaction | null
  ): Promise<string | null> => {
    if (!user) return 'Sesión no disponible.';
    let receiptUrl = payload.existingReceiptUrl;
    let newlyUploadedReceiptRef: string | null = null;

    if (payload.receiptFile) {
      try {
        receiptUrl = await uploadReceiptImage(user.uid, payload.receiptFile);
        newlyUploadedReceiptRef = receiptUrl;
      } catch (err) {
        console.error('Receipt upload failed:', err instanceof Error ? err.message : String(err));
        return err instanceof Error && err.message
          ? err.message
          : 'No se pudo guardar la imagen del comprobante. Inténtalo nuevamente.';
      }
    }

    try {
      await saveTransaction(
        user.uid,
        {
          amount: payload.amount,
          currency: payload.currency,
          description: payload.description,
          category: payload.category,
          merchant: payload.merchant,
          type: payload.type,
          accountId: payload.accountId,
          tags: payload.tags,
          receiptUrl,
          warranty: payload.warranty,
        },
        editingItem,
        accounts,
        cards,
        fxRates
      );
      if (
        newlyUploadedReceiptRef &&
        editingItem?.receiptUrl &&
        editingItem.receiptUrl !== newlyUploadedReceiptRef &&
        editingItem.receiptUrl.startsWith('photo:')
      ) {
        deletePhoto(editingItem.receiptUrl).catch(() => {});
      }
      if (editingItem) {
        setOlderTransactions((prev) =>
          prev.some((t) => t.id === editingItem.id)
            ? prev.map((t) =>
                t.id === editingItem.id
                  ? {
                      ...t,
                      amount: payload.amount,
                      currency: normalizeCurrency(payload.currency),
                      description: payload.description.slice(0, 200),
                      category: payload.category.slice(0, 100),
                      merchant: payload.merchant?.trim().slice(0, 100) || undefined,
                      type: payload.type,
                      accountId: payload.accountId,
                      tags: payload.tags.slice(0, 10),
                      receiptUrl: receiptUrl ?? t.receiptUrl,
                      warranty: payload.warranty,
                    }
                  : t
              )
            : prev
        );
      }
      closeModal();
      showToast(editingItem ? 'Movimiento actualizado.' : 'Movimiento registrado.', 'success');
      return null;
    } catch (err) {
      if (newlyUploadedReceiptRef) {
        deletePhoto(newlyUploadedReceiptRef).catch(() => {});
      }
      let msg = 'No se pudo guardar el movimiento.';
      handleFirestoreError(err, 'write', 'transactions', user, (m) => {
        msg = m;
      });
      return msg;
    }
  };

  const handleScanReceipt = async (
    imageBase64: string,
    mimeType: string
  ): Promise<ParsedReceiptResponse> => {
    if (!auth.currentUser) {
      throw new Error('Sesión no disponible.');
    }
    const idToken = await auth.currentUser.getIdToken();
    const response = await fetch('/api/ai/receipt', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ imageBase64, mimeType }),
    });

    if (!response.ok) {
      const errorData = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(errorData.error || `Error al leer el ticket (${response.status})`);
    }

    return (await response.json()) as ParsedReceiptResponse;
  };

  const handleAnalyzeFinancialScreenshots = async (
    images: Array<{ imageBase64: string; mimeType: string }>
  ): Promise<ImportFinancialResponse> => {
    if (!auth.currentUser) {
      throw new Error('Sesión no disponible.');
    }
    const idToken = await auth.currentUser.getIdToken();
    const response = await fetch('/api/ai/import-financial', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ images }),
    });

    if (!response.ok) {
      const errorData = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(errorData.error || `Error al analizar las capturas (${response.status})`);
    }

    return (await response.json()) as ImportFinancialResponse;
  };

  const handleImportSaveAccount = async (
    payload: AccountPayload,
    existingId?: string
  ): Promise<void> => {
    if (!user) throw new Error('Sesión no disponible.');
    await saveAccount(user.uid, payload, existingId);
  };

  const handleImportSaveCard = async (
    payload: CardPayload,
    existingItem?: Card | null
  ): Promise<void> => {
    if (!user) throw new Error('Sesión no disponible.');
    await saveCard(user.uid, payload, existingItem);
  };

  const handleImportSaveDebt = async (
    payload: DebtPayload,
    existingItem?: Debt | null
  ): Promise<void> => {
    if (!user) throw new Error('Sesión no disponible.');
    await saveDebt(user.uid, payload, existingItem);
  };

  const handleSaveGroceryReceipt = async (
    payload: SaveGroceryReceiptPayload,
    file: File
  ): Promise<boolean> => {
    if (!user) return false;
    setAppError(null);
    try {
      await saveGroceryReceipt(user.uid, payload, file, accounts, cards, fxRates);
      showToast(
        `Ticket de ${payload.merchant} guardado y gasto registrado en Supermercado.`,
        'success'
      );
      return true;
    } catch (err) {
      handleFirestoreError(err, 'write', 'grocery_receipts', user, (msg) => {
        setAppError(msg);
        showToast(msg, 'error');
      });
      return false;
    }
  };

  const handleConvertSubscriptionToRecurring = (sub: DetectedSubscription) => {
    setRecurringPrefill({
      name: sub.name,
      amount: sub.monthlyAmount,
      currency: sub.currency,
      dueDay: sub.suggestedDueDay,
      category: sub.category || 'Servicios',
      accountId:
        sub.accountId && accounts.some((a) => a.id === sub.accountId) ? sub.accountId : undefined,
      isActive: true,
    });
    setModalState({ type: 'recurring', item: null });
  };

  // Delete with custom ConfirmModal (+ account transaction check)
  const requestDelete = async (
    collectionName: DeletableCollection,
    id: string,
    label: string
  ) => {
    if (!user) return;

    let title = 'Confirmar eliminación';
    let message = `¿Seguro que deseas eliminar "${label}"? Esta acción no se puede deshacer.`;
    let confirmLabel = 'Eliminar';

    if (collectionName === 'accounts') {
      try {
        const { hasAny, knownCount } = await accountHasTransactions(
          user.uid,
          id,
          allTransactions
        );
        if (hasAny) {
          title = 'Cuenta con movimientos asociados';
          message =
            knownCount > 1
              ? `La cuenta "${label}" tiene al menos ${knownCount} transacciones registradas. Si la eliminas, esos movimientos quedarán sin una cuenta activa vinculada. ¿Deseas eliminarla igualmente?`
              : `La cuenta "${label}" tiene transacciones registradas. Si la eliminas, esos movimientos quedarán sin una cuenta activa vinculada. ¿Deseas eliminarla igualmente?`;
          confirmLabel = 'Eliminar cuenta';
        }
      } catch (err) {
        handleFirestoreError(err, 'list', 'transactions', user, (msg) => {
          showToast(msg, 'error');
        });
        return;
      }
    }

    setConfirmDialog({
      title,
      message,
      confirmLabel,
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteRecord(collectionName, id, allTransactions, accounts, cards);
          if (collectionName === 'transactions') {
            setOlderTransactions((prev) => prev.filter((t) => t.id !== id));
          }
          if (collectionName === 'documents') {
            setViewingDocumentPhotos((prev) => (prev?.id === id ? null : prev));
            setFullscreenBarcodeDoc((prev) => (prev?.id === id ? null : prev));
          }
          setConfirmDialog(null);
          closeModal();
          showToast('Registro eliminado correctamente.', 'success');
        } catch (err) {
          setConfirmDialog(null);
          handleFirestoreError(err, 'delete', `${collectionName}/${id}`, user, (msg) => {
            setAppError(msg);
            showToast(msg, 'error');
          });
        }
      },
    });
  };

  // Radar Actions
  const handleConfirmPending = async (
    pending: PendingTransaction,
    options: ConfirmPendingOptions
  ) => {
    if (!user) return;
    setAppError(null);
    try {
      await confirmPendingTransaction(user.uid, pending, options, accounts, cards, fxRates);
      showToast('Movimiento confirmado y saldo actualizado.', 'success');
    } catch (err) {
      handleFirestoreError(err, 'write', 'transactions', user, (msg) => {
        setAppError(msg);
        showToast(msg, 'error');
      });
    }
  };

  const handleRejectPending = async (id: string) => {
    if (!user) return;
    setAppError(null);
    try {
      await rejectPendingTransaction(id);
      showToast('Movimiento pendiente rechazado.', 'info');
    } catch (err) {
      handleFirestoreError(err, 'update', `pending_transactions/${id}`, user, (msg) => {
        setAppError(msg);
        showToast(msg, 'error');
      });
    }
  };

  const parseTextWithAi = async (
    text: string,
    inboundMessageId?: string
  ): Promise<{
    ignored: boolean;
    data?: {
      amount: number;
      needsAmount: boolean;
      detectedAccount: string;
      detectedCategory: string;
      merchant?: string;
      detectedAccountId?: string;
      detectedCardId?: string;
    };
  }> => {
    if (!auth.currentUser) {
      throw new Error('Sesión no disponible.');
    }
    const idToken = await auth.currentUser.getIdToken();
    const response = await fetch('/api/ai/parse', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        text,
        ...(inboundMessageId ? { inboundMessageId } : {}),
      }),
    });

    if (!response.ok) {
      const errorData = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(errorData.error || 'Error al procesar el texto');
    }

    const parsed = (await response.json()) as {
      isFinancial?: boolean;
      status?: string;
      amount?: number | null;
      needsAmount?: boolean;
      detectedAccount?: string;
      detectedCategory?: string;
      merchant?: string;
      detectedAccountId?: string;
      detectedCardId?: string;
    };

    if (parsed.isFinancial === false || parsed.status === 'ignored') {
      return { ignored: true };
    }

    const needsAmount =
      Boolean(parsed.needsAmount) ||
      parsed.amount === null ||
      parsed.amount === undefined ||
      parsed.amount === 0;

    return {
      ignored: false,
      data: {
        amount: needsAmount ? 0 : Number(parsed.amount),
        needsAmount,
        detectedAccount: parsed.detectedAccount || 'Otro',
        detectedCategory: parsed.detectedCategory || 'Varios',
        merchant:
          typeof parsed.merchant === 'string' && parsed.merchant.trim()
            ? parsed.merchant.trim()
            : undefined,
        detectedAccountId:
          typeof parsed.detectedAccountId === 'string' && parsed.detectedAccountId
            ? parsed.detectedAccountId
            : undefined,
        detectedCardId:
          typeof parsed.detectedCardId === 'string' && parsed.detectedCardId
            ? parsed.detectedCardId
            : undefined,
      },
    };
  };

  const handleManualScan = async () => {
    if (!manualScanText.trim() || !user || !auth.currentUser) return;
    setIsScanningManual(true);
    try {
      const result = await parseTextWithAi(manualScanText);

      if (result.ignored || !result.data) {
        setManualScanText('');
        showToast('La IA detectó que este texto no corresponde a un movimiento financiero.', 'info');
        return;
      }

      const parsed = result.data;
      await createManualPendingTransaction(user.uid, {
        amount: parsed.amount,
        needsAmount: parsed.needsAmount || undefined,
        rawText: manualScanText,
        detectedAccount: parsed.detectedAccount,
        detectedCategory: parsed.detectedCategory,
        merchant: parsed.merchant,
        detectedAccountId: parsed.detectedAccountId,
        detectedCardId: parsed.detectedCardId,
      });

      setManualScanText('');
      showToast(
        parsed.needsAmount
          ? 'Movimiento detectado sin monto. Completa el monto en la lista de pendientes.'
          : 'Escaneo completado. Revisa la lista de pendientes.',
        'success'
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Error desconocido';
      console.error('Manual Scan failed:', msg);
      showToast(`Error al escanear: ${msg}`, 'error');
    } finally {
      setIsScanningManual(false);
    }
  };

  const handleRetryInboundMessage = async (msg: InboundMessage) => {
    if (!user || !auth.currentUser) return;
    setAppError(null);
    try {
      const result = await parseTextWithAi(msg.text, msg.id);
      if (result.ignored || !result.data) {
        showToast('La IA determinó que este mensaje no es financiero (ignorado).', 'info');
        return;
      }

      const parsed = result.data;
      await createManualPendingTransaction(user.uid, {
        amount: parsed.amount,
        needsAmount: parsed.needsAmount || undefined,
        rawText: msg.text,
        detectedAccount: parsed.detectedAccount,
        detectedCategory: parsed.detectedCategory,
        merchant: parsed.merchant,
        detectedAccountId: parsed.detectedAccountId,
        detectedCardId: parsed.detectedCardId,
        inboundMessageId: msg.id,
      });

      showToast(
        parsed.needsAmount
          ? 'Movimiento recuperado sin monto. Completa el monto en pendientes.'
          : 'Movimiento detectado por IA y agregado a pendientes.',
        'success'
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo analizar el mensaje.';
      showToast(`Reintento IA: ${message}`, 'error');
    }
  };

  const handleDiscardInboundMessage = async (id: string) => {
    if (!user) return;
    setAppError(null);
    try {
      await discardInboundMessage(id);
      showToast('Mensaje descartado.', 'info');
    } catch (err) {
      handleFirestoreError(err, 'update', `inbound_messages/${id}`, user, (msg) => {
        setAppError(msg);
        showToast(msg, 'error');
      });
    }
  };

  const handleCreateTransactionFromMessage = async (
    payload: TransactionPayload
  ): Promise<string | null> => {
    if (!user) return 'Sesión no disponible.';
    try {
      await saveTransaction(user.uid, payload, null, accounts, cards, fxRates);
      showToast('Movimiento creado y saldo actualizado.', 'success');
      return null;
    } catch (err) {
      let msg = 'No se pudo guardar el movimiento.';
      handleFirestoreError(err, 'write', 'transactions', user, (m) => {
        msg = m;
      });
      return msg;
    }
  };

  // Financial totals (all converted to PYG using current FX rates)
  const totalCuentas = useMemo(
    () => accounts.reduce((acc, curr) => acc + toPYG(curr.balance, curr.currency, fxRates), 0),
    [accounts, fxRates]
  );
  const totalActivos = useMemo(
    () => assets.reduce((acc, curr) => acc + toPYG(curr.value, curr.currency, fxRates), 0),
    [assets, fxRates]
  );
  const totalDeuda = useMemo(
    () => cards.reduce((acc, curr) => acc + toPYG(curr.currentBalance, curr.currency, fxRates), 0),
    [cards, fxRates]
  );
  const totalDeudasIOwe = useMemo(
    () =>
      debts
        .filter((d) => d.direction === 'i_owe')
        .reduce((acc, d) => acc + toPYG(d.balance, d.currency, fxRates), 0),
    [debts, fxRates]
  );
  const totalDeudasOwedToMe = useMemo(
    () =>
      debts
        .filter((d) => d.direction === 'owed_to_me')
        .reduce((acc, d) => acc + toPYG(d.balance, d.currency, fxRates), 0),
    [debts, fxRates]
  );
  const totalMetasAhorro = useMemo(
    () =>
      savingsGoals.reduce(
        (acc, g) => acc + toPYG(g.fundedFromAccounts || 0, g.currency, fxRates),
        0
      ),
    [savingsGoals, fxRates]
  );
  const patrimonioNeto =
    totalCuentas +
    totalActivos +
    totalMetasAhorro +
    totalDeudasOwedToMe -
    totalDeuda -
    totalDeudasIOwe;
  const totalReservado = useMemo(
    () => envelopes.reduce((acc, curr) => acc + curr.currentAmount, 0),
    [envelopes]
  );
  const saldoLibreReal = totalCuentas - totalReservado;

  // Auto-upsert current month's net worth snapshot at most once per day when net worth changes
  useEffect(() => {
    if (
      !user ||
      !accountsLoaded ||
      !cardsLoaded ||
      !assetsLoaded ||
      !debtsLoaded ||
      !savingsGoalsLoaded ||
      !snapshotsLoaded ||
      !fxLoaded
    ) {
      return;
    }
    const now = new Date();
    const todayKey = format(now, 'yyyy-MM-dd');
    const currentMonthKey = format(now, 'yyyy-MM');
    const roundedNetWorth = Math.round(patrimonioNeto);
    const checkKey = `${user.uid}:${todayKey}:${roundedNetWorth}`;
    if (snapshotCheckedRef.current === checkKey) return;

    const existingSnapshot = netWorthSnapshots.find((s) => s.month === currentMonthKey);
    snapshotCheckedRef.current = checkKey;

    ensureCurrentMonthNetWorthSnapshot(
      user.uid,
      currentMonthKey,
      roundedNetWorth,
      existingSnapshot?.netWorth,
      now
    ).catch((err) => {
      console.error('Snapshot update failed:', err instanceof Error ? err.message : String(err));
    });
  }, [
    user,
    accountsLoaded,
    cardsLoaded,
    assetsLoaded,
    debtsLoaded,
    savingsGoalsLoaded,
    snapshotsLoaded,
    fxLoaded,
    netWorthSnapshots,
    patrimonioNeto,
  ]);

  // AI Strategy Generation (current month transactions + category/tag totals + cards dueDate)
  const generateAIStrategy = async () => {
    if (!user || !auth.currentUser) return;
    setIsGeneratingStrategy(true);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const now = new Date();
      const prevDate = subMonths(now, 1);
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth();
      const currentMonthKey = format(now, 'yyyy-MM');
      const previousMonthKey = format(prevDate, 'yyyy-MM');

      const currentMonthTransactions = allTransactions.filter((t) => {
        try {
          const d = parseISO(t.date);
          return d.getFullYear() === currentYear && d.getMonth() === currentMonth;
        } catch {
          return false;
        }
      });

      const currentMonthByCategory = getMonthlyExpensesByCategory(
        allTransactions,
        currentYear,
        currentMonth,
        fxRates
      );
      const previousMonthByCategory = getMonthlyExpensesByCategory(
        allTransactions,
        prevDate.getFullYear(),
        prevDate.getMonth(),
        fxRates
      );
      const currentMonthByMerchant = getMonthlyExpensesByMerchant(
        allTransactions,
        currentYear,
        currentMonth,
        fxRates
      );
      const previousMonthByMerchant = getMonthlyExpensesByMerchant(
        allTransactions,
        prevDate.getFullYear(),
        prevDate.getMonth(),
        fxRates
      );

      const totalsByCategory: Record<string, { income: number; expense: number; net: number }> = {};
      const totalsByTag: Record<string, { income: number; expense: number; net: number }> = {};

      for (const t of currentMonthTransactions) {
        if (normalizeText(t.category || '') === 'ahorro') continue;
        const cat = t.category || 'Sin categoría';
        const amountPyg = toPYG(t.amount, t.currency, fxRates);
        if (!totalsByCategory[cat]) {
          totalsByCategory[cat] = { income: 0, expense: 0, net: 0 };
        }
        if (amountPyg >= 0) {
          totalsByCategory[cat].income += amountPyg;
        } else {
          totalsByCategory[cat].expense += Math.abs(amountPyg);
        }
        totalsByCategory[cat].net += amountPyg;

        for (const tag of t.tags || []) {
          if (!totalsByTag[tag]) {
            totalsByTag[tag] = { income: 0, expense: 0, net: 0 };
          }
          if (amountPyg >= 0) {
            totalsByTag[tag].income += amountPyg;
          } else {
            totalsByTag[tag].expense += Math.abs(amountPyg);
          }
          totalsByTag[tag].net += amountPyg;
        }
      }

      const context = {
        month: currentMonthKey,
        previousMonth: previousMonthKey,
        fxRates,
        accounts: accounts.map((a) => ({
          id: a.id,
          name: a.name,
          balance: a.balance,
          currency: normalizeCurrency(a.currency),
          balancePYG: toPYG(a.balance, a.currency, fxRates),
          type: a.type,
        })),
        assets: assets.map((a) => ({
          id: a.id,
          name: a.name,
          type: a.type,
          value: a.value,
          currency: normalizeCurrency(a.currency),
          valuePYG: toPYG(a.value, a.currency, fxRates),
        })),
        cards: cards.map((c) => {
          const nextDue = nextDueDate(c, now);
          return {
            id: c.id,
            name: c.name,
            dueDate: nextDue ? format(nextDue, 'yyyy-MM-dd') : c.dueDate,
            closingDay: c.closingDay,
            dueDay: c.dueDay,
            currency: normalizeCurrency(c.currency),
            limit: c.limit,
            limitPYG: toPYG(c.limit, c.currency, fxRates),
            currentBalance: c.currentBalance,
            currentBalancePYG: toPYG(c.currentBalance, c.currency, fxRates),
          };
        }),
        budgets: budgets
          .filter((b) => normalizeText(b.category || '') !== 'ahorro')
          .map((b) => {
            const spentThisMonth = currentMonthByCategory[b.category] || 0;
            const usagePercent =
              b.monthlyLimit > 0 ? Math.round((spentThisMonth / b.monthlyLimit) * 100) : 0;
            return {
              category: b.category,
              monthlyLimit: b.monthlyLimit,
              spentThisMonth,
              usagePercent,
            };
          }),
        recurringPayments: recurringPayments
          .filter((rp) => rp.isActive)
          .map((rp) => ({
            name: rp.name,
            amount: rp.amount,
            currency: normalizeCurrency(rp.currency),
            amountPYG: toPYG(rp.amount, rp.currency, fxRates),
            dueDay: rp.dueDay,
            category: rp.category,
            lastPaidMonth: rp.lastPaidMonth,
            isPaidThisMonth: rp.lastPaidMonth === currentMonthKey,
          })),
        benefits: benefits
          .filter((b) => b.isActive)
          .map((b) => ({
            title: b.title,
            bank: b.bank,
            days: b.days,
            discount: b.discount,
            category: b.category,
            description: b.description,
          })),
        envelopes: envelopes.map((e) => ({
          name: e.name,
          currentAmount: e.currentAmount,
          targetAmount: e.targetAmount,
          category: e.category,
        })),
        savingsGoals: savingsGoals.map((g) => ({
          name: g.name,
          currentAmount: g.currentAmount,
          targetAmount: g.targetAmount,
          currency: normalizeCurrency(g.currency),
          currentAmountPYG: toPYG(g.currentAmount, g.currency, fxRates),
          targetAmountPYG: toPYG(g.targetAmount, g.currency, fxRates),
          targetDate: g.targetDate,
        })),
        debts: debts.map((d) => ({
          name: d.name,
          direction: d.direction,
          counterparty: d.counterparty,
          principal: d.principal,
          balance: d.balance,
          currency: normalizeCurrency(d.currency),
          principalPYG: toPYG(d.principal, d.currency, fxRates),
          balancePYG: toPYG(d.balance, d.currency, fxRates),
          interestRate: d.interestRate,
          installmentAmount: d.installmentAmount,
          installmentAmountPYG: d.installmentAmount
            ? toPYG(d.installmentAmount, d.currency, fxRates)
            : undefined,
          installmentsTotal: d.installmentsTotal,
          installmentsPaid: d.installmentsPaid,
          dueDay: d.dueDay,
          lastPaidMonth: d.lastPaidMonth,
        })),
        patrimonioNeto,
        totalCuentas,
        totalActivos,
        totalMetasAhorro,
        totalDeuda,
        totalDeudasIOwe,
        totalDeudasOwedToMe,
        totalReservado,
        saldoLibreReal,
        currentMonthByCategory,
        previousMonthByCategory,
        currentMonthByMerchant,
        previousMonthByMerchant,
        currentMonthTransactions: currentMonthTransactions
          .filter((t) => normalizeText(t.category || '') !== 'ahorro')
          .map((t) => ({
            date: t.date,
            desc: t.description,
          amount: t.amount,
          currency: normalizeCurrency(t.currency),
          amountPYG: toPYG(t.amount, t.currency, fxRates),
          type: t.type,
          category: t.category,
          merchant: t.merchant,
          tags: t.tags || [],
        })),
        totalsByCategory,
        totalsByTag,
        activeWarranties: activeWarranties.map((w) => ({
          item: w.item,
          expires: w.expiryDate,
        })),
        endOfMonthProjection,
      };

      const response = await fetch('/api/ai/strategy', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ context }),
      });

      if (!response.ok) {
        const errorData = (await response.json()) as { error?: string };
        throw new Error(errorData.error || `Error del servidor: ${response.status}`);
      }

      const data = (await response.json()) as { strategy?: string };
      setAiStrategy(
        data.strategy ||
          'El cerebro financiero está pensando, pero no pudo emitir una respuesta clara.'
      );
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message : String(error);
      console.error('AI Generation failed:', rawMessage);
      let userMessage = rawMessage;

      if (
        userMessage.includes('RESOURCE_EXHAUSTED') ||
        userMessage.includes('prepayment credits are depleted')
      ) {
        userMessage =
          '¡Clave detectada, pero sin saldo! Google dice que tus créditos de prepago se agotaron. Entra en https://aistudio.google.com/app/billing para recargar.';
      } else if (userMessage.includes('API key not valid')) {
        userMessage = "La clave API no es válida. Revisa que esté bien copiada en 'Secrets'.";
      }

      setAiStrategy(`Error en el Cerebro Financiero: ${userMessage}`);
    } finally {
      setIsGeneratingStrategy(false);
    }
  };

  const handleSendChatMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || isSendingChat) return;
    if (!auth.currentUser) {
      showToast('Debes iniciar sesión para chatear con tus finanzas.', 'error');
      return;
    }

    const previousMessages = chatMessages;
    const userMessage: FinanceChatMessage = { role: 'user', text };
    const nextMessages: FinanceChatMessage[] = [...previousMessages, userMessage].slice(-20);

    setChatMessages(nextMessages);
    setIsSendingChat(true);

    try {
      const idToken = await auth.currentUser.getIdToken();
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ messages: nextMessages }),
      });

      const data = (await response.json()) as { reply?: string; error?: string };
      if (!response.ok) {
        throw new Error(data.error || `Error del servidor: ${response.status}`);
      }

      const replyText =
        data.reply?.trim() || 'No pude generar una respuesta clara con los datos disponibles.';
      const modelMessage: FinanceChatMessage = { role: 'model', text: replyText };
      setChatMessages([...nextMessages, modelMessage].slice(-20));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'No se pudo consultar al asistente financiero.';
      setChatMessages(previousMessages);
      showToast(message, 'error');
    } finally {
      setIsSendingChat(false);
    }
  };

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
          className="max-w-md w-full relative z-10"
        >
          <div className="bg-indigo-600 w-20 h-20 rounded-[2rem] flex items-center justify-center mx-auto mb-8 shadow-2xl shadow-indigo-500/20 rotate-3">
            <Zap className="text-white fill-white" size={40} />
          </div>
          <h1 className="text-4xl font-display font-bold text-white mb-4 tracking-tight">
            Mapa Maestro
          </h1>
          <p className="text-slate-400 mb-10 text-lg font-medium">
            Tu Cerebro Financiero para la Libertad Mental. Toma el control de tu fortaleza
            financiera.
          </p>
          {loginError && (
            <div className="mb-6 flex items-start gap-2.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-left text-xs font-medium text-rose-300">
              <AlertCircle size={16} className="shrink-0 text-rose-400 mt-0.5" />
              <span>{loginError}</span>
            </div>
          )}
          <Button
            onClick={handleLogin}
            disabled={isLoggingIn}
            className="w-full py-4 text-lg font-bold shadow-indigo-500/10"
            icon={TrendingUp}
          >
            {isLoggingIn ? 'Iniciando sesión...' : 'Iniciar Sesión con Google'}
          </Button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 pb-24 md:pb-0 md:pl-64 text-slate-200 selection:bg-indigo-500/30 transition-colors duration-500">
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      <ConfirmModal dialog={confirmDialog} onCancel={() => setConfirmDialog(null)} />

      {/* Sidebar Desktop */}
      <aside className="hidden md:flex flex-col fixed left-0 top-0 bottom-0 w-64 bg-slate-900/40 backdrop-blur-2xl border-r border-white/5 p-6 z-50">
        <div className="flex items-center gap-3 mb-10">
          <div className="bg-indigo-600 p-2.5 rounded-2xl shadow-lg shadow-indigo-500/20 rotate-3">
            <Zap className="text-white fill-white" size={24} />
          </div>
          <span className="font-display font-bold text-xl text-white tracking-tight">
            Mapa Maestro
          </span>
        </div>

        <nav className="flex-1 space-y-2">
          <NavItem
            active={activeTab === 'dashboard'}
            onClick={() => setActiveTab('dashboard')}
            icon={LayoutDashboard}
            label="Dashboard"
          />
          <NavItem
            active={activeTab === 'radar'}
            onClick={() => setActiveTab('radar')}
            icon={Radar}
            label="Radar"
            badge={pendingTransactions.length}
          />
          <NavItem
            active={activeTab === 'envelopes'}
            onClick={() => setActiveTab('envelopes')}
            icon={PiggyBank}
            label="Sobres"
          />
          <NavItem
            active={activeTab === 'history'}
            onClick={() => setActiveTab('history')}
            icon={TrendingUp}
            label="Historial"
          />
          <NavItem
            active={activeTab === 'strategy'}
            onClick={() => setActiveTab('strategy')}
            icon={BrainCircuit}
            label="Estrategia IA"
          />
          <NavItem
            active={activeTab === 'ask'}
            onClick={() => setActiveTab('ask')}
            icon={MessageCircle}
            label="Preguntar"
          />
          <NavItem
            active={activeTab === 'control'}
            onClick={() => setActiveTab('control')}
            icon={Calendar}
            label="Control"
            badge={financialDueAlertsCount}
          />
          <NavItem
            active={activeTab === 'debts'}
            onClick={() => setActiveTab('debts')}
            icon={HandCoins}
            label="Deudas"
          />
          <NavItem
            active={activeTab === 'wallet'}
            onClick={() => setActiveTab('wallet')}
            icon={Wallet}
            label="Billetera"
            badge={documentDueAlertsCount}
          />
          <NavItem
            active={activeTab === 'settings'}
            onClick={() => setActiveTab('settings')}
            icon={Settings}
            label="Ajustes"
          />
        </nav>

        <div className="pt-6 border-t border-white/5">
          <div className="flex items-center gap-3 mb-6 bg-white/5 p-3 rounded-2xl border border-white/5">
            <img
              src={user.photoURL || ''}
              className="w-10 h-10 rounded-full border-2 border-indigo-500/30"
              alt="Avatar"
            />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-white truncate">{user.displayName}</p>
              <p className="text-[10px] text-slate-500 truncate">{user.email}</p>
            </div>
          </div>
          <Button
            variant="ghost"
            onClick={handleLogout}
            className="w-full justify-start text-rose-400 hover:text-rose-300 hover:bg-rose-500/10"
            icon={LogOut}
          >
            Cerrar Sesión
          </Button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="p-4 md:p-10 max-w-6xl mx-auto">
        <header className="flex items-center justify-between mb-10">
          <div className="flex items-start gap-4">
            <div className="w-1 h-12 bg-indigo-600 rounded-full shadow-[0_0_15px_rgba(79,70,229,0.5)]" />
            <div>
              <h2 className="text-2xl font-black text-white tracking-[0.15em] leading-none">
                {activeTab === 'dashboard' && (
                  <>
                    <span className="text-indigo-400">MI</span>{' '}
                    <span className="font-light">FORTALEZA</span>
                  </>
                )}
                {activeTab === 'radar' && (
                  <>
                    <span className="text-indigo-400">RADAR</span>{' '}
                    <span className="font-light">DE DETECCIÓN</span>
                  </>
                )}
                {activeTab === 'envelopes' && (
                  <>
                    <span className="text-indigo-400">SOBRES</span>{' '}
                    <span className="font-light">DIGITALES</span>
                  </>
                )}
                {activeTab === 'history' && (
                  <>
                    <span className="text-indigo-400">LIBRO</span>{' '}
                    <span className="font-light">DIARIO</span>
                  </>
                )}
                {activeTab === 'strategy' && (
                  <>
                    <span className="text-indigo-400">CEREBRO</span>{' '}
                    <span className="font-light">FINANCIERO</span>
                  </>
                )}
                {activeTab === 'ask' && (
                  <>
                    <span className="text-indigo-400">PREGUNTAR</span>{' '}
                    <span className="font-light">A TUS FINANZAS</span>
                  </>
                )}
                {activeTab === 'control' && (
                  <>
                    <span className="text-indigo-400">CONTROL</span>{' '}
                    <span className="font-light">DE VENCIMIENTOS</span>
                  </>
                )}
                {activeTab === 'debts' && (
                  <>
                    <span className="text-indigo-400">DEUDAS</span>{' '}
                    <span className="font-light">Y PRÉSTAMOS</span>
                  </>
                )}
                {activeTab === 'wallet' && (
                  <>
                    <span className="text-indigo-400">MI</span>{' '}
                    <span className="font-light">BILLETERA</span>
                  </>
                )}
                {activeTab === 'settings' && (
                  <>
                    <span className="text-indigo-400">CONFIGU</span>
                    <span className="font-light">RACIÓN</span>
                  </>
                )}
                {activeTab === 'supermarket' && (
                  <>
                    <span className="text-indigo-400">SUPER</span>
                    <span className="font-light">MERCADO</span>
                  </>
                )}
              </h2>
              <p className="text-[10px] font-black text-slate-500 uppercase tracking-[0.3em] mt-2 flex items-center gap-2">
                <span className="w-1 h-1 bg-slate-500 rounded-full" />
                {format(new Date(), "EEEE, d 'de' MMMM", { locale: undefined })}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('radar')}
              aria-label="Ver Radar de notificaciones"
              className="relative p-2.5 text-slate-400 hover:text-white bg-white/5 hover:bg-white/10 rounded-2xl border border-white/5 transition-all"
            >
              <Bell size={20} />
              {pendingTransactions.length > 0 && (
                <span className="absolute top-2.5 right-2.5 w-2 h-2 bg-rose-500 rounded-full shadow-[0_0_8px_rgba(244,63,94,0.6)] border border-slate-950" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setModalState({ type: 'transaction', item: null })}
              aria-label="Nuevo movimiento manual"
              className="p-2.5 bg-indigo-600 text-white rounded-2xl shadow-lg shadow-indigo-500/20 hover:bg-indigo-700 transition-all"
            >
              <Plus size={20} />
            </button>
          </div>
        </header>

        {appError && (
          <div className="mb-6 flex items-center justify-between gap-3 rounded-2xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
            <div className="flex items-center gap-2">
              <AlertCircle size={18} className="shrink-0 text-rose-400" />
              <span>{appError}</span>
            </div>
            <button
              type="button"
              onClick={() => setAppError(null)}
              className="rounded-lg p-1 text-rose-300 hover:bg-rose-500/20 hover:text-white transition-colors"
              aria-label="Cerrar aviso"
            >
              <X size={16} />
            </button>
          </div>
        )}

        <AnimatePresence mode="wait">
          {activeTab === 'dashboard' && (
            <DashboardTab
              accounts={accounts}
              assets={assets}
              cards={cards}
              netWorthSnapshots={netWorthSnapshots}
              fxRates={fxRates}
              dueAlerts={dueAlerts}
              budgetAlerts={budgetAlerts}
              subscriptionAlerts={subscriptionAlerts}
              dailyTip={dailyTip}
              allTransactions={allTransactions}
              recentTransactions={recentTransactions}
              benefits={benefits}
              patrimonioNeto={patrimonioNeto}
              totalCuentas={totalCuentas}
              totalActivos={totalActivos}
              totalMetasAhorro={totalMetasAhorro}
              totalDeuda={totalDeuda}
              totalDeudasIOwe={totalDeudasIOwe}
              totalDeudasOwedToMe={totalDeudasOwedToMe}
              saldoLibreReal={saldoLibreReal}
              endOfMonthProjection={endOfMonthProjection}
              accountsLoaded={accountsLoaded}
              sampleDataLoaded={sampleDataLoaded}
              isLoadingSampleData={isLoadingSampleData}
              onLoadSampleData={handleLoadSampleData}
              onOpenAccountModal={(acc) =>
                setModalState({ type: 'account', item: acc ?? null })
              }
              onOpenImportModal={() => setIsImportModalOpen(true)}
              onOpenAssetModal={(asset) =>
                setModalState({ type: 'asset', item: asset ?? null })
              }
              favoriteDocument={favoriteDocument}
              onOpenFavoriteDocument={(docItem) => {
                if (docItem.barcodeValue?.trim()) {
                  setFullscreenBarcodeDoc(docItem);
                } else {
                  setViewingDocumentPhotos(docItem);
                }
              }}
              onOpenWallet={() => setActiveTab('wallet')}
              onOpenControl={() => setActiveTab('control')}
              onOpenDebts={() => setActiveTab('debts')}
              onOpenSupermarket={() => setActiveTab('supermarket')}
              onOpenEnvelopes={() => setActiveTab('envelopes')}
              onOpenRadar={() => setActiveTab('radar')}
              onOpenHistory={() => setActiveTab('history')}
            />
          )}

          {activeTab === 'supermarket' && (
            <Suspense fallback={<TabLoadingFallback label="Cargando Supermercado..." />}>
              <SupermarketTab
                allTransactions={allTransactions}
                groceryReceipts={groceryReceipts}
                accounts={accounts}
                cards={cards}
                benefits={benefits}
                fxRates={fxRates}
                onBack={() => setActiveTab('dashboard')}
                onScanReceipt={handleScanReceipt}
                onSaveGroceryReceipt={handleSaveGroceryReceipt}
                onOpenBenefitModal={(benefit) =>
                  setModalState({ type: 'benefit', item: benefit ?? null })
                }
                onOpenTransactionModal={(tx) =>
                  setModalState({ type: 'transaction', item: tx ?? null })
                }
                onNotify={showToast}
              />
            </Suspense>
          )}

          {activeTab === 'radar' && (
            <Suspense fallback={<TabLoadingFallback label="Cargando Radar..." />}>
              <RadarTab
                pendingTransactions={pendingTransactions}
                inboundMessages={inboundMessages}
                accounts={accounts}
                cards={cards}
                benefits={benefits}
                manualScanText={manualScanText}
                isScanningManual={isScanningManual}
                onManualScanTextChange={setManualScanText}
                onManualScan={handleManualScan}
                onConfirmPending={handleConfirmPending}
                onRejectPending={handleRejectPending}
                onRetryInboundMessage={handleRetryInboundMessage}
                onDiscardInboundMessage={handleDiscardInboundMessage}
                onCreateTransactionFromMessage={handleCreateTransactionFromMessage}
                onOpenBenefitModal={(benefit) =>
                  setModalState({ type: 'benefit', item: benefit ?? null })
                }
                onNotify={showToast}
              />
            </Suspense>
          )}

          {activeTab === 'envelopes' && (
            <Suspense fallback={<TabLoadingFallback label="Cargando Sobres..." />}>
              <EnvelopesTab
                envelopes={envelopes}
                budgets={budgets}
                savingsGoals={savingsGoals}
                accounts={accounts}
                allTransactions={allTransactions}
                fxRates={fxRates}
                onOpenEnvelopeModal={(env) =>
                  setModalState({ type: 'envelope', item: env ?? null })
                }
                onOpenBudgetModal={(budget) =>
                  setModalState({ type: 'budget', item: budget ?? null })
                }
                onOpenSavingsGoalModal={(goal) =>
                  setModalState({ type: 'savings_goal', item: goal ?? null })
                }
                onContributeSavingsGoal={handleContributeSavingsGoal}
                onNotify={showToast}
              />
            </Suspense>
          )}

          {activeTab === 'history' && (
            <Suspense fallback={<TabLoadingFallback label="Cargando Historial..." />}>
              <HistoryTab
                allTransactions={allTransactions}
                accounts={accounts}
                cards={cards}
                fxRates={fxRates}
                hasMoreTransactions={hasMoreOlderTransactions}
                isLoadingMoreTransactions={isLoadingMoreTransactions}
                onLoadMoreTransactions={handleLoadMoreTransactions}
                onOpenTransactionModal={(tx) =>
                  setModalState({ type: 'transaction', item: tx ?? null })
                }
                onViewReceipt={(url) => setViewingReceipt(url)}
              />
            </Suspense>
          )}

          {activeTab === 'strategy' && (
            <Suspense fallback={<TabLoadingFallback label="Cargando Estrategia IA..." />}>
              <StrategyTab
                aiStrategy={aiStrategy}
                isGeneratingStrategy={isGeneratingStrategy}
                onGenerateStrategy={generateAIStrategy}
              />
            </Suspense>
          )}

          {activeTab === 'ask' && (
            <Suspense fallback={<TabLoadingFallback label="Cargando Chat Financiero..." />}>
              <AskTab
                messages={chatMessages}
                isSending={isSendingChat}
                onSendMessage={handleSendChatMessage}
                onClearChat={() => setChatMessages([])}
              />
            </Suspense>
          )}

          {activeTab === 'control' && (
            <Suspense fallback={<TabLoadingFallback label="Cargando Control..." />}>
              <ControlTab
                cards={cards}
                accounts={accounts}
                recurringPayments={recurringPayments}
                detectedSubscriptions={detectedSubscriptions}
                debts={debts}
                fxRates={fxRates}
                onOpenCardModal={(card) => setModalState({ type: 'card', item: card ?? null })}
                onOpenImportModal={() => setIsImportModalOpen(true)}
                onOpenRecurringModal={(payment) => {
                  setRecurringPrefill(null);
                  setModalState({ type: 'recurring', item: payment ?? null });
                }}
                onConvertSubscriptionToRecurring={handleConvertSubscriptionToRecurring}
                onOpenDebtModal={(debt) => {
                  setDebtDefaultDirection(debt?.direction ?? 'i_owe');
                  setModalState({ type: 'debt', item: debt ?? null });
                }}
                onMarkRecurringPaid={handleMarkRecurringPaid}
                onRecordDebtPayment={handleRecordDebtPayment}
                onOpenStrategy={() => setActiveTab('strategy')}
                onNotify={showToast}
              />
            </Suspense>
          )}

          {activeTab === 'debts' && (
            <Suspense fallback={<TabLoadingFallback label="Cargando Deudas..." />}>
              <DebtsTab
                debts={debts}
                accounts={accounts}
                fxRates={fxRates}
                onOpenDebtModal={(debt, direction) => {
                  setDebtDefaultDirection(direction ?? debt?.direction ?? 'i_owe');
                  setModalState({ type: 'debt', item: debt ?? null });
                }}
                onOpenImportModal={() => setIsImportModalOpen(true)}
                onRecordDebtPayment={handleRecordDebtPayment}
                onNotify={showToast}
              />
            </Suspense>
          )}

          {activeTab === 'wallet' && (
            <Suspense fallback={<TabLoadingFallback label="Cargando Billetera..." />}>
              <WalletTab
                userProfile={userProfile}
                walletDocuments={walletDocuments}
                onOpenDocumentModal={(docItem) =>
                  setModalState({ type: 'document', item: docItem ?? null })
                }
                onViewPhotos={(docItem) => setViewingDocumentPhotos(docItem)}
                onShowBarcode={(docItem) => setFullscreenBarcodeDoc(docItem)}
                onOpenSettings={() => setActiveTab('settings')}
                onNotify={showToast}
              />
            </Suspense>
          )}

          {activeTab === 'settings' && (
            <Suspense fallback={<TabLoadingFallback label="Cargando Ajustes..." />}>
              <SettingsTab
                user={user}
                userProfile={userProfile}
                fxRates={fxRates}
                isRegeneratingToken={isRegeneratingToken}
                browserNotificationsEnabled={browserNotificationsEnabled}
                browserNotificationPermission={browserNotificationPermission}
                onToggleBrowserNotifications={handleToggleBrowserNotifications}
                onRegenerateToken={handleRegenerateRadarToken}
                onSaveWalletShortcuts={handleSaveWalletShortcuts}
                onLogout={handleLogout}
                onNotify={showToast}
              />
            </Suspense>
          )}
        </AnimatePresence>

        {/* Modals */}
        {fullscreenBarcodeDoc && (
          <Suspense fallback={<ModalLoadingFallback />}>
            <BarcodeFullscreenModal
              documentItem={fullscreenBarcodeDoc}
              onClose={() => setFullscreenBarcodeDoc(null)}
            />
          </Suspense>
        )}

        {viewingDocumentPhotos && (
          <Suspense fallback={<ModalLoadingFallback />}>
            <DocumentPhotoViewerModal
              documentItem={viewingDocumentPhotos}
              onClose={() => setViewingDocumentPhotos(null)}
              onEdit={(docItem) => setModalState({ type: 'document', item: docItem })}
              onShowBarcode={(docItem) => setFullscreenBarcodeDoc(docItem)}
            />
          </Suspense>
        )}

        <ReceiptViewerModal
          receiptUrl={viewingReceipt}
          onClose={() => setViewingReceipt(null)}
        />

        <AccountModal
          isOpen={modalState?.type === 'account'}
          editingItem={modalState?.type === 'account' ? modalState.item : null}
          onClose={closeModal}
          onSave={handleSaveAccount}
          onDelete={(acc) => requestDelete('accounts', acc.id, acc.name)}
        />

        <AssetModal
          isOpen={modalState?.type === 'asset'}
          editingItem={modalState?.type === 'asset' ? modalState.item : null}
          onClose={closeModal}
          onSave={handleSaveAsset}
          onDelete={(asset) => requestDelete('assets', asset.id, asset.name)}
        />

        <CardModal
          isOpen={modalState?.type === 'card'}
          editingItem={modalState?.type === 'card' ? modalState.item : null}
          onClose={closeModal}
          onSave={handleSaveCard}
          onDelete={(card) => requestDelete('cards', card.id, card.name)}
        />

        <EnvelopeModal
          isOpen={modalState?.type === 'envelope'}
          editingItem={modalState?.type === 'envelope' ? modalState.item : null}
          onClose={closeModal}
          onSave={handleSaveEnvelope}
          onDelete={(env) => requestDelete('envelopes', env.id, env.name)}
        />

        {(modalState?.type === 'savings_goal' || mountedLazyModals.savings_goal) && (
          <Suspense fallback={<ModalLoadingFallback />}>
            <SavingsGoalModal
              isOpen={modalState?.type === 'savings_goal'}
              editingItem={modalState?.type === 'savings_goal' ? modalState.item : null}
              accounts={accounts}
              onClose={closeModal}
              onSave={handleSaveSavingsGoal}
              onDelete={(goal) => requestDelete('savings_goals', goal.id, goal.name)}
            />
          </Suspense>
        )}

        {(modalState?.type === 'debt' || mountedLazyModals.debt) && (
          <Suspense fallback={<ModalLoadingFallback />}>
            <DebtModal
              isOpen={modalState?.type === 'debt'}
              editingItem={modalState?.type === 'debt' ? modalState.item : null}
              defaultDirection={debtDefaultDirection}
              onClose={closeModal}
              onSave={handleSaveDebt}
              onDelete={(debt) => requestDelete('debts', debt.id, debt.name)}
            />
          </Suspense>
        )}

        {(modalState?.type === 'transaction' || mountedLazyModals.transaction) && (
          <Suspense fallback={<ModalLoadingFallback />}>
            <TransactionModal
              isOpen={modalState?.type === 'transaction'}
              editingItem={modalState?.type === 'transaction' ? modalState.item : null}
              accounts={accounts}
              cards={cards}
              onClose={closeModal}
              onSave={handleSaveTransaction}
              onDelete={(tx) => requestDelete('transactions', tx.id, tx.description)}
            />
          </Suspense>
        )}

        <BenefitModal
          isOpen={modalState?.type === 'benefit'}
          editingItem={modalState?.type === 'benefit' ? modalState.item : null}
          onClose={closeModal}
          onSave={handleSaveBenefit}
          onDelete={(benefit) => requestDelete('benefits', benefit.id, benefit.title)}
        />

        <RecurringPaymentModal
          isOpen={modalState?.type === 'recurring'}
          editingItem={modalState?.type === 'recurring' ? modalState.item : null}
          prefill={modalState?.type === 'recurring' && !modalState.item ? recurringPrefill : null}
          accounts={accounts}
          onClose={closeModal}
          onSave={handleSaveRecurringPayment}
          onDelete={(payment) =>
            requestDelete('recurring_payments', payment.id, payment.name)
          }
        />

        <BudgetModal
          isOpen={modalState?.type === 'budget'}
          editingItem={modalState?.type === 'budget' ? modalState.item : null}
          existingBudgets={budgets}
          onClose={closeModal}
          onSave={handleSaveBudget}
          onDelete={(budget) => requestDelete('budgets', budget.id, budget.category)}
        />

        {(modalState?.type === 'document' || mountedLazyModals.document) && (
          <Suspense fallback={<ModalLoadingFallback />}>
            <DocumentModal
              isOpen={modalState?.type === 'document'}
              editingItem={modalState?.type === 'document' ? modalState.item : null}
              onClose={closeModal}
              onSave={handleSaveDocument}
              onDelete={(docItem) => requestDelete('documents', docItem.id, docItem.title)}
            />
          </Suspense>
        )}

        {isImportModalOpen && (
          <Suspense fallback={<ModalLoadingFallback />}>
            <ImportFromScreenshotModal
              isOpen={isImportModalOpen}
              accounts={accounts}
              cards={cards}
              debts={debts}
              onClose={() => setIsImportModalOpen(false)}
              onAnalyze={handleAnalyzeFinancialScreenshots}
              onSaveAccount={handleImportSaveAccount}
              onSaveCard={handleImportSaveCard}
              onSaveDebt={handleImportSaveDebt}
              onNotify={showToast}
            />
          </Suspense>
        )}
      </main>

      {/* Bottom Navigation & Drawer Mobile (< md) */}
      <MobileNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onLogout={handleLogout}
        pendingCount={pendingTransactions.length}
        controlAlertsCount={financialDueAlertsCount}
        walletAlertsCount={documentDueAlertsCount}
        envelopesAlertsCount={budgetAlerts.length}
        userDisplayName={user.displayName}
        userEmail={user.email}
        userPhotoURL={user.photoURL}
      />
    </div>
  );
}

interface NavItemProps {
  active: boolean;
  onClick: () => void;
  icon: LucideIcon;
  label: string;
  badge?: number;
}

const NavItem: React.FC<NavItemProps> = ({ active, onClick, icon: Icon, label, badge }) => (
  <button
    type="button"
    onClick={onClick}
    className={cn(
      'w-full flex items-center justify-between px-4 py-3 rounded-2xl transition-all group relative overflow-hidden',
      active
        ? 'bg-indigo-600/10 text-white shadow-lg'
        : 'text-slate-500 hover:text-slate-300 hover:bg-white/5'
    )}
  >
    {active && <div className="absolute left-0 top-0 bottom-0 w-1 bg-indigo-500 rounded-full" />}
    <div className="flex items-center gap-3">
      <Icon
        size={20}
        className={cn(
          'transition-colors',
          active ? 'text-indigo-400' : 'text-slate-500 group-hover:text-slate-400'
        )}
      />
      <span className={cn('text-sm font-bold tracking-tight', active ? 'text-white' : '')}>
        {label}
      </span>
    </div>
    {badge ? (
      <span className="bg-indigo-600 text-[10px] font-black px-1.5 py-0.5 rounded-lg text-white shadow-xl">
        {badge}
      </span>
    ) : (
      <ChevronRight
        size={14}
        className={cn('opacity-0 transition-all', active ? 'opacity-30' : 'group-hover:opacity-20')}
      />
    )}
  </button>
);
