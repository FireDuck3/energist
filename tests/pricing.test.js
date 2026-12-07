import { test, eq } from './runner.js';
import { setLang } from '../js/i18n.js';
import {
  sessionCost, savingsVsCommercial, estimateKwh, formatUAH, formatKwh, round2,
} from '../js/pricing.js';

test('еталон 30 кВт·год × 12 грн', () => {
  eq(sessionCost(30, 12), { total: 360, fee: 36, hostPayout: 324 });
  eq(savingsVsCommercial(30, 12), 690);
});

test('нуль кВт·год — нуль грошей', () => eq(sessionCost(0, 12), { total: 0, fee: 0, hostPayout: 0 }));

test('estimateKwh обрізає за ємністю', () => {
  eq(estimateKwh(3.6, 2, 'ev'), 7.2);
  eq(estimateKwh(3.6, 3, 'ev'), 10.8);
  eq(estimateKwh(11, 6, 'ev'), 40);
  eq(estimateKwh(3.6, 3, 'ecoflow'), 1);
  eq(estimateKwh(3.6, 1, 'gadget'), 0.1);
});

test('копійки округлюються', () => eq(sessionCost(1.333, 9), { total: 12, fee: 1.2, hostPayout: 10.8 }));

test('розбивка сходиться до копійки: 1,25 кВт·год × 9 грн', () =>
  eq(sessionCost(1.25, 9), { total: 11.25, fee: 1.13, hostPayout: 10.12 }));

test('господар + комісія = сума для будь-яких кВт·год і цін', () => {
  const bad = [];
  for (const price of [8, 9, 10, 11, 11.5, 12, 13, 14, 15]) {
    for (let k = 0; k <= 4000; k++) {
      const c = sessionCost(k / 100, price);
      if (round2(c.fee + c.hostPayout) !== c.total) bad.push(`${k / 100}×${price}`);
    }
  }
  eq(bad.slice(0, 3), []);
});

// Нерозривні пробіли: число не відривається від одиниці при переносі рядка.
const NB = ' ';
test('форматування', () => {
  eq(formatUAH(360), `360${NB}грн`);
  eq(formatUAH(129.6), `129,60${NB}грн`);
  eq(formatUAH(2987.7), `2${NB}987,70${NB}грн`);
  eq(formatKwh(7.2), `7,2${NB}кВт·год`);
  eq(formatKwh(40), `40${NB}кВт·год`);
});

test('formatUAH і formatKwh англійською', () => {
  setLang('en');
  try {
    eq([formatUAH(360), formatUAH(2987.7), formatKwh(7.2)], [`360${NB}UAH`, `2,987.70${NB}UAH`, `7.2${NB}kWh`]);
  } finally { setLang('uk'); }
});

test('round2: половина копійки округлюється вгору і для великих сум; невідомий пристрій — без NaN', () => {
  eq([round2(1.005), round2(10.075), round2(1234.565)], [1.01, 10.08, 1234.57]);
  eq(estimateKwh(3.6, 2, 'unknown-device'), 7.2);
});
