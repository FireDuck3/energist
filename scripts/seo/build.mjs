// Генератор статичних сторінок для пошуковиків: працює на Node 18+ без залежностей.
//   node scripts/seo/build.mjs
// Змінні середовища (усі необов'язкові):
//   SITE_URL                  — адреса сайту, за замовчуванням https://wattway.onrender.com (для власного домену змініть);
//   GOOGLE_SITE_VERIFICATION  — код мета-тегу Google Search Console (лише значення content);
//   GA4_MEASUREMENT_ID        — ідентифікатор Google Analytics 4 (G-XXXXXXX); без нього аналітика не вантажиться;
//   STATIONS_SNAPSHOT_URL     — знімок публічних станцій (за замовчуванням публічний бакет Supabase);
//   CONTACT_API_URL           — адреса поштового сервісу для форми на /contacts/ (server/, окремий Web Service на Render).
// Пише в корінь сайту: charging-stations/, how-it-works/, for-hosts/, faq/, about/, contacts/, blog/,
// 404.html, sitemap.xml, robots.txt, js/analytics-config.js і блоки між позначками seo: в index.html.
import { readFile, writeFile, mkdir, rm, rename } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expandSnapshot } from '../sync-stations/snapshot.js';
import { PAGES, ARTICLES, CITIES, MIN_CITY_STATIONS, CONNECTOR_LABELS, CONTENT_UPDATED, SUPPORT, CONTACT_TOPICS } from './content.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SITE = (process.env.SITE_URL || 'https://wattway.onrender.com').replace(/\/+$/, '');
const VERIFY = (process.env.GOOGLE_SITE_VERIFICATION || '').trim();
const GA4 = (process.env.GA4_MEASUREMENT_ID || '').trim();
const SNAPSHOT_URL = process.env.STATIONS_SNAPSHOT_URL
  || 'https://yxbpobiipcdazwnshime.supabase.co/storage/v1/object/public/public-data/stations-v1.json';
const SUPABASE = 'https://yxbpobiipcdazwnshime.supabase.co';
const CONTACT_API = process.env.CONTACT_API_URL || 'https://wattway-mail.onrender.com/api/contact';
if (GA4 && !/^G-[A-Z0-9]{4,}$/.test(GA4)) throw new Error(`GA4_MEASUREMENT_ID має вигляд G-XXXXXXX, отримано «${GA4}»`);
if (!/^(https:\/\/|http:\/\/localhost[:/])/.test(CONTACT_API)) throw new Error(`CONTACT_API_URL має починатися з https://, отримано «${CONTACT_API}»`);
if (VERIFY && !/^[\w-]{10,}$/.test(VERIFY)) throw new Error('GOOGLE_SITE_VERIFICATION — лише значення атрибута content');

// ---------- Дрібні помічники ----------
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const abs = (path) => SITE + path;
const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

const TRANSLIT = { а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia', ы: 'y', э: 'e', ё: 'io', ъ: '' };
export function slugify(text) {
  return String(text).toLowerCase().split('').map((c) => TRANSLIT[c] ?? c).join('')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
}

export function distanceKm(a, b) {
  const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

const UK_MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const ukDate = (iso) => { const d = new Date(iso); return `${d.getUTCDate()} ${UK_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const plural = (n, [one, few, many]) => {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
};
const stationsWord = (n) => `${n} ${plural(n, ['станція', 'станції', 'станцій'])}`;

// Логотип — той самий знак «W», що в шапці застосунку (js/icons.js).
async function logoMark() {
  const icons = await readFile(join(ROOT, 'js', 'icons.js'), 'utf8');
  const m = icons.match(/const MARK = `([\s\S]*?)`;/);
  return m ? m[1] : `<img src="/assets/favicon.svg" width="30" height="30" alt="">`;
}

// ---------- CSP: та сама політика, що в index.html, плюс Google Analytics, якщо він увімкнений ----------
export function csp({ app, connectExtra = '' }) {
  const ga = GA4 ? { script: ' https://www.googletagmanager.com', connect: ' https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com', img: ' https://*.google-analytics.com https://*.googletagmanager.com' } : { script: '', connect: '', img: '' };
  const img = app ? `'self' data: blob: https://tile.openstreetmap.org ${SUPABASE}` : `'self' data:`;
  const connect = app ? `'self' ${SUPABASE} wss://${SUPABASE.replace('https://', '')}` : `'self'`;
  return `default-src 'self'; script-src 'self'${ga.script}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src ${img}${ga.img}; connect-src ${connect}${connectExtra && ` ${connectExtra}`}${ga.connect}; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'`;
}

// ---------- Спільні метадані ----------
const OG_IMAGE = abs('/assets/og-image.png');
export function headMeta({ title, description, path, type = 'website', noindex = false }) {
  return [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${esc(abs(path))}">`,
    `<meta property="og:type" content="${type}">`,
    `<meta property="og:site_name" content="WattWay">`,
    `<meta property="og:locale" content="uk_UA">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(abs(path))}">`,
    `<meta property="og:image" content="${esc(OG_IMAGE)}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="WattWay — карта зарядних станцій для електромобілів">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    `<meta name="twitter:image" content="${esc(OG_IMAGE)}">`,
    VERIFY && `<meta name="google-site-verification" content="${esc(VERIFY)}">`,
  ].filter(Boolean).join('\n  ');
}

const ORG = { '@type': 'Organization', '@id': `${SITE}/#organization`, name: 'WattWay', url: `${SITE}/`, logo: abs('/assets/favicon.svg'), email: SUPPORT.email, sameAs: [SUPPORT.telegram] };

function breadcrumbs(items) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(path) })),
  };
}
const crumbsHtml = (items) => `<nav class="seo-crumbs" aria-label="Навігація"><ol>${items.map(([name, path], i) =>
  (i === items.length - 1 ? `<li aria-current="page">${esc(name)}</li>` : `<li><a href="${path}">${esc(name)}</a></li>`)).join('')}</ol></nav>`;

const NAV = [['/#/map', 'Карта'], ['/charging-stations/', 'Зарядні станції'], ['/for-hosts/', 'Власникам станцій'], ['/how-it-works/', 'Як це працює'], ['/faq/', 'Питання'], ['/blog/', 'Блог']];
export const FOOTER_LINKS = [['/charging-stations/', 'Зарядні станції України'], ['/how-it-works/', 'Як працює WattWay'], ['/for-hosts/', 'Власникам станцій'], ['/faq/', 'Поширені запитання'], ['/blog/', 'Блог'], ['/about/', 'Про нас'], ['/contacts/', 'Контакти']];

function layout({ title, description, path, h1, body, crumbs, schema = [], type, noindex, mark, contactForm }) {
  const graph = { '@context': 'https://schema.org', '@graph': [ORG, ...(crumbs ? [breadcrumbs(crumbs)] : []), ...schema] };
  return `<!doctype html>
<html lang="uk">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="${csp({ app: false, connectExtra: contactForm ? new URL(CONTACT_API).origin : '' })}">
  ${headMeta({ title, description, path, type, noindex })}
  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
  <meta name="theme-color" content="#CFEDD8">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Rubik:wght@400;500;600;700&display=swap">
  <link rel="stylesheet" href="/css/styles.css">
  <link rel="stylesheet" href="/css/seo.css">
  <script type="application/ld+json">${json(graph)}</script>
  <script type="module" src="/js/analytics-boot.js"></script>${contactForm ? '\n  <script type="module" src="/js/contact-form.js"></script>' : ''}
</head>
<body class="seo-page">
  <header class="site-header">
    <div class="container header-inner seo-header">
      <a class="logo" href="/" aria-label="Wattway — на головну"><span class="logo-word"><span class="logo-w-wrap">${mark}</span><span class="logo-rest" aria-hidden="true">attway</span></span></a>
      <nav class="seo-nav" aria-label="Розділи">${NAV.map(([href, label]) => `<a href="${href}"${href === path ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
    </div>
  </header>
  <main class="container seo-main">
    ${crumbs ? crumbsHtml(crumbs) : ''}
    <article class="seo-article">
      <h1>${esc(h1)}</h1>
      ${body}${contactForm ? contactFormHtml() : ''}
    </article>
  </main>
  <footer class="site-footer">
    <div class="container footer-inner seo-footer">
      <nav aria-label="Розділи сайту"><ul class="seo-footer-links">${FOOTER_LINKS.map(([href, label]) => `<li><a class="footer-link" href="${href}">${label}</a></li>`).join('')}</ul></nav>
      <section class="footer-support" aria-labelledby="footer-support-title">
        <h2 id="footer-support-title">Підтримка</h2>
        <a class="footer-link" href="mailto:${SUPPORT.email}">${SUPPORT.email}</a>
        <a class="footer-link" href="${SUPPORT.telegram}" rel="noopener">${SUPPORT.telegramLabel}</a>
      </section>
      <p class="seo-attrib">WattWay · Вінниця, 2026. Дані публічних станцій: © <a href="https://www.openstreetmap.org/copyright" rel="noopener">учасники OpenStreetMap</a> (ODbL), <a href="https://openchargemap.org/" rel="noopener">Open Charge Map</a> (CC BY 4.0).</p>
    </div>
  </footer>
  <!-- Темна тема й мова з застосунку (js/seo-prefs.js): звичайний скрипт, щоб сторінка не блимала. -->
  <script src="/js/seo-prefs.js"></script>
</body>
</html>
`;
}

// Контактна форма: надсилає js/contact-form.js на поштовий сервіс; без JS лишаються email і Telegram вище.
const field = (name, label, control) => `
  <label class="form-field"><span class="field-label">${label}</span>${control}<span class="field-error" id="cf-${name}-error" data-error-for="${name}" hidden></span></label>`;
function contactFormHtml() {
  return `
<h2 id="contact-form-title">Написати нам</h2>
<form class="wizard-body contact-form" data-contact-form data-endpoint="${esc(CONTACT_API)}" novalidate aria-labelledby="contact-form-title">${
  field('name', "Ім'я", '<input class="input" name="name" autocomplete="name" required minlength="2" maxlength="100" aria-describedby="cf-name-error">')}${
  field('email', 'Email', '<input class="input" type="email" name="email" autocomplete="email" required maxlength="254" aria-describedby="cf-email-error">')}${
  field('topic', 'Тема', `<select class="input" name="topic" aria-describedby="cf-topic-error">${Object.entries(CONTACT_TOPICS).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select>`)}${
  field('message', 'Повідомлення', '<textarea class="input" name="message" rows="5" required minlength="10" maxlength="3000" aria-describedby="cf-message-error"></textarea>')}
  <div class="sr-only" aria-hidden="true"><label>Не заповнюйте <input name="contact_ref" tabindex="-1" autocomplete="off"></label></div>
  <p class="form-error" data-contact-error role="alert" hidden></p>
  <p class="saved-banner" data-contact-success role="status" tabindex="-1" hidden></p>
  <p class="hint" data-contact-wait role="status" hidden></p>
  <div class="wizard-actions"><button class="btn btn-primary" type="submit">Надіслати</button></div>
  <p class="hint">Відповімо на вказаний email. Дані з форми використовуємо лише для відповіді на звернення.</p>
</form>`;
}

// ---------- Дані станцій ----------
async function loadStations() {
  const res = await fetch(SNAPSHOT_URL);
  if (!res.ok) throw new Error(`знімок станцій: HTTP ${res.status}`);
  const snap = await res.json();
  const stations = expandSnapshot(snap);
  if (!stations.length) throw new Error('знімок станцій порожній або іншої версії');
  return { stations, generatedAt: snap.generated_at };
}

const connectorTypes = (s) => s.connectors.map((c) => c.type);
// Сторінку станції робимо лише з назвою й адресою: без адреси сторінки однойменних станцій мережі
// відрізнялися б лише координатами — це дубльований вміст.
export const hasDetails = (s) => Boolean(s.name) && Boolean(s.address);

export function assignCity(s) {
  let best = null;
  for (const c of CITIES) {
    const d = distanceKm(s, c);
    if (d <= c.km && (!best || d < best.d)) best = { city: c, d };
  }
  return best?.city ?? null;
}

export function stationSlug(s) {
  return `${slugify(s.name) || 'stantsiia'}-${String(s.id).replace(/-/g, '').slice(0, 8)}`;
}

function statsOf(stations) {
  const count = (type) => stations.filter((s) => connectorTypes(s).includes(type)).length;
  return {
    total: stations.length,
    withConnectors: stations.filter((s) => s.connectors.length).length,
    type2: count('type2'), ccs2: count('ccs2'), chademo: count('chademo'), gbt: count('gbt'),
    fast: stations.filter((s) => (s.max_power_kw ?? 0) >= 50).length,
    allDay: stations.filter((s) => s.opening_hours === 'Цілодобово').length,
  };
}

const kw = (v) => (v == null ? null : `${String(Math.round(v * 10) / 10).replace('.', ',')} кВт`);
const connectorsText = (s) => (s.connectors.length ? [...new Set(connectorTypes(s))].map((t) => CONNECTOR_LABELS[t] ?? t).join(', ') : null);

function stationCard(s, href) {
  const facts = [connectorsText(s), kw(s.max_power_kw)].filter(Boolean).join(' · ');
  return `<li><a href="${href}">${esc(s.name)}</a>${s.address ? `<span class="seo-addr">${esc(s.address)}</span>` : ''}${facts ? `<span class="seo-facts">${esc(facts)}</span>` : ''}</li>`;
}

const DATA_NOTE = (date) => `<p class="seo-note">Дані з відкритих баз <a href="https://openchargemap.org/" rel="noopener">Open Charge Map</a> (CC BY 4.0) та <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap</a> (ODbL), оновлено ${ukDate(date)}. WattWay не перевіряє стан, графік і ціни публічних станцій — уточнюйте їх в оператора станції.</p>`;

// ---------- Генерація ----------
// Сторінки станцій пишемо в тимчасову теку й підміняємо стару лише після успіху:
// якщо збірка впаде посередині, сайт лишиться зі старими сторінками, а не без них.
const STATIONS_DIR = 'charging-stations';
const STATIONS_NEW = '.charging-stations.new';
const STATIONS_OLD = '.charging-stations.old';

async function writePage(path, html, { root = '' } = {}) {
  const parts = path.split('/').filter(Boolean);
  if (root && parts[0] === STATIONS_DIR) parts[0] = root;
  const dir = join(ROOT, ...parts);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'index.html'), html);
}

export async function build({ log = console.log } = {}) {
  const mark = await logoMark();
  const sitemap = [];
  const add = (path, lastmod) => sitemap.push({ loc: abs(path), lastmod });

  let data = null;
  try { data = await loadStations(); } catch (e) { log(`Увага: ${e.message}. Сторінки станцій лишаються як були.`); }

  // Статичні сторінки
  for (const p of PAGES) {
    await writePage(p.path, layout({ ...p, crumbs: [['Головна', '/'], [p.crumb, p.path]], mark }));
    add(p.path, CONTENT_UPDATED);
  }

  // Блог
  const stats = data ? { ...statsOf(data.stations), date: ukDate(data.generatedAt) } : null;
  if (stats) {
    for (const a of ARTICLES) {
      const path = `/blog/${a.slug}/`;
      await writePage(path, layout({
        title: `${a.title} — WattWay`, description: a.description, path, h1: a.h1, type: 'article', mark,
        body: `<p class="seo-meta">Опубліковано <time datetime="${a.published}">${ukDate(a.published)}</time></p>${a.body(stats)}`,
        crumbs: [['Головна', '/'], ['Блог', '/blog/'], [a.h1, path]],
        schema: [{ '@type': 'Article', headline: a.title, description: a.description, datePublished: a.published, dateModified: a.published, inLanguage: 'uk', author: { '@id': `${SITE}/#organization` }, publisher: { '@id': `${SITE}/#organization` }, image: OG_IMAGE, mainEntityOfPage: abs(path) }],
      }));
      add(path, a.published);
    }
    await writePage('/blog/', layout({
      title: 'Блог WattWay — зарядка електромобілів в Україні', path: '/blog/', h1: 'Блог', mark,
      description: 'Практичні статті про зарядку електромобілів в Україні: типи роз\'ємів, пошук найближчої станції, зарядка під час відключень світла.',
      body: `<ul class="seo-cards">${ARTICLES.map((a) => `<li><a href="/blog/${a.slug}/">${esc(a.h1)}</a><p>${esc(a.description)}</p></li>`).join('')}</ul>`,
      crumbs: [['Головна', '/'], ['Блог', '/blog/']],
    }));
    add('/blog/', ARTICLES.map((a) => a.published).sort().at(-1));
  }

  // Зарядні станції: хаб, міста, станції
  if (data) {
    const { stations, generatedAt } = data;
    const date = generatedAt.slice(0, 10);
    await rm(join(ROOT, STATIONS_NEW), { recursive: true, force: true }); // залишок упалої збірки
    const stage = { root: STATIONS_NEW }; // свіжа тека: станції, яких уже немає, зникнуть після підміни
    const byCity = new Map(CITIES.map((c) => [c.slug, []]));
    for (const s of stations) { const c = assignCity(s); if (c) byCity.get(c.slug).push(s); }
    const cities = CITIES.filter((c) => byCity.get(c.slug).length >= MIN_CITY_STATIONS);
    const all = statsOf(stations);

    for (const city of cities) {
      const list = byCity.get(city.slug);
      const st = statsOf(list);
      const detailed = list.filter(hasDetails).sort((a, b) => (b.max_power_kw ?? 0) - (a.max_power_kw ?? 0) || a.name.localeCompare(b.name, 'uk'));
      const cityPath = `/charging-stations/${city.slug}/`;
      const pages = detailed.map((s) => ({ s, path: `${cityPath}${stationSlug(s)}/` }));

      for (const { s, path } of pages) {
        const near = pages.filter((p) => p.s !== s).map((p) => ({ ...p, d: distanceKm(s, p.s) })).sort((a, b) => a.d - b.d).slice(0, 6);
        const facts = [
          ['Адреса', s.address || 'у джерелі не вказана — орієнтуйтеся за координатами'],
          ['Роз\'єми', connectorsText(s) || 'у джерелі не вказані'],
          ['Максимальна потужність', kw(s.max_power_kw) || 'у джерелі не вказана'],
          ['Оператор', s.operator || 'не вказаний'],
          ['Графік', s.opening_hours === 'Цілодобово' ? 'цілодобово (за даними джерела)' : 'у джерелі не вказаний'],
          ['Ціна', 'не вказана — уточнюйте в оператора'],
          ['Бронювання через WattWay', 'ні, це публічна станція'],
          ['Координати', `${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}`],
        ];
        const title = `${s.name} — зарядна станція ${city.loc}${s.address ? `, ${s.address}` : ''}`;
        await writePage(path, layout({
          title: `${title.slice(0, 85)} | WattWay`, path, h1: s.name, mark,
          description: `${s.name} — зарядна станція для електромобілів ${city.loc}${s.address ? ` за адресою ${s.address}` : ''}: ${[connectorsText(s), kw(s.max_power_kw)].filter(Boolean).join(', ') || 'дані про роз\'єми уточнюйте'}. Карта, маршрут і станції поруч.`.slice(0, 300),
          crumbs: [['Головна', '/'], ['Зарядні станції', '/charging-stations/'], [city.name, cityPath], [s.name, path]],
          schema: [{
            '@type': 'Place', name: s.name, additionalType: 'https://www.wikidata.org/wiki/Q2140665',
            geo: { '@type': 'GeoCoordinates', latitude: s.lat, longitude: s.lng },
            address: { '@type': 'PostalAddress', ...(s.address ? { streetAddress: s.address } : {}), addressLocality: city.name, addressCountry: 'UA' },
            url: abs(path),
          }],
          body: `
<p class="lead">Публічна зарядна станція для електромобілів ${esc(city.loc)}.</p>
<dl class="seo-facts-list">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
<p class="seo-actions"><a class="btn btn-primary" href="https://www.google.com/maps/dir/?api=1&amp;destination=${s.lat},${s.lng}" rel="noopener">Маршрут у Google Maps</a> <a class="btn btn-secondary" href="https://www.openstreetmap.org/?mlat=${s.lat}&amp;mlon=${s.lng}#map=17/${s.lat}/${s.lng}" rel="noopener">На карті OpenStreetMap</a> <a class="btn btn-secondary" href="/#/map">Усі станції на карті WattWay</a></p>
${near.length ? `<h2>Інші зарядні станції поруч</h2><ul class="seo-stations">${near.map((n) => `<li><a href="${n.path}">${esc(n.s.name)}</a><span class="seo-facts">${String(Math.round(n.d * 10) / 10).replace('.', ',')} км${n.s.address ? ` · ${esc(n.s.address)}` : ''}</span></li>`).join('')}</ul>` : ''}
${DATA_NOTE(generatedAt)}`,
        }), stage);
        add(path, date);
      }

      await writePage(cityPath, layout({
        title: `Зарядні станції для електромобілів ${city.loc} — карта й список | WattWay`, path: cityPath, mark,
        h1: `Зарядні станції для електромобілів ${city.loc}`,
        description: `${stationsWord(st.total)} для електромобілів ${city.loc} на карті WattWay: роз'єми Type 2, CCS2, CHAdeMO, GB/T, потужність і адреси. Дані Open Charge Map та OpenStreetMap.`,
        crumbs: [['Головна', '/'], ['Зарядні станції', '/charging-stations/'], [city.name, cityPath]],
        schema: [{ '@type': 'ItemList', name: `Зарядні станції ${city.loc}`, numberOfItems: pages.length, itemListElement: pages.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: abs(p.path), name: p.s.name })) }],
        body: `
<p class="lead">На карті WattWay ${esc(city.loc)} — ${stationsWord(st.total)} для електромобілів за даними відкритих баз. Роз'єм указано для ${st.withConnectors}: Type 2 — ${st.type2}, CCS2 — ${st.ccs2}, CHAdeMO — ${st.chademo}, GB/T — ${st.gbt}. Потужність від 50 кВт — у ${st.fast}, цілодобово працюють (за даними джерел) ${st.allDay}.</p>
<p class="seo-actions"><a class="btn btn-primary" href="/#/map">Відкрити карту зарядок</a></p>
<h2>Станції з адресою й характеристиками</h2>
${pages.length ? `<ul class="seo-stations">${pages.map(({ s, path }) => stationCard(s, path)).join('')}</ul>` : '<p>Детальних даних про станції цього міста в джерелах поки немає.</p>'}
${st.total > pages.length ? `<p>Ще ${stationsWord(st.total - pages.length)} без назви чи адреси в джерелах — їх видно на <a href="/#/map">карті</a>.</p>` : ''}
<h2>Приватні точки зарядки</h2>
<p>Окрім публічних станцій, на WattWay є приватні точки: господарі з сонячними станціями чи акумуляторами пропонують зарядку за бронюванням. Їх видно на <a href="/#/map">карті</a>; як це працює — <a href="/how-it-works/">тут</a>. Маєте свою СЕС? <a href="/for-hosts/">Додайте точку</a>.</p>
${DATA_NOTE(generatedAt)}`,
      }), stage);
      add(cityPath, date);
    }

    await writePage('/charging-stations/', layout({
      title: 'Зарядні станції для електромобілів в Україні — карта й міста | WattWay', path: '/charging-stations/', mark,
      h1: 'Зарядні станції для електромобілів в Україні',
      description: `${stationsWord(all.total)} для електромобілів в Україні на карті WattWay: Київ, Одеса, Львів, Харків, Вінниця, Дніпро. Роз'єми, потужність, адреси й приватні точки за бронюванням.`,
      crumbs: [['Головна', '/'], ['Зарядні станції', '/charging-stations/']],
      body: `
<p class="lead">На карті WattWay — ${stationsWord(all.total)} для електромобілів в Україні з відкритих баз Open Charge Map та OpenStreetMap, а також приватні точки господарів, які можна забронювати.</p>
<p class="seo-actions"><a class="btn btn-primary" href="/#/map">Відкрити карту зарядок</a></p>
<h2>Зарядні станції за містами</h2>
<ul class="seo-cards">${cities.map((c) => `<li><a href="/charging-stations/${c.slug}/">Зарядні станції ${esc(c.loc)}</a><p>${stationsWord(byCity.get(c.slug).length)}</p></li>`).join('')}</ul>
<h2>Що відомо про станції</h2>
<p>Роз'єм указано для ${all.withConnectors} станцій: Type 2 — ${all.type2}, CCS2 — ${all.ccs2}, CHAdeMO — ${all.chademo}, GB/T — ${all.gbt}. Потужність від 50 кВт — у ${all.fast}. Про роз'єми — у статті <a href="/blog/typy-zariadnykh-roziemiv/">«Типи зарядних роз'ємів»</a>.</p>
<h2>Як знайти станцію поруч</h2>
<p>На <a href="/#/map">карті</a> натисніть «Знайти найближчу зарядку» або знайдіть район у пошуку, відфільтруйте за роз'ємом і потужністю. Покроково — у статті <a href="/blog/yak-znaity-naiblyzhchu-zariadnu-stantsiiu/">«Як знайти найближчу зарядну станцію»</a>.</p>
<h2>Приватні точки й бронювання</h2>
<p>Власники сонячних станцій і акумуляторів додають на WattWay свої точки зарядки з графіком і ціною. Їх можна забронювати й домовитися з господарем у чаті — <a href="/how-it-works/">як це працює</a>.</p>
${DATA_NOTE(generatedAt)}`,
    }), stage);
    // Усе згенеровано — підміняємо теку двома перейменуваннями, без проміжку без сторінок.
    await rm(join(ROOT, STATIONS_OLD), { recursive: true, force: true });
    await rename(join(ROOT, STATIONS_DIR), join(ROOT, STATIONS_OLD)).catch((e) => { if (e.code !== 'ENOENT') throw e; });
    await rename(join(ROOT, STATIONS_NEW), join(ROOT, STATIONS_DIR));
    await rm(join(ROOT, STATIONS_OLD), { recursive: true, force: true });
    add('/charging-stations/', date);
    log(`Станції: ${stations.length}; міста: ${cities.map((c) => `${c.name} ${byCity.get(c.slug).length}`).join(', ')}; сторінок станцій: ${sitemap.filter((x) => x.loc.split('/').length > 6).length}`);
  }

  // 404
  await writeFile(join(ROOT, '404.html'), layout({
    title: 'Сторінку не знайдено — WattWay', description: 'Такої сторінки на WattWay немає.', path: '/404.html', h1: 'Сторінку не знайдено', noindex: true, mark,
    body: `<p class="lead">Можливо, адресу змінено або станцію прибрали з відкритих баз.</p><ul class="seo-list"><li><a href="/">Головна</a></li><li><a href="/#/map">Карта зарядок</a></li><li><a href="/charging-stations/">Зарядні станції за містами</a></li><li><a href="/faq/">Поширені запитання</a></li></ul>`,
  }));

  // Головна: метадані й статичний вміст для пошуковиків між позначками в index.html
  await patchIndex({ stats: data ? statsOf(data.stations) : null });
  add('/', CONTENT_UPDATED);

  await writeFile(join(ROOT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemap.sort((a, b) => a.loc.localeCompare(b.loc)).map((u) => `  <url><loc>${esc(u.loc)}</loc><lastmod>${u.lastmod}</lastmod></url>`).join('\n')}
</urlset>
`);
  await writeFile(join(ROOT, 'robots.txt'), `# Особисті кабінети, чати й бронювання — у застосунку за адресами з # (їх не індексують) і захищені входом.
User-agent: *
Allow: /
Disallow: /tests/
Disallow: /supabase/
Disallow: /scripts/
Disallow: /docs/
Disallow: /README.md

Sitemap: ${SITE}/sitemap.xml
`);
  await writeFile(join(ROOT, 'js', 'analytics-config.js'), `// Згенеровано scripts/seo/build.mjs зі змінної середовища GA4_MEASUREMENT_ID. Порожньо — аналітика вимкнена.\nexport const GA4_ID = ${JSON.stringify(GA4)};\n`);
  log(`Сторінок у sitemap.xml: ${sitemap.length}`);
  return { pages: sitemap.length };
}

// ---------- index.html ----------
const HOME = {
  title: 'WattWay — карта зарядних станцій для електромобілів в Україні',
  description: 'Знайдіть зарядну станцію для електромобіля поруч: публічні станції України на карті й приватні точки з бронюванням. Власники СЕС — заробляйте на надлишку енергії.',
};

function replaceBetween(html, name, content) {
  const re = new RegExp(`(<!-- seo:${name} -->)[\\s\\S]*?(<!-- /seo:${name} -->)`);
  if (!re.test(html)) throw new Error(`index.html: немає позначок <!-- seo:${name} -->`);
  return html.replace(re, `$1\n${content}\n  $2`);
}

async function patchIndex({ stats }) {
  const file = join(ROOT, 'index.html');
  let html = await readFile(file, 'utf8');
  const graph = { '@context': 'https://schema.org', '@graph': [
    ORG,
    { '@type': 'WebSite', '@id': `${SITE}/#website`, name: 'WattWay', url: `${SITE}/`, inLanguage: 'uk', publisher: { '@id': `${SITE}/#organization` } },
    { '@type': 'WebApplication', name: 'WattWay', url: `${SITE}/`, applicationCategory: 'TravelApplication', operatingSystem: 'Web', inLanguage: 'uk', isAccessibleForFree: true, description: HOME.description, publisher: { '@id': `${SITE}/#organization` } },
  ] };
  html = html.replace(/<meta http-equiv="Content-Security-Policy" content="[^"]*">/, `<meta http-equiv="Content-Security-Policy" content="${csp({ app: true })}">`);
  html = replaceBetween(html, 'head', `  ${headMeta({ ...HOME, path: '/' })}\n  <script type="application/ld+json">${json(graph)}</script>`);
  const cities = stats ? CITIES : [];
  html = replaceBetween(html, 'main', `    <div class="prerender">
      <section class="hero hero-landing"><div class="container">
        <h1>Енергетичний Airbnb для України</h1>
        <p class="lead">Знайдіть зарядну станцію для електромобіля поруч — публічну чи приватну точку господаря з сонячною станцією. А якщо маєте свою СЕС чи акумулятор, заробляйте на надлишку енергії.</p>
        <p class="hero-cta"><a class="btn btn-primary btn-lg" href="#/map">Знайти розетку</a> <a class="btn btn-primary btn-lg" href="#/host">Здати свою енергію</a></p>
        <ul class="hero-chips"><li>Точки й публічні станції на карті</li><li>Бронювання часу за хвилину</li><li>Чат із господарем</li><li>Відгуки й перевірені точки</li><li>Точки, що працюють у блекаут</li></ul>
      </div></section>
      <section class="section"><div class="container">
        <h2>Зарядні станції для електромобілів в Україні</h2>
        <p>${stats ? `На карті ${stationsWord(stats.total)} з відкритих баз Open Charge Map та OpenStreetMap і приватні точки, які можна забронювати.` : 'Публічні станції з відкритих баз і приватні точки, які можна забронювати.'} <a href="/charging-stations/">Усі станції за містами</a>.</p>
        <ul class="seo-inline">${cities.map((c) => `<li><a href="/charging-stations/${c.slug}/">${esc(c.name)}</a></li>`).join('')}</ul>
        <h2>Як це працює</h2>
        <p>Водій знаходить точку на карті, бронює час і домовляється з господарем у чаті. Власник додає свою СЕС чи акумулятор, задає графік і ціну та підтверджує запити. <a href="/how-it-works/">Докладніше</a> · <a href="/for-hosts/">Власникам станцій</a> · <a href="/faq/">Питання й відповіді</a></p>
      </div></section>
    </div>`);
  await writeFile(file, html);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  build().catch((e) => { console.error(e); process.exit(1); });
}
