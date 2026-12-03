import { test, eq } from './runner.js';
import { createViewCarry } from '../js/views/map.js';

const view = { origin: { lat: 49.2, lng: 28.4 }, center: [49.23, 28.47], zoom: 15 };

test('карта після зміни мови: місцеположення й вигляд повертаються', () => {
  let lang = 'uk';
  const carry = createViewCarry(() => lang);
  carry.save(view, 'uk');
  lang = 'en';
  eq(carry.take(), view);
});

test('карта після звичайного переходу: місцеположення не зберігається', () => {
  const carry = createViewCarry(() => 'uk');
  carry.save(view, 'uk');
  eq(carry.take(), null);
});

test('збережений вигляд віддається лише раз', () => {
  let lang = 'uk';
  const carry = createViewCarry(() => lang);
  carry.save(view, 'uk');
  lang = 'en';
  carry.take();
  eq(carry.take(), null);
});
