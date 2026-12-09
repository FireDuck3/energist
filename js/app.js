import { nameInitial } from './credentials.js';
import { initAnalytics, analyticsEnabled, resetAnalyticsConsent } from './analytics.js';
import { createPilot } from './pilot.js';
import * as chats from './views/chats.js';
import { unreadLabel } from './chats.js';
// Точка входу: store, сесія, шапка, маршрути.
import { createStore, safeLocalStorage, memoryStorage } from './store.js';
import { createSession } from './auth.js';
import { loadSupabase } from './supabase.js';
import { createUserHistory } from './user-history.js';
import { startRouter, currentPath } from './router.js';
import { h, installRipple, closeAllModals, replaceKeepingFocus, installMenuDismiss } from './ui.js';
import { t, getLang, setLang, onLangChange } from './i18n.js';
import { logoMark, icon, withIcon } from './icons.js';
import { notifications, notify } from './notifications.js';
import * as landing from './views/landing.js';
import * as map from './views/map.js';
import * as spot from './views/spot.js';
import * as host from './views/host.js';
import * as profile from './views/profile.js';
import * as bookings from './views/bookings.js';
import * as admin from './views/admin.js';
import * as privacy from './views/privacy.js';
import { MODES, navFor, modeForPath, chooseMode, startRedirect, headerLinks } from './mode.js';
import { openAuthModal } from './views/auth-modal.js';
import { loginPage, signupPage, logOut } from './views/auth-page.js';
import { createBell } from './views/bell.js';
import { burgerMenu } from './burger-menu.js';

export const store = createStore(safeLocalStorage() ?? memoryStorage());
export const session = createSession(loadSupabase);
// Вийшли з акаунта (напр., на спільному ноутбуці пітчу) — прибираємо і запит у полі пошуку.
export const userHistory = createUserHistory(session, { onReset: () => store.setFilters({ query: '' }) });

const pilot = createPilot(session, store);
// Бейджі непрочитаних у шапці й нижніх вкладках оновлюються разом із чатами.
pilot.subscribe(() => { renderHeader(); renderTabbar(); });
const view = (mod) => (params, root) => mod.render(params, root, store, session, userHistory, pilot);

const signIn = () => session.requireAuth(() => {}, '');
// Один дзвіночок на весь сайт: шапка перемальовується, а він лише переставляється, тож список не закривається.
const bell = createBell(notifications);

function accountArea() {
  const { status, user } = session.getState();
  if (status === 'loading') return h('span', { class: 'account-placeholder', 'aria-hidden': 'true' });
  if (status === 'signedOut' || status === 'unavailable') {
    return h('span', { class: 'auth-buttons' },
      h('a', { class: 'btn btn-secondary btn-sm', href: '#/login' }, t('Увійти')),
      h('a', { class: 'btn btn-primary btn-sm', href: '#/signup' }, t('Реєстрація')));
  }
  if (status === 'needsProfile') {
    return h('button', { type: 'button', class: 'btn btn-secondary btn-sm', onclick: signIn },
      h('span', { class: 'label-long' }, t('Завершити профіль')), h('span', { class: 'label-short' }, t('Профіль')));
  }
  const demo = status === 'demo';
  const name = session.currentName();
  return h('details', { class: 'account' },
    h('summary', { class: 'account-button', 'aria-label': t('Меню акаунта') },
      h('span', { class: 'avatar avatar-sm' }, nameInitial(name)),
      h('span', { class: 'account-name' }, demo ? t('{name} (демо)', { name }) : name)),
    h('div', { class: 'account-menu card' },
      !demo && h('span', { class: 'account-email muted' }, user.email),
      h('a', { href: '#/profile', onclick: (e) => e.target.closest('details').open = false }, demo ? t('Профіль') : t('Профіль і зарядки')),
      // Лише посилання: доступ до даних адмінки перевіряє сервер.
      !demo && user?.isAdmin && h('a', { href: '#/admin', onclick: (e) => e.target.closest('details').open = false }, withIcon('shield', t('Адмінпанель'))),
      h('button', { type: 'button', onclick: () => (demo ? location.reload() : logOut(session)) },
        demo ? t('Вийти з демо-режиму') : t('Вийти'))));
}

// Перемикач мови UA | EN: вибір запам'ятовує js/i18n.js, перемальовування — у onLangChange нижче.
function langSwitch() {
  const lang = getLang();
  return h('div', { class: 'lang-switch', role: 'group', 'aria-label': t('Мова') },
    [['uk', 'UA', 'Українська'], ['en', 'EN', 'English']].map(([code, short, name]) =>
      h('button', { type: 'button', class: `lang-option${lang === code ? ' active' : ''}`, lang: code,
        'aria-pressed': String(lang === code), 'aria-label': name, title: name, onclick: () => setLang(code) }, short)));
}

const SEO_PAGES = [['/charging-stations/', 'Зарядні станції'], ['/how-it-works/', 'Як це працює'], ['/for-hosts/', 'Власникам станцій'],
  ['/faq/', 'Питання'], ['/blog/', 'Блог'], ['/about/', 'Про нас'], ['/contacts/', 'Контакти']];

// Футер малюється тут, а не в index.html, щоб перекладатися разом з рештою.
function renderFooter() {
  document.getElementById('site-footer').replaceChildren(
    h('div', { class: 'container footer-inner' },
      h('span', {}, t('WattWay · Вінниця, 2026')),
      h('a', { class: 'footer-link', href: '#/privacy' }, t('Політика конфіденційності')),
      // Згоду на аналітику можна відкликати так само легко, як і дати.
      analyticsEnabled && h('button', { type: 'button', class: 'footer-link link-button', onclick: resetAnalyticsConsent }, t('Налаштування cookies')),
      // Статичні сторінки для пошуковиків (scripts/seo/build.mjs) — звичайні посилання, їх бачить Google.
      h('nav', { class: 'footer-pages', 'aria-label': t('Розділи сайту') }, SEO_PAGES.map(([href, label]) =>
        h('a', { class: 'footer-link', href }, t(label)))),
      h('section', { class: 'footer-support', 'aria-labelledby': 'footer-support-title' },
        h('h2', { id: 'footer-support-title' }, t('Підтримка')),
        h('a', { class: 'footer-link', href: 'mailto:wattway.support@gmail.com' }, 'wattway.support@gmail.com'),
        h('a', { class: 'footer-link', href: 'https://t.me/Artem_0_UA' }, 'Telegram @Artem_0_UA'))));
}

// Мова документа й заголовок вкладки — для читачів екрана, перекладача браузера й пошуку.
// Український заголовок — той, що згенерував scripts/seo/build.mjs (його бачить Google): не перетираємо.
const SEO_TITLE = document.title;
function applyLang() {
  document.documentElement.lang = getLang() === 'en' ? 'en' : 'uk';
  document.title = getLang() === 'en' ? t('WattWay — енергетичний Airbnb') : SEO_TITLE;
}

// Перемикання режиму: інший набір розділів і своя головна.
function switchMode(mode) {
  location.hash = chooseMode(mode, { store, session });
}

function renderHeader() {
  const { blackout, mode } = store.getState();
  const path = currentPath();
  const signedIn = session.getState().status === 'signedIn';
  const unread = pilot.totalUnread();
  // «Мої точки», бронювання й профіль — у меню профілю; у шапці лише «Карта» й «Чати» (див. headerLinks).
  const links = headerLinks(mode, signedIn);

  replaceKeepingFocus(document.getElementById('site-header'),
    h('div', { class: 'container header-inner' },
      h('a', { class: 'logo', href: '#/', 'aria-label': t('Wattway — на головну') }, logoMark()), // завжди головна, навіть коли режим обрано
      // Перемикач режиму видно завжди: на головній ним і обирають режим уперше (поки не обрано — жоден не активний).
      h('nav', { class: 'segmented mode-switch', 'aria-label': t('Режим') },
        ['guest', 'host'].map((m) => h('button', { type: 'button', class: `segment${mode === m ? ' active' : ''}`,
          'aria-pressed': String(mode === m), 'aria-label': t(MODES[m].label), title: t(MODES[m].label), onclick: () => switchMode(m) },
        icon(MODES[m].icon, { size: 18 }), h('span', { class: 'mode-label' }, t(MODES[m].short)),
        // Телефон: коротко «Шукаю» / «Роздаю» — повний підпис не влазить поруч із бургером.
        h('span', { class: 'mode-label-short', 'aria-hidden': 'true' }, t(MODES[m].tiny))))),
      h('div', { class: 'header-right' },
        h('nav', { class: 'header-nav', 'aria-label': t('Розділи') }, links.map(([href, , label, isActive]) =>
          h('a', { class: `nav-link${isActive(path) ? ' active' : ''}`, href, 'aria-current': isActive(path) ? 'page' : null },
            t(label), href === '#/chats' && unread > 0 && h('span', { class: 'unread-badge' }, unreadLabel(unread))))),
        langSwitch(),
        h('label', { class: 'switch', title: t('Режим блекауту') },
          h('input', { type: 'checkbox', checked: blackout, 'aria-label': t('Режим блекауту'), onchange: (e) => store.setBlackout(e.target.checked) }),
          // На телефоні окрема іконка поруч схована — тоді сонце / місяць видно прямо на повзунку.
          h('span', { class: 'switch-track' }, h('span', { class: 'switch-thumb' }, icon(blackout ? 'moon' : 'sun', { size: 14 }))),
          // Як у макеті: сонце — світла тема, місяць — темна (режим блекауту).
          h('span', { class: 'switch-icon', 'aria-hidden': 'true' }, icon(blackout ? 'moon' : 'sun', { size: 22 })),
          h('span', { class: 'switch-label' }, t('Блекаут'))),
        bell.el,
        accountArea(),
        // Телефон: мова, тема й вхід переїжджають сюди (css ховає їх у самій шапці).
        burgerMenu({ blackout, signedOut: ['signedOut', 'unavailable'].includes(session.getState().status),
          setBlackout: (v) => store.setBlackout(v), langSwitch: langSwitch() }))));
}

function applyTheme() {
  document.body.classList.toggle('blackout', store.getState().blackout);
}

store.subscribe(() => {
  applyTheme();
  renderHeader();
  renderTabbar();
});
session.subscribe(() => {
  // Режим ще не обрано, а в профілі є роль із реєстрації — беремо її.
  const { status, profile: saved } = session.getState();
  if (status === 'signedIn' && !store.getState().mode && (saved?.role === 'host' || saved?.role === 'guest')) store.setMode(saved.role);
  renderHeader();
  renderTabbar();
});
session.onNeedAuth((reason) => openAuthModal(session, { reason }));

// Нижня панель вкладок — лише на телефоні (CSS ховає її на ширших екранах). Набір залежить від режиму;
// на екрані вибору режиму панелі немає.
const tabbar = h('nav', { class: 'tabbar' });
document.body.append(tabbar);
function renderTabbar() {
  const path = currentPath();
  const { mode } = store.getState();
  tabbar.hidden = !mode || path === '/';
  document.body.classList.toggle('no-tabbar', tabbar.hidden);
  tabbar.setAttribute('aria-label', t('Розділи'));
  tabbar.replaceChildren(...navFor(mode).map(([href, iconName, label, isActive]) =>
    h('a', { class: `tab${isActive(path) ? ' active' : ''}`, href, 'aria-current': isActive(path) ? 'page' : null },
      h('span', { class: 'tab-icon', 'aria-hidden': 'true' }, icon(iconName, { size: 22 }),
        href === '#/chats' && pilot.totalUnread() > 0 && h('span', { class: 'tab-badge' }, unreadLabel(pilot.totalUnread()))),
      h('span', { class: 'tab-label' }, t(label)))));
}

applyTheme();
applyLang();
renderFooter();
initAnalytics(); // лише з GA4_MEASUREMENT_ID і згодою людини
installRipple();
installMenuDismiss('details.account');
installMenuDismiss('details.burger');
// Відкриття сайту на головній: хто ввійшов в акаунт — одразу на головну свого режиму, гість лишається
// на головній. Чекаємо, поки сесія дізнається, чи людина ввійшла (до того статус — 'loading').
// location.replace шле hashchange, тож роутер сам відкриє потрібну сторінку, а «Назад» не поверне на головну.
if (currentPath() === '/') {
  session.ready.then(() => {
    const to = startRedirect({ path: currentPath(), mode: store.getState().mode, status: session.getState().status });
    if (to) location.replace(to);
  });
}
const appRoot = document.getElementById('app');
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const router = startRouter({
  '/': view(landing),
  '/map': view(map),
  '/spot/:id': view(spot),
  '/host': view(host),
  '/host/bookings': view({ render: bookings.renderHost }),
  '/bookings': view(bookings),
  '/profile': view(profile),
  '/chats': view(chats),
  '/chats/:id': view(chats),
  '/admin': view(admin),
  '/admin/:tab': view(admin),
  '/login': view({ render: loginPage }),
  '/signup': view({ render: signupPage }),
  '/privacy': view(privacy), // відкрита без входу
}, appRoot, {
  onChange(path) {
    // Нова сторінка плавно проявляється. Лише прозорість: transform зсунув би fixed-панелі всередині.
    if (!calm.matches) appRoot.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: 'ease-out' });
    const mode = modeForPath(path);
    if (mode && mode !== store.getState().mode) store.setMode(mode); // перемалює шапку й вкладки
    else { renderHeader(); renderTabbar(); }
  },
});

// Зміна мови: усе, що вже намальовано, малюємо заново. Відкриті вікна належали старій сторінці — закриваємо.
onLangChange(() => {
  applyLang();
  closeAllModals();
  renderHeader();
  renderTabbar();
  renderFooter();
  bell.redraw();
  router.refresh();
});

// OAuth reloads the document, so resume at the saved route and finish a new profile.
session.ready.then(() => {
  const result = session.service?.oauthResult;
  if (!result?.returned) return;
  const state = session.getState();
  if (result.error || state.error) openAuthModal(session, { error: result.error ?? state.error });
  else if (state.status === 'needsProfile') openAuthModal(session, { mode: 'profile' });
});
