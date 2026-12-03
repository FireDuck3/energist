// Переклад інтерфейсу. Ключ — сама українська фраза: t('Увійти') → 'Log in' англійською.
// Нема перекладу в словнику — показуємо українську, тож нові тексти працюють і без словника.
// t() викликайте під час малювання, не при імпорті модуля: інакше зміна мови не дійде до тексту.
import { EN } from './i18n/en.js';

const STORAGE_KEY = 'wattway-lang';
const LANGS = ['uk', 'en'];
const LOCALES = { uk: 'uk-UA', en: 'en-GB' };

// Українська множина: 1 точку, 2 точки, 5 точок, 11 точок, 21 точку.
export function ukPlural(n, [one, few, many]) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

const fill = (text, params) => (params
  ? text.replace(/\{(\w+)\}/g, (m, key) => (key in params ? String(params[key]) : m))
  : text);

export function createI18n({ storage, dict }) {
  const read = () => {
    try { return storage?.getItem(STORAGE_KEY); } catch { return null; }
  };
  let lang = LANGS.includes(read()) ? read() : 'uk';
  const listeners = new Set();

  const translated = (key) => (lang === 'en' ? dict[key] : undefined);

  return {
    getLang: () => lang,
    setLang(next) {
      if (!LANGS.includes(next) || next === lang) return;
      lang = next;
      try { storage?.setItem(STORAGE_KEY, next); } catch { /* вибір живе до перезавантаження */ }
      listeners.forEach((fn) => fn(lang));
    },
    onLangChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    t(text, params) {
      const en = translated(text);
      return fill(typeof en === 'string' ? en : text, params);
    },
    // Лише слово, без числа: tPlural(5, ['точку', 'точки', 'точок']) → 'точок' / 'spots'.
    tPlural(n, forms) {
      const en = translated(forms.join('|'));
      if (Array.isArray(en)) return n === 1 ? en[0] : en[1];
      return ukPlural(n, forms);
    },
    locale: () => LOCALES[lang],
  };
}

function browserStorage() {
  try { return window.localStorage; } catch { return null; }
}

export const { getLang, setLang, onLangChange, t, tPlural, locale } = createI18n({ storage: browserStorage(), dict: EN });
