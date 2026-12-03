// Перевірка форм входу й реєстрації на боці клієнта, без DOM. Сервер перевіряє все ще раз:
// ці повідомлення лише рятують від зайвого запиту. Правила email, пароля й імен — у credentials.js.
import { validateProfile } from './auth.js';
import { validateCredentials } from './credentials.js';
import { t } from './i18n.js';

// Новий акаунт створюється лише після згоди з Політикою конфіденційності (js/views/privacy.js, consentField).
export const CONSENT_ERROR = 'Щоб створити акаунт, погодьтеся з Політикою конфіденційності';

export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 128;

// Порядок ключів = порядок полів у формі.
const ORDER = ['firstName', 'lastName', 'email', 'password', 'role', 'consent'];
const inOrder = (errors) => Object.fromEntries(ORDER.filter((k) => errors[k]).map((k) => [k, errors[k]]));

// Пароль при вході не обмежуємо за довжиною: акаунт міг бути створений за старими правилами.
export function validateLogin({ email, password } = {}) {
  const errors = {};
  const value = { email: String(email ?? '').trim().toLowerCase(), password: String(password ?? '') };
  if (!value.email) errors.email = t('Вкажіть email');
  else if (validateCredentials({ email: value.email, password: 'x' }).errors.email) errors.email = t('Невірний формат email');
  if (!value.password) errors.password = t('Введіть пароль');
  return { ok: Object.keys(errors).length === 0, errors, value };
}

export function validateSignup({ firstName, lastName, email, password, role, consent } = {}) {
  const base = validateCredentials({ firstName, lastName, email, password }, { signup: true });
  const errors = { ...base.errors };
  if (!String(email ?? '').trim()) errors.email = t('Вкажіть email');
  const value = { ...base.value, role };
  const profile = validateProfile({ name: 'x', role });
  if (profile.errors.role) errors.role = profile.errors.role;
  if (consent !== true) errors.consent = t(CONSENT_ERROR);
  const ordered = inOrder(errors);
  return { ok: Object.keys(ordered).length === 0, errors: ordered, value };
}

// Ім'я в профілі (до 60 символів) складається з імені й прізвища.
export const displayName = ({ firstName, lastName }) => `${firstName} ${lastName}`.trim().slice(0, 60);

// Куди ведемо після успішного входу.
export const homePath = (role) => (role === 'host' ? '#/host' : '#/map');

// Що запропонувати користувачу після помилки сервера (альтернативні сценарії User Flow).
export function failureAdvice(code, mode) {
  if (code === 'auth/invalid-credential' && mode === 'signin') {
    return { link: { label: t('Немає акаунта? Зареєструватися'), to: '#/signup' } };
  }
  if (code === 'auth/email-already-in-use') {
    return { link: { label: t('Цей email уже є — увійти'), to: '#/login' } };
  }
  if (code === 'auth/network-request-failed') return { demo: true };
  return {};
}
