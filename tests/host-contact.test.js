import { test, eq } from './runner.js';
import { contactUpdate, contactSaveError } from '../js/host-contact.js';

const initial = { firstName: "Мар'яна", lastName: 'Коваль', phone: '+380671234567' };

test('контакти господаря: те саме ім\'я в іншому написанні — не зміна, зайвого запиту немає', () => {
  const r = contactUpdate(initial, { firstName: ' Мар‘яна ', lastName: 'Ко́валь', phone: '+380671234567' });
  eq(r, { changed: false, firstName: "Мар'яна", lastName: 'Коваль', phone: '+380671234567' });
});

test('контакти господаря: нове ім\'я, телефон чи фото — зміна; надсилаємо нормалізовані значення', () => {
  eq(contactUpdate(initial, { ...initial, firstName: 'Олекса́ндр  ' }), { changed: true, firstName: 'Олександр', lastName: 'Коваль', phone: '+380671234567' });
  eq(contactUpdate(initial, { ...initial, phone: '+380501112233' }).changed, true);
  eq(contactUpdate(initial, { ...initial }, new Blob(['x'])).changed, true);
});

test('контакти господаря: відмова сервера через ім\'я — окреме повідомлення, решта — загальне', () => {
  eq(/лише літери/.test(contactSaveError(Object.assign(new Error('Invalid name'), { code: '22023' }))), true);
  eq(contactSaveError({ code: 'auth/network-request-failed' }), "Немає з'єднання з інтернетом");
  eq(contactSaveError(new Error('Payload too large')), 'Не вдалося зберегти ваші контакти й фото. Спробуйте ще раз.');
});
