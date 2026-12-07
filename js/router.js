import { t } from './i18n.js';
// Хеш-маршрутизація: '#/spot/3' → routes['/spot/:id']({ id: '3' }, root).
export function currentPath() {
  return location.hash.replace(/^#/, '') || '/';
}

// Повертає { refresh, stop }: refresh перемальовує поточну сторінку (напр., після зміни мови),
// не міняючи адреси й прокрутки; stop знімає слухача (для тестів).
export function startRouter(routes, root, { onChange } = {}) {
  const table = Object.entries(routes).map(([pattern, view]) => ({
    re: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`),
    view,
  }));
  let cleanup = null;

  function render({ scroll }) {
    const path = currentPath();
    const hit = table.map((r) => ({ view: r.view, m: path.match(r.re) })).find((x) => x.m);
    if (!hit) {
      location.replace('#/map');
      return;
    }
    // Обнуляємо до виклику: збій прибирання не повинен повторюватися на кожному наступному переході.
    const done = cleanup;
    cleanup = null;
    try { if (typeof done === 'function') done(); } catch (error) { console.error(error); }
    root.replaceChildren();
    if (scroll) window.scrollTo(0, 0);
    try {
      cleanup = hit.view(hit.m.groups ?? {}, root);
    } catch (error) {
      // Збій однієї сторінки не лишає порожній екран: показуємо повідомлення і посилання на карту.
      console.error(error);
      const box = document.createElement('div');
      box.className = 'container';
      box.setAttribute('role', 'alert');
      const text = document.createElement('p');
      text.textContent = t('Щось пішло не так. Спробуйте оновити сторінку.');
      const link = document.createElement('a');
      link.href = '#/map';
      link.className = 'btn btn-secondary btn-sm';
      link.textContent = t('На карту');
      box.append(text, link);
      root.replaceChildren(box);
    }
    onChange?.(path);
  }

  const handle = () => render({ scroll: true });
  window.addEventListener('hashchange', handle);
  handle();
  return {
    refresh: () => render({ scroll: false }),
    stop: () => window.removeEventListener('hashchange', handle),
  };
}
