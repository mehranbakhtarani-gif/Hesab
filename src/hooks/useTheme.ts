import { useCallback, useEffect } from 'react';
import type { ThemeMode, UserPreferences } from '../core/domain/types';

export type AppThemeMode = ThemeMode;

export function applyThemeToDocument(theme: AppThemeMode, prefs: UserPreferences) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.remove('dark', 'aura');
  if (theme === 'dark') {
    root.classList.add('dark');
  } else if (theme === 'aura') {
    root.classList.add('dark', 'aura');
  }
  root.dir = 'rtl';
  root.lang = 'fa';
  const accent = prefs.customThemeColors?.primaryHex || '#B50C08';
  root.style.setProperty('--accent-primary', accent);
  root.classList.toggle('render-performance', prefs.renderQuality === 'max_performance');
  root.classList.toggle('privacy-blur-active', Boolean(prefs.privacyBlur));
}

export function useThemeEffect(theme: AppThemeMode, prefs: UserPreferences) {
  const apply = useCallback(() => {
    applyThemeToDocument(theme, prefs);
  }, [theme, prefs]);

  useEffect(() => {
    apply();
  }, [apply]);

  return { applyTheme: apply };
}
