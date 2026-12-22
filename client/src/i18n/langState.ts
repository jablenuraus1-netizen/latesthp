export type AppLang = 'en' | 'bn';

const STORAGE_KEY = 'hms_lang';

let currentLang: AppLang = (() => {
  try {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEY) : null;
    return saved === 'bn' ? 'bn' : 'en';
  } catch {
    return 'en';
  }
})();

if (typeof document !== 'undefined') {
  document.documentElement.lang = currentLang;
}

const listeners = new Set<(lang: AppLang) => void>();

export function getCurrentLang(): AppLang {
  return currentLang;
}

export function setCurrentLang(lang: AppLang) {
  if (lang !== 'en' && lang !== 'bn') return;
  currentLang = lang;
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, lang);
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  } catch {
    // ignore storage restriction
  }
  listeners.forEach((fn) => fn(lang));
}

export function subscribeLang(fn: (lang: AppLang) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
