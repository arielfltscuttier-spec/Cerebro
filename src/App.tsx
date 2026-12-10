import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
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
} from 'firebase/firestore';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Bell,
  BrainCircuit,
  Calendar,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  PiggyBank,
  Plus,
  Radar,
  Settings,
  TrendingUp,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { format, parseISO, subMonths } from 'date-fns';
import { auth, db } from './lib/firebase';
import { cn, nextDueDate } from './lib/format';
import {
  getBrowserNotificationPermission,
  getBudgetAlerts,
  getDailyTip,
  getDueAlerts,
  getMonthlyExpensesByCategory,
  getMonthlyExpensesByMerchant,
  isBrowserNotificationsEnabled,
  isBrowserNotificationSupported,
  notifyTodayAndTomorrowDues,
  setBrowserNotificationsEnabled,
} from './lib/alerts';
import {
  accountHasTransactions,
  confirmPendingTransaction,
  createManualPendingTransaction,
  createUserProfile,
  deleteRecord,
  handleFirestoreError,
  loadSampleUserData,
  markRecurringPaymentPaid,
  regenerateUserRadarToken,
  rejectPendingTransaction,
  saveAccount,
  saveBenefit,
  saveBudget,
  saveCard,
  saveEnvelope,
  saveRecurringPayment,
  saveTransaction,
  uploadReceiptImage,
  type AccountPayload,
  type BenefitPayload,
  type BudgetPayload,
  type CardPayload,
  type ConfirmPendingOptions,
  type EnvelopePayload,
  type RecurringPaymentPayload,
  type TransactionPayload,
} from './lib/services';
import type {
  Account,
  ActiveTab,
  ActiveWarranty,
  Benefit,
  Budget,
  Card,
  ConfirmDialogState,
  DeletableCollection,
  Envelope,
  ModalState,
  PendingTransaction,
  RecurringPayment,
  ToastMessage,
  Transaction,
  UserProfile,
} from './types';
import { Button } from './components/ui/Button';
import { ToastContainer } from './components/ui/ToastContainer';
import { ConfirmModal } from './components/ui/ConfirmModal';
import { DashboardTab } from './components/tabs/DashboardTab';
import { RadarTab } from './components/tabs/RadarTab';
import { EnvelopesTab } from './components/tabs/EnvelopesTab';
import { HistoryTab } from './components/tabs/HistoryTab';
import { ControlTab } from './components/tabs/ControlTab';
import { SettingsTab } from './components/tabs/SettingsTab';
import { AccountModal } from './components/modals/AccountModal';
import { CardModal } from './components/modals/CardModal';
import { EnvelopeModal } from './components/modals/EnvelopeModal';
import { BudgetModal } from './components/modals/BudgetModal';
import { TransactionModal } from './components/modals/TransactionModal';
import { BenefitModal } from './components/modals/BenefitModal';
import { RecurringPaymentModal } from './components/modals/RecurringPaymentModal';
import { ReceiptViewerModal } from './components/modals/ReceiptViewerModal';

const StrategyTab = lazy(() => import('./components/tabs/StrategyTab'));
const SupermarketTab = lazy(() => import('./components/tabs/SupermarketTab'));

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
  const [cards, setCards] = useState<Card[]>([]);
  const [envelopes, setEnvelopes] = useState<Envelope[]>([]);
  const [allTransactions, setAllTransactions] = useState<Transaction[]>([]);
  const [pendingTransactions, setPendingTransactions] = useState<PendingTransaction[]>([]);
  const [benefits, setBenefits] = useState<Benefit[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [recurringPayments, setRecurringPayments] = useState<RecurringPayment[]>([]);
  const [accountsLoaded, setAccountsLoaded] = useState(false);
  const [cardsLoaded, setCardsLoaded] = useState(false);
  const [recurringLoaded, setRecurringLoaded] = useState(false);
  const [isLoadingSampleData, setIsLoadingSampleData] = useState(false);
  const [sampleDataLoaded, setSampleDataLoaded] = useState(false);
  const [isRegeneratingToken, setIsRegeneratingToken] = useState(false);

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
  const [viewingReceipt, setViewingReceipt] = useState<string | null>(null);

  // AI States
  const [aiStrategy, setAiStrategy] = useState<string | null>(null);
  const [isGeneratingStrategy, setIsGeneratingStrategy] = useState(false);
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
  }, []);

  // Derived data (single 100-item transactions listener -> derive recent 10 via slice)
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
    () => getDueAlerts(cards, recurringPayments),
    [cards, recurringPayments]
  );

  const budgetAlerts = useMemo(
    () => getBudgetAlerts(budgets, allTransactions),
    [budgets, allTransactions]
  );

  const dailyTip = useMemo(
    () => getDailyTip(allTransactions, benefits),
    [allTransactions, benefits]
  );

  // Daily browser notifications on app open for today/tomorrow dues
  useEffect(() => {
    if (!user || !cardsLoaded || !recurringLoaded || !browserNotificationsEnabled) return;
    notifyTodayAndTomorrowDues(dueAlerts);
  }, [user, cardsLoaded, recurringLoaded, browserNotificationsEnabled, dueAlerts]);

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
        setCards([]);
        setEnvelopes([]);
        setAllTransactions([]);
        setPendingTransactions([]);
        setBenefits([]);
        setBudgets([]);
        setRecurringPayments([]);
        setAccountsLoaded(false);
        setCardsLoaded(false);
        setRecurringLoaded(false);
        setSampleDataLoaded(false);
      }
    });
    return () => unsubscribe();
  }, []);

  // Firestore Real-time Sync (deduplicated transactions subscription)
  useEffect(() => {
    if (!user) return;
    setAppError(null);
    setAccountsLoaded(false);
    setCardsLoaded(false);
    setRecurringLoaded(false);

    const qAccounts = query(collection(db, 'accounts'), where('ownerId', '==', user.uid));
    const qCards = query(collection(db, 'cards'), where('ownerId', '==', user.uid));
    const qEnvelopes = query(collection(db, 'envelopes'), where('ownerId', '==', user.uid));
    const qAllTransactions = query(
      collection(db, 'transactions'),
      where('ownerId', '==', user.uid),
      orderBy('date', 'desc'),
      limit(100)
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

    const unsubAllTransactions = onSnapshot(
      qAllTransactions,
      (snap) => setAllTransactions(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Transaction)),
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

    return () => {
      unsubProfile();
      unsubAccounts();
      unsubCards();
      unsubEnvelopes();
      unsubAllTransactions();
      unsubPending();
      unsubBenefits();
      unsubBudgets();
      unsubRecurring();
    };
  }, [user]);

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
      await markRecurringPaymentPaid(user.uid, payment, accountId, accounts);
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

    if (payload.receiptFile) {
      try {
        receiptUrl = await uploadReceiptImage(user.uid, payload.receiptFile);
      } catch (err) {
        console.error('Receipt upload failed:', err instanceof Error ? err.message : String(err));
        return 'No se pudo subir la imagen del comprobante. Inténtalo nuevamente.';
      }
    }

    try {
      await saveTransaction(
        user.uid,
        {
          amount: payload.amount,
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
        cards
      );
      closeModal();
      showToast(editingItem ? 'Movimiento actualizado.' : 'Movimiento registrado.', 'success');
      return null;
    } catch (err) {
      let msg = 'No se pudo guardar el movimiento.';
      handleFirestoreError(err, 'write', 'transactions', user, (m) => {
        msg = m;
      });
      return msg;
    }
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
      await confirmPendingTransaction(user.uid, pending, options);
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

  const handleManualScan = async () => {
    if (!manualScanText.trim() || !user || !auth.currentUser) return;
    setIsScanningManual(true);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const response = await fetch('/api/ai/parse', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ text: manualScanText }),
      });

      if (!response.ok) {
        const errorData = (await response.json()) as { error?: string };
        throw new Error(errorData.error || 'Error al procesar el texto');
      }

      const parsed = (await response.json()) as {
        amount: number;
        detectedAccount: string;
        detectedCategory: string;
        merchant?: string;
        detectedAccountId?: string;
        detectedCardId?: string;
      };

      await createManualPendingTransaction(user.uid, {
        amount: parsed.amount,
        rawText: manualScanText,
        detectedAccount: parsed.detectedAccount,
        detectedCategory: parsed.detectedCategory,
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
      });

      setManualScanText('');
      showToast('Escaneo completado. Revisa la lista de pendientes.', 'success');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Error desconocido';
      console.error('Manual Scan failed:', msg);
      showToast(`Error al escanear: ${msg}`, 'error');
    } finally {
      setIsScanningManual(false);
    }
  };

  // Financial totals
  const totalPatrimonio = accounts.reduce((acc, curr) => acc + curr.balance, 0);
  const totalDeuda = cards.reduce((acc, curr) => acc + curr.currentBalance, 0);
  const totalReservado = envelopes.reduce((acc, curr) => acc + curr.currentAmount, 0);
  const saldoLibreReal = totalPatrimonio - totalReservado;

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
        currentMonth
      );
      const previousMonthByCategory = getMonthlyExpensesByCategory(
        allTransactions,
        prevDate.getFullYear(),
        prevDate.getMonth()
      );
      const currentMonthByMerchant = getMonthlyExpensesByMerchant(
        allTransactions,
        currentYear,
        currentMonth
      );
      const previousMonthByMerchant = getMonthlyExpensesByMerchant(
        allTransactions,
        prevDate.getFullYear(),
        prevDate.getMonth()
      );

      const totalsByCategory: Record<string, { income: number; expense: number; net: number }> = {};
      const totalsByTag: Record<string, { income: number; expense: number; net: number }> = {};

      for (const t of currentMonthTransactions) {
        const cat = t.category || 'Sin categoría';
        if (!totalsByCategory[cat]) {
          totalsByCategory[cat] = { income: 0, expense: 0, net: 0 };
        }
        if (t.amount >= 0) {
          totalsByCategory[cat].income += t.amount;
        } else {
          totalsByCategory[cat].expense += Math.abs(t.amount);
        }
        totalsByCategory[cat].net += t.amount;

        for (const tag of t.tags || []) {
          if (!totalsByTag[tag]) {
            totalsByTag[tag] = { income: 0, expense: 0, net: 0 };
          }
          if (t.amount >= 0) {
            totalsByTag[tag].income += t.amount;
          } else {
            totalsByTag[tag].expense += Math.abs(t.amount);
          }
          totalsByTag[tag].net += t.amount;
        }
      }

      const context = {
        month: currentMonthKey,
        previousMonth: previousMonthKey,
        accounts: accounts.map((a) => ({
          id: a.id,
          name: a.name,
          balance: a.balance,
          type: a.type,
        })),
        cards: cards.map((c) => {
          const nextDue = nextDueDate(c, now);
          return {
            id: c.id,
            name: c.name,
            dueDate: nextDue ? format(nextDue, 'yyyy-MM-dd') : c.dueDate,
            closingDay: c.closingDay,
            dueDay: c.dueDay,
            limit: c.limit,
            currentBalance: c.currentBalance,
          };
        }),
        budgets: budgets.map((b) => {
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
        totalPatrimonio,
        totalDeuda,
        totalReservado,
        saldoLibreReal,
        currentMonthByCategory,
        previousMonthByCategory,
        currentMonthByMerchant,
        previousMonthByMerchant,
        currentMonthTransactions: currentMonthTransactions.map((t) => ({
          date: t.date,
          desc: t.description,
          amount: t.amount,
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
            active={activeTab === 'control'}
            onClick={() => setActiveTab('control')}
            icon={Calendar}
            label="Control"
            badge={dueAlerts.length}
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
                {activeTab === 'control' && (
                  <>
                    <span className="text-indigo-400">CONTROL</span>{' '}
                    <span className="font-light">DE VENCIMIENTOS</span>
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
              cards={cards}
              dueAlerts={dueAlerts}
              budgetAlerts={budgetAlerts}
              dailyTip={dailyTip}
              allTransactions={allTransactions}
              recentTransactions={recentTransactions}
              benefits={benefits}
              totalPatrimonio={totalPatrimonio}
              totalDeuda={totalDeuda}
              saldoLibreReal={saldoLibreReal}
              accountsLoaded={accountsLoaded}
              sampleDataLoaded={sampleDataLoaded}
              isLoadingSampleData={isLoadingSampleData}
              onLoadSampleData={handleLoadSampleData}
              onOpenAccountModal={(acc) =>
                setModalState({ type: 'account', item: acc ?? null })
              }
              onOpenControl={() => setActiveTab('control')}
              onOpenSupermarket={() => setActiveTab('supermarket')}
              onOpenEnvelopes={() => setActiveTab('envelopes')}
              onOpenRadar={() => setActiveTab('radar')}
              onOpenHistory={() => setActiveTab('history')}
            />
          )}

          {activeTab === 'supermarket' && (
            <Suspense
              fallback={
                <div className="py-20 text-center text-xs font-black uppercase tracking-widest text-slate-500">
                  Cargando Supermercado...
                </div>
              }
            >
              <SupermarketTab
                allTransactions={allTransactions}
                benefits={benefits}
                onBack={() => setActiveTab('dashboard')}
                onOpenBenefitModal={(benefit) =>
                  setModalState({ type: 'benefit', item: benefit ?? null })
                }
                onOpenTransactionModal={(tx) =>
                  setModalState({ type: 'transaction', item: tx ?? null })
                }
              />
            </Suspense>
          )}

          {activeTab === 'radar' && (
            <RadarTab
              pendingTransactions={pendingTransactions}
              accounts={accounts}
              cards={cards}
              benefits={benefits}
              manualScanText={manualScanText}
              isScanningManual={isScanningManual}
              onManualScanTextChange={setManualScanText}
              onManualScan={handleManualScan}
              onConfirmPending={handleConfirmPending}
              onRejectPending={handleRejectPending}
              onOpenBenefitModal={(benefit) =>
                setModalState({ type: 'benefit', item: benefit ?? null })
              }
              onNotify={showToast}
            />
          )}

          {activeTab === 'envelopes' && (
            <EnvelopesTab
              envelopes={envelopes}
              budgets={budgets}
              allTransactions={allTransactions}
              onOpenEnvelopeModal={(env) =>
                setModalState({ type: 'envelope', item: env ?? null })
              }
              onOpenBudgetModal={(budget) =>
                setModalState({ type: 'budget', item: budget ?? null })
              }
            />
          )}

          {activeTab === 'history' && (
            <HistoryTab
              allTransactions={allTransactions}
              accounts={accounts}
              cards={cards}
              onOpenTransactionModal={(tx) =>
                setModalState({ type: 'transaction', item: tx ?? null })
              }
              onViewReceipt={(url) => setViewingReceipt(url)}
            />
          )}

          {activeTab === 'strategy' && (
            <Suspense
              fallback={
                <div className="py-20 text-center text-xs font-black uppercase tracking-widest text-slate-500">
                  Cargando Estrategia IA...
                </div>
              }
            >
              <StrategyTab
                aiStrategy={aiStrategy}
                isGeneratingStrategy={isGeneratingStrategy}
                onGenerateStrategy={generateAIStrategy}
              />
            </Suspense>
          )}

          {activeTab === 'control' && (
            <ControlTab
              cards={cards}
              accounts={accounts}
              recurringPayments={recurringPayments}
              onOpenCardModal={(card) => setModalState({ type: 'card', item: card ?? null })}
              onOpenRecurringModal={(payment) =>
                setModalState({ type: 'recurring', item: payment ?? null })
              }
              onMarkRecurringPaid={handleMarkRecurringPaid}
              onOpenStrategy={() => setActiveTab('strategy')}
              onNotify={showToast}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsTab
              user={user}
              userProfile={userProfile}
              isRegeneratingToken={isRegeneratingToken}
              browserNotificationsEnabled={browserNotificationsEnabled}
              browserNotificationPermission={browserNotificationPermission}
              onToggleBrowserNotifications={handleToggleBrowserNotifications}
              onRegenerateToken={handleRegenerateRadarToken}
              onLogout={handleLogout}
              onNotify={showToast}
            />
          )}
        </AnimatePresence>

        {/* Modals */}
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

        <TransactionModal
          isOpen={modalState?.type === 'transaction'}
          editingItem={modalState?.type === 'transaction' ? modalState.item : null}
          accounts={accounts}
          cards={cards}
          onClose={closeModal}
          onSave={handleSaveTransaction}
          onDelete={(tx) => requestDelete('transactions', tx.id, tx.description)}
        />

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
      </main>

      {/* Bottom Navigation Mobile (includes Control tab with Calendar icon) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-slate-900/40 backdrop-blur-2xl border-t border-white/5 px-2 sm:px-6 py-3 flex items-center justify-between z-50">
        <NavIconButton
          active={activeTab === 'dashboard'}
          onClick={() => setActiveTab('dashboard')}
          icon={LayoutDashboard}
          label="Dashboard"
        />
        <NavIconButton
          active={activeTab === 'radar'}
          onClick={() => setActiveTab('radar')}
          icon={Radar}
          badge={pendingTransactions.length}
          label="Radar"
        />
        <NavIconButton
          active={activeTab === 'envelopes'}
          onClick={() => setActiveTab('envelopes')}
          icon={PiggyBank}
          label="Sobres"
        />
        <div className="relative -top-8">
          <button
            type="button"
            onClick={() => setActiveTab('strategy')}
            aria-label="Estrategia IA"
            className={cn(
              'w-14 h-14 rounded-full flex items-center justify-center shadow-2xl transition-all active:scale-90',
              activeTab === 'strategy'
                ? 'bg-indigo-600 text-white shadow-indigo-500/40'
                : 'bg-slate-900 text-slate-400 border border-white/10 backdrop-blur-xl'
            )}
          >
            <BrainCircuit size={28} />
          </button>
        </div>
        <NavIconButton
          active={activeTab === 'history'}
          onClick={() => setActiveTab('history')}
          icon={TrendingUp}
          label="Historial"
        />
        <NavIconButton
          active={activeTab === 'control'}
          onClick={() => setActiveTab('control')}
          icon={Calendar}
          badge={dueAlerts.length}
          label="Control"
        />
        <NavIconButton
          active={activeTab === 'settings'}
          onClick={() => setActiveTab('settings')}
          icon={Settings}
          label="Ajustes"
        />
      </nav>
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

interface NavIconButtonProps {
  active: boolean;
  onClick: () => void;
  icon: LucideIcon;
  label: string;
  badge?: number;
}

const NavIconButton: React.FC<NavIconButtonProps> = ({
  active,
  onClick,
  icon: Icon,
  label,
  badge,
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    title={label}
    className={cn(
      'relative p-2.5 sm:p-3 rounded-2xl transition-all active:scale-95',
      active ? 'text-indigo-400' : 'text-slate-500 hover:text-slate-300'
    )}
  >
    <Icon size={22} />
    {badge ? (
      <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 bg-indigo-500 text-[9px] font-black text-white rounded-full flex items-center justify-center border border-slate-950">
        {badge > 9 ? '9+' : badge}
      </span>
    ) : null}
    {active && (
      <motion.div
        layoutId="active-nav-bg"
        className="absolute inset-0 bg-indigo-500/10 -z-10 rounded-2xl"
      />
    )}
  </button>
);
