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

test('межі карти охоплюють усю Україну, звідки імпортуються станції', async () => {
  const { MAP_LIMITS } = await import('../js/views/map.js');
  const { UKRAINE_BBOX: b } = await import('../scripts/sync-stations/sync.js');
  const [[south, west], [north, east]] = MAP_LIMITS.maxBounds;
  eq(south < b.south && west < b.west && north > b.north && east > b.east, true);
  eq(MAP_LIMITS.minZoom >= 5, true);
  eq(MAP_LIMITS.maxBoundsViscosity, 1);
});
