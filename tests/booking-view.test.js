import { test, eq } from './runner.js';
import { openBooking } from '../js/views/booking.js';
import { createStore, memoryStorage } from '../js/store.js';
import { closeAllModals } from '../js/ui.js';
import { setLang } from '../js/i18n.js';

test('вікно бронювання англійською: назва точки й пристрої без кирилиці', () => {
  const store = createStore(memoryStorage());
  const spot = store.getState().spots.find((s) => s.id === 'oleh-ses');
  setLang('en');
  try {
    openBooking(spot, store, { now: new Date(2026, 6, 1, 10, 0) });
    const text = document.querySelector('.wizard').textContent;
    eq(/[А-Яа-яІіЇїЄєҐґ]/.test(text), false, text.match(/\S*[А-Яа-яІіЇїЄєҐґ]+\S*/g)?.join(' '));
  } finally { closeAllModals(); setLang('uk'); }
});
