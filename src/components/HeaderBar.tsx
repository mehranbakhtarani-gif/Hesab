import React, { useEffect, useRef, useState } from 'react';
import { NAV_ITEMS, STITCH_IMAGES, toPersianDigits } from '../data/accountingData';
import { ModuleId, NotificationItem } from '../types';

interface HeaderBarProps {
  activeModule: ModuleId;
  onSelectModule: (mod: ModuleId) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  notifications: NotificationItem[];
  onNotificationClick: (notif: NotificationItem) => void;
  onMarkAllRead: () => void;
  onOpenSearch: () => void;
  onOpenSettings: () => void;
  fiscalYear: string;
}

const PortraitFallbackAvatar: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => (
  <div
    aria-label="پروفایل حسابدار ارشد"
    className={`${className} rounded-full overflow-hidden border border-outline-variant shadow-sm shrink-0 bg-surface-container-low`}
  >
    <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
      <defs>
        <linearGradient id="avatarBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1E293B" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
      </defs>
      <rect width="36" height="36" fill="url(#avatarBg)" />
      <path d="M7 36C7 29.5 11.8 25.5 18 25.5C24.2 25.5 29 29.5 29 36Z" fill="#0F172A" />
      <path d="M14.5 26L18 32L21.5 26Z" fill="#F8FAFC" />
      <path d="M17.2 28.5L18 33.5L18.8 28.5Z" fill="#B50C08" />
      <circle cx="18" cy="15.5" r="5.5" fill="#E2B89B" />
      <path d="M12.5 14.5C12.5 10.5 15 8.5 18 8.5C21.2 8.5 23.5 10.8 23.5 14.5C22.2 12.6 20 12 17.5 12.2C15.2 12.4 13.6 13.2 12.5 14.5Z" fill="#1E293B" />
    </svg>
  </div>
);

export const HeaderBar: React.FC<HeaderBarProps> = ({
  activeModule,
  onSelectModule,
  isDark,
  onToggleTheme,
  notifications,
  onNotificationClick,
  onMarkAllRead,
  onOpenSearch,
  onOpenSettings,
  fiscalYear,
}) => {
  const [notifOpen, setNotifOpen] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const notifContainerRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        notifOpen &&
        notifContainerRef.current &&
        !notifContainerRef.current.contains(e.target as Node)
      ) {
        setNotifOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && notifOpen) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [notifOpen]);

  return (
    <>
      <header className="relative z-20 flex flex-col lg:flex-row lg:flex-wrap items-stretch lg:items-center justify-between gap-gutter-sm lg:gap-gutter-md px-gutter-md lg:px-gutter-lg pt-gutter-md lg:py-gutter-md">
        {/* Top Row on Mobile, Brand Zone on Desktop */}
        <div className="flex items-center justify-between lg:justify-start gap-gutter-xs">
          <button
            type="button"
            onClick={() => onSelectModule('overview')}
            className="flex items-center gap-gutter-sm lg:px-gutter-md lg:py-1.5 lg:rounded-full lg:bg-surface-container-lowest/85 lg:border lg:border-outline-variant lg:shadow-sm lg:glass-bento-inner text-right cursor-pointer"
          >
            <div className="w-8 h-8 rounded-md lg:rounded-full bg-primary/90 text-on-primary flex items-center justify-center shadow-sm shrink-0">
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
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
            <div className="flex flex-col">
              <span className="font-title text-title-md text-on-surface leading-none whitespace-nowrap">
                بیلیون حساب
              </span>
              <span className="font-label text-label-sm text-on-surface-variant whitespace-nowrap mt-0.5">
                سال مالی {fiscalYear} · هسته ERP
              </span>
            </div>
          </button>

          {/* Mobile Utility Actions */}
          <div className="flex lg:hidden items-center gap-gutter-xs">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-pressed={isDark}
              aria-label={isDark ? 'تغییر به حالت روز' : 'تغییر به حالت شب'}
              className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-surface-container-low/90 border border-outline-variant text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer glass-bento-inner"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                {isDark ? 'light_mode' : 'dark_mode'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              aria-expanded={notifOpen}
              aria-label="هشدارهای چک و مودیان"
              className="relative inline-flex items-center justify-center w-8 h-8 rounded-full bg-surface-container-low/90 border border-outline-variant text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer glass-bento-inner"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                notifications
              </span>
              {unreadCount > 0 && (
                <span
                  className="absolute top-1.5 start-1.5 w-1.5 h-1.5 rounded-full bg-primary live-dot-primary"
                  aria-hidden="true"
                />
              )}
            </button>
            {!avatarError ? (
              <img
                src={STITCH_IMAGES.accountantAvatar}
                alt="پروفایل حسابدار ارشد"
                onError={() => setAvatarError(true)}
                className="w-8 h-8 rounded-full object-cover border border-outline-variant shadow-sm shrink-0"
              />
            ) : (
              <PortraitFallbackAvatar className="w-8 h-8" />
            )}
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="تنظیمات قانونی"
              className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-surface-container-low/90 border border-outline-variant text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer glass-bento-inner"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                settings
              </span>
            </button>
          </div>
        </div>

        {/* Center Segmented Pill Navigation */}
        <nav aria-label="ماژول‌های حسابداری" className="w-full lg:w-auto flex justify-center">
          {/* Desktop Pill Bar */}
          <div
            role="tablist"
            aria-label="بخش‌های اصلی"
            className="hidden lg:inline-flex flex-wrap items-center gap-gutter-xs p-gutter-xs rounded-full bg-surface-container-lowest/40 border border-outline-variant glass-bento"
          >
            {NAV_ITEMS.map((item) => {
              const selected = activeModule === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => onSelectModule(item.id)}
                  className={`px-gutter-lg py-gutter-sm rounded-full transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 active:scale-95 ${
                    selected
                      ? 'bg-primary/90 text-on-primary shadow-sm'
                      : 'text-on-surface-variant hover:bg-surface-container'
                  }`}
                >
                  <span className="font-label text-label-md whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Mobile Compact 6-Grid Pill Bar */}
          <div
            role="tablist"
            aria-label="بخش‌های اصلی موبایل"
            className="grid lg:hidden w-full grid-cols-6 items-center gap-0.5 p-1 rounded-full bg-surface-container-low/90 backdrop-blur-md border border-outline-variant glass-bento"
          >
            {NAV_ITEMS.map((item) => {
              const selected = activeModule === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => onSelectModule(item.id)}
                  className={`flex items-center justify-center px-1 py-1.5 rounded-full transition-colors duration-150 cursor-pointer active:scale-95 ${
                    selected
                      ? 'bg-primary text-on-primary shadow-sm'
                      : 'text-on-surface-variant hover:bg-surface-container'
                  }`}
                >
                  <span className="font-label text-label-sm truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Desktop Utility Actions */}
        <div className="hidden lg:flex items-center gap-gutter-sm" ref={notifContainerRef}>
          {activeModule === 'ledger' && (
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="جستجوی سریع (Ctrl+K)"
              className="inline-flex items-center gap-gutter-xs px-gutter-md py-1.5 rounded-full bg-surface-container-lowest/85 border border-outline-variant text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer glass-bento-inner"
            >
              <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                search
              </span>
              <span className="font-label text-label-sm">جستجو</span>
              <kbd
                className="font-mono text-mono-sm px-1.5 py-0.5 rounded bg-surface-container-low text-on-surface-variant"
                dir="ltr"
              >
                ⌘K
              </kbd>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-pressed={isDark}
            aria-label={isDark ? 'تغییر به حالت روز' : 'تغییر به حالت شب'}
            className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-surface-container-lowest/85 border border-outline-variant text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer glass-bento-inner"
          >
            <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
              {isDark ? 'light_mode' : 'dark_mode'}
            </span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              aria-expanded={notifOpen}
              aria-label="هشدارهای چک و مودیان"
              className="relative inline-flex items-center justify-center w-9 h-9 rounded-full bg-surface-container-lowest/85 border border-outline-variant text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer glass-bento-inner"
            >
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                notifications
              </span>
              {unreadCount > 0 && (
                <span
                  className="absolute top-1.5 start-1.5 w-2 h-2 rounded-full bg-primary live-dot-primary"
                  aria-hidden="true"
                />
              )}
            </button>

            {notifOpen && (
              <div className="hidden lg:flex absolute end-0 mt-2 w-80 rounded-lg bg-surface-container-lowest border border-outline-variant shadow-xl p-gutter-md z-50 flex-col gap-gutter-sm">
                <div className="flex items-center justify-between border-b border-outline-variant pb-gutter-xs">
                  <span className="font-title text-title-sm text-on-surface">اعلان‌های چک و مودیان</span>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex px-1.5 py-0.5 rounded-sm bg-error-container text-on-error-container font-label text-label-sm">
                      {toPersianDigits(unreadCount)} مورد
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={onMarkAllRead}
                        className="font-label text-label-sm text-tertiary hover:underline cursor-pointer"
                      >
                        خوانده شد
                      </button>
                    )}
                  </div>
                </div>
                {notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      onNotificationClick(n);
                      setNotifOpen(false);
                    }}
                    className={`flex flex-col gap-0.5 rounded-md p-gutter-xs hover:bg-surface-container-low text-right transition-colors cursor-pointer ${
                      n.read ? 'opacity-65' : ''
                    }`}
                  >
                    <span
                      className={`font-title text-title-sm ${
                        n.tone === 'primary'
                          ? 'text-primary'
                          : n.tone === 'success'
                          ? 'text-positive-text'
                          : 'text-on-surface'
                      }`}
                    >
                      {n.title}
                    </span>
                    <span className="font-label text-label-sm text-on-surface-variant">{n.subtitle}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {!avatarError ? (
            <img
              src={STITCH_IMAGES.accountantAvatar}
              alt="پروفایل حسابدار ارشد"
              onError={() => setAvatarError(true)}
              className="w-9 h-9 rounded-full object-cover border border-outline-variant shadow-sm shrink-0"
            />
          ) : (
            <PortraitFallbackAvatar className="w-9 h-9" />
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="تنظیمات قانونی"
            className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-surface-container-lowest/85 border border-outline-variant text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer glass-bento-inner"
          >
            <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
              settings
            </span>
          </button>
        </div>
      </header>

      {/* Mobile Notifications Bottom Sheet */}
      {notifOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setNotifOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full rounded-t-lg bg-surface-container-lowest border-t border-outline-variant p-gutter-md flex flex-col gap-gutter-sm shadow-xl">
            <div className="w-10 h-1 rounded-full bg-outline-variant mx-auto" />
            <div className="flex items-center justify-between">
              <h3 className="font-title text-title-md text-on-surface">هشدارهای چک و مودیان</h3>
              <button
                type="button"
                onClick={() => setNotifOpen(false)}
                aria-label="بستن اعلان‌ها"
                className="w-7 h-7 rounded-full bg-surface-container-low text-on-surface flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            {notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  onNotificationClick(n);
                  setNotifOpen(false);
                }}
                className="rounded-md bg-surface-container-low p-gutter-sm flex flex-col gap-0.5 text-right cursor-pointer"
              >
                <span
                  className={`font-title text-title-sm ${
                    n.tone === 'primary'
                      ? 'text-primary'
                      : n.tone === 'success'
                      ? 'text-positive-text'
                      : 'text-on-surface'
                  }`}
                >
                  {n.title}
                </span>
                <span className="font-label text-label-sm text-on-surface-variant">{n.subtitle}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
};
