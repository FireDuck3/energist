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
    // Як у макеті Figma: дві кнопки вибору режиму й чіпи з перевагами.
    eq([...root.querySelectorAll('.choice-btn-text')].map((x) => x.textContent), ['Знайти розетку', 'Здати свою енергію']);
    eq([...root.querySelectorAll('.choice-btn')].map((x) => x.title), ['Я шукаю енергію', 'Я роздаю енергію']);
    eq(root.querySelectorAll('.hero-chips li').length, 5);
    eq(root.querySelectorAll('.story, .stories, .calc, input[type=range], a[href="#/calc"]').length, 0);
    eq(/калькулятор/i.test(root.textContent), false);
    eq(typeof cleanup, 'function');
  } finally { cleanup?.(); }
});

test("головна: вибір режиму запам'ятовується і веде на його головну", () => {
  const root = document.createElement('div');
  const store = createStore(memoryStorage());
  const before = location.hash;
  const cleanup = render({}, root, store);
  try {
    root.querySelector('.choice-btn-host').click();
    eq([store.getState().mode, location.hash], ['host', '#/host']);
    root.querySelector('.choice-btn-guest').click();
    eq([store.getState().mode, location.hash], ['guest', '#/map']);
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

test('головна: обидві кнопки вибору режиму однакового кольору (зелені, btn-primary)', () => {
  const root = document.createElement('div');
  const cleanup = render({}, root, createStore(memoryStorage()));
  try {
    eq([...root.querySelectorAll('.choice-btn')].map((b) => b.classList.contains('btn-primary')), [true, true]);
    eq(root.querySelectorAll('.choice-btn.btn-secondary').length, 0);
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
