// Перевірка форми «Додати розетку». Повертає помилки по полях українською.
import { SOURCES, CONNECTORS, TERRITORIES, SES_TYPES, PARKING_TYPES, EVSE_CONNECTORS, SOCKET_CONNECTORS } from './data.js';
import { t } from './i18n.js';
import { isPersonName, normalizePersonName, NAME_CHARS_ERROR } from './credentials.js';
import { decimal } from './ui.js';

const inRange = (x, min, max) => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;

export function validateSpotInput(input) {
  const errors = {};

  if (!input.title || !input.title.trim()) errors.title = t('Вкажіть назву точки');
  if (input.lat == null || input.lng == null) {
    errors.location = t('Клікніть на карті, де знаходиться точка');
  } else if (!inRange(input.lat, -90, 90) || !inRange(input.lng, -180, 180)) {
    errors.location = t('Вкажіть коректні координати точки');
  }
  if (!inRange(input.pricePerKwh, 5, 25)) errors.pricePerKwh = t('Ціна від 5 до 25 грн за кВт·год');
  // Зарядна станція (EVSE) буває швидкою — до 150 кВт; розетка — до 22 кВт.
  const maxPower = EVSE_CONNECTORS.includes(input.connector) ? 150 : 22;
  if (!inRange(input.powerKw, 0.5, maxPower)) errors.powerKw = t('Потужність від {min} до {max} кВт', { min: decimal(0.5), max: decimal(maxPower) });
  if (!(input.source in SOURCES)) errors.source = t('Оберіть джерело енергії');
  if (!(input.connector in CONNECTORS)) errors.connector = t('Оберіть тип підключення');
  if (!input.devices || !input.devices.length) errors.devices = t('Оберіть хоча б один пристрій');
  const isTime = (t) => /^\d{2}:\d{2}$/.test(t ?? '');
  if (!input.schedule || !isTime(input.schedule.from) || !isTime(input.schedule.to) ||
      !(input.schedule.from < input.schedule.to)) {
    errors.schedule = t('Час відкриття має бути раніше за закриття');
  }

  return { ok: Object.keys(errors).length === 0, errors };
}

// Опис станції: усі поля необов'язкові (порожнє — null), але заповнені мають бути коректні.
// Межі ті самі, що в перевірках таблиці pilot_spots.
export function validateSpotDetails(d = {}, { year = new Date().getFullYear() } = {}) {
  const errors = {};
  const empty = (x) => x == null || (typeof x === 'number' && Number.isNaN(x));
  if (!empty(d.installYear) && !(Number.isInteger(d.installYear) && d.installYear >= 1990 && d.installYear <= year)) {
    errors.installYear = t('Рік від 1990 до {year}', { year });
  }
  if (!empty(d.voltageV) && !inRange(d.voltageV, 100, 1000)) errors.voltageV = t('Напруга від 100 до 1000 В');
  if ((d.inverter ?? '').trim().length > 100) errors.inverter = t('До 100 символів');
  if (!empty(d.storageKwh) && !inRange(d.storageKwh, 0, 500)) errors.storageKwh = t('Ємність від 0 до 500 кВт·год');
  if ((d.terms ?? '').trim().length > 500) errors.terms = t('До 500 символів');
  if (d.territory != null && !(d.territory in TERRITORIES)) errors.territory = t('Оберіть варіант зі списку');
  return { ok: Object.keys(errors).length === 0, errors };
}

// '+380 (67) 123-45-67' → '+380671234567'; порожнє — null. Формат як у перевірці profiles.phone.
export function normalizePhone(raw) {
  const s = String(raw ?? '').replace(/[\s()\-.]/g, '');
  return s === '' ? null : s;
}

export function validatePhone(raw) {
  const phone = normalizePhone(raw);
  if (phone !== null && !/^\+?[0-9]{7,15}$/.test(phone)) return { ok: false, phone, error: t('Номер з 7–15 цифр, напр. +380 67 123 45 67') };
  return { ok: true, phone, error: null };
}

const filledText = (x, max) => typeof x === 'string' && x.trim().length >= 1 && x.trim().length <= max;

// Анкета точки (15 полів, docs/host-data.md). input — як у validateSpotInput, плюс
// details (опис станції), hasBattery (true/false/null) і contact (господар; перевіряємо лише needContact).
export function validateSpotForm(input, { needContact = false, year } = {}) {
  const d = input.details ?? {};
  const base = validateSpotInput(input);
  const extra = validateSpotDetails(d, year ? { year } : undefined);
  const errors = { ...base.errors, ...extra.errors };

  // 1. Господар: ім'я, прізвище, телефон, фото — обов'язково.
  if (needContact) {
    const c = input.contact ?? {};
    // Довжину — після нормалізації: саме такий рядок і збережеться (окремий наголос, подвійний пробіл не рахуються).
    const firstName = normalizePersonName(c.firstName);
    const lastName = normalizePersonName(c.lastName);
    if (!firstName) errors.firstName = t("Вкажіть ім'я");
    else if (firstName.length > 60) errors.firstName = t("Ім'я — до 60 символів");
    else if (!isPersonName(firstName)) errors.firstName = t(NAME_CHARS_ERROR);
    if (!lastName) errors.lastName = t('Вкажіть прізвище');
    else if (lastName.length > 60) errors.lastName = t('Прізвище — до 60 символів');
    else if (!isPersonName(lastName)) errors.lastName = t(NAME_CHARS_ERROR);
    const phone = validatePhone(c.phone);
    if (!phone.ok) errors.phone = phone.error;
    else if (!phone.phone) errors.phone = t('Вкажіть телефон');
    if (!c.hasPhoto) errors.avatar = t('Додайте своє фото');
  }
  // 2. Назва (у validateSpotInput) і короткий опис СЕС — обов'язково.
  if (!filledText(d.description, 500)) errors.description = t('Коротко опишіть станцію (до 500 символів)');
  // 3. Населений пункт і координати (координати — у validateSpotInput).
  if (!filledText(input.district, 60)) errors.district = t('Вкажіть населений пункт');
  // 4–5. Тип і встановлена потужність СЕС.
  if (!(d.sesType in SES_TYPES)) errors.sesType = t('Оберіть тип СЕС');
  if (!inRange(d.sesPowerKw, 0.1, 1000)) errors.sesPowerKw = t('Потужність СЕС від 0,1 до 1000 кВт');
  // 7. Акумулятор: є/немає, і ємність, якщо є.
  if (input.hasBattery !== true && input.hasBattery !== false) errors.hasBattery = t('Вкажіть, чи є акумулятор');
  else if (input.hasBattery && !inRange(d.storageKwh, 0.1, 500)) errors.storageKwh = t('Ємність акумулятора від 0,1 до 500 кВт·год');
  // 8–9. Зарядна станція і відповідний їй конектор.
  if (d.hasEvse !== true && d.hasEvse !== false) errors.hasEvse = t('Вкажіть, чи є зарядна станція');
  else if (!(d.hasEvse ? EVSE_CONNECTORS : SOCKET_CONNECTORS).includes(input.connector)) {
    errors.connector = d.hasEvse ? t('Оберіть конектор зарядної станції') : t('Оберіть розетку або USB');
  }
  // 11. Тип паркування.
  if (!(d.parkingType in PARKING_TYPES)) errors.parkingType = t('Оберіть тип паркування');
  return { ok: Object.keys(errors).length === 0, errors };
}
