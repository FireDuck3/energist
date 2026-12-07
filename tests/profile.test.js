import { test, eq } from './runner.js';
import { render } from '../js/views/profile.js';
import { setLang } from '../js/i18n.js';

const session = {
  getState: () => ({ status: 'signedIn', user: { uid: 'u1', email: 'a@b.ua' }, profile: { name: 'Оля', role: 'guest' } }),
  subscribe: () => () => {}, service: {},
};
const userHistory = { getState: () => ({ status: 'ready', searches: [], charges: [] }), subscribe: () => () => {} };
const pilot = { panel: () => document.createElement('div'), chatsPanel: () => document.createElement('div'), subscribe: () => () => {} };

test('профіль: «Мої точки» й «Мої бронювання» — у меню кабінету, без окремого ряду кнопок', () => {
  const root = document.createElement('div');
  const cleanup = render({}, root, { reset() {} }, session, userHistory, pilot);
  try {
    eq([...root.querySelectorAll('.cabinet-menu-item')].map((x) => x.textContent),
      ['Профіль', 'Мої точки', 'Мої бронювання', 'Чати', 'Історія зарядок']);
    eq(root.querySelector('.cabinet-menu a.cabinet-menu-item')?.getAttribute('href'), '#/host'); // «Мої точки» — кабінет господаря
    eq(root.querySelector('.cabinet-site-menu'), null);
  } finally { cleanup?.(); }
});

test('профіль: підказка біля телефону каже правду — його відкривають і ті, хто увійшов, кнопкою «Показати контакти»', () => {
  const root = document.createElement('div');
  const cleanup = render({}, root, { reset() {} }, session, userHistory, pilot);
  try {
    const hint = root.querySelector('input[type="tel"]')?.closest('.form-field')?.querySelector('.hint')?.textContent ?? '';
    eq(/лише гості/.test(hint), false, hint);
    eq(hint.includes('Показати контакти'), true, hint);
  } finally { cleanup?.(); }
});

const CYR = /[А-Яа-яІіЇїЄєҐґ]/;
const cyrWords = (s) => s.match(/\S*[А-Яа-яІіЇїЄєҐґ]+\S*/g)?.join(' ') ?? '';
const enSession = { ...session, getState: () => ({ status: 'signedIn', user: { uid: 'u1', email: 'a@b.ua' }, profile: { name: 'Olia', role: 'guest' } }) };

test('особистий кабінет англійською: меню, поля, сповіщення й зарядки без кирилиці', async () => {
  const charges = [{ spot_id: 's1', spot_title: 'Solar roof', district: 'Vyshenka', charged_at: '2026-10-05T10:00:00Z', kwh: 7.2, total: 86 }];
  const history = { ...userHistory, getState: () => ({ status: 'ready', searches: [{ kind: 'query', text: 'x' }], charges }) };
  setLang('en');
  const root = document.createElement('div');
  const cleanup = render({}, root, { reset() {} }, enSession, history, pilot);
  try {
    await new Promise((r) => setTimeout(r, 50)); // стан push малюється асинхронно
    const all = [root.textContent, ...[...root.querySelectorAll('[aria-label],[placeholder]')].map((e) => (e.getAttribute('aria-label') ?? '') + (e.getAttribute('placeholder') ?? ''))].join(' ');
    eq(CYR.test(all), false, cyrWords(all));
    eq([...root.querySelectorAll('.cabinet-menu-item')].map((x) => x.textContent), ['Profile', 'My spots', 'My bookings', 'Chats', 'Charging history']);
  } finally { cleanup?.(); setLang('uk'); }
});

test('кабінет у демо-режимі й без входу — англійською', () => {
  setLang('en');
  try {
    for (const status of ['demo', 'signedOut']) {
      const root = document.createElement('div');
      const s = { ...session, getState: () => ({ status }) };
      const cleanup = render({}, root, { reset() {} }, s, userHistory, pilot);
      eq(CYR.test(root.textContent), false, `${status}: ${cyrWords(root.textContent)}`);
      cleanup?.();
    }
  } finally { setLang('uk'); }
});

test('профіль: подія сесії посеред збереження не розблоковує кнопку «Зберегти»', async () => {
  let listener = () => {};
  let finish;
  const s = {
    getState: () => ({ status: 'signedIn', user: { uid: 'u1', email: 'a@b.ua' }, profile: { name: 'Оля', role: 'guest', phone: null } }),
    subscribe: (fn) => { listener = fn; return () => {}; },
    service: { savePhone: async () => {} },
    saveProfile: () => new Promise((r) => { finish = r; }),
  };
  const root = document.createElement('div');
  const cleanup = render({}, root, { reset() {} }, s, userHistory, pilot);
  try {
    const saveBtn = () => [...root.querySelectorAll('button')].find((b) => /Зберегти|Зачекайте/.test(b.textContent));
    saveBtn().click();
    await Promise.resolve();
    listener(); // supabase-js повідомив про зміну сесії, поки запит ще йде
    eq(saveBtn().disabled, true, 'кнопка лишається заблокованою');
    finish();
  } finally { cleanup?.(); }
});

test('профіль: після успішного збереження форма знову активна (saveProfile сповіщає підписників до resolve)', async () => {
  let listener = () => {};
  const s = {
    getState: () => ({ status: 'signedIn', user: { uid: 'u1', email: 'a@b.ua' }, profile: { name: 'Оля', role: 'guest', phone: null } }),
    subscribe: (fn) => { listener = fn; return () => {}; },
    service: { savePhone: async () => {} },
    saveProfile: async () => { listener(); }, // як session.saveProfile: set(...) синхронно кличе підписників
  };
  const root = document.createElement('div');
  const cleanup = render({}, root, { reset() {} }, s, userHistory, pilot);
  try {
    const saveBtn = () => [...root.querySelectorAll('button')].find((b) => /Зберегти|Зачекайте/.test(b.textContent));
    saveBtn().click();
    await new Promise((r) => setTimeout(r, 0));
    eq([saveBtn().disabled, saveBtn().textContent], [false, 'Зберегти']);
    eq(root.querySelector('input').disabled, false, 'поля розблоковані');
  } finally { cleanup?.(); }
});
