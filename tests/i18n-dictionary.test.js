// Перевірки англійського словника js/i18n/en.js проти коду js/ і js/views/.
import { test, eq } from './runner.js';
import { EN } from '../js/i18n/en.js';

// Лістинг теки від tests/serve.py (SimpleHTTPRequestHandler) → тексти всіх *.js у ній.
async function sources(dir) {
  const html = await (await fetch(dir)).text();
  const names = [...html.matchAll(/href="([^"/]+\.js)"/g)].map((m) => decodeURIComponent(m[1]));
  return Promise.all(names.map(async (n) => (await fetch(dir + n)).text()));
}

const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('словник: кожен ключ EN є в коді (інакше українську фразу змінили, а ключ — ні)', async () => {
  // \' у рядках з одинарними лапками — той самий апостроф, що й у ключі.
  const code = [...await sources('../js/'), ...await sources('../js/views/')].join('\n').replaceAll("\\'", "'");
  const missing = Object.keys(EN).filter((key) => key.split('|').some((part) => !code.includes(part)));
  eq(missing, []);
});

test('словник: плейсхолдери в перекладі ті самі, що в ключі', () => {
  const bad = Object.entries(EN)
    .filter(([key, value]) => typeof value === 'string' && JSON.stringify(placeholders(key)) !== JSON.stringify(placeholders(value)))
    .map(([key]) => key);
  eq(bad, []);
});

test('словник: переклади непорожні; множина — дві форми', () => {
  const bad = Object.entries(EN).filter(([key, value]) => (key.includes('|')
    ? !(Array.isArray(value) && value.length === 2 && value.every((v) => typeof v === 'string' && v.trim()))
    : !(typeof value === 'string' && value.trim()))).map(([key]) => key);
  eq(bad, []);
});

test('словник: кожен рядок t(\'…\') у коді має переклад в EN', async () => {
  const code = [...await sources('../js/'), ...await sources('../js/views/')].join('\n');
  const parts = new Set(Object.keys(EN).flatMap((key) => key.split('|')));
  // Лише буквальні рядки: t('…') або t("…") без підстановок ${…}.
  const literals = [...code.matchAll(/\bt\(\s*(['"])((?:\.|(?!\1)[^\\n])*)\1\s*[,)]/g)]
    .map((m) => m[2].replaceAll(`\${m[1]}`, m[1]));
  eq([...new Set(literals.filter((s) => !parts.has(s)))], []);
});
