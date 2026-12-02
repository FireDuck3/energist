// Вхід: людина обирає, з чим прийшла, — «Я роздаю енергію» чи «Я шукаю енергію».
// Від вибору залежить увесь інтерфейс (js/mode.js); вибір запам'ятовується.
import { h, revealOnScroll } from '../ui.js';
import { MODES, chooseMode } from '../mode.js';
import { icon, withIcon, logoW } from '../icons.js';

const STEPS = {
  guest: [
    { title: 'Пошук', text: 'Знаходиш точку на карті поруч — з ціною, графіком і типом конектора' },
    { title: 'Запит', text: 'Обираєш час і чекаєш підтвердження господаря' },
    { title: 'Домовленість', text: 'У чаті уточнюєш адресу, паркування й оплату' },
    { title: 'Відгук', text: 'Після зарядки завершуєш бронювання й оцінюєш господаря' },
  ],
  host: [
    { title: 'Точка', text: 'Додаєш СЕС: потужність, акумулятор, конектор, графік і ціну' },
    { title: 'Запити', text: 'Отримуєш запити на бронювання й підтверджуєш зручні' },
    { title: 'Зустріч', text: 'Домовляєшся з гостем у чаті про час і місце' },
    { title: 'Заробіток', text: 'Надлишок енергії не пропадає, а репутація росте з відгуками' },
  ],
};

// Дві кнопки вибору режиму: «Знайти розетку» (гість) і «Здати свою енергію» (господар) — обидві зелені.
const CHOICES = {
  guest: { icon: 'plug', text: 'Знайти розетку', cls: 'btn-primary' },
  host: { icon: 'sun', text: 'Здати свою енергію', cls: 'btn-primary' },
};

// Чіпи «Перевага» з макета — те, що дає WattWay.
export const PERKS = [
  'Точки й публічні станції на карті',
  'Бронювання часу за хвилину',
  'Чат із господарем',
  'Відгуки й перевірені точки',
  'Точки, що працюють у блекаут',
];

// Ілюстрація праворуч від заголовка (у макеті — «pic», 521×647).
const HERO_ART = 'assets/house-ses.jpg';

function choiceButton(mode, current, pick) {
  const c = CHOICES[mode];
  return h('button', { type: 'button', class: `btn btn-lg ${c.cls} choice-btn choice-btn-${mode}${current === mode ? ' current' : ''}`,
    title: MODES[mode].label, 'aria-describedby': `mode-${mode}-lead`, onclick: () => pick(mode) },
  icon(c.icon), h('span', { class: 'choice-btn-text' }, c.text));
}

// Опис режиму для екранних читачів — поза кнопкою, щоб не подовжувати її назву.
const choiceLead = (mode) => h('span', { class: 'sr-only', id: `mode-${mode}-lead` }, `${MODES[mode].label}. ${MODES[mode].lead}`);

export function render(_params, root, store, session) { // session — для chooseMode
  const current = store?.getState().mode ?? null;
  const pick = (mode) => {
    location.hash = store ? chooseMode(mode, { store, session }) : MODES[mode].home;
  };
  root.append(
    h('section', { class: 'hero hero-landing' },
      h('div', { class: 'container hero-inner' },
        h('div', { class: 'hero-text' },
          h('h1', {}, 'Енергетичний Airbnb для України'),
          h('p', { class: 'lead' }, 'Знайдіть розетку чи зарядну станцію поруч — або заробляйте на надлишку своєї сонячної станції. Оберіть, з чим прийшли: змінити режим можна будь-коли у шапці сайту.'),
          h('div', { class: 'hero-cta' }, choiceButton('guest', current, pick), choiceButton('host', current, pick),
            choiceLead('guest'), choiceLead('host')),
          h('ul', { class: 'hero-chips', 'aria-label': 'Переваги WattWay' }, PERKS.map((p) => h('li', {}, p)))),
        h('div', { class: 'hero-art' }, h('img', { src: HERO_ART, alt: 'Будинок із сонячною станцією, що ділиться енергією' })))),

    // «Як це працює?» за фреймом Figma «How it work»: дві картки з вкладкою режиму, нумеровані кроки
    // й блідий знак «W» у кутку.
    h('section', { class: 'section section-alt how-section' },
      h('div', { class: 'container' },
        h('h2', { class: 'section-title' }, 'Як це працює?'),
        h('div', { class: 'how-grid' }, ['host', 'guest'].map((mode, col) =>
          h('article', { class: 'how-card', style: `--i: ${col}` },
            h('h3', { class: 'how-tab' }, withIcon(MODES[mode].icon, MODES[mode].label, { size: 20 })),
            h('div', { class: 'how-body' },
              logoW('how-mark'),
              h('ol', { class: 'how-steps' }, STEPS[mode].map((s, i) =>
                h('li', { class: 'how-step' },
                  h('span', { class: 'how-step-num', 'aria-hidden': 'true' }, String(i + 1)),
                  h('div', {},
                    h('b', { class: 'how-step-title' }, s.title),
                    h('p', {}, s.text))))))))))),
  );
  const stopReveal = revealOnScroll(root.querySelectorAll('.section'));
  return () => { stopReveal(); };
}
