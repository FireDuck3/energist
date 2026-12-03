// Визначення місцеположення лише за дозволом користувача. Результат ніде не зберігається.
const MESSAGES = {
  unsupported: 'Цей браузер не вміє визначати місцеположення.',
  denied: 'Доступ до місцеположення заборонено. Дозвольте його в налаштуваннях браузера або шукайте за районом.',
  unavailable: 'Не вдалося визначити місцеположення. Спробуйте ще раз.',
  timeout: 'Місцеположення визначається занадто довго. Спробуйте ще раз.',
};

import { t } from './i18n.js';

export const geoMessage = (code) => t(MESSAGES[code] ?? MESSAGES.unavailable);

const CODES = { 1: 'denied', 2: 'unavailable', 3: 'timeout' };

export function locate({ geolocation = globalThis.navigator?.geolocation, timeoutMs = 10000 } = {}) {
  return new Promise((resolve, reject) => {
    const fail = (code) => reject(Object.assign(new Error(t(MESSAGES[code])), { code }));
    if (!geolocation) return fail('unsupported');
    // Браузерний timeout рахується лише після дозволу: якщо запит закрито, жоден колбек не викликається.
    const guard = setTimeout(() => fail('timeout'), timeoutMs + 2000);
    geolocation.getCurrentPosition(
      (pos) => { clearTimeout(guard); resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }); },
      (err) => { clearTimeout(guard); fail(CODES[err?.code] ?? 'unavailable'); },
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 60000 });
  });
}
