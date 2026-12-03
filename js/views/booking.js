// Модалка бронювання: час → підтвердження → зарядка (симуляція) → оплата → відгук.
import { h, openModal, formatDate, decimal } from '../ui.js';
import { icon, withIcon } from '../icons.js';
import { t } from '../i18n.js';
import { notify } from '../notifications.js';
import { bookingRequestError } from '../booking-errors.js';
import { availableStarts } from '../filters.js';
import { estimateKwh, holdAmount, sessionCost, savingsVsCommercial, formatUAH, formatKwh, round2 } from '../pricing.js';
import { DEVICES, SIM_DURATION_MS, COMMERCIAL_PRICE, COMMISSION, isoDay } from '../data.js';
import { calendarDays, freeStarts, maxHoursFrom, dayStatus, isoWeekday, DAY_STATUS_LABEL } from '../calendar.js';

const WEEKDAYS = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'нд'];

const STEPS = ['Час', 'Підтвердження', 'Зарядка', 'Оплата', 'Відгук'];
const MAX_HOURS = 6;

const hourOf = (hhmm) => Number(hhmm.split(':')[0]);
const pad = (n) => String(n).padStart(2, '0');
const endTime = (start, hours) => `${pad(hourOf(start) + hours)}:00`;
const dayLabel = (day) => (day === 'today' ? t('Сьогодні') : t('Завтра'));
const simClock = (minutes) => `${Math.floor(minutes / 60)}:${pad(Math.floor(minutes % 60))}`;

function progress(active) {
  return h('ol', { class: 'wizard-steps' }, STEPS.map((label, i) =>
    h('li', { class: i < active ? 'done' : i === active ? 'active' : '' }, h('span', {}, i + 1), t(label))));
}

function row(label, value, cls = '') {
  return h('div', { class: `sum-row ${cls}` }, h('span', {}, label), h('b', {}, value));
}

export function openBooking(spot, store, { now = new Date(), session, userHistory, pilot } = {}) {
  const todayStarts = availableStarts(spot.schedule, 'today', now);
  const sel = {
    device: spot.devices[0],
    day: todayStarts.length ? 'today' : 'tomorrow',
    start: null,
    hours: 2,
    date: null, // для приватних точок — вибрана дата YYYY-MM-DD у 30-денному календарі
  };
  // Доступність приватної точки з сервера: null — ще вантажиться, 'error' — не вдалося.
  let avail = spot.pilot ? null : { busy: [], daysOff: [] };
  const days = spot.pilot ? calendarDays(now) : [];
  const statusOf = (day) => dayStatus(day, spot, avail, now);
  const hostName = spot.hostName ?? store.getState().hosts.find((x) => x.id === spot.hostId)?.name ?? t('господар');
  const userName = session?.currentName();
  let booking = null;
  let step = 0;
  let shownStep = -1;
  let rafId = null;
  let currentKwh = 0;

  const modal = openModal(h('div'), {
    className: 'modal-wide',
    onClose() {
      if (step === 2) finishCharging(); // закрили посеред зарядки — платимо за вже отримане
      cancelAnimationFrame(rafId);
    },
  });

  const starts = () => (spot.pilot
    ? (sel.date ? freeStarts(sel.date, spot, avail.busy, now) : [])
    : availableStarts(spot.schedule, sel.day, now));
  const maxHours = () => (spot.pilot
    ? maxHoursFrom(sel.date, sel.start, spot, avail.busy, MAX_HOURS)
    : Math.max(1, Math.min(MAX_HOURS, hourOf(spot.schedule.to) - hourOf(sel.start))));
  const whenLabel = () => (spot.pilot ? formatDate(sel.date) : dayLabel(sel.day));

  async function loadAvailability() {
    avail = null;
    show(h('div', { class: 'wizard-body' }, h('p', { class: 'muted' }, t('Перевіряємо вільний час…'))));
    try {
      avail = await pilot.availability(spot.id, days[0], days.at(-1));
    } catch {
      avail = 'error';
      show(h('div', { class: 'wizard-body' },
        h('h2', {}, t('Не вдалося завантажити календар')),
        h('p', {}, t("Перевірте з'єднання й спробуйте ще раз.")),
        h('div', { class: 'wizard-actions' },
          h('button', { type: 'button', class: 'btn btn-primary', onclick: loadAvailability }, t('Спробувати ще раз')))));
      return;
    }
    if (!sel.date || statusOf(sel.date) !== 'open') sel.date = days.find((d) => statusOf(d) === 'open') ?? null;
    stepTime();
  }

  function dayStrip() {
    return h('div', { class: 'day-strip', role: 'listbox', 'aria-label': t('Дата') }, days.map((d) => {
      const status = statusOf(d);
      return h('button', { type: 'button', role: 'option', 'aria-selected': String(sel.date === d),
        class: `day-cell day-${status}${sel.date === d ? ' active' : ''}`, disabled: status !== 'open',
        title: t(DAY_STATUS_LABEL[status]), onclick: () => { sel.date = d; sel.start = null; stepTime(); } },
        h('span', { class: 'day-wd' }, t(WEEKDAYS[isoWeekday(d) - 1])),
        h('b', {}, String(Number(d.slice(8, 10)))),
        h('span', { class: 'day-state' }, status === 'open' ? '' : t(DAY_STATUS_LABEL[status])));
    }));
  }

  function show(content) {
    // Анімуємо лише перехід на новий крок, а не кожен клік усередині кроку.
    const entering = step !== shownStep;
    shownStep = step;
    modal.setContent(h('div', { class: `wizard${entering ? ' wizard-enter' : ''}` },
      h('p', { class: 'eyebrow' }, t(spot.title)),
      !spot.pilot && progress(step),
      content));
  }

  // ---- Крок 1: час ----
  function stepTime() {
    step = 0;
    const list = starts();
    if (!list.length) {
      show(h('div', { class: 'wizard-body' },
        spot.pilot && h('div', { class: 'field' }, h('span', { class: 'field-label' }, t('День')), dayStrip()),
        h('h2', {}, t('Немає вільного часу')),
        h('p', {}, spot.pilot
          ? t('На найближчі 30 днів вільного часу немає: точка на паузі, у вихідних або повністю заброньована.')
          : t('Господар приймає з {from} до {to} — у цей проміжок не вміщується жодна година зарядки.', { from: spot.schedule.from, to: spot.schedule.to })),
        h('div', { class: 'wizard-actions' }, h('button', { type: 'button', class: 'btn btn-primary', onclick: () => modal.close() }, t('Зрозуміло')))));
      return;
    }
    if (!list.includes(sel.start)) sel.start = list[0];
    sel.hours = Math.min(sel.hours, maxHours());
    const kwh = estimateKwh(spot.powerKw, sel.hours, sel.device);
    const choice = (label, active, onclick, disabled = false) =>
      h('button', { type: 'button', class: `chip${active ? ' active' : ''}`, onclick, disabled }, label);

    show(h('div', { class: 'wizard-body' },
      h('h2', {}, t('Коли заряджаємось?')),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, t('Пристрій')),
        h('div', { class: 'chips' }, DEVICES.filter((d) => spot.devices.includes(d.id)).map((d) =>
          choice(t(d.label), sel.device === d.id, () => { sel.device = d.id; stepTime(); })))),
      spot.pilot && h('div', { class: 'field' }, h('span', { class: 'field-label' }, t('День')), dayStrip()),
      !spot.pilot && h('div', { class: 'field' }, h('span', { class: 'field-label' }, t('День')),
        h('div', { class: 'chips' },
          choice(`${t('Сьогодні')}, ${formatDate(isoDay(0, now))}`, sel.day === 'today', () => { sel.day = 'today'; stepTime(); }, !todayStarts.length),
          choice(`${t('Завтра')}, ${formatDate(isoDay(1, now))}`, sel.day === 'tomorrow', () => { sel.day = 'tomorrow'; stepTime(); })),
        !todayStarts.length && h('p', { class: 'hint' }, t('На сьогодні вільних слотів уже немає (працює {from}–{to}) — бронюємо на завтра.', { from: spot.schedule.from, to: spot.schedule.to }))),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, t('Початок')),
        h('div', { class: 'chips slots' }, list.map((t) =>
          choice(t, sel.start === t, () => { sel.start = t; stepTime(); })))),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, t('Тривалість')),
        h('div', { class: 'stepper' },
          h('button', { type: 'button', class: 'stepper-btn', 'aria-label': t('Менше'), disabled: sel.hours <= 1,
            onclick: () => { sel.hours--; stepTime(); } }, '−'),
          h('span', { class: 'stepper-value' }, t('{hours} год · до {end}', { hours: sel.hours, end: endTime(sel.start, sel.hours) })),
          h('button', { type: 'button', class: 'stepper-btn', 'aria-label': t('Більше'), disabled: sel.hours >= maxHours(),
            onclick: () => { sel.hours++; stepTime(); } }, '+'))),
      h('div', { class: 'estimate' },
        h('span', {}, t('≈ {kwh} за {power} кВт', { kwh: formatKwh(kwh), power: decimal(spot.powerKw) })),
        h('b', {}, t('до {amount}', { amount: formatUAH(holdAmount(kwh, spot.pricePerKwh)) }))),
      h('div', { class: 'wizard-actions' },
        h('button', { type: 'button', class: 'btn btn-primary btn-lg', onclick: stepConfirm }, t('Далі')))));
  }

  // ---- Крок 2: підтвердження ----
  function stepConfirm() {
    step = 1;
    const kwh = estimateKwh(spot.powerKw, sel.hours, sel.device);
    const hold = holdAmount(kwh, spot.pricePerKwh);
    // Помилка запиту — у самому вікні: дзвіночок у шапці закритий модалкою.
    const requestError = h('p', { class: 'field-error form-error', role: 'alert', hidden: true });
    show(h('div', { class: 'wizard-body' },
      h('h2', {}, t('Перевірте бронювання')),
      h('div', { class: 'summary' },
        row(t('Точка'), `${t(spot.title)}, ${t(spot.district)}`),
        row(t('Пристрій'), t(DEVICES.find((d) => d.id === sel.device).label)),
        row(t('Коли'), `${whenLabel()}, ${sel.start}–${endTime(sel.start, sel.hours)}`),
        row(t('Очікувано'), formatKwh(kwh)),
        row(t('Ціна'), `${formatUAH(spot.pricePerKwh)} / ${t('кВт·год')}`)),
      spot.pilot && h('p', { class: 'muted' },
        t('Онлайн-оплати поки немає: про оплату домовляєтеся з господарем у чаті. Точне місце точки відкриється, щойно господар підтвердить запит.')),
      !spot.pilot && h('div', { class: 'secure' },
        h('span', { class: 'secure-icon' }, icon('lock', { size: 24 })),
        h('div', {},
          h('b', {}, t('Безпечна угода')),
          h('p', {}, t('{amount} буде заморожено на картці. Спишемо лише за фактично отриману енергію, різницю повернемо одразу після зарядки.', { amount: formatUAH(hold) })))),
      requestError,
      h('div', { class: 'wizard-actions' },
        h('button', { type: 'button', class: 'btn btn-ghost', onclick: stepTime }, `← ${t('Назад')}`),
        spot.pilot && h('button', { type: 'button', class: 'btn btn-primary btn-lg', async onclick(e) {
          const button = e.currentTarget;
          button.disabled = true;
          requestError.hidden = true;
          try {
            await pilot.request(spot.id, { device: sel.device, start: sel.start, hours: sel.hours, date: sel.date });
            modal.close();
            notify(t('Запит надіслано. Статус — у «Мої бронювання».'), { href: '#/bookings' });
          } catch (error) {
            if (error.code === '23P01') { // інший гість щойно забронював цей час
              notify(t('Цей час щойно зайняли — оберіть інший.'), { kind: 'error' });
              await loadAvailability();
              return;
            }
            requestError.textContent = bookingRequestError(error);
            requestError.hidden = false;
          } finally { button.disabled = false; }
        } }, t('Надіслати запит')),
        !spot.pilot && h('button', { type: 'button', class: 'btn btn-primary btn-lg', onclick: () => {
          booking = store.createBooking({ spotId: spot.id, ...sel, guestName: userName });
          stepCharging();
        } }, t('Підтвердити і заморозити {amount}', { amount: formatUAH(hold) })))));
  }

  // ---- Крок 3: зарядка ----
  function stepCharging() {
    step = 2;
    store.startCharging(booking.id);
    const totalMin = sel.hours * 60;
    const fill = h('div', { class: 'battery-fill' });
    const pct = h('span', { class: 'battery-pct' }, '0%');
    const kwhEl = h('b', {}, formatKwh(0));
    const costEl = h('b', {}, formatUAH(0));
    const clock = h('b', {}, `0:00 / ${simClock(totalMin)}`);

    show(h('div', { class: 'wizard-body' },
      h('h2', {}, withIcon('zap', t('Заряджається…'), { size: 24 })),
      h('div', { class: 'battery' }, h('div', { class: 'battery-body' }, fill, pct), h('div', { class: 'battery-cap' })),
      h('div', { class: 'meters' },
        h('div', { class: 'meter' }, h('span', {}, t('Отримано')), kwhEl),
        h('div', { class: 'meter' }, h('span', {}, t('До сплати')), costEl),
        h('div', { class: 'meter' }, h('span', {}, t('Час сесії')), clock)),
      h('p', { class: 'hint' }, t('Демо прискорене: уся сесія займає {seconds} секунд.', { seconds: SIM_DURATION_MS / 1000 })),
      h('div', { class: 'wizard-actions' },
        h('button', { type: 'button', class: 'btn btn-secondary', onclick: finishCharging }, t('Завершити раніше')))));

    const startedAt = performance.now();
    const tick = (t) => {
      const p = Math.min(1, (t - startedAt) / SIM_DURATION_MS);
      currentKwh = booking.estimatedKwh * p;
      fill.style.width = `${p * 100}%`;
      pct.textContent = `${Math.round(p * 100)}%`;
      kwhEl.textContent = formatKwh(currentKwh);
      costEl.textContent = formatUAH(currentKwh * spot.pricePerKwh);
      clock.textContent = `${simClock(totalMin * p)} / ${simClock(totalMin)}`;
      if (p < 1) rafId = requestAnimationFrame(tick);
      else finishCharging();
    };
    rafId = requestAnimationFrame(tick);
  }

  function finishCharging() {
    if (step !== 2) return;
    cancelAnimationFrame(rafId);
    store.finishCharging(booking.id, round2(currentKwh));
    const paid = store.getState().bookings.find((b) => b.id === booking.id);
    if (paid.actualKwh > 0) {
      userHistory?.recordCharge({ spot_id: spot.id, spot_title: spot.title, district: spot.district, kwh: paid.actualKwh, total: paid.total });
    }
    stepPaid();
  }

  // ---- Крок 4: оплата ----
  function stepPaid() {
    step = 3;
    const paid = store.getState().bookings.find((b) => b.id === booking.id);
    const saved = savingsVsCommercial(paid.actualKwh, spot.pricePerKwh);
    show(h('div', { class: 'wizard-body' },
      h('div', { class: 'success' },
        h('span', { class: 'check-wrap', html: '<svg class="check" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-15"/></svg>' }),
        h('h2', {}, t('Зарядка завершена!'))),
      h('div', { class: 'summary' },
        row(t('Отримано енергії'), formatKwh(paid.actualKwh)),
        row(t('Сума до сплати'), formatUAH(paid.total), 'sum-total'),
        row(t('Господарю ({name})', { name: t(hostName) }), formatUAH(paid.hostPayout), 'sum-sub'),
        row(t('Комісія WattWay {percent}%', { percent: Math.round(COMMISSION * 100) }), formatUAH(paid.fee), 'sum-sub'),
        row(t('Повернуто із заморожених'), formatUAH(round2(paid.heldAmount - paid.total)))),
      saved > 0 && h('div', { class: 'saved-banner' },
        withIcon('heart', t('Ви зекономили {amount} порівняно з комерційною зарядкою (~{price} грн/кВт·год)', { amount: formatUAH(saved), price: COMMERCIAL_PRICE }))),
      h('div', { class: 'wizard-actions' },
        h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => modal.close() }, t('Готово')),
        h('button', { type: 'button', class: 'btn btn-primary btn-lg', onclick: stepReview }, t('Залишити відгук')))));
  }

  // ---- Крок 5: відгук ----
  function stepReview() {
    step = 4;
    let rating = 5;
    const starsBox = h('div', { class: 'star-input', role: 'radiogroup', 'aria-label': t('Оцінка') });
    const drawStars = () => starsBox.replaceChildren(...[1, 2, 3, 4, 5].map((n) =>
      h('button', { type: 'button', class: n <= rating ? 'on' : '', role: 'radio', 'aria-checked': String(n === rating),
        'aria-label': t('{stars} з 5', { stars: n }), onclick: () => { rating = n; drawStars(); } }, '★')));
    drawStars();
    const text = h('textarea', { class: 'input', rows: 3, placeholder: t('Як усе пройшло? Чи легко було знайти розетку?') });

    show(h('div', { class: 'wizard-body' },
      h('h2', {}, t('Оцініть зарядку')),
      starsBox,
      text,
      h('div', { class: 'wizard-actions' },
        h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => modal.close() }, t('Пропустити')),
        h('button', { type: 'button', class: 'btn btn-primary btn-lg', onclick: () => {
          store.addReview(booking.id, { stars: rating, text: text.value.trim() || t('Все пройшло чудово!'), author: userName });
          modal.close();
          notify(t('Дякуємо за відгук!'));
        } }, t('Надіслати відгук')))));
  }

  if (spot.pilot) void loadAvailability(); else stepTime();
  return modal;
}
