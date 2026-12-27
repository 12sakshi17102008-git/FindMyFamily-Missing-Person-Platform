import { createContext, useContext, useEffect, useState } from 'react';
import { en } from './en.js';
import { hi } from './hi.js';

const I18nContext = createContext(null);
const DICTIONARIES = { en, hi };

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    try {
      const saved = localStorage.getItem('fmf_lang');
      return saved === 'hi' ? 'hi' : 'en';
    } catch {
      return 'en';
    }
  });

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem('fmf_lang', lang);
    } catch {
      // ignore storage errors
    }
  }, [lang]);

  const setLang = (next) => {
    if (next === 'en' || next === 'hi') setLangState(next);
  };

  const t = DICTIONARIES[lang] || en;

  return <I18nContext.Provider value={{ lang, setLang, t }}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
