// Режим роботи: «Я шукаю енергію» (гість) або «Я роздаю енергію» (господар).
// Від режиму залежать головна сторінка, пункти шапки й нижні вкладки. Чисті функції без DOM.

export const MODES = {
  guest: {
    icon: 'plug', label: 'Я шукаю енергію', short: 'Шукаю енергію', tiny: 'Шукаю', home: '#/map',
    lead: 'Потрібно зарядити електромобіль, EcoFlow чи телефон — знайдіть точку поруч і забронюйте час.',
    perks: ['Карта точок і публічних станцій поруч', 'Бронювання часу й підтвердження від господаря', 'Чат із господарем і відгуки'],
    cta: 'Знайти енергію',
  },
  host: {
    icon: 'sun', label: 'Я роздаю енергію', short: 'Роздаю енергію', tiny: 'Роздаю', home: '#/host',
    lead: 'Маєте сонячну станцію чи акумулятор — додайте свою точку й заробляйте на надлишку енергії.',
    perks: ['Карта й список ваших точок', 'Запити на бронювання в одному місці', 'Графік, фото й умови зарядки'],
    cta: 'Роздавати енергію',
  },
};

const isMode = (m) => m === 'guest' || m === 'host';

// Пункти навігації режиму: [href, іконка lucide, підпис, чи активний для шляху].
const NAV = {
  guest: [
    ['#/map', 'map', 'Карта', (p) => p.startsWith('/map') || p.startsWith('/spot')],
    ['#/bookings', 'calendar', 'Мої бронювання', (p) => p.startsWith('/bookings')],
    ['#/chats', 'message-circle', 'Чати', (p) => p.startsWith('/chats')],
    ['#/profile', 'user', 'Профіль', (p) => p.startsWith('/profile')],
  ],
  host: [
    ['#/host', 'map-pin', 'Мої точки', (p) => p === '/host' || p.startsWith('/spot')],
    ['#/host/bookings', 'calendar', 'Бронювання', (p) => p.startsWith('/host/bookings')],
    ['#/chats', 'message-circle', 'Чати', (p) => p.startsWith('/chats')],
    ['#/profile', 'user', 'Профіль', (p) => p.startsWith('/profile')],
  ],
};

export function navFor(mode) {
  return NAV[isMode(mode) ? mode : 'guest'];
}

// Пункти шапки (комп'ютер): «Мої точки», бронювання й профіль живуть у меню профілю, тож тут лише
// «Карта» гостя й «Чати» (після входу). Нижня панель на телефоні й далі показує весь navFor(mode).
const NOT_IN_HEADER = new Set(['#/profile', '#/host', '#/bookings', '#/host/bookings']);
export function headerLinks(mode, signedIn) {
  if (!isMode(mode)) return [];
  return navFor(mode).filter(([href]) => !NOT_IN_HEADER.has(href) && (signedIn || href === '#/map'));
}

export function homeFor(mode) {
  return isMode(mode) ? MODES[mode].home : '#/';
}

// Відкриття сайту на головній (#/): гість (не ввійшов в акаунт) щоразу бачить головну з вибором режиму,
// а хто ввійшов — одразу потрапляє на головну свого режиму. Повертає адресу переходу або null.
export function startRedirect({ path, mode, status }) {
  const signedIn = status === 'signedIn' || status === 'demo';
  return path === '/' && signedIn && isMode(mode) ? homeFor(mode) : null;
}

// Сторінки, що однозначно належать режиму, перемикають на нього (напр., посилання на кабінет господаря).
// Картка точки й чати спільні: господар дивиться свою точку, не стаючи гостем.
export function modeForPath(path) {
  if (path === '/host' || path.startsWith('/host/')) return 'host';
  if (path.startsWith('/map') || path.startsWith('/bookings')) return 'guest';
  return null;
}

// Обрати режим: зберегти його, мовчки оновити роль у профілі (якщо увійшли) і повернути адресу головної.
export function chooseMode(mode, { store, session }) {
  store.setMode(mode);
  const { status, profile } = session?.getState() ?? {};
  if (status === 'signedIn' && profile?.name && profile.role !== mode) {
    session.saveProfile({ name: profile.name, role: mode }).catch(() => {});
  }
  return homeFor(mode);
}
