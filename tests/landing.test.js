import { test, eq } from './runner.js';
import { render } from '../js/views/landing.js';
import { createStore, memoryStorage } from '../js/store.js';
import { setLang } from '../js/i18n.js';

test('головна: екран вибору — «Я роздаю енергію» і «Я шукаю енергію», без калькулятора', () => {
  const root = document.createElement('div');
  const store = createStore(memoryStorage());
  const cleanup = render({}, root, store);
  try {
    eq([...root.querySelectorAll('h1, .section-title')].map((x) => x.textContent), ['Енергетичний Airbnb для України', 'Як це працює?']);
    // Режим обирають перемикачем у шапці: на самій головній кнопок вибору немає, лишаються чіпи з перевагами.
    eq(root.querySelectorAll('.choice-btn, .hero-cta').length, 0);
    eq(root.querySelectorAll('.hero-chips li').length, 5);
    eq(root.querySelectorAll('.story, .stories, .calc, input[type=range], a[href="#/calc"]').length, 0);
    eq(/калькулятор/i.test(root.textContent), false);
    eq(typeof cleanup, 'function');
  } finally { cleanup?.(); }
});

test('головна: чіпи переваг — справжні кнопки, що вмикають режим гостя й ведуть куди обіцяють', () => {
  const root = document.createElement('div');
  const store = createStore(memoryStorage());
  store.setFilters({ power: 'gt150' }); // старий фільтр не має ховати те, що показує чіп
  const before = location.hash;
  const cleanup = render({}, root, store);
  try {
    const chips = [...root.querySelectorAll('.hero-chips li > button.hero-chip')];
    eq(chips.length, 5);
    eq(chips.every((b) => b.type === 'button'), true);
    const pick = (i) => { chips[i].click(); const f = store.getState().filters; return [store.getState().mode, location.hash, f]; };
    let [mode, hash, f] = pick(0);
    eq([mode, hash, f.power, f.availableNow, f.minRating, f.blackoutReady], ['guest', '#/map', null, false, 0, false]);
    [mode, hash, f] = pick(1);
    eq([mode, hash, f.availableNow], ['guest', '#/map', true]);
    [mode, hash] = pick(2);
    eq([mode, hash], ['guest', '#/chats']);
    [mode, hash, f] = pick(3);
    eq([mode, hash, f.minRating, f.availableNow], ['guest', '#/map', 4.5, false]);
    [mode, hash, f] = pick(4);
    eq([mode, hash, f.blackoutReady, f.minRating], ['guest', '#/map', true, 0]);
  } finally { cleanup?.(); history.replaceState(null, '', before || location.pathname); }
});

test('головна: «Як це працює?» — дві картки з вкладкою режиму й нумерованими кроками, як у макеті', () => {
  const root = document.createElement('div');
  const cleanup = render({}, root, createStore(memoryStorage()));
  try {
    eq([...root.querySelectorAll('.how-card .how-tab')].map((x) => x.textContent), ['Я роздаю енергію', 'Я шукаю енергію']);
    const cards = [...root.querySelectorAll('.how-card')];
    eq(cards.map((c) => [...c.querySelectorAll('.how-step-num')].map((n) => n.textContent)), [['1', '2', '3', '4'], ['1', '2', '3', '4']]);
    eq([...cards[1].querySelectorAll('.how-step-title')].map((x) => x.textContent), ['Пошук', 'Запит', 'Домовленість', 'Відгук']);
    eq(cards.every((c) => c.querySelector('.how-mark svg')), true);
  } finally { cleanup?.(); }
});

test('головна англійською: жодного українського слова', () => {
  setLang('en');
  const root = document.createElement('div');
  const cleanup = render({}, root, createStore(memoryStorage()));
  try {
    const text = [root.textContent, ...[...root.querySelectorAll('[title], [alt], [aria-label]')]
      .flatMap((el) => [el.title, el.alt, el.getAttribute('aria-label')])].join(' ');
    eq(text.match(/[а-яіїєґ]+/gi), null);
  } finally { cleanup?.(); setLang('uk'); }
});
