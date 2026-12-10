// Статичні сторінки для пошуковиків (scripts/seo/build.mjs) — українською й світлі. Цей скрипт переносить на них
// вибір, зроблений у застосунку: темну тему (js/store.js, поле blackout) і мову (js/i18n.js). Англійською
// перекладаються лише шапка, «крихти» й футер — текст статей лишається українським, його й індексує Google.
// Звичайний (не модульний) скрипт наприкінці <body>: виконується до першого малювання, тож сторінка не блимає.
(function () {
  var STORE_KEY = 'energist-demo-v1';
  var LANG_KEY = 'wattway-lang';

  // Тексти шапки, «крихт» і футера (scripts/seo/build.mjs: NAV, FOOTER_LINKS, crumbs, підпис про дані).
  var EN = {
    'Wattway — на головну': 'Wattway — home',
    'Розділи': 'Sections',
    'Розділи сайту': 'Site sections',
    'Навігація': 'Breadcrumbs',
    'Карта': 'Map',
    'Зарядні станції': 'Charging stations',
    'Зарядні станції України': 'Charging stations in Ukraine',
    'Власникам станцій': 'For station owners',
    'Як це працює': 'How it works',
    'Як працює WattWay': 'How WattWay works',
    'Питання': 'FAQ',
    'Поширені запитання': 'FAQ',
    'Питання й відповіді': 'Questions and answers',
    'Блог': 'Blog',
    'Про нас': 'About',
    'Контакти': 'Contacts',
    'Головна': 'Home',
    'Підтримка': 'Support',
    'WattWay · Вінниця, 2026. Дані публічних станцій: ©': 'WattWay · Vinnytsia, 2026. Public station data: ©',
    'учасники OpenStreetMap': 'OpenStreetMap contributors',
  };

  function read(storage, key) {
    try { return storage ? storage.getItem(key) : null; } catch (e) { return null; }
  }

  function translate(doc) {
    var roots = doc.querySelectorAll('.site-header, .seo-crumbs, .site-footer');
    for (var i = 0; i < roots.length; i++) {
      var walker = doc.createTreeWalker(roots[i], NodeFilter.SHOW_TEXT);
      for (var node = walker.nextNode(); node; node = walker.nextNode()) {
        var raw = node.nodeValue;
        var key = raw.trim();
        if (EN[key]) node.nodeValue = raw.replace(key, EN[key]);
      }
      var labelled = roots[i].querySelectorAll('[aria-label]');
      var all = [roots[i]].concat(Array.prototype.slice.call(labelled));
      for (var j = 0; j < all.length; j++) {
        var label = all[j].getAttribute('aria-label');
        if (label && EN[label]) all[j].setAttribute('aria-label', EN[label]);
      }
    }
    doc.documentElement.lang = 'en';
  }

  function apply(doc, storage) {
    var state = null;
    try { state = JSON.parse(read(storage, STORE_KEY)); } catch (e) { state = null; }
    var dark = Boolean(state && state.blackout);
    doc.body.classList.toggle('blackout', dark);
    if (dark) {
      var theme = doc.querySelector('meta[name="theme-color"]');
      if (theme) theme.setAttribute('content', '#111C33');
    }
    if (read(storage, LANG_KEY) === 'en') translate(doc);
  }

  var storage = null;
  try { storage = window.localStorage; } catch (e) { storage = null; }
  window.WattWaySeoPrefs = { apply: apply, EN: EN };
  if (document.body && document.body.classList.contains('seo-page')) apply(document, storage);
})();
