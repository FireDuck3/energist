import { test, eq } from './runner.js';
import { startRouter } from '../js/router.js';

test('router: refresh перемальовує поточну сторінку без зміни адреси', () => {
  const before = location.hash;
  history.replaceState(null, '', '#/refresh-test');
  const root = document.createElement('div');
  let renders = 0;
  let cleanups = 0;
  const router = startRouter({
    '/refresh-test': () => { renders++; return () => { cleanups++; }; },
  }, root);
  router.refresh();
  router.stop();
  const hash = location.hash;
  history.replaceState(null, '', before || '#');
  eq([renders, cleanups, hash], [2, 1, '#/refresh-test']);
});

test('router: в\'юшка впала — запасний екран, шапка оновлюється, стара cleanup не викликається вдруге', () => {
  const before = location.hash;
  history.replaceState(null, '', '#/ok-view');
  const root = document.createElement('div');
  let cleanups = 0;
  const changes = [];
  const router = startRouter({
    '/ok-view': () => () => { cleanups++; },
    '/broken-view': () => { throw new Error('boom'); },
  }, root, { onChange: (p) => changes.push(p) });
  history.replaceState(null, '', '#/broken-view');
  const origError = console.error; console.error = () => {};
  try { router.refresh(); router.refresh(); } finally { console.error = origError; }
  router.stop();
  history.replaceState(null, '', before || '#');
  eq(cleanups, 1, 'cleanup старої сторінки — рівно раз');
  eq(root.querySelector('[role="alert"]') !== null, true, 'запасний екран');
  eq(changes, ['/ok-view', '/broken-view', '/broken-view']);
});

test('router: cleanup сторінки кинула — перехід усе одно відмальовує нову, а збійна cleanup не повторюється', () => {
  const before = location.hash;
  history.replaceState(null, '', '#/bad-cleanup');
  const root = document.createElement('div');
  let cleanups = 0;
  let next = 0;
  const router = startRouter({
    '/bad-cleanup': () => () => { cleanups++; throw new Error('cleanup boom'); },
    '/next-view': () => { next++; },
  }, root);
  history.replaceState(null, '', '#/next-view');
  const origError = console.error; console.error = () => {};
  try { router.refresh(); router.refresh(); } finally { console.error = origError; }
  router.stop();
  history.replaceState(null, '', before || '#');
  eq([cleanups, next], [1, 2]);
});
