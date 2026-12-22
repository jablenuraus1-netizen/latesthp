import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppLang, getCurrentLang, setCurrentLang, subscribeLang } from './langState';
import { translateText, toBnDigits } from './bn';

interface LanguageContextValue {
  lang: AppLang;
  isBn: boolean;
  setLang: (lang: AppLang) => void;
  toggleLang: () => void;
  t: (text: string, vars?: Record<string, string | number>) => string;
  tn: (val: string | number) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'CODE', 'PRE']);
const ATTRS_TO_TRANSLATE = ['placeholder', 'title', 'aria-label'] as const;

function shouldSkipText(str: string): boolean {
  const trimmed = str.trim();
  if (!trimmed || trimmed.length < 2) return true;
  if (/^[\d\s.,:%+\-–—/()৳$]+$/.test(trimmed)) return true;
  if (/^[A-Z]{2,}-\d+/.test(trimmed)) return true; // codes like PAT-001, INV-004
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return true; // emails
  if (/[\u0980-\u09FF]/.test(trimmed)) return true; // already contains Bengali
  return false;
}

function shouldSkipElement(el: Element | null): boolean {
  let cur: Element | null = el;
  while (cur) {
    if (SKIP_TAGS.has(cur.tagName)) return true;
    if (cur.hasAttribute('data-no-translate')) return true;
    cur = cur.parentElement;
  }
  return false;
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<AppLang>(() => getCurrentLang());

  const origTextMap = useRef(new WeakMap<Text, string>());
  const writtenBnTextMap = useRef(new WeakMap<Text, string>());
  const touchedTexts = useRef(new Set<Text>());

  const origAttrMap = useRef(new WeakMap<Element, Record<string, string>>());
  const writtenBnAttrMap = useRef(new WeakMap<Element, Record<string, string>>());
  const touchedAttrs = useRef(new Set<Element>());

  useEffect(() => {
    document.documentElement.lang = lang;
    return subscribeLang((next) => {
      setLangState(next);
    });
  }, [lang]);

  const setLang = useCallback((next: AppLang) => {
    setCurrentLang(next);
    setLangState(next);
  }, []);

  const toggleLang = useCallback(() => {
    setLang(getCurrentLang() === 'en' ? 'bn' : 'en');
  }, [setLang]);

  const t = useCallback(
    (text: string, vars?: Record<string, string | number>) => {
      let out = lang === 'bn' ? translateText(text, 'bn') : text;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          const val = lang === 'bn' && typeof v === 'number' ? toBnDigits(v) : String(v);
          out = out.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), val);
        }
      }
      return out;
    },
    [lang],
  );

  const tn = useCallback(
    (val: string | number) => (lang === 'bn' ? toBnDigits(val) : String(val)),
    [lang],
  );

  // Automatic bidirectional phrase bridge for all module pages & attributes
  useEffect(() => {
    const root = document.getElementById('root');
    if (!root) return;

    const processTextNode = (node: Text, targetLang: AppLang) => {
      if (!node.isConnected) return;
      if (shouldSkipElement(node.parentElement)) return;

      if (targetLang === 'en') {
        const orig = origTextMap.current.get(node);
        const writtenBn = writtenBnTextMap.current.get(node);
        if (orig !== undefined && node.nodeValue === writtenBn) {
          node.nodeValue = orig;
        }
        return;
      }

      const current = node.nodeValue ?? '';
      if (!current.trim()) return;
      const lastBn = writtenBnTextMap.current.get(node);
      if (lastBn !== undefined && current === lastBn) return; // already translated by us

      const base = current;
      if (shouldSkipText(base)) return;

      const lead = base.match(/^\s*/)?.[0] ?? '';
      const trail = base.match(/\s*$/)?.[0] ?? '';
      const core = base.trim();
      const translated = translateText(core, 'bn');
      if (translated !== core) {
        origTextMap.current.set(node, base);
        const nextVal = `${lead}${translated}${trail}`;
        writtenBnTextMap.current.set(node, nextVal);
        touchedTexts.current.add(node);
        node.nodeValue = nextVal;
      }
    };

    const processElementAttrs = (el: Element, targetLang: AppLang) => {
      if (shouldSkipElement(el)) return;
      if (targetLang === 'en') {
        const origRec = origAttrMap.current.get(el);
        const bnRec = writtenBnAttrMap.current.get(el);
        if (origRec && bnRec) {
          for (const attr of ATTRS_TO_TRANSLATE) {
            if (origRec[attr] !== undefined && el.getAttribute(attr) === bnRec[attr]) {
              el.setAttribute(attr, origRec[attr]);
            }
          }
        }
        return;
      }

      for (const attr of ATTRS_TO_TRANSLATE) {
        const cur = el.getAttribute(attr);
        if (!cur || shouldSkipText(cur)) continue;
        const bnRec = writtenBnAttrMap.current.get(el) ?? {};
        if (bnRec[attr] === cur) continue;
        const translated = translateText(cur, 'bn');
        if (translated !== cur) {
          const origRec = origAttrMap.current.get(el) ?? {};
          origRec[attr] = cur;
          origAttrMap.current.set(el, origRec);
          bnRec[attr] = translated;
          writtenBnAttrMap.current.set(el, bnRec);
          touchedAttrs.current.add(el);
          el.setAttribute(attr, translated);
        }
      }
    };

    const walkSubtree = (rootNode: Node, targetLang: AppLang) => {
      if (rootNode.nodeType === Node.TEXT_NODE) {
        processTextNode(rootNode as Text, targetLang);
        return;
      }
      if (rootNode.nodeType !== Node.ELEMENT_NODE) return;
      const rootEl = rootNode as Element;
      if (shouldSkipElement(rootEl)) return;
      processElementAttrs(rootEl, targetLang);

      const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      let n: Node | null = walker.nextNode();
      while (n) {
        if (n.nodeType === Node.TEXT_NODE) {
          processTextNode(n as Text, targetLang);
        } else if (n.nodeType === Node.ELEMENT_NODE) {
          processElementAttrs(n as Element, targetLang);
        }
        n = walker.nextNode();
      }
    };

    if (lang === 'en') {
      touchedTexts.current.forEach((txt) => processTextNode(txt, 'en'));
      touchedAttrs.current.forEach((el) => {
        if (el.isConnected) processElementAttrs(el, 'en');
      });
      return;
    }

    // Apply immediately on switch to 'bn' and observe async React renders
    const raf = requestAnimationFrame(() => walkSubtree(root, 'bn'));

    const observer = new MutationObserver((mutations) => {
      if (getCurrentLang() !== 'bn') return;
      for (const m of mutations) {
        if (m.type === 'characterData') {
          processTextNode(m.target as Text, 'bn');
        } else if (m.type === 'attributes' && m.target instanceof Element) {
          processElementAttrs(m.target, 'bn');
        } else if (m.type === 'childList') {
          m.addedNodes.forEach((added) => walkSubtree(added, 'bn'));
        }
      }
    });

    observer.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['placeholder', 'title', 'aria-label'],
    });

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [lang]);

  return (
    <LanguageContext.Provider value={{ lang, isBn: lang === 'bn', setLang, toggleLang, t, tn }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    const lang = getCurrentLang();
    return {
      lang,
      isBn: lang === 'bn',
      setLang: setCurrentLang,
      toggleLang: () => setCurrentLang(getCurrentLang() === 'en' ? 'bn' : 'en'),
      t: (text: string) => translateText(text, getCurrentLang()),
      tn: (val: string | number) => (getCurrentLang() === 'bn' ? toBnDigits(val) : String(val)),
    };
  }
  return ctx;
}

export function LanguageToggle({ className = '' }: { className?: string }) {
  const { lang, setLang } = useLanguage();
  return (
    <div
      role="group"
      aria-label="Language switcher"
      data-no-translate="true"
      className={`inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/80 p-0.5 shrink-0 ${className}`}
    >
      <button
        type="button"
        onClick={() => setLang('en')}
        aria-pressed={lang === 'en'}
        className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors whitespace-nowrap shrink-0 ${
          lang === 'en'
            ? 'bg-emerald-700 text-white dark:bg-emerald-500 dark:text-slate-950 shadow-sm'
            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700/70'
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLang('bn')}
        aria-pressed={lang === 'bn'}
        className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors whitespace-nowrap shrink-0 ${
          lang === 'bn'
            ? 'bg-emerald-700 text-white dark:bg-emerald-500 dark:text-slate-950 shadow-sm'
            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700/70'
        }`}
      >
        বাংলা
      </button>
    </div>
  );
}
