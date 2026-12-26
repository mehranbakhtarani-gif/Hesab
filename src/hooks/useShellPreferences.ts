import { useCallback, useEffect, useState } from 'react';
import type { NavTab, ThemeMode } from '../core/domain/types';
import { loadStored, saveStored, STORAGE_KEYS } from '../core/storage/localStorage';

export function useShellPreferences() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    const storedMode = loadStored<ThemeMode | null>(STORAGE_KEYS.themeMode, null);
    if (storedMode === 'light' || storedMode === 'dark' || storedMode === 'aura') {
      return storedMode;
    }
    const legacyDark = loadStored<boolean>(STORAGE_KEYS.theme, false);
    return legacyDark ? 'dark' : 'light';
  });

  const [navLayoutMode, setNavLayoutMode] = useState<'topbar' | 'rail'>(() => {
    try {
      return window.localStorage.getItem('bh_nav_layout_mode_v2') === 'topbar' ? 'topbar' : 'rail';
    } catch {
      return 'rail';
    }
  });
  const toggleNavLayoutMode = useCallback(() => {
    setNavLayoutMode((prev) => {
      const next = prev === 'rail' ? 'topbar' : 'rail';
      try {
        window.localStorage.setItem('bh_nav_layout_mode_v2', next);
      } catch {
        // ignore storage failure
      }
      return next;
    });
  }, []);

  const [fullWidthMode, setFullWidthMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('bh_full_width_mode') === '1';
    } catch {
      return false;
    }
  });
  const toggleFullWidthMode = useCallback(() => {
    setFullWidthMode((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('bh_full_width_mode', next ? '1' : '0');
      } catch {
        // ignore storage failure
      }
      return next;
    });
  }, []);

  const [fontScale, setFontScale] = useState<'sm' | 'md' | 'lg'>(() => {
    try {
      const saved = window.localStorage.getItem('bh_font_scale');
      return saved === 'sm' || saved === 'lg' ? saved : 'md';
    } catch {
      return 'md';
    }
  });
  const [highContrast, setHighContrast] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('bh_high_contrast') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.dataset.fontScale = fontScale;
    try {
      window.localStorage.setItem('bh_font_scale', fontScale);
    } catch {
      // ignore storage failure
    }
  }, [fontScale]);

  useEffect(() => {
    document.documentElement.classList.toggle('high-contrast', highContrast);
    try {
      window.localStorage.setItem('bh_high_contrast', highContrast ? '1' : '0');
    } catch {
      // ignore storage failure
    }
  }, [highContrast]);

  useEffect(() => {
    const isDarkVisual = themeMode === 'dark' || themeMode === 'aura';
    document.documentElement.classList.toggle('dark', isDarkVisual);
    document.documentElement.classList.toggle('aura', themeMode === 'aura');
    saveStored(STORAGE_KEYS.themeMode, themeMode);
    saveStored(STORAGE_KEYS.theme, isDarkVisual);
  }, [themeMode]);

  const [recentTabs, setRecentTabs] = useState<NavTab[]>(['overview']);
  const [sidebarPinned, setSidebarPinned] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('bh_sidebar_pinned');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const toggleSidebarPinned = useCallback(() => {
    setSidebarPinned((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('bh_sidebar_pinned', next ? '1' : '0');
      } catch {
        // ignore storage failure
      }
      return next;
    });
  }, []);

  const [pinnedModules, setPinnedModules] = useState<NavTab[]>(() => {
    try {
      const saved = window.localStorage.getItem('bh_pinned_modules');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage failure
    }
    return ['overview', 'invoices', 'ledger', 'reports'];
  });
  const togglePinModule = useCallback((tab: NavTab) => {
    setPinnedModules((prev) => {
      const next = prev.includes(tab) ? prev.filter((t) => t !== tab) : [...prev, tab];
      try {
        window.localStorage.setItem('bh_pinned_modules', JSON.stringify(next));
      } catch {
        // ignore storage failure
      }
      return next;
    });
  }, []);

  const [zenTableMode, setZenTableMode] = useState(false);
  const [compactHeaderNav, setCompactHeaderNav] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [deferredPwaPrompt, setDeferredPwaPrompt] = useState<{ prompt: () => Promise<void> } | null>(null);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handlePwaPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPwaPrompt(e as unknown as { prompt: () => Promise<void> });
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeinstallprompt', handlePwaPrompt);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handlePwaPrompt);
    };
  }, []);

  return {
    activeTab,
    setActiveTab,
    themeMode,
    setThemeMode,
    navLayoutMode,
    toggleNavLayoutMode,
    fullWidthMode,
    toggleFullWidthMode,
    fontScale,
    setFontScale,
    highContrast,
    setHighContrast,
    recentTabs,
    setRecentTabs,
    sidebarPinned,
    toggleSidebarPinned,
    pinnedModules,
    togglePinModule,
    zenTableMode,
    setZenTableMode,
    compactHeaderNav,
    setCompactHeaderNav,
    isOnline,
    deferredPwaPrompt,
    setDeferredPwaPrompt,
  };
}
