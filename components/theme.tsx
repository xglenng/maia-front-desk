'use client';
import { useEffect, useState } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';
export const THEME_KEY = 'maia-theme';
export const REMEMBERED_THEME_KEY = 'maia-remembered-theme';
// Runs before first paint so the saved choice never flashes the wrong theme.
export const themeInitScript = `(function(){var p;try{p=localStorage.getItem('${REMEMBERED_THEME_KEY}');}catch(e){}if(p!=='light'&&p!=='dark'&&p!=='system'){try{p=sessionStorage.getItem('${THEME_KEY}');}catch(e){}}if(p!=='light'&&p!=='dark')p='system';var d=p==='dark'||(p==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var r=document.documentElement;r.dataset.themePreference=p;r.dataset.theme=d?'dark':'light';})();`;

function readRememberedTheme(): ThemePreference | null {
  try {
    const stored = localStorage.getItem(REMEMBERED_THEME_KEY);
    return stored === 'light' || stored === 'dark' || stored === 'system' ? stored : null;
  } catch { return null; }
}

function currentTheme(): ThemePreference {
  const theme = document.documentElement.dataset.themePreference;
  return theme === 'light' || theme === 'dark' ? theme : 'system';
}

export function applyTheme(preference: ThemePreference) {
  const dark = preference === 'dark' || (preference === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.themePreference = preference;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

export function useThemePreference() {
  const [preference, setPreference] = useState<ThemePreference>('system');
  const [remember, setRemember] = useState(false);
  useEffect(() => {
    setPreference(currentTheme());
    setRemember(readRememberedTheme() !== null);
    const sync = (event: StorageEvent) => {
      if (event.key !== REMEMBERED_THEME_KEY && event.key !== null) return;
      const next = readRememberedTheme();
      setRemember(next !== null);
      if (next !== null) {
        setPreference(next);
        applyTheme(next);
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  function choose(next: ThemePreference) {
    setPreference(next);
    try { sessionStorage.setItem(THEME_KEY, next); } catch { /* the choice still applies on this page */ }
    if (remember) {
      try { localStorage.setItem(REMEMBERED_THEME_KEY, next); } catch { /* keep the current session choice */ }
    }
    applyTheme(next);
  }
  function chooseRemember(next: boolean) {
    try {
      if (next) localStorage.setItem(REMEMBERED_THEME_KEY, preference);
      else localStorage.removeItem(REMEMBERED_THEME_KEY);
    } catch { return; }
    try { sessionStorage.setItem(THEME_KEY, preference); } catch { /* the choice still applies on this page */ }
    setRemember(next);
  }
  return [preference, choose, remember, chooseRemember] as const;
}

/** Keeps "System" in step with the operating system while the app is open. */
export function ThemeSync() {
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => { if (currentTheme() === 'system') applyTheme('system'); };
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return null;
}
