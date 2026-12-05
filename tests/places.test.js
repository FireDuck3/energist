import { test, eq } from './runner.js';
import { UA_CITIES, cityCenter } from '../js/places.js';

// Обласні центри, крім тимчасово окупованих.
const OBLAST_CENTRES = ['Київ', 'Вінниця', 'Луцьк', 'Дніпро', 'Житомир', 'Ужгород', 'Запоріжжя', 'Івано-Франківськ',
  'Кропивницький', 'Львів', 'Миколаїв', 'Одеса', 'Полтава', 'Рівне', 'Суми', 'Тернопіль', 'Харків', 'Херсон',
  'Хмельницький', 'Черкаси', 'Чернівці', 'Чернігів'];

test('населені пункти: усі обласні центри, без повторів, координати в межах України', () => {
  const names = UA_CITIES.map((c) => c.name);
  eq(OBLAST_CENTRES.filter((x) => !names.includes(x)), []);
  eq(new Set(names).size, names.length);
  eq(UA_CITIES.filter(({ lat, lng }) => !(lat > 44 && lat < 52.5 && lng > 22 && lng < 40.5)).map((c) => c.name), []);
});

test('cityCenter: знаходить місто без огляду на регістр і пробіли, інакше null', () => {
  eq(cityCenter(' львів '), [UA_CITIES.find((c) => c.name === 'Львів').lat, UA_CITIES.find((c) => c.name === 'Львів').lng]);
  eq(cityCenter('Вишенька'), null);
  // Апостроф будь-який: у списку ASCII ', з клавіатури телефона — ’ або ʼ.
  const kam = cityCenter("Кам'янське");
  eq([cityCenter('Кам’янське'), cityCenter('Камʼянське')], [kam, kam]);
  eq(cityCenter(''), null);
  eq(cityCenter(undefined), null);
});

test('cityCenter: апострофи ´ і ʻ та подвійні пробіли теж не заважають', () => {
  const kam = cityCenter("Кам'янське");
  eq([cityCenter('Кам´янське'), cityCenter('Камʻянське')], [kam, kam]);
  eq(cityCenter('Кривий   Ріг'), cityCenter('Кривий Ріг'));
});
