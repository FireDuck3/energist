import { test, eq } from './runner.js';
import { signupPage, loginPage } from '../js/views/auth-page.js';
import { authErrorMessage } from '../js/auth.js';
import { setLang } from '../js/i18n.js';

const signedOut = () => ({
  getState: () => ({ status: 'signedOut', user: null, profile: null }),
  subscribe: () => () => {}, requireAuth() {}, service: { signInWithGoogle() {} },
});

// Фрейми Figma «reg-light-pc» / «log-light-mob»: замість заголовка — перемикач «Вхід | Реєстрація».
for (const [name, page, active, submit] of [['реєстрація', signupPage, 'Реєстрація', 'Зареєструватись'], ['вхід', loginPage, 'Вхід', 'Увійти']]) {
  test(`сторінка «${name}»: перемикач «Вхід | Реєстрація», кнопка «${submit}», Google — «Увійти через Google»`, () => {
    const root = document.createElement('div');
    const cleanup = page({}, root, null, signedOut());
    try {
      const tabs = [...root.querySelectorAll('.auth-tabs a')];
      eq(tabs.map((a) => [a.textContent, a.getAttribute('href')]), [['Вхід', '#/login'], ['Реєстрація', '#/signup']]);
      eq(tabs.filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.textContent), [active]);
      eq(root.querySelector('form [type="submit"]').textContent, submit);
      eq(root.querySelector('.auth-google').textContent, 'Увійти через Google');
      eq(root.querySelector('.auth-switch'), null); // «Вже є акаунт? / Ще немає акаунта?» замінив перемикач
      eq(root.querySelector('h1').className, 'sr-only'); // назва сторінки лишається для екранних читачів
    } finally { cleanup?.(); }
  });
}

test('вхід і реєстрація англійською: жодного українського слова; помилки — англійською', () => {
  setLang('en');
  try {
    for (const page of [loginPage, signupPage]) {
      const root = document.createElement('div');
      const cleanup = page({}, root, null, signedOut());
      const text = [root.textContent, ...[...root.querySelectorAll('[placeholder], [aria-label], [title], [alt]')]
        .flatMap((el) => [el.placeholder, el.getAttribute('aria-label'), el.title, el.alt])].join(' ');
      cleanup?.();
      eq(text.match(/[а-яіїєґ]+/gi), null);
    }
    eq(/[а-яіїєґ]/i.test(authErrorMessage('auth/email-rate-limit')), false);
  } finally { setLang('uk'); }
});
