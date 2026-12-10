import { test, eq } from './runner.js';

// Справжня статична сторінка в iframe з підміненим сховищем: скрипт js/seo-prefs.js уже підключений у ній.
async function loadPage(path) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:absolute;left:-9999px;width:800px;height:600px';
  document.body.append(frame);
  await new Promise((resolve) => { frame.onload = resolve; frame.src = path; });
  return frame;
}

const fakeStorage = (data) => ({ getItem: (k) => (k in data ? data[k] : null) });

test('статична сторінка: підключає js/seo-prefs.js і без вибору лишається світлою й українською', async () => {
  const frame = await loadPage('../about/index.html');
  try {
    const doc = frame.contentDocument;
    const api = frame.contentWindow.WattWaySeoPrefs;
    eq(typeof api?.apply, 'function');
    api.apply(doc, fakeStorage({}));
    eq([doc.body.classList.contains('blackout'), doc.documentElement.lang, doc.querySelector('#footer-support-title').textContent], [false, 'uk', 'Підтримка']);
  } finally { frame.remove(); }
});

test('статична сторінка: темна тема й англійська з застосунку — шапка, крихти й футер без українських слів', async () => {
  const frame = await loadPage('../about/index.html');
  try {
    const doc = frame.contentDocument;
    frame.contentWindow.WattWaySeoPrefs.apply(doc, fakeStorage({ 'energist-demo-v1': JSON.stringify({ blackout: true }), 'wattway-lang': 'en' }));
    eq([doc.body.classList.contains('blackout'), doc.documentElement.lang], [true, 'en']);
    const chrome = [...doc.querySelectorAll('.site-header, .site-footer, .seo-crumbs li:not([aria-current])')];
    const text = chrome.map((el) => el.textContent).join(' ');
    const labels = [...doc.querySelectorAll('.site-header [aria-label], .site-footer [aria-label], .seo-crumbs')].map((el) => el.getAttribute('aria-label')).join(' ');
    eq(`${text} ${labels}`.match(/[а-яіїєґ]+/gi), null);
    eq(doc.querySelector('#footer-support-title').textContent, 'Support');
    // Текст статті не перекладається — його індексує Google.
    eq(doc.querySelector('h1').textContent, 'Про WattWay');
  } finally { frame.remove(); }
});

test('статична сторінка: зіпсоване сховище не ламає сторінку', async () => {
  const frame = await loadPage('../about/index.html');
  try {
    const doc = frame.contentDocument;
    frame.contentWindow.WattWaySeoPrefs.apply(doc, { getItem: () => { throw new Error('blocked'); } });
    frame.contentWindow.WattWaySeoPrefs.apply(doc, fakeStorage({ 'energist-demo-v1': '{not json' }));
    eq([doc.body.classList.contains('blackout'), doc.documentElement.lang], [false, 'uk']);
  } finally { frame.remove(); }
});
