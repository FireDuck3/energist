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
