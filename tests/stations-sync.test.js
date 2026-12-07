import { test, eq } from './runner.js';
import { syncStations, BBOX, MIN_YIELD, MIN_YIELD_BASELINE, OCM_LIMIT } from '../scripts/sync-stations/sync.js';
import { OCM_POI, OCM_NO_COORDS, OSM_NODE } from './fixtures/stations.js';

const res = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const fakeFetch = ({ ocm = res(200, [OCM_POI]), osm = res(200, { elements: [OSM_NODE] }), seen = [] } = {}) => async (url) => {
  seen.push(String(url));
  return String(url).includes('openchargemap') ? ocm : osm;
};
const fakeDb = (active = []) => {
  const db = { upserts: [], deactivated: [], missed: [], runs: [], active };
  return Object.assign(db, {
    upsert: async (rows) => { db.upserts.push(...rows); },
    listActive: async () => db.active,
    markMissed: async (items) => { db.missed.push(...items); },
    deactivate: async (ids) => { db.deactivated.push(...ids); },
    logRun: async (run) => { db.runs.push(run); },
  });
};
const run = (o = {}) => syncStations({ apiKey: 'SECRET-KEY', bbox: BBOX, now: new Date('2026-11-18T03:00:00Z'), sleep: async () => {}, ...o });

test('sync: обидва джерела → одна злита станція без дублів і лог на кожне джерело', async () => {
  const db = fakeDb();
  const out = await run({ fetchImpl: fakeFetch(), supabase: db });
  eq(out.ok, true);
  eq(db.upserts.length, 1); eq(db.upserts[0].source, 'merged'); eq(db.upserts[0].sources.length, 2);
  eq(db.upserts[0].updated_at, '2026-11-18T03:00:00.000Z');
  eq(db.runs.map((r) => r.source).sort(), ['ocm', 'osm']);
});

test('sync: OSM 503 тричі → помилка в run, OCM записано, нічого не деактивовано', async () => {
  const stale = { id: 'a', source: 'osm', external_id: 'node/9', sources: [{ source: 'osm', external_id: 'node/9' }], missed_runs: 2 };
  const db = fakeDb([stale]);
  const out = await run({ fetchImpl: fakeFetch({ osm: res(503, {}) }), supabase: db });
  eq(out.ok, false); eq(typeof out.results.osm.error, 'string');
  eq(db.upserts.length, 1); eq(db.deactivated, []); eq(db.missed, []);
});

test('sync: записи без координат чи поза BBOX рахуються в skipped', async () => {
  const far = { type: 'node', id: 9, lat: 52.23, lon: 21.01, tags: {} }; // Варшава — поза Україною
  const db = fakeDb();
  const out = await run({ fetchImpl: fakeFetch({ ocm: res(200, [OCM_POI, OCM_NO_COORDS]), osm: res(200, { elements: [far] }) }), supabase: db });
  eq(out.results.ocm.skipped, 1); eq(out.results.osm.skipped, 1); eq(db.upserts.length, 1);
});

test('sync: станція зникла з обох джерел — деактивується лише після 3 поспіль промахів', async () => {
  const gone = (n) => ({ id: 'g', source: 'ocm', external_id: '999', sources: [{ source: 'ocm', external_id: '999' }], missed_runs: n });
  const d1 = fakeDb([gone(0)]); await run({ fetchImpl: fakeFetch(), supabase: d1 });
  eq(d1.missed, [{ id: 'g', missed_runs: 1 }]); eq(d1.deactivated, []);
  const d3 = fakeDb([gone(2)]); await run({ fetchImpl: fakeFetch(), supabase: d3 });
  eq(d3.deactivated, ['g']);
});

test('sync: стара злита копія з тим самим джерелом деактивується одразу (без видимого дубліката)', async () => {
  const old = { id: 'old', source: 'ocm', external_id: '4242', sources: [{ source: 'ocm', external_id: '4242' }], missed_runs: 0 };
  const db = fakeDb([old]);
  await run({ fetchImpl: fakeFetch(), supabase: db });
  eq(db.deactivated, ['old']);
});

test('sync: ключ OCM іде в запит, але не потрапляє в текст помилки', async () => {
  const seen = [];
  const db = fakeDb();
  const out = await run({ fetchImpl: fakeFetch({ ocm: res(500, {}), seen }), supabase: db });
  eq(seen.some((u) => u.includes('key=SECRET-KEY')), true);
  eq(JSON.stringify(out).includes('SECRET-KEY'), false);
});

test('sync: OSM впав — злитий рядок з OCM+OSM не деактивується і не вважається дублікатом', async () => {
  const merged = { id: 'm', source: 'merged', external_id: 'ocm:4242', missed_runs: 0,
    sources: [{ source: 'ocm', external_id: '4242' }, { source: 'osm', external_id: 'node/123' }] };
  const db = fakeDb([merged]);
  await run({ fetchImpl: fakeFetch({ osm: res(503, {}) }), supabase: db });
  eq(db.deactivated, []);
});

test('sync: Overpass 200 з remark або порожнім списком — це помилка джерела, а не успіх', async () => {
  const osmRow = { id: 'o', source: 'osm', external_id: 'node/9', sources: [{ source: 'osm', external_id: 'node/9' }], missed_runs: 2 };
  for (const body of [{ elements: [], remark: 'runtime error: timeout' }, { elements: [] }]) {
    const db = fakeDb([osmRow]);
    const out = await run({ fetchImpl: fakeFetch({ osm: res(200, body) }), supabase: db });
    eq(typeof out.results.osm.error, 'string'); eq(db.deactivated, []); eq(db.missed, []);
  }
});

test('sync: збій Supabase не губить журнал запуску', async () => {
  const db = fakeDb();
  db.upsert = async () => { throw new Error('HTTP 500'); };
  const out = await run({ fetchImpl: fakeFetch(), supabase: db });
  eq(out.ok, false); eq(db.runs.length, 2); eq(db.runs.every((r) => /Supabase/.test(r.error)), true);
});

test('sync: запити до Overpass і OCM мають описовий User-Agent (без нього Overpass відповідає 406)', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url: String(url), init }); return String(url).includes('openchargemap') ? res(200, [OCM_POI]) : res(200, { elements: [OSM_NODE] }); };
  await run({ fetchImpl, supabase: fakeDb() });
  for (const c of calls) eq(/WattWay/.test(c.init?.headers?.['User-Agent'] ?? ''), true, c.url.slice(0, 30));
  eq(calls.find((c) => c.url.includes('overpass')).init.headers.Accept, 'application/json');
});

test('sync: уся Україна — OCM за кодом країни без прямокутника, Overpass по території UA', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url: String(url), body: String(init?.body ?? '') }); return String(url).includes('openchargemap') ? res(200, [OCM_POI]) : res(200, { elements: [OSM_NODE] }); };
  await run({ fetchImpl, supabase: fakeDb() });
  const ocm = calls.find((c) => c.url.includes('openchargemap')).url;
  eq([ocm.includes('countrycode=UA'), ocm.includes('boundingbox')], [true, false]);
  eq(decodeURIComponent(calls.find((c) => c.url.includes('overpass')).body).includes('area["ISO3166-1"="UA"]'), true);
});

test('fetchAllPages: читає сторінки, доки остання неповна', async () => {
  const { fetchAllPages } = await import('../scripts/sync-stations/paging.js');
  const sizes = [1000, 1000, 3];
  const ranges = [];
  const rows = await fetchAllPages(async (from, to) => { ranges.push([from, to]); return Array(sizes[ranges.length - 1]).fill(0); });
  eq([rows.length, ranges], [2003, [[0, 999], [1000, 1999], [2000, 2999]]]);
});

// n активних OSM-станцій у базі й k станцій у відповіді Overpass (рознесені, щоб не злилися).
const osmRows = (n, missed = 0) => Array.from({ length: n }, (_, i) => ({ id: `r${i}`, source: 'osm', external_id: `node/${1000 + i}`,
  sources: [{ source: 'osm', external_id: `node/${1000 + i}` }], missed_runs: missed }));
const osmElements = (k) => Array.from({ length: k }, (_, i) => ({ ...OSM_NODE, id: 1000 + i, lat: 48 + i * 0.05, lon: 30 }));

test('sync: джерело віддало підозріло мало станцій — нічого з нього не вимикаємо, run з помилкою', async () => {
  eq([MIN_YIELD, MIN_YIELD_BASELINE, OCM_LIMIT], [0.5, 20, 20000]);
  const db = fakeDb(osmRows(30, 2));
  const out = await run({ fetchImpl: fakeFetch({ osm: res(200, { elements: osmElements(1) }) }), supabase: db });
  eq(out.ok, false);
  eq(/підозріло мало/.test(out.results.osm.error ?? ''), true, out.results.osm.error);
  eq([db.deactivated, db.missed], [[], []]);
  eq(db.upserts.some((r) => r.sources.some((s) => s.source === 'osm')), true, 'нові станції все одно записано');
});

test('sync: перший запуск з порожньою базою — поріг не діє', async () => {
  const out = await run({ fetchImpl: fakeFetch(), supabase: fakeDb() });
  eq(out.ok, true);
});

test('sync: прийшла половина й більше — звичайна поведінка, зниклі отримують промах', async () => {
  const db = fakeDb(osmRows(30));
  const out = await run({ fetchImpl: fakeFetch({ osm: res(200, { elements: osmElements(20) }) }), supabase: db });
  eq(out.results.osm.error ?? null, null);
  eq(db.missed.length, 10);
});

test('sync: OCM віддав рівно ліміт — відповідь, імовірно, обрізана: нічого з OCM не вимикаємо, run з помилкою', async () => {
  const gone = { id: 'gone', source: 'ocm', external_id: '999999', sources: [{ source: 'ocm', external_id: '999999' }], missed_runs: 2 };
  const db = fakeDb([gone]);
  const seen = [];
  const out = await run({ ocmLimit: 2, fetchImpl: fakeFetch({ ocm: res(200, [OCM_POI, OCM_POI]), seen }), supabase: db });
  eq(seen.find((u) => u.includes('openchargemap')).includes('maxresults=2&'), true);
  eq(/ліміт/.test(out.results.ocm.error ?? ''), true, out.results.ocm.error);
  eq([db.deactivated, db.missed], [[], []]);
  eq(db.upserts.some((r) => r.sources.some((s) => s.source === 'ocm')), true, 'отримані станції все одно записано');
});
