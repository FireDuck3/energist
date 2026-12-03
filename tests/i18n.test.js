import { test, eq } from './runner.js';
import { createI18n } from '../js/i18n.js';
import { memoryStorage } from '../js/store.js';

const DICT = {
  'Увійти': 'Log in',
  'Привіт, {name}': 'Hi, {name}',
  'точку|точки|точок': ['spot', 'spots'],
};
const make = (storage = memoryStorage(), dict = DICT) => createI18n({ storage, dict });

test('i18n: українською t повертає саму фразу', () => {
  eq(make().t('Увійти'), 'Увійти');
});

test('i18n: англійською t повертає переклад, без перекладу — українську', () => {
  const i = make();
  i.setLang('en');
  eq([i.t('Увійти'), i.t('Карта')], ['Log in', 'Карта']);
});

test('i18n: підстановки в обох мовах', () => {
  const i = make();
  const uk = i.t('Привіт, {name}', { name: 'Оля' });
  i.setLang('en');
  eq([uk, i.t('Привіт, {name}', { name: 'Оля' })], ['Привіт, Оля', 'Hi, Оля']);
});

test('i18n: tPlural за українськими й англійськими правилами', () => {
  const i = make();
  const forms = ['точку', 'точки', 'точок'];
  const ns = [1, 2, 5, 11, 21];
  const uk = ns.map((n) => i.tPlural(n, forms));
  i.setLang('en');
  const en = ns.map((n) => i.tPlural(n, forms));
  eq([uk, en], [['точку', 'точки', 'точок', 'точок', 'точку'], ['spot', 'spots', 'spots', 'spots', 'spots']]);
});

test('i18n: tPlural англійською без перекладу — українська форма', () => {
  const i = make();
  i.setLang('en');
  eq(i.tPlural(5, ['відгук', 'відгуки', 'відгуків']), 'відгуків');
});

test('i18n: вибір мови зберігається, невідома мова — українська', () => {
  const storage = memoryStorage();
  make(storage).setLang('en');
  const saved = storage.getItem('wattway-lang');
  const restored = make(storage).getLang();
  storage.setItem('wattway-lang', 'fr');
  const unknown = make(storage).getLang();
  const i = make();
  i.setLang('fr');
  eq([saved, restored, unknown, i.getLang()], ['en', 'en', 'uk', 'uk']);
});

test('i18n: onLangChange — лише на справжню зміну, відписка працює', () => {
  const i = make();
  const seen = [];
  const off = i.onLangChange((lang) => seen.push(lang));
  i.setLang('en');
  i.setLang('en');
  off();
  i.setLang('uk');
  eq(seen, ['en']);
});

test('i18n: без сховища (приватний режим) перемикання працює', () => {
  const i = make(null);
  i.setLang('en');
  eq(i.getLang(), 'en');
});

test('i18n: locale під мову', () => {
  const i = make();
  const uk = i.locale();
  i.setLang('en');
  eq([uk, i.locale()], ['uk-UA', 'en-GB']);
});

test('словник: dev-сервер віддає лістинг теки js/ (на ньому тримається тест словника)', async () => {
  const html = await (await fetch('../js/')).text();
  eq(/href="app\.js"/.test(html), true);
});
