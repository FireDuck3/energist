import { test, eq } from './runner.js';
import { h, openModal, closeAllModals, revealOnScroll, installRipple, formatDate, monthLabel, stars, replaceKeepingFocus, installMenuDismiss } from '../js/ui.js';
import { setLang } from '../js/i18n.js';

test('модалка не закривається, якщо натиснули всередині, а відпустили на фоні', () => {
  let closed = 0;
  const modal = openModal(document.createElement('div'), { onClose: () => closed++ });
  const overlay = document.querySelector('.modal-overlay');
  const dialog = overlay.querySelector('.modal');
  try {
    // Перетягування: pointerdown у вікні, click (спільний предок) — на фоні.
    dialog.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const stillOpen = Boolean(document.querySelector('.modal-overlay'));
    // Справжній клік по фону закриває.
    overlay.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    eq([stillOpen, closed, Boolean(document.querySelector('.modal-overlay'))], [true, 1, false]);
  } finally {
    modal.close();
  }
});

test('дві модалки: закриття першої не знімає блокування прокрутки з другої', () => {
  const a = openModal(document.createElement('div'));
  const b = openModal(document.createElement('div'));
  a.close();
  const locked = document.body.classList.contains('modal-open');
  b.close();
  eq([locked, document.body.classList.contains('modal-open')], [true, false]);
});

test('revealOnScroll: з «менше руху» нічого не ховає', () => {
  const el = document.createElement('div');
  const stop = revealOnScroll([el], { reduce: true });
  eq(el.classList.contains('reveal'), false);
  stop();
});

test("revealOnScroll: блок у полі зору з'являється", async () => {
  // fixed — блок у полі зору незалежно від того, куди інші тести прокрутили сторінку (фокус прокручує).
  const el = h('div', { style: 'position: fixed; top: 0; left: 0; width: 20px; height: 20px' });
  document.body.prepend(el);
  const stop = revealOnScroll([el], { reduce: false });
  try {
    await new Promise((r) => setTimeout(r, 300));
    eq([el.classList.contains('reveal'), el.classList.contains('in')], [true, true]);
  } finally { stop(); el.remove(); }
});

test('installRipple: натискання на кнопку пускає хвилю, на вимкнену — ні', () => {
  const on = h('button', { class: 'btn' }, 'Так');
  const off = h('button', { class: 'btn', disabled: true }, 'Ні');
  const box = h('div', {}, on, off);
  document.body.append(box);
  const stop = installRipple(box, { reduce: false });
  try {
    on.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5 }));
    off.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    eq([on.querySelectorAll('.ripple').length, off.querySelectorAll('.ripple').length, on.textContent], [1, 0, 'Так']);
  } finally { stop(); box.remove(); }
});

test('installRipple: з «менше руху» хвилі немає', () => {
  const btn = h('button', { class: 'btn' }, 'Так');
  document.body.append(btn);
  const stop = installRipple(btn.parentNode, { reduce: true });
  try {
    btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    eq(btn.querySelectorAll('.ripple').length, 0);
  } finally { stop(); btn.remove(); }
});

test('closeAllModals закриває всі відкриті вікна й повертає прокрутку', () => {
  let closed = 0;
  openModal(document.createElement('div'), { onClose: () => closed++ });
  openModal(document.createElement('div'), { onClose: () => closed++ });
  closeAllModals();
  eq([closed, document.querySelectorAll('.modal-overlay').length, document.body.classList.contains('modal-open')], [2, 0, false]);
});

test('formatDate і monthLabel — мовою інтерфейсу', () => {
  const uk = [formatDate('2026-10-30'), monthLabel(new Date(2026, 9, 1))];
  setLang('en');
  try {
    eq([uk, [formatDate('2026-10-30'), monthLabel(new Date(2026, 9, 1))]], [['30 жов', 'жов'], ['30 Oct', 'Oct']]);
  } finally { setLang('uk'); }
});

test('stars — десятковий знак і «новий» мовою інтерфейсу', () => {
  const uk = [stars(4.5, 3).textContent, stars(0).textContent];
  setLang('en');
  try {
    eq([uk, [stars(4.5, 3).textContent, stars(0).textContent]], [['★ 4,5 (3)', '★ новий'], ['★ 4.5 (3)', '★ new']]);
  } finally { setLang('uk'); }
});

test('replaceKeepingFocus: після перемальовування фокус і відкрите меню лишаються на тих самих місцях', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const build = () => [h('button', { type: 'button' }, 'A'), h('input', { type: 'checkbox' }),
    h('details', {}, h('summary', {}, 'Меню'), h('a', { href: '#/x' }, 'X'))];
  try {
    host.replaceChildren(...build());
    host.querySelector('details').open = true;
    host.querySelector('input').focus();
    replaceKeepingFocus(host, ...build());
    eq(document.activeElement === host.querySelector('input'), true, 'фокус на новому перемикачі');
    eq(host.querySelector('details').open, true, 'меню лишилось відкритим');
  } finally { host.remove(); }
});

test('installMenuDismiss: меню закривається по Esc (фокус на кнопку), кліку поза ним і дії всередині', () => {
  const box = document.createElement('div');
  const menu = h('details', { class: 'account' }, h('summary', {}, 'Я'), h('button', { type: 'button' }, 'Вийти'));
  const outside = h('button', { type: 'button' }, 'інше');
  box.append(menu, outside);
  document.body.append(box);
  const off = installMenuDismiss('details.account');
  try {
    menu.open = true;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    eq([menu.open, document.activeElement === menu.querySelector('summary')], [false, true], 'Esc');
    menu.open = true;
    outside.click();
    eq(menu.open, false, 'клік поза меню');
    menu.open = true;
    menu.querySelector('button').click();
    eq(menu.open, false, 'дія в меню');
    menu.open = true;
    menu.querySelector('summary').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  } finally { off(); box.remove(); }
});

test('openModal: фокус переходить у вікно, Tab ходить по колу, після закриття фокус повертається; вікно має назву', () => {
  const opener = h('button', { type: 'button' }, 'Відкрити');
  document.body.append(opener);
  opener.focus();
  const content = h('div', {}, h('h2', {}, 'Забронювати'), h('input', { type: 'text' }), h('button', { type: 'button' }, 'Далі'));
  const modal = openModal(content);
  const dialog = document.querySelector('.modal-overlay:last-of-type .modal');
  try {
    eq(document.activeElement === content.querySelector('input'), true, 'фокус на першому полі');
    const label = document.getElementById(dialog.getAttribute('aria-labelledby') ?? '');
    eq(label?.textContent, 'Забронювати');
    content.querySelector('button').focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    eq(document.activeElement === dialog.querySelector('.modal-close'), true, 'Tab з останнього — на перший');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    eq(document.activeElement === content.querySelector('button'), true, 'Shift+Tab з першого — на останній');
  } finally { modal.close(); }
  eq(document.activeElement === opener, true, 'фокус повернувся на кнопку');
  opener.remove();
});

test('openModal: Esc закриває лише верхнє з двох вікон', () => {
  let closedA = 0, closedB = 0;
  const a = openModal(document.createElement('div'), { onClose: () => closedA++ });
  openModal(document.createElement('div'), { onClose: () => closedB++ });
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  const after = [closedA, closedB];
  a.close();
  eq(after, [0, 1]);
});
