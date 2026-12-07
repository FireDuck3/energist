import { test, eq } from './runner.js';
import { createPilot } from '../js/pilot.js';
import { createNotifications } from '../js/notifications.js';

// Сесія без входу і магазин, що лише записує виклики setPilotSpots.
function fakes({ service, status = 'signedOut', pilotReady = false } = {}) {
  const calls = [];
  const session = {
    service, ready: Promise.resolve(),
    getState: () => ({ status, user: null }),
    subscribe: () => () => {},
  };
  const store = { getState: () => ({ pilotReady }), setPilotSpots: (list) => { calls.push(list); pilotReady = true; } };
  return { session, store, calls };
}

test('pilot: точки не завантажились — сторінка не чекає вічно (pilotReady стає true з порожнім списком)', async () => {
  const { session, store, calls } = fakes({ service: { listPilotSpots: async () => { throw new Error('offline'); } } });
  const pilot = createPilot(session, store, { notifications: createNotifications() });
  await pilot.refresh();
  eq(calls.at(-1), []);
});

test('pilot: Supabase недоступний (сервісу немає) — точки позначаються завантаженими', async () => {
  const { session, store, calls } = fakes({ service: null, status: 'unavailable' });
  const pilot = createPilot(session, store, { notifications: createNotifications() });
  await pilot.refresh();
  eq(calls, [[]]);
});

test('pilot: поки сесія вантажиться, без сервісу нічого не позначаємо', async () => {
  const { session, store, calls } = fakes({ service: null, status: 'loading' });
  const pilot = createPilot(session, store, { notifications: createNotifications() });
  await pilot.refresh();
  eq(calls, []);
});

test('pilot: збій оновлення, коли точки вже є, — старі точки не стираються', async () => {
  const { session, store, calls } = fakes({ service: { listPilotSpots: async () => { throw new Error('5xx'); } }, pilotReady: true });
  const pilot = createPilot(session, store, { notifications: createNotifications() });
  await pilot.refresh();
  eq(calls, []);
});
