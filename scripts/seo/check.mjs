// Перевірка згенерованих сторінок без браузера: node scripts/seo/check.mjs
// Кожна адреса з sitemap.xml має файл, один h1, canonical = своя адреса, унікальні title й description,
// валідний JSON-LD; robots.txt вказує на sitemap; index.html має вміст у <main> без JavaScript.
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SITE = (process.env.SITE_URL || 'https://wattway.onrender.com').replace(/\/+$/, '');
const errors = [];
const fail = (msg) => errors.push(msg);
const one = (html, re) => (html.match(re) || [])[1];

const sitemap = await readFile(join(ROOT, 'sitemap.xml'), 'utf8');
if (!sitemap.startsWith('<?xml') || !sitemap.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')) fail('sitemap.xml: не схоже на sitemap');
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc><lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>/g)].map((m) => m[1]);
if (new Set(urls).size !== urls.length) fail('sitemap.xml: є дублікати адрес');
const titles = new Map(), descs = new Map();
for (const url of urls) {
  if (!url.startsWith(SITE + '/')) { fail(`${url}: не з ${SITE}`); continue; }
  const path = url.slice(SITE.length);
  const file = path === '/' ? join(ROOT, 'index.html') : join(ROOT, ...path.split('/').filter(Boolean), 'index.html');
  let html;
  try { html = await readFile(file, 'utf8'); } catch { fail(`${path}: немає файлу`); continue; }
  const h1s = (html.match(/<h1[\s>]/g) || []).length;
  if (h1s !== 1) fail(`${path}: h1 — ${h1s}`);
  const canon = one(html, /<link rel="canonical" href="([^"]+)">/);
  if (canon !== url) fail(`${path}: canonical ${canon}`);
  const title = one(html, /<title>([^<]+)<\/title>/);
  const desc = one(html, /<meta name="description" content="([^"]+)">/);
  if (!title || title.length > 110) fail(`${path}: title ${title?.length ?? 'немає'}`);
  if (!desc || desc.length < 50 || desc.length > 320) fail(`${path}: description ${desc?.length ?? 'немає'}`);
  if (titles.has(title)) fail(`${path}: title як у ${titles.get(title)}`); else titles.set(title, path);
  if (descs.has(desc)) fail(`${path}: description як у ${descs.get(desc)}`); else descs.set(desc, path);
  if (!/<html lang="uk">/.test(html)) fail(`${path}: немає lang="uk"`);
  if (!html.includes('property="og:image"')) fail(`${path}: немає og:image`);
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try { JSON.parse(m[1]); } catch (e) { fail(`${path}: JSON-LD — ${e.message}`); }
  }
  if (/<img(?![^>]*\balt=)[^>]*>/.test(html)) fail(`${path}: зображення без alt`);
  // Приватні дані не мають потрапити на сторінки: телефони, owner_id тощо.
  if (/\+?380\d{9}|owner_id|guest_id/.test(html.replace(/https?:\/\/[^\s"']+/g, ''))) fail(`${path}: схоже на персональні дані`);
}
const robots = await readFile(join(ROOT, 'robots.txt'), 'utf8');
if (!robots.includes(`Sitemap: ${SITE}/sitemap.xml`)) fail('robots.txt: немає Sitemap');
if (/Disallow:\s*\/\s*$/m.test(robots)) fail('robots.txt: забороняє весь сайт');
const index = await readFile(join(ROOT, 'index.html'), 'utf8');
const main = one(index, /<main id="app">([\s\S]*?)<\/main>/) || '';
if (!/<h1>/.test(main) || main.replace(/<[^>]+>/g, '').trim().length < 300) fail('index.html: у <main> замало статичного вмісту');
const notFound = await readFile(join(ROOT, '404.html'), 'utf8');
if (!notFound.includes('name="robots" content="noindex"')) fail('404.html: немає noindex');

console.log(`Перевірено адрес: ${urls.length}`);
if (errors.length) { console.error(errors.slice(0, 40).join('\n')); console.error(`Помилок: ${errors.length}`); process.exit(1); }
console.log('Усе гаразд');
