import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { toPersianDigits, USER_ROLE_LABELS } from '../data/accountingData';
import { isTabAllowedForRole, PRIMARY_NAV_ITEMS, SECONDARY_NAV_ITEMS } from '../data/enterpriseEngines';
import { NavTab, UserRole } from '../types';
import { ViewportPopover } from './ViewportPopover';

export interface SidebarGroupDef {
  id: string;
  title: string;
  icon: string;
  tabs: NavTab[];
}

export const SIDEBAR_MODULE_GROUPS: SidebarGroupDef[] = [
  {
    id: 'core',
    title: 'هسته مالی و دفاتر',
    icon: 'account_balance_wallet',
    tabs: ['overview', 'ledger', 'accounts', 'currencies', 'finance-ops'],
  },
  {
    id: 'commercial',
    title: 'فروش، بازرگانی و انبار',
    icon: 'storefront',
    tabs: ['invoices', 'parties', 'inventory', 'commercial', 'warehouse-crm'],
  },
  {
    id: 'enterprise',
    title: 'دارایی، حقوق و گزارش‌ها',
    icon: 'analytics',
    tabs: ['assets', 'corporate', 'reports'],
  },
  {
    id: 'system',
    title: 'کنترل و سیستم',
    icon: 'settings_suggest',
    tabs: ['audit', 'studio', 'settings'],
  },
];

function getDefaultExpandedGroups(role: UserRole): Record<string, boolean> {
  if (role === 'warehouse') {
    return { core: false, commercial: true, enterprise: false, system: false };
  }
  if (role === 'auditor') {
    return { core: true, commercial: false, enterprise: true, system: true };
  }
  return { core: true, commercial: true, enterprise: false, system: false };
}

interface DesktopSidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenSettings: () => void;
  role: UserRole;
  showAllModules: boolean;
  onToggleShowAllModules: () => void;
  pinned: boolean;
  onTogglePinned: () => void;
  onSwitchToTopbar: () => void;
  pinnedModules: NavTab[];
  onTogglePinModule: (tab: NavTab) => void;
  badges: Partial<Record<NavTab, number>>;
  onQuickNewInvoice: () => void;
  onQuickNewJournal: () => void;
  onQuickReconcile: () => void;
}

export const DesktopSidebar: React.FC<DesktopSidebarProps> = ({
  activeTab,
  onSelectTab,
  onOpenSettings,
  role,
  showAllModules,
  onToggleShowAllModules,
  pinned,
  onTogglePinned,
  onSwitchToTopbar,
  pinnedModules,
  onTogglePinModule,
  badges,
  onQuickNewInvoice,
  onQuickNewJournal,
  onQuickReconcile,
}) => {
  const [hovered, setHovered] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [quickOpen, setQuickOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(() => {
    try {
      const saved = window.localStorage.getItem('bh_sidebar_groups');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore storage errors
    }
    return getDefaultExpandedGroups(role);
  });

  const isExpanded = pinned || hovered;
  const quickMenuRef = useRef<HTMLDivElement>(null);
  const railTrackRef = useRef<HTMLDivElement>(null);
  const itemBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [pill, setPill] = useState<{ y: number; h: number; visible: boolean }>({
    y: 0,
    h: 36,
    visible: false,
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('bh_sidebar_groups', JSON.stringify(expandedGroups));
    } catch {
      // ignore storage errors
    }
  }, [expandedGroups]);

  // Ensure the group containing activeTab stays open
  useEffect(() => {
    const owner = SIDEBAR_MODULE_GROUPS.find((g) => g.tabs.includes(activeTab));
    if (owner && !expandedGroups[owner.id]) {
      setExpandedGroups((prev) => ({ ...prev, [owner.id]: true }));
    }
  }, [activeTab]);

  useEffect(() => {
    if (!quickOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (quickMenuRef.current && !quickMenuRef.current.contains(e.target as Node)) {
        setQuickOpen(false);
      }
    };
    document.addEventListener('click', onDoc);
    return () => document.removeEventListener('click', onDoc);
  }, [quickOpen]);

  const allMeta = useMemo(() => {
    const map = new Map<NavTab, { id: NavTab; label: string; icon: string; desc?: string }>();
    PRIMARY_NAV_ITEMS.forEach((it) => map.set(it.id, { id: it.id, label: it.label, icon: it.icon }));
    SECONDARY_NAV_ITEMS.forEach((it) =>
      map.set(it.id, { id: it.id, label: it.label, icon: it.icon, desc: it.desc })
    );
    return map;
  }, []);

  const visibleTabsSet = useMemo(() => {
    const set = new Set<NavTab>();
    allMeta.forEach((_, id) => {
      if (isTabAllowedForRole(id, role, showAllModules)) set.add(id);
    });
    return set;
  }, [allMeta, role, showAllModules]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const visiblePinnedModules = useMemo(
    () =>
      pinnedModules.filter((id) => {
        if (!visibleTabsSet.has(id)) return false;
        if (!normalizedQuery) return true;
        const m = allMeta.get(id);
        return m ? `${m.label} ${m.desc ?? ''}`.toLowerCase().includes(normalizedQuery) : false;
      }),
    [pinnedModules, visibleTabsSet, normalizedQuery, allMeta]
  );

  const measurePill = () => {
    const track = railTrackRef.current;
    const btn = itemBtnRefs.current[activeTab];
    if (track && btn && track.offsetParent !== null) {
      const tr = track.getBoundingClientRect();
      const br = btn.getBoundingClientRect();
      const ny = br.top - tr.top;
      const nh = br.height;
      const nVis = nh > 0;
      setPill((p) =>
        p.visible === nVis && Math.abs(p.y - ny) < 0.5 && Math.abs(p.h - nh) < 0.5
          ? p
          : { y: ny, h: nh, visible: nVis }
      );
    } else {
      setPill((p) => (p.visible ? { ...p, visible: false } : p));
    }
  };

  useLayoutEffect(() => {
    measurePill();
    const raf = window.requestAnimationFrame(measurePill);
    const t = window.setTimeout(measurePill, 220);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [activeTab, isExpanded, expandedGroups, searchQuery, showAllModules, role, pinnedModules.length]);

  const handleNavigate = (tab: NavTab) => {
    if (tab === 'settings') {
      onOpenSettings();
    } else {
      onSelectTab(tab);
    }
    if (!pinned) setHovered(false);
  };

  return (
    <div
      className={`hidden lg:block lg:self-stretch shrink-0 no-print relative transition-[width] duration-250 ease-out ${
        quickOpen || (!pinned && hovered) ? 'z-[45]' : 'z-30'
      } ${pinned ? 'w-[248px]' : 'w-[60px]'}`}
    >
      <aside
        aria-label="نوار کشویی ماژول‌های بیلیون حساب"
        onMouseEnter={() => {
          if (!pinned) setHovered(true);
        }}
        onMouseLeave={() => {
          if (!pinned) {
            setHovered(false);
            setQuickOpen(false);
          }
        }}
        className={`sticky top-[78px] my-1 flex flex-col gap-2 rounded-2xl border border-white/80 dark:border-dark-outline-variant/65 glass-bento max-h-[calc(100vh-5.75rem)] transition-[width,background-color,box-shadow] duration-250 ease-out ${
          !pinned && hovered
            ? 'bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/78 shadow-2xl ring-1 ring-light-primary/15'
            : 'bg-light-surface-container-lowest/62 dark:bg-dark-surface-container-lowest/56 shadow-lg'
        } ${isExpanded ? 'w-[248px] p-2.5' : 'w-[60px] p-1.5'}`}
      >
        {/* Top Row: Quick Create Action + Pin Toggle */}
        <div className={`flex items-center gap-1.5 ${isExpanded ? 'justify-between' : 'flex-col'}`}>
          <div className={`relative ${isExpanded ? 'flex-1 min-w-0' : ''}`} ref={quickMenuRef}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setQuickOpen((v) => !v);
              }}
              title="ثبت سریع سند یا فاکتور"
              aria-expanded={quickOpen}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-light-primary text-white font-bold text-[12px] shadow-md hover:opacity-95 cursor-pointer transition-all ${
                isExpanded ? 'w-full h-9 px-3' : 'w-10 h-10'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
              {isExpanded && <span className="truncate">ثبت سریع</span>}
            </button>

            {quickOpen && (
              <ViewportPopover
                preferredAlign="start"
                onClose={() => setQuickOpen(false)}
                ariaLabel="ثبت سریع سند یا فاکتور"
                className="top-full start-0 w-52 max-w-[calc(100vw-1.5rem)] rounded-xl bg-light-surface-container-lowest/95 dark:bg-dark-surface-container-low/95 backdrop-blur-md border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-1.5 z-[60] flex flex-col gap-0.5 text-[11.5px]"
              >
                <button
                  type="button"
                  onClick={() => {
                    setQuickOpen(false);
                    onQuickNewInvoice();
                  }}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container text-right cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px] text-light-primary">receipt_long</span>
                  <span>فاکتور فروش جدید</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickOpen(false);
                    onQuickNewJournal();
                  }}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container text-right cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px] text-light-tertiary">edit_note</span>
                  <span>سند روزنامه جدید</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickOpen(false);
                    onQuickReconcile();
                  }}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container text-right cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px] text-emerald-600">compare_arrows</span>
                  <span>تطبیق بانکی فوری</span>
                </button>
              </ViewportPopover>
            )}
          </div>

          <button
            type="button"
            onClick={onTogglePinned}
            title={pinned ? 'آزادسازی نوار کناری (جمع‌شدن خودکار)' : 'سنجاق و باز نگه داشتن نوار کناری'}
            aria-label={pinned ? 'بستن نوار کناری' : 'سنجاق کردن نوار کناری'}
            className={`w-9 h-9 rounded-xl inline-flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
              pinned
                ? 'bg-light-primary/12 border-light-primary/35 text-light-primary dark:text-dark-primary'
                : 'bg-light-surface-container-low/55 dark:bg-dark-surface-container/50 border-light-outline-variant/70 text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
              {pinned ? 'keep_off' : 'keep'}
            </span>
          </button>
        </div>

        {/* Inline Quick Module Search (when expanded) */}
        {isExpanded && (
          <div className="relative">
            <span className="material-symbols-outlined text-[15px] text-light-on-surface-variant absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" aria-hidden="true">
              search
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جست‌وجوی سریع ماژول..."
              className="w-full h-8 ps-8 pe-7 rounded-xl bg-light-surface-container-low/60 dark:bg-dark-surface-container/55 border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-[11.5px] outline-none focus:border-light-primary"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="پاک کردن جستجو"
                className="absolute top-1/2 -translate-y-1/2 end-2 text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-[14px]">close</span>
              </button>
            )}
          </div>
        )}

        {/* Scrollable Groups & Items with Vertical Sliding Pill */}
        <div className="flex-1 overflow-y-auto no-scrollbar min-h-0">
          <div ref={railTrackRef} className="relative flex flex-col gap-1.5">
            <span
              aria-hidden="true"
              className="bh-sliding-pill-vertical"
              style={{
                height: `${pill.h}px`,
                transform: `translate3d(0, ${pill.y}px, 0)`,
                opacity: pill.visible ? 1 : 0,
              }}
            />

            {/* Pinned Favorites Section */}
            {isExpanded && visiblePinnedModules.length > 0 && (
              <div className="flex flex-col gap-0.5 pb-1.5 border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                <div className="px-2 py-0.5 text-[10px] font-bold text-light-on-surface-variant flex items-center gap-1">
                  <span className="material-symbols-outlined text-[12px] text-amber-500" aria-hidden="true">star</span>
                  <span>سنجاق‌شده‌ها</span>
                </div>
                {visiblePinnedModules.map((id) => {
                  const meta = allMeta.get(id);
                  if (!meta) return null;
                  const active = activeTab === id;
                  const badge = badges[id] ?? 0;
                  return (
                    <div key={`pin-${id}`} className="group/item relative flex items-center">
                      <button
                        type="button"
                        onClick={() => handleNavigate(id)}
                        className={`relative z-10 w-full flex items-center gap-2 px-2 h-8 rounded-xl text-[11.5px] font-medium transition-colors cursor-pointer ${
                          active
                            ? 'text-light-primary dark:text-dark-primary font-bold bg-light-primary/10'
                            : 'text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low/80 dark:hover:bg-dark-surface-container/70'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[16px] shrink-0" aria-hidden="true">
                          {meta.icon}
                        </span>
                        <span className="truncate flex-1 text-right">{meta.label}</span>
                        {badge > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-light-primary/15 text-light-primary dark:text-dark-primary text-[9.5px] font-bold tabular-nums shrink-0">
                            {toPersianDigits(badge)}
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onTogglePinModule(id)}
                        aria-label={`برداشتن سنجاق ${meta.label}`}
                        title="برداشتن سنجاق"
                        className="absolute end-1 z-20 p-1 rounded-md opacity-0 group-hover/item:opacity-100 text-amber-500 hover:bg-amber-500/10 transition-opacity cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[13px]">keep_off</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Grouped Accordions */}
            {SIDEBAR_MODULE_GROUPS.map((grp) => {
              const grpItems = grp.tabs
                .filter((id) => visibleTabsSet.has(id))
                .filter((id) => {
                  if (!normalizedQuery) return true;
                  const m = allMeta.get(id);
                  return m ? `${m.label} ${m.desc ?? ''}`.toLowerCase().includes(normalizedQuery) : false;
                });
              if (grpItems.length === 0) return null;
              const isOpen = !isExpanded || Boolean(normalizedQuery) || expandedGroups[grp.id];
              const grpBadge = grpItems.reduce((sum, id) => sum + (badges[id] ?? 0), 0);

              return (
                <div key={grp.id} className="flex flex-col gap-0.5">
                  {isExpanded ? (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedGroups((prev) => ({ ...prev, [grp.id]: !prev[grp.id] }))
                      }
                      className="flex items-center justify-between gap-1 px-2 py-1 rounded-lg text-[10.5px] font-bold text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container/50 cursor-pointer"
                    >
                      <span className="truncate">{grp.title}</span>
                      <span className="inline-flex items-center gap-1 shrink-0">
                        {!isOpen && grpBadge > 0 && (
                          <span className="px-1.5 rounded-full bg-light-primary/15 text-light-primary text-[9.5px] tabular-nums">
                            {toPersianDigits(grpBadge)}
                          </span>
                        )}
                        <span
                          className={`material-symbols-outlined text-[15px] transition-transform duration-200 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        >
                          expand_more
                        </span>
                      </span>
                    </button>
                  ) : (
                    grp.id !== 'core' && (
                      <div className="mx-auto w-6 border-t border-light-outline-variant/70 dark:border-dark-outline-variant/70 my-0.5" />
                    )
                  )}

                  {isOpen && (
                    <div className={`flex flex-col gap-0.5 ${isExpanded ? 'animate-accordion' : ''}`}>
                      {grpItems.map((id) => {
                        const meta = allMeta.get(id);
                        if (!meta) return null;
                        const active = activeTab === id;
                        const badge = badges[id] ?? 0;
                        const isPinnedMod = pinnedModules.includes(id);

                        return (
                          <div key={id} className="group/nav relative flex items-center">
                            <button
                              ref={(el) => {
                                itemBtnRefs.current[id] = el;
                              }}
                              type="button"
                              title={isExpanded ? undefined : meta.label}
                              aria-label={meta.label}
                              aria-current={active ? 'page' : undefined}
                              onClick={() => handleNavigate(id)}
                              className={`relative z-10 flex items-center rounded-xl transition-colors duration-200 cursor-pointer ${
                                isExpanded
                                  ? 'w-full gap-2 px-2.5 h-9 text-[12px] font-semibold'
                                  : 'justify-center w-10 h-10 mx-auto'
                              } ${
                                active
                                  ? 'text-white'
                                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                              }`}
                            >
                              <span
                                className="material-symbols-outlined text-[18px] shrink-0"
                                aria-hidden="true"
                              >
                                {meta.icon}
                              </span>
                              {isExpanded && (
                                <>
                                  <span className="truncate flex-1 text-right">{meta.label}</span>
                                  {badge > 0 && (
                                    <span
                                      className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-bold tabular-nums shrink-0 ${
                                        active
                                          ? 'bg-white/25 text-white'
                                          : 'bg-light-primary/12 text-light-primary dark:text-dark-primary'
                                      }`}
                                    >
                                      {toPersianDigits(badge)}
                                    </span>
                                  )}
                                </>
                              )}
                              {!isExpanded && badge > 0 && (
                                <span
                                  className="w-2 h-2 rounded-full bg-amber-400 border border-white dark:border-slate-900 absolute top-1.5 end-1.5"
                                  aria-hidden="true"
                                />
                              )}
                            </button>

                            {isExpanded && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onTogglePinModule(id);
                                }}
                                aria-label={isPinnedMod ? `برداشتن سنجاق ${meta.label}` : `سنجاق کردن ${meta.label}`}
                                title={isPinnedMod ? 'حذف از سنجاق‌شده‌ها' : 'سنجاق به بالای منو'}
                                className={`absolute end-1 z-20 p-1 rounded-md opacity-0 group-hover/nav:opacity-100 transition-opacity cursor-pointer ${
                                  active
                                    ? 'text-white/90 hover:bg-white/15'
                                    : isPinnedMod
                                    ? 'text-amber-500 hover:bg-amber-500/10'
                                    : 'text-light-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container'
                                }`}
                              >
                                <span className="material-symbols-outlined text-[13px]">
                                  {isPinnedMod ? 'star' : 'star_outline'}
                                </span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Utility Footer */}
        <div className="pt-1.5 border-t border-light-outline-variant/70 dark:border-dark-outline-variant/70 flex flex-col gap-1">
          {isExpanded && (
            <button
              type="button"
              onClick={onToggleShowAllModules}
              className="w-full px-2 py-1 rounded-lg text-[10.5px] font-semibold text-light-on-surface-variant hover:text-light-primary hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container flex items-center justify-between gap-1 cursor-pointer"
            >
              <span className="truncate">
                {showAllModules ? 'نمایش همه ۱۶ ماژول' : `نمای ${USER_ROLE_LABELS[role]}`}
              </span>
              <span className="material-symbols-outlined text-[14px]">tune</span>
            </button>
          )}
          <button
            type="button"
            onClick={onSwitchToTopbar}
            title="بازگشت به منوی بالای صفحه (کلاسیک)"
            className={`w-full rounded-xl inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container cursor-pointer ${
              isExpanded ? 'h-8 px-2' : 'h-9'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">toolbar</span>
            {isExpanded && <span>منوی بالایی (کلاسیک)</span>}
          </button>
        </div>
      </aside>
    </div>
  );
};
