import { test, eq } from './runner.js';
import { render } from '../js/views/profile.js';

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
