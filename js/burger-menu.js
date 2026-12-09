// Бургер-меню шапки на телефоні: мова, тема й вхід, щоб у самій шапці лишились логотип, режим, дзвіночок
// і кнопка меню. На ширших екранах його сховано (css: .burger) — там усе це стоїть у шапці як раніше.
// Це <details>, як і меню акаунта: закриття по Esc, кліку поза меню й після дії — installMenuDismiss('details.burger').
import { h } from './ui.js';
import { icon } from './icons.js';
import { t } from './i18n.js';

export function burgerMenu({ blackout, signedOut, setBlackout, langSwitch }) {
  return h('details', { class: 'burger' },
    h('summary', { class: 'burger-button', 'aria-label': t('Меню'), title: t('Меню') },
      h('span', { class: 'burger-lines', 'aria-hidden': 'true' }, h('span'), h('span'), h('span'))),
    h('div', { class: 'burger-panel card' },
      h('div', { class: 'burger-row' }, h('span', { class: 'burger-label' }, t('Мова')), langSwitch),
      h('label', { class: 'burger-row' },
        h('span', { class: 'burger-label' }, withThemeIcon(blackout), t('Темна тема')),
        h('span', { class: 'switch' },
          h('input', { type: 'checkbox', checked: blackout, onchange: (e) => setBlackout(e.target.checked) }),
          h('span', { class: 'switch-track' }, h('span', { class: 'switch-thumb' }, icon(blackout ? 'moon' : 'sun', { size: 14 }))))),
      signedOut && h('div', { class: 'burger-auth' },
        h('a', { class: 'btn btn-secondary', href: '#/login' }, t('Увійти')),
        h('a', { class: 'btn btn-primary', href: '#/signup' }, t('Реєстрація')))));
}

const withThemeIcon = (blackout) => h('span', { class: 'burger-icon', 'aria-hidden': 'true' }, icon(blackout ? 'moon' : 'sun', { size: 18 }));
