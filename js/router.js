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
    if (typeof cleanup === 'function') cleanup();
    root.replaceChildren();
    if (scroll) window.scrollTo(0, 0);
    cleanup = hit.view(hit.m.groups ?? {}, root);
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
