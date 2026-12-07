// Уся грошова математика демо. Чисті функції: без DOM і стану.
import { COMMISSION, COMMERCIAL_PRICE, DEVICE_CAPACITY } from './data.js';
import { getLang } from './i18n.js';

// Округлення до копійки: toPrecision(15) прибирає хвіст двійкового дробу (10.075*100 = 1007.4999…),
// тож половина копійки йде вгору для будь-якої суми, а не лише до ~2 грн, як із Number.EPSILON.
export const round2 = (x) => Math.round(Number((x * 100).toPrecision(15))) / 100;

// Невідомий пристрій не обмежує ємністю (інакше Math.min дав би NaN і «NaN грн»).
export function estimateKwh(powerKw, hours, device) {
  return round2(Math.min(powerKw * hours, DEVICE_CAPACITY[device] ?? Infinity));
}

export function holdAmount(kwh, price) {
  return round2(kwh * price);
}

// Округлюємо крок за кроком, щоб «господарю + комісія» завжди давало суму до копійки.
export function sessionCost(kwh, price) {
  const total = round2(kwh * price);
  const fee = round2(total * COMMISSION);
  return { total, fee, hostPayout: round2(total - fee) };
}

export function savingsVsCommercial(kwh, price) {
  return round2(kwh * COMMERCIAL_PRICE - kwh * price);
}

const NB = ' ';
const groupThousands = (s, sep = NB) => s.replace(/\B(?=(\d{3})+(?!\d))/g, sep);

// 360 → «360 грн», 129.6 → «129,60 грн»: копійки лише коли вони є. Англійською — «2,987.70 UAH».
export function formatUAH(x) {
  const en = getLang() === 'en';
  const v = round2(x);
  const [int, frac] = Math.abs(v).toFixed(2).split('.');
  const sign = v < 0 ? '−' : '';
  const whole = groupThousands(int, en ? ',' : NB);
  const body = frac === '00' ? whole : `${whole}${en ? '.' : ','}${frac}`;
  return `${sign}${body}${NB}${en ? 'UAH' : 'грн'}`;
}

// 7.2 → «7,2 кВт·год» / «7.2 kWh»; до двох знаків, без зайвих нулів.
export function formatKwh(x) {
  return getLang() === 'en' ? `${round2(x)}${NB}kWh` : `${String(round2(x)).replace('.', ',')}${NB}кВт·год`;
}
