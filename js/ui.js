// Дрібні DOM-хелпери, спільні для всіх екранів.
import { icon } from './icons.js';
import { t, getLang } from './i18n.js';

// h('button', { class: 'btn', onclick: fn }, 'Текст', childNode, [масив], null)
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value == null || value === false) continue;
    if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (key === 'class') el.className = value;
    else if (key === 'style' && typeof value === 'object') Object.assign(el.style, value);
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key === 'html') el.innerHTML = value;
    else if (value === true) el.setAttribute(key, '');
    else el.setAttribute(key, value);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const child of children) {
    if (child == null || child === false) continue;
    if (Array.isArray(child)) append(el, child);
    else el.append(child instanceof Node ? child : String(child));
  }
}

let modalSeq = 0;
// Відкриті модалки: прокрутку сторінки повертаємо, лише коли закрилась остання.
const openModals = new Set();

// Закрити всі вікна — напр., після зміни мови сторінка малюється заново, а вікна належали старій.
export function closeAllModals() {
  [...openModals].forEach((close) => close());
}

// Модалка з фоном, кнопкою закриття, Esc і кліком повз вікно. body — куди класти вміст.
export function openModal(content, { onClose, className = '' } = {}) {
  const body = h('div', { class: 'modal-body' }, content);
  const dialog = h('div', { class: `modal ${className}`, role: 'dialog', 'aria-modal': 'true' },
    h('button', { class: 'modal-close', type: 'button', 'aria-label': t('Закрити'), onclick: () => close() }, icon('x', { size: 20 })),
    body);
  // Закриваємо лише справжній клік по фону: якщо натиснули у вікні (напр., тягнули карту) і відпустили
  // на фоні, браузер шле click на фон — такий «клік» ігноруємо.
  let downOnOverlay = false;
  const overlay = h('div', {
    class: 'modal-overlay',
    onpointerdown: (e) => { downOnOverlay = e.target === overlay; },
    onclick: (e) => { if (e.target === overlay && downOnOverlay) close(); },
  }, dialog);
  dialog.tabIndex = -1;
  const opener = document.activeElement;
  const topmost = () => [...document.querySelectorAll('.modal-overlay')].at(-1) === overlay;
  const tabbable = () => [...dialog.querySelectorAll(FOCUSABLE)].filter((el) => !el.disabled && el.getClientRects().length);
  const onKey = (e) => {
    if (!topmost()) return; // клавіші — лише верхньому вікну: Esc закриває одне, а не всі
    if (e.key === 'Escape') close();
    // Tab не виходить за межі вікна: з останнього — на перший, і навпаки.
    if (e.key !== 'Tab') return;
    const items = tabbable();
    if (!items.length) { e.preventDefault(); dialog.focus(); return; }
    const first = items[0], last = items.at(-1);
    const inside = dialog.contains(document.activeElement);
    if (e.shiftKey && (document.activeElement === first || !inside)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (document.activeElement === last || !inside)) { e.preventDefault(); first.focus(); }
  };
  // Назва вікна для читачів екрана — перший заголовок у вмісті.
  const label = () => {
    const heading = body.querySelector('h1, h2, h3');
    if (!heading) { dialog.removeAttribute('aria-labelledby'); return; }
    heading.id ||= `modal-title-${++modalSeq}`;
    dialog.setAttribute('aria-labelledby', heading.id);
  };
  let closed = false;

  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    openModals.delete(close);
    if (!openModals.size) document.body.classList.remove('modal-open');
    overlay.remove();
    // Фокус — туди, звідки вікно відкрили (якщо та кнопка ще на сторінці).
    if (opener?.isConnected && typeof opener.focus === 'function') opener.focus();
    onClose?.();
  }

  document.addEventListener('keydown', onKey);
  openModals.add(close);
  document.body.classList.add('modal-open');
  document.body.append(overlay);
  label();
  // Фокус — на перше поле чи кнопку вмісту (не на «Закрити»), інакше на саме вікно.
  (tabbable().find((el) => !el.classList.contains('modal-close')) ?? dialog).focus();
  return { close, body, setContent: (node) => { body.replaceChildren(node); label(); } };
}

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

// Блоки плавно випливають, коли доходять до поля зору. З «менше руху» або без IntersectionObserver — видно одразу.
export function revealOnScroll(els, { reduce = prefersReducedMotion() } = {}) {
  if (reduce || !('IntersectionObserver' in window)) return () => {};
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('in');
      io.unobserve(e.target);
    }
  }, { rootMargin: '0px 0px -8% 0px' });
  els.forEach((el) => { el.classList.add('reveal'); io.observe(el); });
  return () => io.disconnect();
}

// «Хвиля» від місця натискання на кнопках, чипах і вкладках.
export function installRipple(root = document, { reduce = prefersReducedMotion() } = {}) {
  if (reduce) return () => {};
  const onDown = (e) => {
    const btn = e.target.closest?.('.btn, .chip, .tab');
    if (!btn || btn.disabled || !root.contains(btn)) return;
    const r = btn.getBoundingClientRect();
    const size = Math.max(r.width, r.height) * 2;
    const x = (e.clientX || r.left + r.width / 2) - r.left - size / 2;
    const y = (e.clientY || r.top + r.height / 2) - r.top - size / 2;
    const dot = h('span', { class: 'ripple', 'aria-hidden': 'true', style: `width:${size}px;height:${size}px;left:${x}px;top:${y}px` });
    btn.append(dot);
    setTimeout(() => dot.remove(), 700);
  };
  root.addEventListener('pointerdown', onDown);
  return () => root.removeEventListener('pointerdown', onDown);
}

// Десятковий знак мовою інтерфейсу: 4.5 → '4,5' українською, '4.5' англійською. Рядок (напр., toFixed) теж можна.
export const decimal = (x) => (getLang() === 'en' ? String(x) : String(x).replace('.', ','));

export function stars(rating, count) {
  return h('span', { class: 'rating', title: t('Рейтинг {rating}', { rating: decimal(rating) }) },
    h('span', { class: 'rating-star' }, '★'), ' ', rating ? decimal(rating) : t('новий'),
    count != null ? h('span', { class: 'muted' }, ` (${count})`) : null);
}

const MONTHS = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const months = () => (getLang() === 'en' ? MONTHS_EN : MONTHS);
// '2026-10-30' → '30 жов' / '30 Oct'
export function formatDate(iso) {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${months()[m - 1]}`;
}

export function monthLabel(date) {
  return months()[date.getMonth()];
}

// plural(5, ['точка', 'точки', 'точок']) → 'точок'
export { ukPlural as plural } from './i18n.js';

const COVERS = { solar: 'assets/house-ses.webp', battery: 'assets/apartment.webp', grid: 'assets/ev-charging.webp' };
export function spotCover(spot) {
  return spot.photos?.[0] ?? COVERS[spot.source];
}

const FOCUSABLE = 'a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])';

// Перемальовує вміст, не скидаючи фокус клавіатури й відкриті <details> (шапка оновлюється від кожної події:
// без цього після «Блекауту» чи UA/EN фокус падав на <body>, а меню акаунта закривалося).
// Відповідність — за порядковим номером елемента: структура до й після зазвичай та сама.
export function replaceKeepingFocus(el, ...nodes) {
  const focusables = () => [...el.querySelectorAll(FOCUSABLE)];
  const index = focusables().indexOf(document.activeElement);
  const open = [...el.querySelectorAll('details')].map((d) => d.open);
  el.replaceChildren(...nodes);
  const details = [...el.querySelectorAll('details')];
  if (details.length === open.length) details.forEach((d, i) => { if (open[i]) d.open = true; });
  if (index >= 0) focusables()[index]?.focus();
}

// Випадні меню на <details>: закриваються по Esc (фокус повертається на кнопку), кліку поза меню
// і після дії всередині (посилання чи кнопка). Повертає функцію, що знімає слухачів.
export function installMenuDismiss(selector) {
  const onClick = (e) => {
    for (const menu of document.querySelectorAll(`${selector}[open]`)) {
      const inside = menu.contains(e.target);
      if (!inside || (e.target.closest('a, button') && !e.target.closest('summary'))) menu.open = false;
    }
  };
  const onKey = (e) => {
    if (e.key !== 'Escape') return;
    for (const menu of document.querySelectorAll(`${selector}[open]`)) {
      menu.open = false;
      menu.querySelector('summary')?.focus();
    }
  };
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  return () => { document.removeEventListener('click', onClick); document.removeEventListener('keydown', onKey); };
}
