export type AppLang = 'en' | 'bn';

const STORAGE_KEY = 'hms_lang';

// English-only canonical UI mode per Evercare HMS redesign guidelines
if (typeof window !== 'undefined') {
  try {
    window.localStorage.setItem(STORAGE_KEY, 'en');
  } catch {
    // ignore storage restriction
  }
}

if (typeof document !== 'undefined') {
  document.documentElement.lang = 'en';
}

const listeners = new Set<(lang: AppLang) => void>();

export function getCurrentLang(): AppLang {
  return 'en';
}

export function setCurrentLang(_lang: AppLang) {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = 'en';
  }
  listeners.forEach((fn) => fn('en'));
}

export function subscribeLang(fn: (lang: AppLang) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
