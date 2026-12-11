import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import {
  BrainCircuit,
  Calendar,
  ChevronRight,
  HandCoins,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  PiggyBank,
  Radar,
  Settings,
  ShoppingCart,
  TrendingUp,
  Wallet,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { ActiveTab } from '../../types';
import { cn } from '../../lib/format';

export interface MobileNavProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onLogout: () => void;
  pendingCount: number;
  controlAlertsCount: number;
  walletAlertsCount?: number;
  envelopesAlertsCount?: number;
  userDisplayName?: string | null;
  userEmail?: string | null;
  userPhotoURL?: string | null;
}

const DRAWER_TABS: ReadonlySet<ActiveTab> = new Set<ActiveTab>([
  'history',
  'envelopes',
  'debts',
  'supermarket',
  'strategy',
  'ask',
  'settings',
]);

interface DrawerTabItem {
  tab: ActiveTab;
  label: string;
  icon: LucideIcon;
  badge?: number;
}

interface BottomNavButtonProps {
  active: boolean;
  onClick: () => void;
  icon: LucideIcon;
  label: string;
  badge?: number;
  ariaExpanded?: boolean;
}

const BottomNavButton: React.FC<BottomNavButtonProps> = ({
  active,
  onClick,
  icon: Icon,
  label,
  badge,
  ariaExpanded,
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    aria-current={active && ariaExpanded === undefined ? 'page' : undefined}
    aria-expanded={ariaExpanded}
    className={cn(
      'relative flex flex-col items-center justify-center gap-1 min-h-[48px] min-w-[48px] py-1.5 px-1 rounded-2xl transition-colors active:scale-95 select-none',
      active ? 'text-indigo-400' : 'text-slate-400 hover:text-slate-200'
    )}
  >
    {active && (
      <motion.div
        layoutId="mobile-active-nav-bg"
        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
        className="absolute inset-x-1 inset-y-0.5 bg-indigo-500/12 border border-indigo-500/20 rounded-2xl -z-10"
      />
    )}
    <span className="relative inline-flex items-center justify-center">
      <Icon size={20} strokeWidth={active ? 2.25 : 1.9} />
      {badge && badge > 0 ? (
        <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 bg-indigo-500 text-[9px] font-black text-white rounded-full flex items-center justify-center border border-slate-950 leading-none">
          {badge > 99 ? '99+' : badge}
        </span>
      ) : null}
    </span>
    <span
      className={cn(
        'text-[10px] leading-none tracking-tight truncate max-w-full',
        active ? 'font-bold text-indigo-300' : 'font-semibold text-slate-400'
      )}
    >
      {label}
    </span>
  </button>
);

export const MobileNav: React.FC<MobileNavProps> = ({
  activeTab,
  onSelectTab,
  onLogout,
  pendingCount,
  controlAlertsCount,
  walletAlertsCount = 0,
  envelopesAlertsCount = 0,
  userDisplayName,
  userEmail,
  userPhotoURL,
}) => {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const pushedHistoryRef = useRef(false);

  const openDrawer = useCallback(() => {
    setIsDrawerOpen((alreadyOpen) => {
      if (alreadyOpen) return true;
      if (typeof window !== 'undefined' && !pushedHistoryRef.current) {
        try {
          window.history.pushState({ mobileNavDrawer: true }, '');
          pushedHistoryRef.current = true;
        } catch {
          pushedHistoryRef.current = false;
        }
      }
      return true;
    });
  }, []);

  const closeDrawer = useCallback(() => {
    setIsDrawerOpen((currentlyOpen) => {
      if (!currentlyOpen) return false;
      if (pushedHistoryRef.current && typeof window !== 'undefined') {
        pushedHistoryRef.current = false;
        window.history.back();
      }
      return false;
    });
  }, []);

  // Close drawer with hardware/browser Back button
  useEffect(() => {
    if (!isDrawerOpen) return;

    const handlePopState = () => {
      pushedHistoryRef.current = false;
      setIsDrawerOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeDrawer();
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isDrawerOpen, closeDrawer]);

  // Lock background scroll while drawer is open
  useEffect(() => {
    if (!isDrawerOpen) return;
    document.body.classList.add('overflow-hidden');
    return () => {
      document.body.classList.remove('overflow-hidden');
    };
  }, [isDrawerOpen]);

  // Auto-close drawer if viewport crosses md breakpoint (768px)
  useEffect(() => {
    if (!isDrawerOpen || typeof window === 'undefined') return;
    const mediaQuery = window.matchMedia('(min-width: 768px)');
    const handleChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        closeDrawer();
      }
    };
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, [isDrawerOpen, closeDrawer]);

  const handleSelectBottomTab = (tab: ActiveTab) => {
    onSelectTab(tab);
    if (isDrawerOpen) {
      closeDrawer();
    }
  };

  const handleSelectDrawerTab = (tab: ActiveTab) => {
    onSelectTab(tab);
    closeDrawer();
  };

  const handleDrawerLogout = () => {
    closeDrawer();
    onLogout();
  };

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.x > 80 || info.velocity.x > 400) {
      closeDrawer();
    }
  };

  const isMoreActive = isDrawerOpen || DRAWER_TABS.has(activeTab);

  const moneyItems: DrawerTabItem[] = [
    { tab: 'history', label: 'Historial', icon: TrendingUp },
    {
      tab: 'envelopes',
      label: 'Sobres y metas',
      icon: PiggyBank,
      badge: envelopesAlertsCount > 0 ? envelopesAlertsCount : undefined,
    },
    { tab: 'debts', label: 'Deudas', icon: HandCoins },
    { tab: 'supermarket', label: 'Supermercado', icon: ShoppingCart },
  ];

  const intelligenceItems: DrawerTabItem[] = [
    { tab: 'strategy', label: 'Estrategia IA', icon: BrainCircuit },
    { tab: 'ask', label: 'Preguntar', icon: MessageCircle },
  ];

  const renderDrawerTabRow = (item: DrawerTabItem) => {
    const Icon = item.icon;
    const isActive = activeTab === item.tab;
    return (
      <button
        key={item.tab}
        type="button"
        onClick={() => handleSelectDrawerTab(item.tab)}
        className={cn(
          'w-full min-h-[48px] flex items-center justify-between px-3.5 py-2.5 rounded-2xl transition-all relative overflow-hidden active:scale-[0.99]',
          isActive
            ? 'bg-indigo-600/15 text-white border border-indigo-500/20'
            : 'text-slate-300 hover:text-white hover:bg-white/5 border border-transparent'
        )}
      >
        {isActive && (
          <div className="absolute left-0 top-2 bottom-2 w-1 bg-indigo-500 rounded-full" />
        )}
        <div className="flex items-center gap-3 min-w-0">
          <Icon
            size={20}
            className={cn('shrink-0', isActive ? 'text-indigo-400' : 'text-slate-400')}
          />
          <span className={cn('text-sm truncate', isActive ? 'font-bold text-white' : 'font-semibold')}>
            {item.label}
          </span>
        </div>
        {item.badge && item.badge > 0 ? (
          <span className="bg-indigo-600 text-[10px] font-black px-2 py-0.5 rounded-lg text-white shrink-0">
            {item.badge > 99 ? '99+' : item.badge}
          </span>
        ) : (
          <ChevronRight
            size={15}
            className={cn('shrink-0', isActive ? 'text-indigo-400/70' : 'text-slate-600')}
          />
        )}
      </button>
    );
  };

  return (
    <>
      {/* Bottom Navigation Bar (Mobile only < md) */}
      <nav
        aria-label="Navegación principal móvil"
        className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-slate-900/85 backdrop-blur-2xl border-t border-white/10 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 items-stretch px-1.5 pt-1.5 pb-1.5 gap-0.5">
          <BottomNavButton
            active={activeTab === 'dashboard' && !isDrawerOpen}
            onClick={() => handleSelectBottomTab('dashboard')}
            icon={LayoutDashboard}
            label="Inicio"
          />
          <BottomNavButton
            active={activeTab === 'radar' && !isDrawerOpen}
            onClick={() => handleSelectBottomTab('radar')}
            icon={Radar}
            badge={pendingCount}
            label="Radar"
          />
          <BottomNavButton
            active={activeTab === 'wallet' && !isDrawerOpen}
            onClick={() => handleSelectBottomTab('wallet')}
            icon={Wallet}
            badge={walletAlertsCount}
            label="Billetera"
          />
          <BottomNavButton
            active={activeTab === 'control' && !isDrawerOpen}
            onClick={() => handleSelectBottomTab('control')}
            icon={Calendar}
            badge={controlAlertsCount}
            label="Control"
          />
          <BottomNavButton
            active={isMoreActive}
            onClick={isDrawerOpen ? closeDrawer : openDrawer}
            icon={Menu}
            label="Más"
            ariaExpanded={isDrawerOpen}
          />
        </div>
      </nav>

      {/* Slide-out Right Drawer (Mobile only < md) */}
      <AnimatePresence>
        {isDrawerOpen && (
          <>
            <motion.div
              key="mobile-nav-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={closeDrawer}
              aria-hidden="true"
              className="md:hidden fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-sm"
            />

            <motion.aside
              key="mobile-nav-drawer"
              role="dialog"
              aria-modal="true"
              aria-label="Menú de secciones"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 36 }}
              drag="x"
              dragDirectionLock
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={{ left: 0, right: 0.5 }}
              onDragEnd={handleDragEnd}
              className="md:hidden fixed top-0 right-0 bottom-0 z-[70] w-[80vw] max-w-[320px] bg-slate-900/95 backdrop-blur-2xl border-l border-white/10 shadow-2xl flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] overscroll-contain touch-pan-y"
            >
              {/* Drawer Header */}
              <div className="flex items-center justify-between px-5 py-4 border-b border-white/5 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="bg-indigo-600 p-2 rounded-xl shadow-lg shadow-indigo-500/20 rotate-3 shrink-0">
                    <Zap className="text-white fill-white" size={18} />
                  </div>
                  <span className="font-display font-bold text-lg text-white tracking-tight truncate">
                    Mapa Maestro
                  </span>
                </div>
                <button
                  type="button"
                  onClick={closeDrawer}
                  aria-label="Cerrar menú"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl text-slate-400 hover:text-white hover:bg-white/10 active:scale-95 transition-all shrink-0"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Scrollable Sections */}
              <div className="flex-1 overflow-y-auto px-4 py-5 space-y-6">
                {/* Dinero */}
                <section aria-labelledby="mobile-nav-sec-dinero">
                  <h3
                    id="mobile-nav-sec-dinero"
                    className="px-3 mb-2 text-[10px] font-black uppercase tracking-[0.22em] text-slate-500"
                  >
                    Dinero
                  </h3>
                  <div className="space-y-1">{moneyItems.map(renderDrawerTabRow)}</div>
                </section>

                {/* Inteligencia */}
                <section aria-labelledby="mobile-nav-sec-inteligencia">
                  <h3
                    id="mobile-nav-sec-inteligencia"
                    className="px-3 mb-2 text-[10px] font-black uppercase tracking-[0.22em] text-slate-500"
                  >
                    Inteligencia
                  </h3>
                  <div className="space-y-1">{intelligenceItems.map(renderDrawerTabRow)}</div>
                </section>

                {/* Cuenta */}
                <section aria-labelledby="mobile-nav-sec-cuenta">
                  <h3
                    id="mobile-nav-sec-cuenta"
                    className="px-3 mb-2 text-[10px] font-black uppercase tracking-[0.22em] text-slate-500"
                  >
                    Cuenta
                  </h3>
                  <div className="space-y-1">
                    {renderDrawerTabRow({ tab: 'settings', label: 'Ajustes', icon: Settings })}
                    <button
                      type="button"
                      onClick={handleDrawerLogout}
                      className="w-full min-h-[48px] flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 transition-all active:scale-[0.99]"
                    >
                      <div className="flex items-center gap-3">
                        <LogOut size={20} className="shrink-0" />
                        <span className="text-sm font-semibold">Cerrar sesión</span>
                      </div>
                    </button>
                  </div>
                </section>
              </div>

              {/* Compact User Footer */}
              {(userDisplayName || userEmail) && (
                <div className="px-4 py-3.5 border-t border-white/5 shrink-0">
                  <div className="flex items-center gap-3 bg-white/5 px-3 py-2.5 rounded-2xl border border-white/5">
                    {userPhotoURL ? (
                      <img
                        src={userPhotoURL}
                        alt="Avatar"
                        className="w-9 h-9 rounded-full border-2 border-indigo-500/30 shrink-0 object-cover"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-xs font-black text-indigo-300 shrink-0">
                        {(userDisplayName || userEmail || 'U').charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      {userDisplayName && (
                        <p className="text-xs font-bold text-white truncate">{userDisplayName}</p>
                      )}
                      {userEmail && (
                        <p className="text-[10px] text-slate-400 truncate">{userEmail}</p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
};
