import { test, eq } from './runner.js';
import { burgerMenu } from '../js/burger-menu.js';
import { h } from '../js/ui.js';

const lang = () => h('div', { class: 'lang-switch' }, h('button', { class: 'lang-option' }, 'UA'), h('button', { class: 'lang-option' }, 'EN'));

test('бургер: кнопка з підписом для читачів екрана, меню закрите', () => {
  const menu = burgerMenu({ blackout: false, signedOut: true, setBlackout() {}, langSwitch: lang() });
  eq(menu.tagName, 'DETAILS');
  eq(menu.open, false);
  eq(menu.querySelector('summary').getAttribute('aria-label'), 'Меню');
});

test('бургер: мова, тема й вхід для гостя без акаунта', () => {
  const menu = burgerMenu({ blackout: false, signedOut: true, setBlackout() {}, langSwitch: lang() });
  eq(menu.querySelectorAll('.burger-panel .lang-option').length, 2);
  eq(menu.querySelector('.burger-panel input[type=checkbox]').checked, false);
  eq([...menu.querySelectorAll('.burger-auth a')].map((a) => [a.getAttribute('href'), a.textContent]),
    [['#/login', 'Увійти'], ['#/signup', 'Реєстрація']]);
});

test('бургер: увійшовши — без кнопок входу (акаунт лишається в шапці)', () => {
  const menu = burgerMenu({ blackout: true, signedOut: false, setBlackout() {}, langSwitch: lang() });
  eq(menu.querySelectorAll('.burger-auth').length, 0);
  eq(menu.querySelector('.burger-panel input[type=checkbox]').checked, true);
});

test('бургер: перемикач теми вмикає блекаут', () => {
  const calls = [];
  const menu = burgerMenu({ blackout: false, signedOut: true, setBlackout: (v) => calls.push(v), langSwitch: lang() });
  const box = menu.querySelector('.burger-panel input[type=checkbox]');
  box.checked = true;
  box.dispatchEvent(new Event('change'));
  eq(calls, [true]);
});
