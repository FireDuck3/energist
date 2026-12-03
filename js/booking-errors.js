// Помилки запиту бронювання (request_pilot_booking) для вікна бронювання. Чисті функції без DOM.

// Ліміти проти захоплення слотів ботами (міграція 202611240005_booking_limits.sql; числа мають збігатися):
// pending — скільки запитів, що чекають відповіді господаря, може мати гість одночасно;
// perDay — скільки запитів на бронювання гість може надіслати за 24 години (разом зі скасованими).
import { t } from './i18n.js';

export const BOOKING_LIMITS = { pending: 3, perDay: 10 };

const GENERIC = 'Не вдалося надіслати запит. Перевірте час і спробуйте ще раз.';

// Перетин бронювань (23P01) вікно обробляє окремо — перезавантажує вільний час.
export function bookingRequestError(error) {
  if (error?.code === 'WW429' && error.message === 'pending_limit') {
    return t('У вас уже {count} запити, що чекають відповіді господаря. Дочекайтеся відповіді або скасуйте один із них у «Мої бронювання».', { count: BOOKING_LIMITS.pending });
  }
  if (error?.code === 'WW429' && error.message === 'daily_limit') {
    return t('Ви надіслали {count} запитів на бронювання за добу — це максимум. Спробуйте пізніше.', { count: BOOKING_LIMITS.perDay });
  }
  return t(GENERIC);
}
