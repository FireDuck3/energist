// Google Analytics 4 — лише якщо задано GA4_MEASUREMENT_ID під час збірки (js/analytics-config.js)
// і людина погодилась на аналітичні cookies. Без згоди нічого не вантажиться й не надсилається.
// Події без персональних даних: пошук, реєстрація, запит на бронювання, додавання точки.
import { GA4_ID } from './analytics-config.js';

const KEY = 'wattway-analytics-consent';
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const save = (v) => { try { localStorage.setItem(KEY, v); } catch { /* приватний режим: питаємо знову */ } };
let loaded = false;

// Адреса для GA без ідентифікаторів: #/chats/<uuid> → #/chats/:id, без query (там бувають мітки й токени).
export function cleanLocation(href) {
  const url = new URL(href);
  const hash = url.hash.replace(/\?.*$/, '').replace(/\/(?:[0-9a-f-]{36}|\d+)(?=\/|$)/gi, '/:id');
  return `${url.origin}${url.pathname}${hash}`;
}

function load() {
  if (!GA4_ID) return;
  window[`ga-disable-${GA4_ID}`] = false; // згоду могли відкликати й надати знову
  if (loaded) return;
  loaded = true;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() { window.dataLayer.push(arguments); }; // eslint-disable-line prefer-rest-params
  window.gtag('js', new Date());
  window.gtag('config', GA4_ID, { page_location: cleanLocation(location.href) });
  // SPA на хеш-маршрутах: адресу оновлюємо при кожному переході, інакше події й page_view
  // з історії отримають або першу сторінку, або сиру адресу з ідентифікаторами. Слухачі ставимо
  // до завантаження gtag.js, тож вони спрацьовують раніше за його власні.
  const sync = () => window.gtag('set', { page_location: cleanLocation(location.href) });
  window.addEventListener('popstate', sync);
  window.addEventListener('hashchange', sync);
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA4_ID)}`;
  document.head.append(s);
}

// Подія GA4. Без згоди чи без ідентифікатора — нічого.
export function track(event, params = {}) {
  if (loaded && typeof window.gtag === 'function') window.gtag('event', event, params);
}

function banner() {
  const en = document.documentElement.lang === 'en';
  const box = document.createElement('div');
  box.className = 'consent-banner';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', en ? 'Analytics cookies' : 'Аналітичні cookies');
  const text = document.createElement('p');
  text.textContent = en
    ? 'May we use Google Analytics cookies to see which pages help people find charging? No personal data is sent.'
    : 'Дозволите аналітичні cookies Google Analytics? Так ми бачимо, які сторінки допомагають знайти зарядку. Персональні дані не передаємо.';
  const yes = document.createElement('button');
  yes.type = 'button';
  yes.className = 'btn btn-primary btn-sm';
  yes.textContent = en ? 'Allow' : 'Дозволити';
  const no = document.createElement('button');
  no.type = 'button';
  no.className = 'btn btn-secondary btn-sm';
  no.textContent = en ? 'Decline' : 'Відмовитися';
  yes.addEventListener('click', () => { save('granted'); box.remove(); load(); });
  no.addEventListener('click', () => { save('denied'); box.remove(); });
  box.append(text, yes, no);
  document.body.append(box);
}

// Відкликати чи змінити згоду (посилання «Налаштування cookies» у підвалі): GA одразу перестає
// надсилати дані на цій сторінці, а банер питає знову.
export const analyticsEnabled = Boolean(GA4_ID);
export function resetAnalyticsConsent() {
  try { localStorage.removeItem(KEY); } catch { /* приватний режим */ }
  if (!GA4_ID) return;
  window[`ga-disable-${GA4_ID}`] = true;
  document.querySelector('.consent-banner')?.remove();
  banner();
}

export function initAnalytics() {
  if (!GA4_ID) return;
  const c = read();
  if (c === 'granted') load();
  else if (c !== 'denied') banner();
}
