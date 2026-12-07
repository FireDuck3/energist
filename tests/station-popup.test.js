import { test, eq } from './runner.js';
import { stationPopup, hostCardKey } from '../js/views/map.js';

const ST = { id: 's1', name: 'ЕлектроДрайв', operator: 'ЕлектроДрайв', connectors: [{ type: 'type2' }],
  operator_url: 'https://example.com/app', status: 'unknown', updated_at: '2026-11-26T10:00:00Z', source: 'ocm', lat: 49.2, lng: 28.4 };

test('popup публічної станції за фреймом Figma «pop-up-map»: бейдж, назва, рядки, дві кнопки й посилання', () => {
  const el = stationPopup(ST, { requireAuth() {} });
  eq(el.querySelector('.st-badge').textContent, 'Публічна станція');
  eq(el.querySelector('.st-title').textContent, 'ЕлектроДрайв');
  eq([...el.querySelectorAll('.st-row')].map((r) => r.textContent.split(':')[0]), ['Оператор', "Роз'єми", 'Статус', 'Оновлено']);
  eq([...el.querySelectorAll('.st-actions .btn')].map((b) => [b.textContent, b.classList.contains('btn-primary') ? 'primary' : b.classList.contains('btn-outline') ? 'outline' : '?']),
    [['Прокласти маршрут', 'primary'], ['Відкрити в застосунку', 'outline']]);
  eq(el.querySelector('.st-report')?.textContent, 'Повідомити про проблему');
  eq(/Дані:/.test(el.querySelector('.st-attr').textContent), true); // авторство джерел вимагає ліцензія
});

test('hostCardKey: картка господаря кешується окремо для кожного акаунта', () => {
  const spot = { id: 's1' };
  const a = hostCardKey(spot, { status: 'signedIn', user: { uid: 'a' } });
  const b = hostCardKey(spot, { status: 'signedIn', user: { uid: 'b' } });
  const out = hostCardKey(spot, { status: 'signedOut', user: null });
  eq(a === b, false, 'інший акаунт — інший ключ');
  eq(a === out, false, 'після входу — інший ключ');
  eq(out, hostCardKey(spot, { status: 'demo' }));
});
