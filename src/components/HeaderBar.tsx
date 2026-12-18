import React, { useEffect, useRef, useState } from 'react';
import { CurrencyUnit, NavTab, NotificationItem, TableDensity, ThemeMode, TopBarPreferences, UserRole } from '../types';
import { toPersianDigits, USER_ROLE_LABELS } from '../data/accountingData';
import { isTabAllowedForRole, PRIMARY_NAV_ITEMS, SECONDARY_NAV_ITEMS } from '../data/enterpriseEngines';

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
    if (!showClock) return;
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
  }, [showClock]);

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

  return (
    <header className="relative z-40 flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 pt-2.5 sm:pt-3 pb-2 max-w-[1600px] w-full mx-auto no-print">
      {/* Brand Mark */}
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

      {/* Tablet & Desktop Segmented Pill Navigation */}
      <nav
        aria-label="منوی اصلی بیلیون حساب"
        className="hidden md:flex order-3 2xl:order-2 w-full 2xl:w-auto justify-center overflow-visible"
      >
        <div
          role="tablist"
          aria-label="بخش‌های اصلی سامانه"
          className="inline-flex flex-wrap justify-center items-center gap-0.5 lg:gap-1 p-1 lg:p-1.5 rounded-2xl xl:rounded-full max-w-full bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant glass-bento"
        >
          {visiblePrimaryNav.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                title={tab.label}
                onClick={() => onSelectTab(tab.id)}
                className={`inline-flex items-center gap-1 px-2 lg:px-2.5 xl:px-3 py-1.5 rounded-full text-[11px] xl:text-[11.5px] font-semibold whitespace-nowrap transition-all cursor-pointer ${
                  active
                    ? 'prominent-red-btn text-white'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container/80 dark:hover:bg-dark-surface-container/70'
                }`}
              >
                <span className="material-symbols-outlined text-[14px] xl:text-[15px]" aria-hidden="true">
                  {tab.icon}
                </span>
                {(!compactHeaderNav || active) && <span>{tab.label}</span>}
              </button>
            );
          })}

          {/* Secondary Modules Dropdown */}
          <div className="relative" ref={desktopMoreRef}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setNotifOpen(false);
                setRoleOpen(false);
                setToolsOpen(false);
                setMoreModulesOpen((v) => !v);
              }}
              aria-expanded={moreModulesOpen}
              className={`inline-flex items-center gap-1 px-2 lg:px-2.5 xl:px-3 py-1.5 rounded-full text-[11px] xl:text-[11.5px] font-semibold whitespace-nowrap transition-all cursor-pointer ${
                isSecondaryActive
                  ? 'prominent-red-btn text-white'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container/80 dark:hover:bg-dark-surface-container/70'
              }`}
            >
              <span className="material-symbols-outlined text-[14px] xl:text-[15px]" aria-hidden="true">
                apps
              </span>
              <span>سایر ماژول‌ها</span>
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                expand_more
              </span>
            </button>

            {moreModulesOpen && (() => {
              const groups = [
                { title: 'مالی، کدینگ و حسابرسی', ids: ['accounts', 'currencies', 'audit', 'finance-ops'] },
                { title: 'عملیات، بازرگانی و انبار', ids: ['commercial', 'warehouse-crm', 'corporate'] },
                { title: 'طراحی و تنظیمات سیستم', ids: ['studio', 'settings'] },
              ];
              return (
                <div className="animate-dropdown absolute top-full end-0 mt-2.5 w-80 max-w-[calc(100vw-1.5rem)] max-h-[75vh] overflow-y-auto rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-2 z-[90] flex flex-col gap-1.5">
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
                              <span className="material-symbols-outlined text-[18px] text-light-tertiary dark:text-dark-tertiary shrink-0" aria-hidden="true">
                                {item.icon}
                              </span>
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
                </div>
              );
            })()}
          </div>
        </div>
      </nav>

      {/* Mobile Floating Bottom Navigation Bar (Unclipped dropdown, smooth pill expand, zero stray rings) */}
      <nav
        aria-label="منوی موبایل بیلیون حساب"
        className="flex md:hidden fixed bottom-3 left-2.5 right-2.5 sm:left-4 sm:right-4 max-w-xl mx-auto z-50 bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 backdrop-blur-md border border-light-outline-variant/60 dark:border-dark-outline-variant/60 px-2 py-1.5 rounded-full shadow-2xl items-center justify-between gap-0.5 glass-bento"
      >
        {visiblePrimaryNav.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={active}
              title={tab.label}
              onClick={() => onSelectTab(tab.id)}
              className={`flex items-center justify-center gap-1 rounded-full shrink-0 transition-[padding,background-color,color,transform] duration-300 ease-[cubic-bezier(0.25,1,0.5,1)] cursor-pointer outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/60 ${
                active
                  ? 'prominent-red-btn text-white px-2.5 py-1.5 shadow-lg'
                  : 'w-8 h-8 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container/80 dark:hover:bg-dark-surface-container/70'
              }`}
            >
              <span className="material-symbols-outlined text-[17px] shrink-0" aria-hidden="true">
                {tab.icon}
              </span>
              <span
                className={`text-[10px] font-bold whitespace-nowrap overflow-hidden transition-[max-width,opacity] duration-300 ease-[cubic-bezier(0.25,1,0.5,1)] ${
                  active ? 'max-w-[74px] sm:max-w-[92px] opacity-100' : 'max-w-0 opacity-0'
                }`}
              >
                {tab.label}
              </span>
            </button>
          );
        })}

        {/* Secondary Modules Dropdown for Mobile */}
        <div className="relative shrink-0" ref={mobileMoreRef}>
          <button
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
            className={`flex items-center justify-center gap-1 rounded-full shrink-0 transition-[padding,background-color,color,transform] duration-300 ease-[cubic-bezier(0.25,1,0.5,1)] cursor-pointer outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary/60 ${
              isSecondaryActive
                ? 'prominent-red-btn text-white px-2.5 py-1.5 shadow-lg'
                : 'w-8 h-8 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container/80 dark:hover:bg-dark-surface-container/70'
            }`}
          >
            <span className="material-symbols-outlined text-[17px] shrink-0" aria-hidden="true">
              apps
            </span>
            <span
              className={`text-[10px] font-bold whitespace-nowrap overflow-hidden transition-[max-width,opacity] duration-300 ease-[cubic-bezier(0.25,1,0.5,1)] ${
                isSecondaryActive ? 'max-w-[56px] opacity-100' : 'max-w-0 opacity-0'
              }`}
            >
              سایر
            </span>
          </button>

          {moreModulesOpen && (
            <div className="animate-dropdown-up absolute bottom-full end-0 mb-3 w-72 max-w-[calc(100vw-1.5rem)] max-h-[65dvh] overflow-y-auto rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-2 z-[90] flex flex-col gap-1">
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
                    <span className="material-symbols-outlined text-[18px] text-light-tertiary dark:text-dark-tertiary shrink-0" aria-hidden="true">
                      {item.icon}
                    </span>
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
          )}
        </div>
      </nav>

      {/* Left Utility Actions */}
      <div className="order-2 2xl:order-3 flex items-center gap-1 sm:gap-1.5 flex-nowrap">

        {showQuickSearch && (
          <button
            type="button"
            onClick={onOpenQuickSearch}
            aria-label="جستجوی هوشمند"
            title="جستجوی هوشمند و دستورات فوری (Ctrl+K)"
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 h-9 rounded-full bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container glass-bento-inner cursor-pointer text-[12px]"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              search
            </span>
            <kbd
              dir="ltr"
              className="text-[10px] font-mono px-1 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant"
            >
              ⌘K
            </kbd>
          </button>
        )}

        {showClock && nowClock && (
          <div
            title="ساعت زنده سامانه"
            className="hidden xl:inline-flex items-center gap-1 px-2.5 h-9 rounded-full bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant text-[11px] font-mono tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant glass-bento-inner"
          >
            <span className="material-symbols-outlined text-[14px] text-light-tertiary dark:text-dark-tertiary" aria-hidden="true">
              schedule
            </span>
            <span dir="ltr">{nowClock}</span>
          </div>
        )}

        {showAudioToggle && onToggleAudio && (
          <button
            type="button"
            onClick={onToggleAudio}
            aria-pressed={audioEnabled}
            aria-label={audioEnabled ? 'قطع بازخورد صوتی' : 'فعال‌سازی بازخورد صوتی'}
            title={audioEnabled ? 'بازخورد صوتی فعال است' : 'بازخورد صوتی خاموش است'}
            className="hidden lg:inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container glass-bento-inner cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
              {audioEnabled ? 'volume_up' : 'volume_off'}
            </span>
          </button>
        )}

        {showCurrencyToggle && (
          <button
            type="button"
            onClick={onToggleCurrencyUnit}
            title="تغییر واحد نمایش پول (ریال / تومان)"
            aria-label="تغییر واحد نمایش پول"
            className="hidden md:inline-flex items-center justify-center px-2.5 h-9 rounded-full bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant text-[11px] font-bold text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container glass-bento-inner cursor-pointer"
          >
            {currencyUnit === 'IRR' ? 'ریال' : 'تومان'}
          </button>
        )}

        <button
          type="button"
          onClick={onToggleTableDensity}
          title={tableDensity === 'compact' ? 'تراکم جدول: فشرده' : 'تراکم جدول: عادی'}
          aria-label="تغییر تراکم جداول"
          className={`hidden md:inline-flex items-center justify-center w-9 h-9 rounded-full border glass-bento-inner cursor-pointer ${
            tableDensity === 'compact'
              ? 'bg-light-primary/15 border-light-primary text-light-primary dark:text-dark-primary'
              : 'bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant'
          }`}
        >
          <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
            density_small
          </span>
        </button>

        <button
          type="button"
          onClick={onTogglePrivacyBlur}
          aria-pressed={privacyBlur}
          title={privacyBlur ? 'نمایش مبالغ مالی' : 'مخفی‌سازی مبالغ حساس (Alt+H)'}
          aria-label={privacyBlur ? 'نمایش مبالغ مالی' : 'مخفی‌سازی مبالغ حساس'}
          className={`hidden md:inline-flex items-center justify-center w-9 h-9 rounded-full border glass-bento-inner cursor-pointer transition-colors ${
            privacyBlur
              ? 'bg-light-primary/15 border-light-primary text-light-primary dark:text-dark-primary'
              : 'bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container'
          }`}
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            {privacyBlur ? 'visibility_off' : 'visibility'}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenCalculator}
          title="ماشین‌حساب سریع حسابداری (Alt+C)"
          aria-label="ماشین‌حساب سریع"
          className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container glass-bento-inner cursor-pointer"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            calculate
          </span>
        </button>

        <button
          type="button"
          onClick={onCycleThemeMode}
          aria-label={`پوسته فعلی: ${THEME_LABELS[themeMode]} — کلیک برای تغییر`}
          title={`پوسته فعلی: ${THEME_LABELS[themeMode]} (روز / شب / اورا)`}
          className="inline-flex items-center justify-center gap-1 w-8 h-8 sm:w-auto sm:px-2.5 sm:h-9 rounded-full bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container glass-bento-inner cursor-pointer text-[11px] font-semibold"
        >
          <span className="material-symbols-outlined text-[16px] sm:text-[17px]" aria-hidden="true">
            {THEME_ICONS[themeMode]}
          </span>
          <span className="hidden lg:inline">{THEME_LABELS[themeMode]}</span>
        </button>

        <button
          type="button"
          onClick={onOpenAuditLog}
          aria-label="تاریخچه تغییرات و لاگ ممیزی"
          title="تاریخچه تغییرات و لاگ ممیزی"
          className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container glass-bento-inner cursor-pointer"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            history
          </span>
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
            aria-label="ابزارهای سیستمی و راهنما"
            title="ابزارها، ماشین زمان مالی، سلامت سیستم و راهنما"
            className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container glass-bento-inner cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px] sm:text-[18px]" aria-hidden="true">
              tune
            </span>
          </button>

          {toolsOpen && (
            <div className="animate-dropdown absolute end-0 mt-2 w-68 max-w-[calc(100vw-1.5rem)] max-h-[75dvh] overflow-y-auto rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-2 z-[90] flex flex-col gap-1 text-[12px]">
              {/* Compact Mobile/Tablet Quick Utilities Strip */}
              <div className="md:hidden grid grid-cols-3 gap-1 pb-1.5 mb-1 border-b border-light-outline-variant dark:border-dark-outline-variant">
                {showQuickSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setToolsOpen(false);
                      onOpenQuickSearch();
                    }}
                    className="flex flex-col items-center gap-0.5 py-1.5 px-1 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[10px] font-semibold cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px] text-light-tertiary">search</span>
                    <span>جستجو</span>
                  </button>
                )}
                {showCurrencyToggle && (
                  <button
                    type="button"
                    onClick={onToggleCurrencyUnit}
                    className="flex flex-col items-center gap-0.5 py-1.5 px-1 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[10px] font-semibold cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px] text-emerald-600">payments</span>
                    <span>{currencyUnit === 'IRR' ? 'واحد: ریال' : 'واحد: تومان'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onTogglePrivacyBlur}
                  className={`flex flex-col items-center gap-0.5 py-1.5 px-1 rounded-xl text-[10px] font-semibold cursor-pointer ${
                    privacyBlur ? 'bg-light-primary/15 text-light-primary' : 'bg-light-surface-container-low dark:bg-dark-surface-container'
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">{privacyBlur ? 'visibility_off' : 'visibility'}</span>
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
                  <span className="material-symbols-outlined text-[16px] text-amber-600">calculate</span>
                  <span>ماشین‌حساب</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleTableDensity}
                  className={`flex flex-col items-center gap-0.5 py-1.5 px-1 rounded-xl text-[10px] font-semibold cursor-pointer ${
                    tableDensity === 'compact' ? 'bg-light-primary/15 text-light-primary' : 'bg-light-surface-container-low dark:bg-dark-surface-container'
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">density_small</span>
                  <span>{tableDensity === 'compact' ? 'جدول عادی' : 'جدول فشرده'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    onOpenAuditLog();
                  }}
                  className="flex flex-col items-center gap-0.5 py-1.5 px-1 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-[10px] font-semibold cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px] text-indigo-600">history</span>
                  <span>لاگ ممیزی</span>
                </button>
              </div>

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
                    <span className="material-symbols-outlined text-[16px] text-light-primary">terminal</span>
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
                    <span className="material-symbols-outlined text-[16px] text-indigo-600">fullscreen</span>
                    <span>نمای تمرکز جدول (Zen)</span>
                  </span>
                  <kbd dir="ltr" className="text-[10px] font-mono px-1 rounded bg-light-surface-container dark:bg-dark-surface-container">Alt+F</kbd>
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
                    <span className="material-symbols-outlined text-[16px] text-emerald-600">offline_bolt</span>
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
                    <span className="material-symbols-outlined text-[16px] text-amber-600">sync_problem</span>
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
                <span className="material-symbols-outlined text-[16px] text-indigo-600">history_toggle_off</span>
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
                <span className="material-symbols-outlined text-[16px] text-emerald-600">monitor_heart</span>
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
                <span className="material-symbols-outlined text-[16px] text-cyan-600">bolt</span>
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
                  <span className="material-symbols-outlined text-[16px] text-amber-600">keyboard</span>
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
                <span className="material-symbols-outlined text-[16px] text-light-primary">explore</span>
                <span>تور آشنایی تعاملی سامانه</span>
              </button>
            </div>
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
            className="relative inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container glass-bento-inner cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px] sm:text-[18px]" aria-hidden="true">
              notifications
            </span>
            {unreadCount > 0 && (
              <span
                className="absolute top-1.5 start-1.5 w-2 h-2 rounded-full bg-light-primary live-dot-primary"
                aria-hidden="true"
              />
            )}
          </button>

          {notifOpen && (
            <div className="animate-dropdown absolute end-0 mt-2 w-80 max-w-[calc(100vw-1.5rem)] max-h-[75dvh] overflow-y-auto rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-3 z-[90] flex flex-col gap-2">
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
            </div>
          )}
        </div>

        {/* Role & Operator Selector */}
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
            aria-label="منوی حساب کاربری و تغییر نقش"
            className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 h-8 sm:h-9 rounded-full bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant text-[11.5px] font-medium text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container glass-bento-inner cursor-pointer"
          >
            {operatorPhotoUrl ? (
              <img
                src={operatorPhotoUrl}
                alt={operatorName}
                className="w-5 h-5 rounded-full object-cover"
              />
            ) : (
              <span className="w-2 h-2 rounded-full bg-success live-dot-success" aria-hidden="true" />
            )}
            <span className="hidden md:inline max-w-[110px] truncate">{USER_ROLE_LABELS[role]}</span>
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
              expand_more
            </span>
          </button>

          {roleOpen && (
            <div className="animate-dropdown absolute end-0 mt-2 w-60 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-1.5 z-[90] flex flex-col gap-1">
              <div className="px-2.5 py-1 text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant border-b border-light-outline-variant dark:border-dark-outline-variant">
                اپراتور: <strong className="text-light-on-surface dark:text-dark-on-surface">{operatorName}</strong>
              </div>
              {(Object.keys(USER_ROLE_LABELS) as UserRole[]).map((rk) => (
                <button
                  key={rk}
                  type="button"
                  onClick={() => {
                    onChangeRole(rk);
                    setRoleOpen(false);
                  }}
                  className={`text-right px-2.5 py-1.5 rounded-lg text-[12px] flex items-center justify-between cursor-pointer ${
                    role === rk
                      ? 'bg-light-primary/10 dark:bg-dark-primary-container/20 text-light-primary dark:text-dark-primary font-bold'
                      : 'text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container'
                  }`}
                >
                  <span>{USER_ROLE_LABELS[rk]}</span>
                  {role === rk && (
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                      check
                    </span>
                  )}
                </button>
              ))}
              {onToggleShowAllModules && (
                <button
                  type="button"
                  onClick={() => onToggleShowAllModules()}
                  className="mt-1 border-t border-light-outline-variant dark:border-dark-outline-variant text-right px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold text-light-tertiary dark:text-dark-tertiary flex items-center justify-between gap-1.5 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container cursor-pointer"
                >
                  <span>{showAllModules ? 'نمای متمرکز نقش' : 'نمایش همه ۱۶ ماژول'}</span>
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                    {showAllModules ? 'filter_list' : 'apps'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setRoleOpen(false);
                  onLockSession();
                }}
                className="mt-1 border-t border-light-outline-variant dark:border-dark-outline-variant text-right px-2.5 py-1.5 rounded-lg text-[12px] text-warning flex items-center gap-1.5 hover:bg-warning-container/40 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  lock
                </span>
                <span>قفل فوری جلسه</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="تنظیمات سیستم"
          title="تنظیمات سیستم (پوسته، RBAC، قالب فاکتور، پشتیبان)"
          className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-lowest/85 border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container glass-bento-inner cursor-pointer"
        >
          <span className="material-symbols-outlined text-[17px] sm:text-[18px]" aria-hidden="true">
            settings
          </span>
        </button>
      </div>
    </header>
  );
};
