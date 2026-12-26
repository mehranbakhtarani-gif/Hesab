import { Icon } from './Icon';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CurrencyUnit, NavTab, NotificationItem, TableDensity, ThemeMode, TopBarPreferences, UserRole } from '../../core/domain/types';
import { toPersianDigits, USER_ROLE_LABELS } from '../../core/domain/accountingData';
import { isTabAllowedForRole, PRIMARY_NAV_ITEMS, SECONDARY_NAV_ITEMS } from '../../core/services/enterpriseEngines';
import { ViewportPopover } from './ViewportPopover';
import { useSyncEngine } from '../../hooks/useSyncEngine';
import { getSyncDeviceInfo, SYNC_DEVICES } from '../../core/sync/types';

interface HeaderBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  themeMode: ThemeMode;
  onCycleThemeMode: () => void;
  role: UserRole;
  onChangeRole: (role: UserRole) => void;
  operatorName: string;
  operatorPhotoUrl?: string;
  fiscalYear: string;
  companyName: string;
  currencyUnit: CurrencyUnit;
  onToggleCurrencyUnit: () => void;
  tableDensity: TableDensity;
  onToggleTableDensity: () => void;
  privacyBlur: boolean;
  onTogglePrivacyBlur: () => void;
  audioEnabled?: boolean;
  onToggleAudio?: () => void;
  topBarPrefs?: TopBarPreferences;
  compactHeaderNav?: boolean;
  showAllModules?: boolean;
  onToggleShowAllModules?: () => void;
  pendingOfflineCount?: number;
  notifications: NotificationItem[];
  onMarkAllRead: () => void;
  onOpenQuickSearch: () => void;
  onOpenActionPalette?: () => void;
  onOpenOfflineGuide?: () => void;
  onOpenOfflineQueue?: () => void;
  onToggleZenMode?: () => void;
  onOpenSettings: () => void;
  onOpenAuditLog: () => void;
  onOpenCalculator: () => void;
  onOpenTimeMachine: () => void;
  onOpenSystemHealth: () => void;
  onOpenShortcutHelp: () => void;
  onOpenOnboarding: () => void;
  onOpenMobileQuickEntry: () => void;
  onLockSession: () => void;
  onOpenAi?: () => void;
  navLayoutMode?: 'topbar' | 'rail';
  onToggleNavLayoutMode?: () => void;
  fullWidthMode?: boolean;
  onToggleFullWidthMode?: () => void;
  fontScale?: 'sm' | 'md' | 'lg';
  onChangeFontScale?: (s: 'sm' | 'md' | 'lg') => void;
  highContrast?: boolean;
  onToggleHighContrast?: () => void;
}

const THEME_LABELS: Record<ThemeMode, string> = {
  light: 'روز',
  dark: 'شب',
  aura: 'اورا',
};

const THEME_ICONS: Record<ThemeMode, string> = {
  light: 'light_mode',
  dark: 'dark_mode',
  aura: 'auto_awesome',
};

export const HeaderBar: React.FC<HeaderBarProps> = ({
  activeTab,
  onSelectTab,
  themeMode,
  onCycleThemeMode,
  role,
  onChangeRole,
  operatorName,
  operatorPhotoUrl,
  fiscalYear,
  companyName,
  currencyUnit,
  onToggleCurrencyUnit,
  tableDensity,
  onToggleTableDensity,
  privacyBlur,
  onTogglePrivacyBlur,
  audioEnabled = true,
  onToggleAudio,
  topBarPrefs,
  compactHeaderNav = false,
  showAllModules = false,
  onToggleShowAllModules,
  pendingOfflineCount = 0,
  notifications,
  onMarkAllRead,
  onOpenQuickSearch,
  onOpenActionPalette,
  onOpenOfflineGuide,
  onOpenOfflineQueue,
  onToggleZenMode,
  onOpenSettings,
  onOpenAuditLog,
  onOpenCalculator,
  onOpenTimeMachine,
  onOpenSystemHealth,
  onOpenShortcutHelp,
  onOpenOnboarding,
  onOpenMobileQuickEntry,
  onLockSession,
  onOpenAi,
  navLayoutMode = 'topbar',
  onToggleNavLayoutMode,
  fullWidthMode = false,
  onToggleFullWidthMode,
  fontScale = 'md',
  onChangeFontScale,
  highContrast = false,
  onToggleHighContrast,
}) => {
  const [notifOpen, setNotifOpen] = useState(false);
  const [roleOpen, setRoleOpen] = useState(false);
  const [moreModulesOpen, setMoreModulesOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [nowClock, setNowClock] = useState('');

  const notifRef = useRef<HTMLDivElement>(null);
  const roleRef = useRef<HTMLDivElement>(null);
  const desktopMoreRef = useRef<HTMLDivElement>(null);
  const mobileMoreRef = useRef<HTMLDivElement>(null);
  const toolsRef = useRef<HTMLDivElement>(null);

  // Smooth Sliding Pill Indicator refs & measurements (Desktop/Tablet + Mobile)
  const desktopTrackRef = useRef<HTMLDivElement>(null);
  const desktopBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [desktopPill, setDesktopPill] = useState<{ x: number; w: number; visible: boolean }>({ x: 0, w: 0, visible: false });

  const mobileTrackRef = useRef<HTMLDivElement>(null);
  const mobileBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [mobilePill, setMobilePill] = useState<{ x: number; w: number; visible: boolean }>({ x: 0, w: 0, visible: false });
  const { snapshot: syncSnapshot, selectDevice } = useSyncEngine();

  const activeSyncDevice = syncSnapshot.deviceId ? getSyncDeviceInfo(syncSnapshot.deviceId) : null;
  const supaActive = syncSnapshot.modes.supabaseEnabled && syncSnapshot.supabase.configured;
  const supaOnline = supaActive && syncSnapshot.supabase.status === 'online';
  const supaSyncing = supaActive && syncSnapshot.supabase.status === 'syncing';
  const supaError = supaActive && syncSnapshot.supabase.status === 'error';
  const p2pEnabled = syncSnapshot.modes.p2pEnabled;
  const p2pOnline = p2pEnabled && syncSnapshot.p2p.status === 'online';
  const p2pSyncing = p2pEnabled && syncSnapshot.p2p.status === 'syncing';

  const syncDotClass =
    supaSyncing || p2pSyncing
      ? 'bg-sky-500 animate-pulse'
      : supaOnline || p2pOnline
      ? 'bg-emerald-500 live-dot-success'
      : supaError
      ? 'bg-rose-500'
      : p2pEnabled || supaActive
      ? 'bg-amber-500'
      : 'bg-slate-400';

  const activeSyncBadgeLabel = supaSyncing
    ? 'Supabase...'
    : p2pSyncing
    ? 'P2P...'
    : supaOnline && p2pEnabled
    ? 'Supabase · P2P'
    : supaOnline
    ? 'Supabase'
    : p2pOnline
    ? 'P2P متصل'
    : p2pEnabled
    ? 'P2P'
    : supaError
    ? 'Supabase خطا'
    : 'آفلاین';

  const activeDeviceShortLabel = activeSyncDevice ? activeSyncDevice.labelFa : 'انتخاب دستگاه';
  const activeDeviceIcon =
    syncSnapshot.deviceId === 'shop-laptop'
      ? 'laptop_mac'
      : syncSnapshot.deviceId
      ? 'smartphone'
      : 'devices';

  const closeAllMenus = () => {
    setNotifOpen(false);
    setRoleOpen(false);
    setMoreModulesOpen(false);
    setToolsOpen(false);
  };

  const unreadCount = notifications.filter((n) => !n.read).length;
  const visiblePrimaryNav = PRIMARY_NAV_ITEMS.filter((tab) =>
    isTabAllowedForRole(tab.id, role, showAllModules)
  );
  const visibleSecondaryNav = SECONDARY_NAV_ITEMS.filter((item) =>
    isTabAllowedForRole(item.id, role, showAllModules)
  );
  const isSecondaryActive = visibleSecondaryNav.some((s) => s.id === activeTab);
  const showClock = topBarPrefs?.showClock !== false;
  const showAudioToggle = topBarPrefs?.showAudioToggle !== false;
  const showCurrencyToggle = topBarPrefs?.showCurrencyToggle !== false;
  const showQuickSearch = topBarPrefs?.showQuickSearch !== false;

  useEffect(() => {
    if (!showClock || !toolsOpen) return;
    const updateClock = () => {
      const d = new Date();
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      const ss = String(d.getSeconds()).padStart(2, '0');
      setNowClock(toPersianDigits(`${hh}:${mm}:${ss}`));
    };
    updateClock();
    const timer = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timer);
  }, [showClock, toolsOpen]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (notifRef.current && !notifRef.current.contains(target)) setNotifOpen(false);
      if (roleRef.current && !roleRef.current.contains(target)) setRoleOpen(false);
      const inDesktopMore = desktopMoreRef.current?.contains(target);
      const inMobileMore = mobileMoreRef.current?.contains(target);
      if (!inDesktopMore && !inMobileMore) setMoreModulesOpen(false);
      if (toolsRef.current && !toolsRef.current.contains(target)) setToolsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeAllMenus();
      }
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const activeNavKey = isSecondaryActive ? '__more__' : activeTab;

  const measureSlidingPills = useCallback(() => {
    const dTrack = desktopTrackRef.current;
    const dBtn = desktopBtnRefs.current[activeNavKey];
    if (dTrack && dBtn && dTrack.offsetParent !== null) {
      const tr = dTrack.getBoundingClientRect();
      const br = dBtn.getBoundingClientRect();
      const nx = br.left - tr.left;
      const nw = br.width;
      const nVis = nw > 0;
      setDesktopPill((p) =>
        p.visible === nVis && Math.abs(p.x - nx) < 0.5 && Math.abs(p.w - nw) < 0.5
          ? p
          : { x: nx, w: nw, visible: nVis }
      );
    } else {
      setDesktopPill((p) => (p.visible ? { ...p, visible: false } : p));
    }

    const mTrack = mobileTrackRef.current;
    const mBtn = mobileBtnRefs.current[activeNavKey];
    if (mTrack && mBtn && mTrack.offsetParent !== null) {
      const tr = mTrack.getBoundingClientRect();
      const br = mBtn.getBoundingClientRect();
      const nx = br.left - tr.left;
      const nw = br.width;
      const nVis = nw > 0;
      setMobilePill((p) =>
        p.visible === nVis && Math.abs(p.x - nx) < 0.5 && Math.abs(p.w - nw) < 0.5
          ? p
          : { x: nx, w: nw, visible: nVis }
      );
    } else {
      setMobilePill((p) => (p.visible ? { ...p, visible: false } : p));
    }
  }, [activeNavKey]);

  useLayoutEffect(() => {
    measureSlidingPills();
    const raf1 = window.requestAnimationFrame(measureSlidingPills);
    const t1 = window.setTimeout(measureSlidingPills, 230);
    return () => {
      window.cancelAnimationFrame(raf1);
      window.clearTimeout(t1);
    };
  }, [measureSlidingPills, visiblePrimaryNav.length, compactHeaderNav, navLayoutMode, fullWidthMode, fontScale]);

  useEffect(() => {
    const onResize = () => measureSlidingPills();
    window.addEventListener('resize', onResize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    if (ro) {
      if (desktopTrackRef.current) ro.observe(desktopTrackRef.current);
      if (mobileTrackRef.current) ro.observe(mobileTrackRef.current);
    }
    return () => {
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
    };
  }, [measureSlidingPills]);

  return (
    <>
    <header
      className="sticky top-0 z-[55] w-full no-print"
    >
      <div className={`flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 pt-2.5 sm:pt-3 pb-2 ${fullWidthMode ? 'max-w-none' : 'max-w-[1600px]'} w-full mx-auto`}>
      {/* Brand Mark + Direct Sidebar Toggle (Desktop lg+) */}
      <div className="order-1 flex items-center gap-1.5 sm:gap-2 min-w-0">
        {onToggleNavLayoutMode && (
          <button
            type="button"
            onClick={onToggleNavLayoutMode}
            title={
              navLayoutMode === 'rail'
                ? 'بازگشت به منوی بالای صفحه'
                : 'باز کردن نوار کشویی بغل (۳ حالته)'
            }
            aria-label={
              navLayoutMode === 'rail'
                ? 'بازگشت به منوی بالای صفحه'
                : 'باز کردن نوار کشویی بغل'
            }
            aria-pressed={navLayoutMode === 'rail'}
            className={`hidden lg:inline-flex items-center justify-center w-9 h-9 rounded-full border glass-bento-inner cursor-pointer shrink-0 transition-colors duration-200 ${
              navLayoutMode === 'rail'
                ? 'bg-light-primary/12 border-light-primary/40 text-light-primary dark:text-dark-primary'
                : 'bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary'
            }`}
          >
            <Icon name={navLayoutMode === 'rail' ? 'menu_open' : 'view_sidebar'} className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          onClick={() => onSelectTab('overview')}
          title={companyName}
          className="flex items-center gap-2 sm:gap-2.5 px-2.5 sm:px-3 py-1 sm:py-1.5 min-w-0 max-w-[54vw] sm:max-w-none rounded-full bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant glass-bento-inner cursor-pointer hover:border-light-primary/40 dark:hover:border-dark-primary/40"
        >
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-light-primary/90 dark:bg-dark-primary-container text-white flex items-center justify-center shadow-sm shrink-0">
            <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M4 17L10 7L14 13L20 5"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path d="M4 20H20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
          <div className="flex flex-col text-right min-w-0">
            <span className="font-title text-[12.5px] sm:text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface leading-tight truncate">
              بیلیون حساب
            </span>
            <span className="hidden sm:block font-label text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
              سال مالی {toPersianDigits(fiscalYear)} · هسته ERP
            </span>
          </div>
        </button>
      </div>

      {/* Desktop (when topbar mode) Floating Segmented Pill Navigation with Smooth Sliding Indicator */}
      <nav
        aria-label="منوی اصلی بیلیون حساب"
        className={
          navLayoutMode === 'rail'
            ? 'hidden'
            : 'hidden lg:flex order-3 xl:order-2 w-full xl:w-auto justify-center min-w-0'
        }
      >
        <div
          role="tablist"
          aria-label="بخش‌های اصلی سامانه"
          className="relative inline-flex items-center p-1 min-h-[42px] rounded-full max-w-full overflow-visible bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-lowest/90 border border-light-outline-variant dark:border-dark-outline-variant glass-bento shadow-lg"
        >
          <div
            ref={desktopTrackRef}
            className="relative flex items-center gap-0.5 xl:gap-1 min-w-0 max-w-full"
          >
            {/* Single Persistent Sliding Pill Background */}
            <span
              aria-hidden="true"
              className="bh-sliding-pill"
              style={{
                width: `${desktopPill.w}px`,
                transform: `translate3d(${desktopPill.x}px, 0, 0)`,
                opacity: desktopPill.visible ? 1 : 0,
              }}
            />

            <div
              onScroll={measureSlidingPills}
              className="flex items-center gap-0.5 xl:gap-1 overflow-x-auto no-scrollbar rounded-full px-0.5 min-w-0"
            >
              {visiblePrimaryNav.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      desktopBtnRefs.current[tab.id] = el;
                    }}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    title={tab.label}
                    onClick={() => onSelectTab(tab.id)}
                    className={`relative z-10 inline-flex items-center gap-1 px-1.5 lg:px-2 xl:px-2.5 h-8 rounded-full text-[10.5px] lg:text-[11px] xl:text-[11.5px] font-semibold whitespace-nowrap shrink-0 transition-colors duration-200 cursor-pointer ${
                      active
                        ? 'text-white'
                        : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                    }`}
                  >
                    <Icon name={tab.icon} className="w-[13.5px] h-[13.5px] lg:w-[14px] lg:h-[14px] xl:w-[15px] xl:h-[15px]" aria-hidden="true" />
                    {(!compactHeaderNav || active) && <span>{tab.label}</span>}
                  </button>
                );
              })}
            </div>

            {/* Secondary Modules Trigger (outside scroll strip so dropdown never clips!) */}
            <div className="relative z-10 shrink-0" ref={desktopMoreRef}>
              <button
                ref={(el) => {
                  desktopBtnRefs.current['__more__'] = el;
                }}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setNotifOpen(false);
                  setRoleOpen(false);
                  setToolsOpen(false);
                  setMoreModulesOpen((v) => !v);
                }}
                aria-expanded={moreModulesOpen}
                className={`inline-flex items-center gap-0.5 lg:gap-1 px-1.5 lg:px-2 xl:px-2.5 h-8 rounded-full text-[10.5px] lg:text-[11px] xl:text-[11.5px] font-semibold whitespace-nowrap transition-colors duration-200 cursor-pointer ${
                  isSecondaryActive
                    ? 'text-white'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                }`}
              >
                <Icon name="apps" className="w-[13.5px] h-[13.5px] lg:w-[14px] lg:h-[14px] xl:w-[15px] xl:h-[15px]" aria-hidden="true" />
                <span>سایر</span>
                <span className="hidden xl:inline"> ماژول‌ها</span>
                <Icon name="expand_more" className="w-[13px] h-[13px] xl:w-[14px] xl:h-[14px]" aria-hidden="true" />
              </button>

            {moreModulesOpen && (() => {
              const groups = [
                { title: 'مالی، کدینگ و حسابرسی', ids: ['accounts', 'currencies', 'audit', 'finance-ops'] },
                { title: 'عملیات، بازرگانی و انبار', ids: ['commercial', 'warehouse-crm', 'corporate'] },
                { title: 'طراحی و تنظیمات سیستم', ids: ['studio', 'settings'] },
              ];
              return (
                <ViewportPopover
                  preferredAlign="end"
                  gap={10}
                  onClose={() => setMoreModulesOpen(false)}
                  ariaLabel="سایر ماژول‌ها"
                  className="top-full end-0 w-80 max-w-[calc(100vw-1.5rem)] max-h-[75vh] overflow-y-auto rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-2 z-[90] flex flex-col gap-1.5"
                >
                  <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10.5px] font-bold text-light-on-surface-variant border-b border-light-outline-variant dark:border-dark-outline-variant">
                    <span>{showAllModules ? 'همه ۱۶ ماژول سامانه' : `ماژول‌های مجاز (${USER_ROLE_LABELS[role]})`}</span>
                    {onToggleShowAllModules && (
                      <button
                        type="button"
                        onClick={onToggleShowAllModules}
                        className="text-light-primary dark:text-dark-primary hover:underline cursor-pointer whitespace-nowrap"
                      >
                        {showAllModules ? 'نمای متمرکز نقش' : 'نمایش همه ۱۶ ماژول'}
                      </button>
                    )}
                  </div>
                  {groups.map((grp) => {
                    const grpItems = visibleSecondaryNav.filter((it) => grp.ids.includes(it.id));
                    if (grpItems.length === 0) return null;
                    return (
                      <div key={grp.title} className="flex flex-col gap-0.5">
                        <div className="px-2.5 pt-1 text-[10px] font-bold text-light-on-surface-variant/80 dark:text-dark-on-surface-variant/80">
                          {grp.title}
                        </div>
                        {grpItems.map((item) => {
                          const active = activeTab === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                setMoreModulesOpen(false);
                                if (item.id === 'settings') {
                                  onOpenSettings();
                                } else {
                                  onSelectTab(item.id);
                                }
                              }}
                              className={`text-right px-2.5 py-1.5 rounded-xl flex items-center gap-2.5 cursor-pointer transition-colors ${
                                active
                                  ? 'bg-light-primary/10 dark:bg-dark-primary-container/25 text-light-primary dark:text-dark-primary font-bold'
                                  : 'hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container'
                              }`}
                            >
                              <Icon name={item.icon} className="w-[18px] h-[18px] text-light-tertiary dark:text-dark-tertiary shrink-0" aria-hidden="true" />
                              <div className="flex flex-col min-w-0">
                                <span className="text-[12px] font-semibold">{item.label}</span>
                                <span className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                  {item.desc}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </ViewportPopover>
              );
            })()}
            </div>
          </div>
        </div>
      </nav>

      {/* Mobile & Tablet Floating Bottom Navigation Dock moved outside <header> below */}

      {/* Left Utility Actions */}
      <div className="order-2 xl:order-3 flex items-center gap-1 sm:gap-1.5 flex-nowrap">

        {showQuickSearch && (
          <button
            type="button"
            onClick={onOpenQuickSearch}
            aria-label="جستجوی هوشمند"
            title="جستجوی هوشمند و دستورات فوری (Ctrl+K)"
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 h-9 rounded-full bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container glass-bento-inner cursor-pointer text-[12px]"
          >
            <Icon name="search" className="w-[16px] h-[16px]" aria-hidden="true" />
            <kbd
              dir="ltr"
              className="text-[10px] font-mono px-1 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant"
            >
              ⌘K
            </kbd>
          </button>
        )}

        {showCurrencyToggle && (
          <button
            type="button"
            onClick={onToggleCurrencyUnit}
            title="تغییر واحد نمایش پول (ریال / تومان)"
            aria-label="تغییر واحد نمایش پول"
            className="hidden md:inline-flex items-center justify-center px-2.5 h-9 rounded-full bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant text-[11px] font-bold text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container glass-bento-inner cursor-pointer whitespace-nowrap shrink-0"
          >
            {currencyUnit === 'IRR' ? 'ریال' : 'تومان'}
          </button>
        )}

        <button
          type="button"
          onClick={onTogglePrivacyBlur}
          aria-pressed={privacyBlur}
          title={privacyBlur ? 'نمایش مبالغ مالی' : 'مخفی‌سازی مبالغ حساس (Alt+H)'}
          aria-label={privacyBlur ? 'نمایش مبالغ مالی' : 'مخفی‌سازی مبالغ حساس'}
          className={`hidden md:inline-flex items-center justify-center w-9 h-9 rounded-full border glass-bento-inner cursor-pointer transition-colors shrink-0 ${
            privacyBlur
              ? 'bg-light-primary/15 border-light-primary text-light-primary dark:text-dark-primary'
              : 'bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container'
          }`}
        >
          <Icon name={privacyBlur ? 'visibility_off' : 'visibility'} className="w-[18px] h-[18px]" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onCycleThemeMode}
          aria-label={`پوسته فعلی: ${THEME_LABELS[themeMode]} — کلیک برای تغییر`}
          title={`پوسته فعلی: ${THEME_LABELS[themeMode]} (روز / شب / اورا)`}
          className="inline-flex items-center justify-center gap-1 w-9 h-9 sm:w-auto sm:px-2.5 sm:h-9 rounded-full bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container glass-bento-inner cursor-pointer text-[11px] font-semibold shrink-0"
        >
          <Icon name={THEME_ICONS[themeMode]} className="w-[17px] h-[17px]" aria-hidden="true" />
          <span className="hidden lg:inline">{THEME_LABELS[themeMode]}</span>
        </button>

        {/* System Tools & Shortcuts Menu */}
        <div className="relative" ref={toolsRef}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setNotifOpen(false);
              setRoleOpen(false);
              setMoreModulesOpen(false);
              setToolsOpen((v) => !v);
            }}
            aria-expanded={toolsOpen}
            aria-label="ابزارهای سیستمی، ماشین‌حساب و راهنما"
            title="ابزارها، ساعت زنده، تراکم جدول، ماشین‌حساب، لاگ ممیزی و راهنما"
            className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container glass-bento-inner cursor-pointer shrink-0"
          >
            <Icon name="tune" className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>

          {toolsOpen && (
            <ViewportPopover
              preferredAlign="end"
              gap={8}
              onClose={() => setToolsOpen(false)}
              ariaLabel="ابزارهای سیستمی"
              className="top-full end-0 w-72 max-w-[calc(100vw-1.5rem)] max-h-[75dvh] overflow-y-auto rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-2 z-[90] flex flex-col gap-1 text-[12px]"
            >
              {/* Live Clock & Quick Status Row */}
              {showClock && nowClock && (
                <div className="px-2.5 py-1.5 flex items-center justify-between text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant border-b border-light-outline-variant dark:border-dark-outline-variant">
                  <span className="font-semibold">ابزارهای سریع سامانه</span>
                  <span className="font-mono tabular-nums flex items-center justify-end gap-1 min-w-[74px]" dir="ltr">
                    <Icon name="schedule" className="w-[13px] h-[13px] text-light-tertiary dark:text-dark-tertiary" aria-hidden="true" />
                    {nowClock}
                  </span>
                </div>
              )}

              {/* Compact Quick Utilities Grid (Desktop shows secondary tools, Mobile shows all) */}
              <div className="grid grid-cols-3 md:grid-cols-2 gap-1 pb-1.5 mb-1 border-b border-light-outline-variant dark:border-dark-outline-variant">
                {showQuickSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setToolsOpen(false);
                      onOpenQuickSearch();
                    }}
                    className="sm:hidden flex flex-col items-center gap-0.5 py-1.5 px-1 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[10px] font-semibold cursor-pointer"
                  >
                    <Icon name="search" className="w-[16px] h-[16px] text-light-tertiary" />
                    <span>جستجو</span>
                  </button>
                )}
                {showCurrencyToggle && (
                  <button
                    type="button"
                    onClick={onToggleCurrencyUnit}
                    className="md:hidden flex flex-col items-center gap-0.5 py-1.5 px-1 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[10px] font-semibold cursor-pointer"
                  >
                    <Icon name="payments" className="w-[16px] h-[16px] text-emerald-600" />
                    <span>{currencyUnit === 'IRR' ? 'واحد: ریال' : 'واحد: تومان'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onTogglePrivacyBlur}
                  className={`md:hidden flex flex-col items-center gap-0.5 py-1.5 px-1 rounded-xl text-[10px] font-semibold cursor-pointer ${
                    privacyBlur ? 'bg-light-primary/15 text-light-primary' : 'bg-light-surface-container-low dark:bg-dark-surface-container'
                  }`}
                >
                  <Icon name={privacyBlur ? 'visibility_off' : 'visibility'} className="w-[16px] h-[16px]" />
                  <span>{privacyBlur ? 'نمایش مبلغ' : 'حریم مبالغ'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    onOpenCalculator();
                  }}
                  className="flex flex-col items-center gap-0.5 py-1.5 px-1 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[10px] font-semibold cursor-pointer"
                >
                  <Icon name="calculate" className="w-[16px] h-[16px] text-amber-600" />
                  <span>ماشین‌حساب</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleTableDensity}
                  className={`flex flex-col items-center gap-0.5 py-1.5 px-1 rounded-xl text-[10px] font-semibold cursor-pointer ${
                    tableDensity === 'compact' ? 'bg-light-primary/15 text-light-primary' : 'bg-light-surface-container-low dark:bg-dark-surface-container'
                  }`}
                >
                  <Icon name="density_small" className="w-[16px] h-[16px]" />
                  <span>{tableDensity === 'compact' ? 'جدول عادی' : 'جدول فشرده'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    onOpenAuditLog();
                  }}
                  className="flex flex-col items-center gap-0.5 py-1.5 px-1 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[10px] font-semibold cursor-pointer hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high"
                >
                  <Icon name="history" className="w-[16px] h-[16px] text-indigo-600 dark:text-indigo-400" />
                  <span>لاگ ممیزی</span>
                </button>
                {showAudioToggle && onToggleAudio && (
                  <button
                    type="button"
                    onClick={onToggleAudio}
                    aria-pressed={audioEnabled}
                    className={`flex flex-col items-center gap-0.5 py-1.5 px-1 rounded-xl text-[10px] font-semibold cursor-pointer ${
                      audioEnabled ? 'bg-light-surface-container-low dark:bg-dark-surface-container' : 'bg-light-primary/10 text-light-primary dark:text-dark-primary'
                    }`}
                  >
                    <Icon name={audioEnabled ? 'volume_up' : 'volume_off'} className="w-[16px] h-[16px]" />
                    <span>{audioEnabled ? 'صدا: روشن' : 'صدا: قطع'}</span>
                  </button>
                )}
              </div>

              {(onChangeFontScale || onToggleHighContrast) && (
                <div className="flex flex-col gap-1.5 px-1 pb-1.5 mb-1 border-b border-light-outline-variant dark:border-dark-outline-variant">
                  {onChangeFontScale && (
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-light-on-surface-variant font-semibold flex items-center gap-1">
                        <Icon name="format_size" className="w-[14px] h-[14px]" aria-hidden="true" />
                        اندازه فونت
                      </span>
                      <div className="inline-flex rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container p-0.5 gap-0.5">
                        {([
                          { id: 'sm', label: 'کوچک' },
                          { id: 'md', label: 'استاندارد' },
                          { id: 'lg', label: 'درشت' },
                        ] as const).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onChangeFontScale(opt.id)}
                            aria-pressed={fontScale === opt.id}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                              fontScale === opt.id
                                ? 'bg-light-primary text-white shadow-sm'
                                : 'text-light-on-surface-variant hover:text-light-on-surface'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {onToggleHighContrast && (
                    <button
                      type="button"
                      onClick={onToggleHighContrast}
                      aria-pressed={highContrast}
                      className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        highContrast
                          ? 'bg-light-primary/12 text-light-primary dark:text-dark-primary border border-light-primary/30'
                          : 'bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <Icon name="contrast" className="w-[15px] h-[15px]" aria-hidden="true" />
                        کنتراست بالا (خوانایی بیشتر)
                      </span>
                      <span className="text-[10px] font-bold">{highContrast ? 'فعال' : 'خاموش'}</span>
                    </button>
                  )}
                </div>
              )}

              {onOpenActionPalette && (
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    onOpenActionPalette();
                  }}
                  className="text-right px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Icon name="terminal" className="w-[16px] h-[16px] text-light-primary" />
                    <span>پالت دستورات حسابداری</span>
                  </span>
                  <kbd dir="ltr" className="text-[10px] font-mono px-1 rounded bg-light-surface-container dark:bg-dark-surface-container">Alt+P</kbd>
                </button>
              )}
              {onToggleZenMode && (
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    onToggleZenMode();
                  }}
                  className="text-right px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Icon name="fullscreen" className="w-[16px] h-[16px] text-indigo-600" />
                    <span>نمای تمرکز جدول (Zen)</span>
                  </span>
                  <kbd dir="ltr" className="text-[10px] font-mono px-1 rounded bg-light-surface-container dark:bg-dark-surface-container">Alt+F</kbd>
                </button>
              )}
              {onToggleNavLayoutMode && (
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    onToggleNavLayoutMode();
                  }}
                  className="hidden lg:flex text-right px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Icon name={navLayoutMode === 'rail' ? 'toolbar' : 'view_sidebar'} className="w-[16px] h-[16px] text-light-tertiary dark:text-dark-tertiary" />
                    <span>{navLayoutMode === 'rail' ? 'منوی بالای صفحه (کلاسیک)' : 'نوار کشویی بغل (دسکتاپ)'}</span>
                  </span>
                </button>
              )}
              {onToggleFullWidthMode && (
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    onToggleFullWidthMode();
                  }}
                  className="hidden xl:flex text-right px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Icon name={fullWidthMode ? 'close_fullscreen' : 'open_in_full'} className="w-[16px] h-[16px] text-emerald-600" />
                    <span>{fullWidthMode ? 'عرض استاندارد داشبورد' : 'حالت تمام‌عرض (Ultra-Wide)'}</span>
                  </span>
                </button>
              )}
              {onOpenOfflineGuide && (
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    onOpenOfflineGuide();
                  }}
                  className="text-right px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Icon name="offline_bolt" className="w-[16px] h-[16px] text-emerald-600" />
                    <span>راهنمای هوشمند آفلاین</span>
                  </span>
                  <kbd dir="ltr" className="text-[10px] font-mono px-1 rounded bg-light-surface-container dark:bg-dark-surface-container">Alt+G</kbd>
                </button>
              )}
              {onOpenOfflineQueue && (
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    onOpenOfflineQueue();
                  }}
                  className="text-right px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Icon name="sync_problem" className="w-[16px] h-[16px] text-amber-600" />
                    <span>صف همگام‌سازی و تداخل</span>
                  </span>
                  {pendingOfflineCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-200 text-[10px] font-bold">
                      {toPersianDigits(pendingOfflineCount)}
                    </span>
                  )}
                </button>
              )}
              <div className="border-t border-light-outline-variant dark:border-dark-outline-variant my-0.5" />
              <button
                type="button"
                onClick={() => {
                  setToolsOpen(false);
                  onOpenTimeMachine();
                }}
                className="text-right px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center gap-2 cursor-pointer"
              >
                <Icon name="history_toggle_off" className="w-[16px] h-[16px] text-indigo-600" />
                <span>ماشین زمان مالی (اسنپ‌شات)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setToolsOpen(false);
                  onOpenSystemHealth();
                }}
                className="text-right px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center gap-2 cursor-pointer"
              >
                <Icon name="monitor_heart" className="w-[16px] h-[16px] text-emerald-600" />
                <span>پایش سلامت سیستم و حافظه</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setToolsOpen(false);
                  onOpenMobileQuickEntry();
                }}
                className="text-right px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center gap-2 cursor-pointer"
              >
                <Icon name="bolt" className="w-[16px] h-[16px] text-cyan-600" />
                <span>ثبت سریع موبایلی (۱-کلیک)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setToolsOpen(false);
                  onOpenShortcutHelp();
                }}
                className="text-right px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Icon name="keyboard" className="w-[16px] h-[16px] text-amber-600" />
                  <span>راهنمای کلیدهای میانبر</span>
                </span>
                <kbd dir="ltr" className="text-[10px] font-mono px-1 rounded bg-light-surface-container dark:bg-dark-surface-container">F1</kbd>
              </button>
              <button
                type="button"
                onClick={() => {
                  setToolsOpen(false);
                  onOpenOnboarding();
                }}
                className="text-right px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center gap-2 cursor-pointer"
              >
                <Icon name="explore" className="w-[16px] h-[16px] text-light-primary" />
                <span>تور آشنایی تعاملی سامانه</span>
              </button>
            </ViewportPopover>
          )}
        </div>

        {/* Notifications */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setToolsOpen(false);
              setRoleOpen(false);
              setMoreModulesOpen(false);
              setNotifOpen((prev) => !prev);
            }}
            aria-expanded={notifOpen}
            aria-label="مرکز اعلان‌های هوشمند"
            className="relative inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container glass-bento-inner cursor-pointer shrink-0"
          >
            <Icon name="notifications" className="w-[18px] h-[18px]" aria-hidden="true" />
            {unreadCount > 0 && (
              <span
                className="absolute top-1.5 start-1.5 w-2 h-2 rounded-full bg-light-primary live-dot-primary"
                aria-hidden="true"
              />
            )}
          </button>

          {notifOpen && (
            <ViewportPopover
              preferredAlign="end"
              gap={8}
              onClose={() => setNotifOpen(false)}
              ariaLabel="مرکز اعلان‌های هوشمند"
              className="top-full end-0 w-80 max-w-[calc(100vw-1.5rem)] max-h-[75dvh] overflow-y-auto rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-3 z-[90] flex flex-col gap-2"
            >
              <div className="flex items-center justify-between border-b border-light-outline-variant dark:border-dark-outline-variant pb-2">
                <span className="font-title text-[13px] font-bold text-light-on-surface dark:text-dark-on-surface">
                  مرکز اعلان‌های هوشمند
                </span>
                <div className="flex items-center gap-2">
                  <span className="px-1.5 py-0.5 rounded bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-[11px] font-semibold">
                    {toPersianDigits(unreadCount)} مورد
                  </span>
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="text-[11px] text-light-tertiary dark:text-dark-tertiary hover:underline cursor-pointer"
                  >
                    خوانده شد
                  </button>
                </div>
              </div>
              {notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    onSelectTab(n.targetTab);
                    setNotifOpen(false);
                  }}
                  className="text-right flex flex-col gap-0.5 rounded-lg p-2 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container cursor-pointer transition-colors"
                >
                  <span
                    className={`text-[12px] font-semibold ${
                      n.tone === 'error'
                        ? 'text-light-primary dark:text-dark-primary'
                        : n.tone === 'success'
                        ? 'text-success dark:text-emerald-300'
                        : 'text-light-on-surface dark:text-dark-on-surface'
                    }`}
                  >
                    {n.title}
                  </span>
                  <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {n.subtitle}
                  </span>
                </button>
              ))}
            </ViewportPopover>
          )}
        </div>

        {/* Active Sync Device & Mode Selector (replaces static role display) */}
        <div className="relative" ref={roleRef}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setToolsOpen(false);
              setNotifOpen(false);
              setMoreModulesOpen(false);
              setRoleOpen((prev) => !prev);
            }}
            aria-expanded={roleOpen}
            aria-label={`دستگاه فعال: ${activeDeviceShortLabel} — ${activeSyncBadgeLabel}`}
            title={`دستگاه فعال: ${activeDeviceShortLabel} | همگام‌سازی: ${activeSyncBadgeLabel} | اپراتور: ${operatorName}`}
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 h-8 sm:h-9 rounded-full bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant text-[11px] font-medium text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container glass-bento-inner cursor-pointer max-w-[230px]"
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${syncDotClass}`} aria-hidden="true" />
            <Icon name={activeDeviceIcon} className="w-[14px] h-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0 hidden sm:inline" aria-hidden="true" />
            <span className="hidden md:inline font-bold max-w-[96px] truncate">{activeDeviceShortLabel}</span>
            <span className="hidden lg:inline text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
              {activeSyncBadgeLabel}
            </span>
            <Icon name="expand_more" className="w-[15px] h-[15px] shrink-0" aria-hidden="true" />
          </button>

          {roleOpen && (
            <ViewportPopover
              preferredAlign="end"
              gap={8}
              onClose={() => setRoleOpen(false)}
              ariaLabel="دستگاه فعال، همگام‌سازی و حساب کاربری"
              className="top-full end-0 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-2 z-[90] flex flex-col gap-1.5"
            >
              {/* Active Device & Live Sync Modes */}
              <div className="p-2 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 border border-light-outline-variant/60 dark:border-dark-outline-variant/60 flex flex-col gap-2">
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="font-bold text-light-on-surface dark:text-dark-on-surface">
                    دستگاه و همگام‌سازی فعال
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <span className={`w-1.5 h-1.5 rounded-full ${syncDotClass}`} aria-hidden="true" />
                    {activeSyncBadgeLabel}
                  </span>
                </div>

                <div className="flex flex-col gap-1">
                  {SYNC_DEVICES.map((dev) => {
                    const isSelected = syncSnapshot.deviceId === dev.id;
                    return (
                      <button
                        key={dev.id}
                        type="button"
                        onClick={() => void selectDevice(dev.id)}
                        className={`px-2 py-1.5 rounded-lg text-[11.5px] flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 font-bold border border-emerald-500/30'
                            : 'text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high border border-transparent'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                          <Icon
                            name={dev.id === 'shop-laptop' ? 'laptop_mac' : 'smartphone'}
                            className="w-[14px] h-[14px] shrink-0"
                            aria-hidden="true"
                          />
                          <span className="truncate">{dev.labelFa}</span>
                        </span>
                        {isSelected && <Icon name="check" className="w-[14px] h-[14px] shrink-0" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[10.5px]">
                  <div className={`px-2 py-1 rounded-lg border flex items-center justify-between ${
                    supaOnline
                      ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                      : supaError
                      ? 'bg-rose-500/10 border-rose-500/25 text-rose-700 dark:text-rose-300'
                      : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant/60 text-light-on-surface-variant'
                  }`}>
                    <span className="font-semibold">Supabase</span>
                    <span>{supaSyncing ? 'ارسال...' : supaOnline ? 'متصل' : supaError ? 'خطا' : supaActive ? 'قطع' : 'خاموش'}</span>
                  </div>
                  <div className={`px-2 py-1 rounded-lg border flex items-center justify-between ${
                    p2pOnline
                      ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                      : p2pEnabled
                      ? 'bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-300'
                      : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant/60 text-light-on-surface-variant'
                  }`}>
                    <span className="font-semibold">P2P</span>
                    <span>{p2pSyncing ? 'اتصال...' : p2pOnline ? 'متصل' : p2pEnabled ? 'آماده' : 'خاموش'}</span>
                  </div>
                </div>

                {syncSnapshot.pendingSupabaseOps > 0 && (
                  <div className="text-[10px] text-amber-700 dark:text-amber-300 font-semibold px-1">
                    {toPersianDigits(syncSnapshot.pendingSupabaseOps)} تغییر در صف ارسال ابری (Outbox)
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setRoleOpen(false);
                    onOpenSettings();
                  }}
                  className="text-center py-1 rounded-lg text-[10.5px] font-bold text-light-primary dark:text-dark-primary bg-light-primary/8 dark:bg-dark-primary-container/15 hover:bg-light-primary/15 cursor-pointer"
                >
                  تنظیمات همگام‌سازی و بکاپ
                </button>
              </div>

              {/* Operator & Role Switcher */}
              <div className="px-2 pt-0.5 text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                  {operatorPhotoUrl && (
                    <img
                      src={operatorPhotoUrl}
                      alt={operatorName}
                      className="w-4 h-4 rounded-full object-cover shrink-0"
                    />
                  )}
                  <span className="truncate">اپراتور: <strong className="text-light-on-surface dark:text-dark-on-surface">{operatorName}</strong></span>
                </span>
                <span className="text-[10px] shrink-0">{USER_ROLE_LABELS[role]}</span>
              </div>
              <div className="flex flex-col gap-0.5">
                {(Object.keys(USER_ROLE_LABELS) as UserRole[]).map((rk) => (
                  <button
                    key={rk}
                    type="button"
                    onClick={() => {
                      onChangeRole(rk);
                      setRoleOpen(false);
                    }}
                    className={`text-right px-2.5 py-1.5 rounded-lg text-[11.5px] flex items-center justify-between cursor-pointer ${
                      role === rk
                        ? 'bg-light-primary/10 dark:bg-dark-primary-container/20 text-light-primary dark:text-dark-primary font-bold'
                        : 'text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container'
                    }`}
                  >
                    <span>{USER_ROLE_LABELS[rk]}</span>
                    {role === rk && (
                      <Icon name="check" className="w-[14px] h-[14px]" aria-hidden="true" />
                    )}
                  </button>
                ))}
              </div>
              {onToggleShowAllModules && (
                <button
                  type="button"
                  onClick={() => onToggleShowAllModules()}
                  className="mt-0.5 border-t border-light-outline-variant dark:border-dark-outline-variant text-right px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-light-tertiary dark:text-dark-tertiary flex items-center justify-between gap-1.5 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container cursor-pointer"
                >
                  <span>{showAllModules ? 'نمای متمرکز نقش' : 'نمایش همه ۱۶ ماژول'}</span>
                  <Icon name={showAllModules ? 'filter_list' : 'apps'} className="w-[14px] h-[14px]" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setRoleOpen(false);
                  onLockSession();
                }}
                className="border-t border-light-outline-variant dark:border-dark-outline-variant text-right px-2.5 py-1.5 rounded-lg text-[11.5px] text-warning flex items-center gap-1.5 hover:bg-warning-container/40 cursor-pointer"
              >
                <Icon name="lock" className="w-[14px] h-[14px]" aria-hidden="true" />
                <span>قفل فوری جلسه</span>
              </button>
            </ViewportPopover>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="تنظیمات سیستم"
          title="تنظیمات سیستم (پوسته، RBAC، قالب فاکتور، پشتیبان)"
          className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container glass-bento-inner cursor-pointer shrink-0"
        >
          <Icon name="settings" className="w-[18px] h-[18px]" aria-hidden="true" />
        </button>
      </div>
      </div>
    </header>

    {/* Mobile & Tablet Floating Bottom Navigation Dock (sibling outside <header> so fixed bottom is never trapped) */}
    <nav
      aria-label="منوی موبایل و تبلت بیلیون حساب"
      className="flex lg:hidden fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] md:bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] left-2 right-2 sm:left-4 sm:right-4 max-w-xl md:max-w-3xl mx-auto z-[60] bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-lowest/90 backdrop-blur-md border border-light-outline-variant/65 dark:border-dark-outline-variant/65 p-1 sm:p-1.5 rounded-full shadow-2xl items-center glass-bento overflow-visible no-print"
    >
      <div
        ref={mobileTrackRef}
        className="relative flex items-center justify-between gap-0 sm:gap-0.5 md:gap-1 w-full min-w-0"
      >
        {/* Single Persistent Sliding Pill Background on Mobile & Tablet */}
        <span
          aria-hidden="true"
          className="bh-sliding-pill"
          style={{
            width: `${mobilePill.w}px`,
            transform: `translate3d(${mobilePill.x}px, 0, 0)`,
            opacity: mobilePill.visible ? 1 : 0,
          }}
        />

        {visiblePrimaryNav.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                mobileBtnRefs.current[tab.id] = el;
              }}
              role="tab"
              type="button"
              aria-selected={active}
              title={tab.label}
              onClick={() => onSelectTab(tab.id)}
              className={`relative z-10 flex items-center justify-center gap-0.5 sm:gap-1 rounded-full shrink-0 transition-[padding,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/60 md:px-2.5 md:min-h-[38px] ${
                active
                  ? 'text-white px-2 sm:px-3 min-h-[34px] sm:min-h-[38px]'
                  : 'w-7 h-8 sm:w-9 sm:h-9 md:w-auto md:h-auto text-light-on-surface-variant dark:text-dark-on-surface-variant hover:md:text-light-on-surface dark:hover:md:text-dark-on-surface'
              }`}
            >
              <Icon name={tab.icon} className="w-[16px] h-[16px] sm:w-[18px] sm:h-[18px] md:w-[16px] md:h-[16px] shrink-0" aria-hidden="true" />
              <span
                className={`text-[9.5px] sm:text-[10.5px] md:text-[11px] font-bold whitespace-nowrap overflow-hidden transition-[max-width,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] md:max-w-none md:opacity-100 ${
                  active ? 'max-w-[56px] sm:max-w-[96px] opacity-100' : 'max-w-0 opacity-0'
                }`}
              >
                {tab.label}
              </span>
            </button>
          );
        })}

        {/* Secondary Modules Dropdown for Mobile & Tablet */}
        <div className="relative z-10 shrink-0" ref={mobileMoreRef}>
          <button
            ref={(el) => {
              mobileBtnRefs.current['__more__'] = el;
            }}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setNotifOpen(false);
              setRoleOpen(false);
              setToolsOpen(false);
              setMoreModulesOpen((v) => !v);
            }}
            aria-expanded={moreModulesOpen}
            aria-label="سایر ماژول‌ها"
            className={`flex items-center justify-center gap-0.5 sm:gap-1 rounded-full shrink-0 transition-[padding,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/60 md:px-2.5 md:min-h-[38px] ${
              isSecondaryActive
                ? 'text-white px-2 sm:px-3 min-h-[34px] sm:min-h-[38px]'
                : 'w-7 h-8 sm:w-9 sm:h-9 md:w-auto md:h-auto text-light-on-surface-variant dark:text-dark-on-surface-variant hover:md:text-light-on-surface dark:hover:md:text-dark-on-surface'
            }`}
          >
            <Icon name="apps" className="w-[16px] h-[16px] sm:w-[18px] sm:h-[18px] md:w-[16px] md:h-[16px] shrink-0" aria-hidden="true" />
            <span
              className={`text-[9.5px] sm:text-[10.5px] md:text-[11px] font-bold whitespace-nowrap overflow-hidden transition-[max-width,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] md:max-w-none md:opacity-100 ${
                isSecondaryActive ? 'max-w-[44px] sm:max-w-[56px] opacity-100' : 'max-w-0 opacity-0'
              }`}
            >
              سایر
            </span>
          </button>

          {moreModulesOpen && (
            <ViewportPopover
              preferredAlign="end"
              placement="top"
              gap={12}
              onClose={() => setMoreModulesOpen(false)}
              ariaLabel="سایر ماژول‌ها"
              className="bottom-full end-0 w-72 max-w-[calc(100vw-1.5rem)] max-h-[65dvh] overflow-y-auto rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-2 z-[90] flex flex-col gap-1"
            >
              <div className="px-2.5 py-1 flex items-center justify-between gap-2 text-[10.5px] font-bold text-light-on-surface-variant border-b border-light-outline-variant dark:border-dark-outline-variant">
                <span>{showAllModules ? 'همه ۱۶ ماژول' : 'ماژول‌های نقش'}</span>
                {onToggleShowAllModules && (
                  <button
                    type="button"
                    onClick={onToggleShowAllModules}
                    className="text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                  >
                    {showAllModules ? 'نمای متمرکز' : 'نمایش همه'}
                  </button>
                )}
              </div>
              {visibleSecondaryNav.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setMoreModulesOpen(false);
                      if (item.id === 'settings') {
                        onOpenSettings();
                      } else {
                        onSelectTab(item.id);
                      }
                    }}
                    className={`text-right px-2.5 py-2 rounded-xl flex items-center gap-2.5 cursor-pointer transition-colors ${
                      active
                        ? 'bg-light-primary/10 dark:bg-dark-primary-container/25 text-light-primary dark:text-dark-primary font-bold'
                        : 'hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container'
                    }`}
                  >
                    <Icon name={item.icon} className="w-[18px] h-[18px] text-light-tertiary dark:text-dark-tertiary shrink-0" aria-hidden="true" />
                    <div className="flex flex-col min-w-0">
                      <span className="text-[12px] font-semibold">{item.label}</span>
                      <span className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {item.desc}
                      </span>
                    </div>
                  </button>
                );
              })}
            </ViewportPopover>
          )}
        </div>

        {onOpenAi && (
          <button
            type="button"
            onClick={() => {
              closeAllMenus();
              onOpenAi();
            }}
            aria-label="دستیار هوشمند ماسکت"
            title="دستیار هوشمند ماسکت"
            className="relative z-10 flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full shrink-0 bg-gradient-to-tr from-violet-600 via-purple-600 to-indigo-600 text-white shadow-md cursor-pointer"
          >
            <Icon name="smart_toy" className="w-[16px] h-[16px] sm:w-[18px] sm:h-[18px]" aria-hidden="true" />
          </button>
        )}
      </div>
    </nav>
    </>
  );
};
