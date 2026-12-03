// Поле пошуку точок з підказками: нещодавні запити й переглянуті точки.
import { h } from '../ui.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { recentQueries, recentSpots } from '../history.js';
import { normalizeQuery } from '../filters.js';
import { visibleSpots } from '../stations.js';

export function searchBox(store, userHistory, session = null) {
  const input = h('input', {
    type: 'search', class: 'input search-input', placeholder: t('Район або назва точки'),
    'aria-label': t('Пошук точок'), autocomplete: 'off', enterkeyhint: 'search',
  });
  const clear = h('button', { type: 'button', class: 'search-clear', 'aria-label': t('Очистити пошук'), hidden: true }, icon('x', { size: 16 }));
  const panel = h('div', { class: 'search-panel card', hidden: true });
  const el = h('div', { class: 'search' }, h('span', { class: 'search-icon', 'aria-hidden': 'true' }, icon('search', { size: 18 })), input, clear, panel);
  let focused = false;

  const apply = (q) => store.setFilters({ query: q });
  const save = (q) => { if (q.trim()) userHistory.recordQuery(q); };
  const close = () => { focused = false; panel.hidden = true; };
  const isPhone = () => window.matchMedia('(max-width: 768px)').matches;

  function choose(q) {
    input.value = q;
    clear.hidden = !q;
    apply(q);
    save(q);
    close();
    input.blur();
  }

  function draw() {
    if (!focused) return close();
    const { status, searches } = userHistory.getState();
    const typed = normalizeQuery(input.value);
    const queries = recentQueries(searches).filter((q) => !typed || normalizeQuery(q).includes(typed));
    // Нещодавні — лише ті точки, які людина зараз може відкрити (без демо поза демо-режимом).
    const spots = typed ? [] : recentSpots(searches,
      session ? visibleSpots(store.getState().spots, session.getState().status) : store.getState().spots);
    const sections = [];

    if (status === 'off' && !typed) {
      sections.push(h('p', { class: 'search-hint muted' }, t('Увійдіть, щоб зберігати історію пошуку')));
    }
    if (queries.length) {
      sections.push(h('div', { class: 'search-section' },
        h('div', { class: 'search-head' }, h('span', {}, t('Нещодавні пошуки')),
          h('button', { type: 'button', class: 'link-btn', onclick: () => { userHistory.clearQueries(); input.focus(); } }, t('Очистити'))),
        queries.map((q) => h('div', { class: 'search-item' },
          h('button', { type: 'button', class: 'search-pick', onclick: () => choose(q) }, icon('history', { size: 16 }), q),
          h('button', { type: 'button', class: 'search-remove', 'aria-label': t('Видалити «{query}» з історії', { query: q }),
            onclick: () => { userHistory.removeQuery(q); input.focus(); } }, icon('x', { size: 16 }))))));
    }
    if (spots.length) {
      sections.push(h('div', { class: 'search-section' },
        h('div', { class: 'search-head' }, h('span', {}, t('Нещодавно переглянуті'))),
        spots.map((s) => h('a', { class: 'search-pick', href: `#/spot/${s.id}`, onclick: close },
          icon('map-pin', { size: 16 }), h('span', {}, t(s.title), h('small', { class: 'muted' }, ` · ${t(s.district)}`))))));
    }
    panel.replaceChildren(...sections);
    panel.hidden = sections.length === 0;
  }

  input.addEventListener('focus', () => {
    focused = true;
    draw();
    // На телефоні клавіатура закриває низ екрана — піднімаємо поле нагору, щоб підказки були видні.
    if (isPhone()) setTimeout(() => el.scrollIntoView({ block: 'start' }), 300);
  });
  input.addEventListener('input', () => { clear.hidden = !input.value; apply(input.value); draw(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); save(input.value); close(); input.blur(); }
    if (e.key === 'Escape') { close(); input.blur(); }
  });
  clear.addEventListener('click', () => { input.value = ''; clear.hidden = true; apply(''); input.focus(); });

  // Закриваємо підказки кліком поза полем.
  const onOutside = (e) => { if (!el.contains(e.target)) close(); };
  document.addEventListener('pointerdown', onOutside);
  const unsubscribe = userHistory.subscribe(draw);

  return {
    el,
    // Синхронізація з фільтрами (напр., «Скинути фільтри» очистило запит).
    update(filters) {
      if (document.activeElement !== input && input.value !== filters.query) input.value = filters.query;
      clear.hidden = !input.value;
    },
    destroy() {
      document.removeEventListener('pointerdown', onOutside);
      unsubscribe();
    },
  };
}
