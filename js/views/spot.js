// Картка точки — шлях Саші, частина 2.
import { nameInitial } from '../credentials.js';
import { h, stars, spotCover, formatDate, decimal } from '../ui.js';
import { withIcon } from '../icons.js';
import { t, tPlural } from '../i18n.js';
import { hostRating, ratingLabel } from '../trust.js';
import { openReport } from './report.js';
import { spotRating, isLiveInBlackout } from '../filters.js';
import { formatUAH, sessionCost } from '../pricing.js';
import { DEVICES, SOURCES, CONNECTORS, COMMERCIAL_PRICE, AREA_RADIUS_M } from '../data.js';
import { routeUrl, visibleSpots } from '../stations.js';
import { TILES, MAP_LIMITS, spotPin } from './map.js';
import { openBooking } from './booking.js';
import { hiddenNotice } from './hidden-notice.js';
import { hostContacts } from './host-contacts.js';
import { detailFacts, hostSince, sessionsLabel, channelLabels, availabilityLabel } from '../host-profile.js';

const EXAMPLE_KWH = 30;

function fact(label, value) {
  return h('div', { class: 'fact' }, h('span', { class: 'fact-label' }, label), h('span', { class: 'fact-value' }, value));
}

// Картка господаря реальної точки: верифікація, стаж, останні сесії, канали зв'язку й контакти
// (увійшлим — кнопкою «Показати контакти», див. host-contacts.js).
function hostCardLines(card, own, session, pilot, spotId) {
  if (!card) return [];
  return [
    card.verified && h('span', { class: 'verified-badge verified-host', title: t('WattWay перевірив особу господаря') }, `✓ ${t('Перевірений господар')}`),
    h('div', { class: 'muted' }, [hostSince(card.since), sessionsLabel(card.sessions, card.recentHours)].filter(Boolean).join(' · ')),
    hostContacts(card, {
      own,
      signedIn: session.getState().status === 'signedIn',
      reveal: pilot?.revealContacts ? () => pilot.revealContacts(spotId) : null,
      requireAuth: (reason) => session.requireAuth?.(() => {}, reason),
      // Сторінка перемальовується раз на хвилину: відкриті контакти тримаємо в самій картці.
      onRevealed: (contacts) => Object.assign(card, contacts),
    }),
    card.channels?.length ? h('div', { class: 'muted' }, t("Зв'язок: {channels}", { channels: channelLabels(card.channels).join(', ') })) : null,
  ];
}

// Карта «Розташування». Створюється один раз і лише переставляється при перемальовуванні сторінки
// (опитування раз на хвилину не перезавантажує тайли). Гостю — коло зони, а не точна точка.
function createLocationMap() {
  const el = h('div', { class: 'spot-location-map card', role: 'region', 'aria-label': t('Розташування точки на карті') });
  let map = null;
  let layer = null;
  let lastKey = '';
  return {
    el,
    update(spot) {
      if (!window.L) {
        el.replaceChildren(h('div', { class: 'map-fallback' }, h('b', {}, t('Карта недоступна — перевірте інтернет'))));
        return;
      }
      const zone = spot.pilot && !spot.exactLocation;
      if (!map) {
        map = L.map(el, { ...MAP_LIMITS, scrollWheelZoom: false });
        L.tileLayer(TILES.url, { attribution: TILES.attribution, maxZoom: 19 }).addTo(map);
        layer = L.layerGroup().addTo(map);
      }
      map.invalidateSize();
      const key = JSON.stringify([spot.lat, spot.lng, zone, spot.source, spot.pricePerKwh]);
      if (key === lastKey) return;
      lastKey = key;
      map.setView([spot.lat, spot.lng], zone ? 15 : 16, { animate: false });
      layer.clearLayers();
      if (zone) L.circle([spot.lat, spot.lng], { radius: AREA_RADIUS_M, className: 'spot-zone', interactive: false }).addTo(layer);
      else L.marker([spot.lat, spot.lng], { icon: spotPin(spot), keyboard: false, interactive: false }).addTo(layer);
    },
    destroy() { map?.remove(); map = null; },
  };
}

// Підпис під картою: що саме видно і коли відкриється точне місце.
function locationNote(spot, own) {
  if (!spot.pilot) return null;
  if (own) {
    return h('p', { class: 'hint' }, spot.exactLocation
      ? t('Ви бачите точне місце. Гості до підтвердження бронювання бачать лише зону ~{radius} м навколо нього.', { radius: AREA_RADIUS_M })
      : t('Гості бачать зону ~{radius} м. Точне місце гість побачить, коли ви підтвердите його бронювання.', { radius: AREA_RADIUS_M }));
  }
  if (spot.exactLocation) {
    return h('div', { class: 'location-exact' },
      h('p', { class: 'muted' }, t('Господар підтвердив ваше бронювання — показуємо точне місце.')),
      h('a', { class: 'btn btn-secondary btn-sm', href: routeUrl(spot), target: '_blank', rel: 'noopener' }, t('Прокласти маршрут')));
  }
  return h('p', { class: 'hint' },
    withIcon('lock', t('Точне місце господар відкриє після підтвердження бронювання. Зараз показуємо зону ~{radius} м, де розташована точка.', { radius: AREA_RADIUS_M })));
}

function renderSpot(spot, host, { blackout, spots }, store, session, userHistory, pilot, card, locationMap) {
  const hostName = card?.name ?? spot.hostName ?? host.name;
  const now = spot.pilot
    ? new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Kyiv' }))
    : new Date();
  // Справжній момент часу: availabilityLabel сам переводить його в київський (now вище зсунутий для вікна бронювання).
  const availability = availabilityLabel(spot, new Date());
  const own = spot.pilot && spot.ownerId === session.getState().user?.uid;
  const rating = spotRating(spot);
  const dark = blackout && !isLiveInBlackout(spot);
  const book = () => session.requireAuth(() => openBooking(spot, store, { session, userHistory, pilot, now }), t('Увійдіть, щоб забронювати зарядку'));
  const here = sessionCost(EXAMPLE_KWH, spot.pricePerKwh).total;
  const commercial = EXAMPLE_KWH * COMMERCIAL_PRICE;
  const deviceLabels = DEVICES.filter((d) => spot.devices.includes(d.id)).map((d) => t(d.label)).join(', ');

  return h('div', { class: 'container spot-page' },
    own && spot.hiddenAt
      ? h('a', { class: 'back-link', href: '#/host' }, `← ${t('До моїх точок')}`)
      : h('a', { class: 'back-link', href: '#/map' }, `← ${t('До карти')}`),
    own && spot.hiddenAt && hiddenNotice(spot, pilot),
    h('div', { class: 'spot-head' },
      h('div', {},
        h('h1', { class: 'spot-name' }, t(spot.title)),
        spot.verified && h('span', { class: 'verified-badge', title: t('WattWay перевірив точку на місці') }, `✓ ${t('Перевірена точка')}`),
        h('p', { class: 'spot-sub' },
          spot.reviews.length || spot.reviewsUnavailable ? stars(rating, spot.reviews.length) : h('span', { class: 'new-badge' }, ratingLabel(null, 0, 'spot')), ' · ', t(spot.district), ' · ',
          h('span', { class: `source-badge source-${spot.source}` }, withIcon(SOURCES[spot.source].icon, t(SOURCES[spot.source].label), { size: 14 }))))),
    h('img', { class: 'spot-hero', src: spotCover(spot), alt: '' }),

    h('div', { class: 'spot-grid' },
      h('div', { class: 'spot-main' },
        h('div', { class: 'host-row' },
          card?.photo
            ? h('img', { class: 'avatar avatar-photo', src: card.photo, alt: t('Фото господаря {name}', { name: t(hostName) }) })
            : h('span', { class: 'avatar' }, nameInitial(t(hostName))),
          h('div', {},
            h('b', {}, t('Господар — {name}', { name: t(hostName) })),
            spot.pilot && !spot.reviewsUnavailable && h('div', { class: 'muted' }, (() => { const r = hostRating(spots, spot.ownerId); return `${ratingLabel(r.avg, r.count, 'host')}${r.count ? ` ${t('про господаря')}` : ''}`; })()),
            host && h('div', { class: 'muted' },
              t('{count} {charges} · на WattWay з {year} року', { count: host.chargesCount, charges: tPlural(host.chargesCount, ['зарядка', 'зарядки', 'зарядок']), year: host.sinceYear })),
            ...hostCardLines(card, own, session, pilot, spot.id))),

        h('div', { class: 'facts' },
          fact(t('Джерело енергії'), withIcon(SOURCES[spot.source].icon, t(SOURCES[spot.source].label), { size: 14 })),
          fact(t('Потужність'), t('{power} кВт', { power: decimal(spot.powerKw) })),
          fact(t('Підключення'), t(CONNECTORS[spot.connector])),
          fact(t('Пристрої'), deviceLabels),
          fact(t('Графік'), t('щодня {from}–{to}', { from: spot.schedule.from, to: spot.schedule.to })),
          fact(t('Під час блекауту'), spot.pilot ? t('Уточніть у господаря') : isLiveInBlackout(spot) ? t('працює ще ~{hours} год', { hours: spot.blackoutHours }) : t('не працює без світла')),
          ...detailFacts(spot.details).map(([label, value]) => fact(label, value))),
        spot.details?.description && h('div', { class: 'spot-terms' }, h('h2', { class: 'reviews-title' }, t('Про станцію')), h('p', {}, spot.details.description)),
        spot.details?.terms && h('div', { class: 'spot-terms' }, h('h2', { class: 'reviews-title' }, t('Умови зарядки')), h('p', {}, spot.details.terms)),
        h('div', { class: 'spot-location' },
          h('h2', { class: 'reviews-title' }, t('Розташування')),
          h('p', { class: 'muted' }, t(spot.district)),
          locationMap.el,
          locationNote(spot, own)),

        h('h2', { class: 'reviews-title' }, t('Відгуки')),
        spot.reviewsUnavailable && h('p', { role: 'status' }, t('Не вдалося завантажити відгуки. Повторна спроба відбудеться автоматично.')),
        !spot.reviewsUnavailable && !spot.reviews.length && h('p', { class: 'muted' }, t('Відгуків ще немає. Після завершення зарядки гість може залишити відгук у чаті бронювання.')),
        h('div', { class: 'reviews' }, spot.reviews.map((r) =>
          h('div', { class: 'review' },
            h('div', { class: 'review-head' },
              h('span', { class: 'avatar avatar-sm' }, nameInitial(t(r.author))),
              h('b', {}, t(r.author)),
              h('span', { class: 'review-stars', 'aria-label': t('{stars} з 5', { stars: r.stars }) }, '★'.repeat(r.stars) + '☆'.repeat(5 - r.stars)),
              h('span', { class: 'muted' }, formatDate(r.date))),
            h('p', {}, t(r.text)))))),

      h('aside', { class: 'book-card card' },
        h('div', { class: 'book-price' }, h('b', {}, formatUAH(spot.pricePerKwh)), ` / ${t('кВт·год')}`),
        h('div', { class: 'compare' },
          h('div', { class: 'compare-row' }, h('span', {}, t('{kwh} кВт·год тут', { kwh: EXAMPLE_KWH })), h('b', {}, formatUAH(here))),
          h('div', { class: 'compare-row muted' }, h('span', {}, t('на комерційній (~{price} грн)', { price: COMMERCIAL_PRICE })), h('s', {}, formatUAH(commercial))),
          h('div', { class: 'compare-save' }, t('Економія {amount}', { amount: formatUAH(commercial - here) }))),
        dark
          ? h('div', { class: 'alert alert-dark' }, h('b', {}, withIcon('zap', t('Немає світла'))), h('span', {}, t('Ця точка живиться від мережі — бронювання недоступне під час блекауту.')))
          : h('p', { class: availability.state === 'open' ? 'open-now' : 'muted' }, availability.text),
        h('button', { type: 'button', class: 'btn btn-primary btn-lg btn-block', disabled: dark || own,
          onclick: book }, own ? t('Ваша точка') : t('Забронювати')),
        h('p', { class: 'book-note muted' }, spot.pilot
          ? t('Запит підтверджує господар. Онлайн-оплати поки немає — про оплату домовляєтеся з господарем у чаті.')
          : withIcon('flask', t('Демо-режим: оплата лише імітується, справжні гроші не списуються.'))),
        spot.pilot && !own && h('button', { type: 'button', class: 'btn btn-ghost btn-sm report-link',
          onclick: () => openReport({ targetType: 'spot', targetId: spot.id, title: spot.title }, session) }, t('Повідомити про проблему')))),

    // На телефоні — закріплена над вкладками смужка замість картки бронювання.
    h('div', { class: 'book-bar' },
      h('div', { class: 'book-bar-price' },
        h('span', {}, h('b', {}, formatUAH(spot.pricePerKwh)), ` / ${t('кВт·год')}`),
        dark && h('span', { class: 'book-bar-note' }, withIcon('zap', t('Немає світла')))),
      h('button', { type: 'button', class: 'btn btn-primary', disabled: dark || own, onclick: book }, own ? t('Ваша точка') : t('Забронювати'))));
}

export function render({ id }, root, store, session, userHistory, pilot) {
  let card = null;
  let gone = false;
  // Картку господаря тягнемо окремо: контакти залежать від того, хто дивиться (і чи є бронювання).
  async function loadCard() {
    if (!pilot?.hostCard || !/^[0-9a-f-]{36}$/i.test(id)) return;
    const next = await pilot.hostCard(id);
    if (gone) return;
    card = next;
    update();
  }
  const locationMap = createLocationMap();
  function update() {
    const state = store.getState();
    const { status } = session.getState();
    // Приховану модератором точку на карті не показуємо, але господар відкриває її сторінку з кабінету.
    const found = state.spots.find((s) => s.id === id) ?? pilot?.ownSpots?.().find((s) => s.id === id && s.hiddenAt);
    // Демо-точку (стару закладку чи посилання) відкриваємо лише в демо-режимі.
    const spot = found && visibleSpots([found], status).length ? found : null;
    if (!spot) {
      if ((/^[0-9a-f-]{36}$/i.test(id) && !state.pilotReady) || (found && status === 'loading')) {
        root.replaceChildren(h('p', { class: 'container muted' }, t('Завантаження точки…')));
        return;
      }
      location.replace('#/map');
      return;
    }
    const host = state.hosts.find((x) => x.id === spot.hostId);
    root.replaceChildren(renderSpot(spot, host, state, store, session, userHistory, pilot, card, locationMap));
    locationMap.update(spot);
  }
  update();
  void loadCard();
  if (visibleSpots(store.getState().spots, session.getState().status).some((s) => s.id === id)) userHistory?.recordSpot(id);
  const offStore = store.subscribe(update);
  // Власні приховані точки живуть лише в pilot (у store їх немає) — оновлюємо сторінку і з нього.
  // Лише коли точки немає в store: інакше зайві перемальовування щохвилини.
  const offPilot = pilot?.subscribe?.(() => { if (!store.getState().spots.some((s) => s.id === id)) update(); }) ?? (() => {});
  // Увійшли чи вийшли — контакти могли стати доступними або навпаки.
  let account = session.getState().user?.uid;
  const offSession = session.subscribe(() => {
    if (session.getState().user?.uid !== account) { account = session.getState().user?.uid; card = null; void loadCard(); }
    update();
  });
  return () => { gone = true; offStore(); offPilot(); offSession(); locationMap.destroy(); };
}

