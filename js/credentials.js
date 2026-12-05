// Shared validation before calling Supabase Auth. Server constraints remain authoritative.
import { t } from './i18n.js';

// Ім'я й прізвище: латиниця й кирилиця, між словами — пробіл, апостроф, дефіс або крапка; починається з літери.
// Те саме правило — у базі (public.is_person_name, міграція 202612050001_person_names.sql).
const LETTER = "A-Za-zÀ-ÖØ-öø-ɏḀ-ỿЀ-ԯ";
const PERSON_NAME = new RegExp(`^[${LETTER}][${LETTER} '’ʼ.-]*$`);
export const NAME_CHARS_ERROR = 'Лише літери, пробіл, апостроф і дефіс';
export const isPersonName = (s) => typeof s === 'string' && PERSON_NAME.test(s.trim());
// Перша літера для кружечка-аватарки: «⁸Марат» → «М».
export const nameInitial = (name) => String(name ?? '').match(new RegExp(`[${LETTER}]`))?.[0].toUpperCase() ?? '?';

export function validateCredentials({ email, password, firstName, lastName } = {}, { signup = false } = {}) {
  const value = { email: String(email ?? '').trim().toLowerCase(), password: String(password ?? '') };
  const errors = {};
  if (value.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)) errors.email = t('Невірний формат email');
  if (!value.password) errors.password = t('Введіть пароль');
  else if (signup && (value.password.length < 8 || value.password.length > 128)) errors.password = t('Пароль має містити від 8 до 128 символів');
  if (signup) {
    for (const [key, raw] of Object.entries({ firstName, lastName })) {
      value[key] = String(raw ?? '').trim();
      if (!value[key] || value[key].length > 60 || /[\u0000-\u001f\u007f]/.test(value[key])) errors[key] = t('Вкажіть від 1 до 60 символів');
      else if (!isPersonName(value[key])) errors[key] = t(NAME_CHARS_ERROR);
    }
  }
  return { ok: !Object.keys(errors).length, errors, value };
}
export function checkedCredentials(input, options) {
  const result = validateCredentials(input, options);
  if (!result.ok) throw Object.assign(new Error(Object.values(result.errors)[0]), { code: 'auth/invalid-input', local: Object.values(result.errors)[0], errors: result.errors });
  return result.value;
}
