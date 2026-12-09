// Вхід: людина обирає, з чим прийшла, — «Я роздаю енергію» чи «Я шукаю енергію».
// Від вибору залежить увесь інтерфейс (js/mode.js); вибір запам'ятовується.
import { h, revealOnScroll } from '../ui.js';
import { MODES, chooseMode } from '../mode.js';
import { icon, withIcon, logoW } from '../icons.js';
import { t } from '../i18n.js';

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

// Ілюстрація праворуч від заголовка: власна ізометрична SVG (будинок із СЕС, монтаж панелей, зарядна станція).
const HERO_ART = 'assets/hero-solar.svg';
// Та сама сцена з місяцем замість сонця — показується лише в темній темі (body.blackout).
const HERO_ART_NIGHT = 'assets/hero-solar-night.svg';

function choiceButton(mode, current, pick) {
  const c = CHOICES[mode];
  return h('button', { type: 'button', class: `btn btn-lg ${c.cls} choice-btn choice-btn-${mode}${current === mode ? ' current' : ''}`,
    title: t(MODES[mode].label), 'aria-describedby': `mode-${mode}-lead`, onclick: () => pick(mode) },
  icon(c.icon), h('span', { class: 'choice-btn-text' }, t(c.text)));
}

// Опис режиму для екранних читачів — поза кнопкою, щоб не подовжувати її назву.
const choiceLead = (mode) => h('span', { class: 'sr-only', id: `mode-${mode}-lead` }, `${t(MODES[mode].label)}. ${t(MODES[mode].lead)}`);

export function render(_params, root, store, session) { // session — для chooseMode
  const current = store?.getState().mode ?? null;
  const pick = (mode) => {
    location.hash = store ? chooseMode(mode, { store, session }) : MODES[mode].home;
  };
  root.append(
    h('section', { class: 'hero hero-landing' },
      h('div', { class: 'container hero-inner' },
        h('div', { class: 'hero-text' },
          h('h1', {}, t('Енергетичний Airbnb для України')),
          h('p', { class: 'lead' }, t('Знайдіть розетку чи зарядну станцію поруч — або заробляйте на надлишку своєї сонячної станції. Оберіть, з чим прийшли: змінити режим можна будь-коли у шапці сайту.')),
          h('div', { class: 'hero-cta' }, choiceButton('guest', current, pick), choiceButton('host', current, pick),
            choiceLead('guest'), choiceLead('host')),
          h('ul', { class: 'hero-chips', 'aria-label': t('Переваги WattWay') }, PERKS.map((p) => h('li', {}, t(p))))),
        h('div', { class: 'hero-art' },
          h('img', { class: 'hero-art-day', src: HERO_ART, width: 603, height: 596, fetchpriority: 'high', alt: t('Монтажники встановлюють сонячні панелі на даху будинку із зарядною станцією') }),
          h('img', { class: 'hero-art-night', src: HERO_ART_NIGHT, width: 603, height: 596, loading: 'lazy', alt: t('Монтажники встановлюють сонячні панелі на даху будинку із зарядною станцією') })))),

    // «Як це працює?» за фреймом Figma «How it work»: дві картки з вкладкою режиму, нумеровані кроки
    // й блідий знак «W» у кутку.
    h('section', { class: 'section section-alt how-section' },
      h('div', { class: 'container' },
        h('h2', { class: 'section-title' }, t('Як це працює?')),
        h('div', { class: 'how-grid' }, ['host', 'guest'].map((mode, col) =>
          h('article', { class: 'how-card', style: `--i: ${col}` },
            h('h3', { class: 'how-tab' }, withIcon(MODES[mode].icon, t(MODES[mode].label), { size: 20 })),
            h('div', { class: 'how-body' },
              logoW('how-mark'),
              h('ol', { class: 'how-steps' }, STEPS[mode].map((s, i) =>
                h('li', { class: 'how-step' },
                  h('span', { class: 'how-step-num', 'aria-hidden': 'true' }, String(i + 1)),
                  h('div', {},
                    h('b', { class: 'how-step-title' }, t(s.title)),
                    h('p', {}, t(s.text)))))))))))),
  );
  const stopReveal = revealOnScroll(root.querySelectorAll('.section'));
  return () => { stopReveal(); };
}
