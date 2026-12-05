// Збереження контактів господаря (форма точки): що саме надсилати і яке повідомлення показати при збої.
import { t } from './i18n.js';
import { normalizePersonName } from './credentials.js';
import { validatePhone } from './validate.js';

// Нормалізовані ім'я, прізвище, телефон і чи є що зберігати. Ім'я, що відрізняється лише написанням
// (наголос, апостроф ‘ замість ', зайвий пробіл), — не зміна: зайвого запиту не робимо.
export function contactUpdate(initial = {}, contact = {}, avatarBlob = null) {
  const firstName = normalizePersonName(contact.firstName);
  const lastName = normalizePersonName(contact.lastName);
  const phone = validatePhone(contact.phone).phone;
  const changed = Boolean(avatarBlob) || firstName !== normalizePersonName(initial.firstName)
    || lastName !== normalizePersonName(initial.lastName) || phone !== validatePhone(initial.phone).phone;
  return { changed, firstName, lastName, phone };
}

// Помилка saveHostContact → текст під кнопкою. 'Invalid name' — відмова set_my_host_contact (22023).
export function contactSaveError(e) {
  if (e?.message === 'Invalid name') return t("Сервер не прийняв ім'я чи прізвище: лише літери, пробіл, апостроф і дефіс.");
  if (e?.code === 'auth/network-request-failed') return t("Немає з'єднання з інтернетом");
  return t('Не вдалося зберегти ваші контакти й фото. Спробуйте ще раз.');
}
