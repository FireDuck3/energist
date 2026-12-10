// Вхід: що таке WattWay і як це працює в обох режимах. Сам режим («Я роздаю енергію» чи «Я шукаю енергію»)
// обирають перемикачем у шапці (js/app.js renderHeader, js/mode.js); вибір запам'ятовується.
import { h, revealOnScroll } from '../ui.js';
import { MODES, chooseMode } from '../mode.js';
import { withIcon, logoW } from '../icons.js';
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

// Чіпи «Перевага» з макета — те, що дає WattWay. Кожен — кнопка: вмикає режим гостя
// й відкриває те, про що говорить (карту з потрібним фільтром або чати).
export const PERKS = [
  { text: 'Точки й публічні станції на карті', to: '#/map' },
  { text: 'Бронювання часу за хвилину', to: '#/map', filters: { availableNow: true } },
  { text: 'Чат із господарем', to: '#/chats' },
  { text: 'Відгуки й перевірені точки', to: '#/map', filters: { minRating: 4.5 } },
  { text: 'Точки, що працюють у блекаут', to: '#/map', filters: { blackoutReady: true } },
];

// Ілюстрація праворуч від заголовка: власна ізометрична SVG (будинок із СЕС, монтаж панелей, зарядна станція).
const HERO_ART = 'assets/hero-solar.svg';
// Та сама сцена з місяцем замість сонця — показується лише в темній темі (body.blackout).
const HERO_ART_NIGHT = 'assets/hero-solar-night.svg';

export function render(_params, root, store, session) {
  const openPerk = (perk) => {
    if (store) {
      chooseMode('guest', { store, session });
      if (perk.to === '#/map') { store.resetFilters(); if (perk.filters) store.setFilters(perk.filters); }
    }
    location.hash = perk.to;
  };
  root.append(
    h('section', { class: 'hero hero-landing' },
      h('div', { class: 'container hero-inner' },
        h('div', { class: 'hero-text' },
          h('h1', {}, t('Енергетичний Airbnb для України')),
          h('p', { class: 'lead' }, t('Знайдіть розетку чи зарядну станцію поруч — або заробляйте на надлишку своєї сонячної станції. Оберіть, з чим прийшли, перемикачем у шапці сайту — змінити режим можна будь-коли.')),
          h('ul', { class: 'hero-chips', 'aria-label': t('Переваги WattWay') }, PERKS.map((p) =>
            h('li', {}, h('button', { type: 'button', class: 'hero-chip', onclick: () => openPerk(p) }, t(p.text)))))),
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
