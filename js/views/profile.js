// Профіль: ім'я, email, роль, вихід; «Мої зарядки»; очистка історії пошуку; скидання демо-даних.
import { nameInitial } from '../credentials.js';
import { h, formatDate } from '../ui.js';
import { notify } from '../notifications.js';
import { validatePhone } from '../validate.js';
import { formatUAH, formatKwh } from '../pricing.js';
import { isoDay } from '../data.js';
import { signInPrompt } from './auth-modal.js';
import { logOut } from './auth-page.js';
import { pushState, enablePush, disablePush, PUSH_STATE_TEXT, pushErrorText } from '../push.js';
import { supabaseConfig } from '../supabase-config.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';

// Блок «Сповіщення на пристрої»: стан, увімкнення й вимкнення push лише за кліком.
function pushCard(service) {
  const vapidKey = supabaseConfig.vapidPublicKey;
  const text = h('p', { class: 'muted' }, t('Перевіряємо…'));
  const error = h('p', { class: 'field-error', role: 'alert', hidden: true });
  const button = h('button', { type: 'button', class: 'btn btn-secondary btn-sm', hidden: true });
  async function draw() {
    let state;
    try { state = service?.savePushSubscription ? await pushState({ vapidKey, service }) : 'unconfigured'; } catch { state = 'unsupported'; }
    text.textContent = t(PUSH_STATE_TEXT[state]);
    button.hidden = !['on', 'off'].includes(state);
    button.textContent = state === 'on' ? t('Вимкнути') : t('Увімкнути');
    button.onclick = async () => {
      button.disabled = true;
      error.hidden = true;
      try {
        if (state === 'on') await disablePush({ service });
        else await enablePush({ service, vapidKey });
      } catch (e) {
        error.textContent = t(pushErrorText(e?.code));
        error.hidden = false;
      } finally { button.disabled = false; void draw(); }
    };
  }
  void draw();
  return h('div', { class: 'card profile-card push-card' },
    h('h2', { class: 'panel-title' }, t('Сповіщення на пристрої')), text, button, error);
}

// «Ваша ціль» з макета: збігається з ролями профілю й режимами сайту.
const GOALS = [['guest', 'plug', 'Знайти розетку'], ['host', 'sun', 'Здати свою енергію']];

const pad = (n) => String(n).padStart(2, '0');
function when(iso) {
  const d = new Date(iso);
  return `${formatDate(isoDay(0, d))}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function render(_params, root, store, session, userHistory, pilot) {
  let draft = null; // незбережені зміни переживають перемальовування від сесії
  let phoneSaved; // телефон після збереження: сесія тримає профіль без нього
  // Стан форми живе поза update(): подія сесії посеред збереження перебудовує форму, і нова
  // мусить лишатися заблокованою, а після відповіді сервера — перемалюватися саме вона.
  let busy = false;
  let errors = {};
  let redrawForm = () => {};
  let activeSection = 'account';

  // Для репетицій пітчу: скидає демо-дані, але не виходить з акаунта.
  const resetLink = () => h('p', { class: 'reset-demo' },
    h('button', { type: 'button', class: 'link-btn', onclick: () => {
      store.reset();
      location.hash = '#/';
      notify(t('Демо скинуто до початкового стану'));
    } }, t('Скинути демо-дані')));

  const chargesBox = h('section', { class: 'card profile-card charges' });
  function drawCharges() {
    const { status, searches, charges } = userHistory.getState();
    const hasQueries = searches.some((r) => r.kind === 'query');
    let body;
    if (status === 'loading') body = h('p', { class: 'muted' }, t('Завантаження…'));
    else if (status === 'error') {
      body = h('div', { class: 'charges-empty' },
        h('p', { class: 'muted' }, t('Не вдалося завантажити історію')),
        h('button', { type: 'button', class: 'btn btn-secondary', onclick: () => userHistory.retry() }, t('Спробувати ще раз')));
    } else if (!charges.length) {
      body = h('div', { class: 'charges-empty' },
        h('p', { class: 'muted' }, t('Ви ще не заряджались')),
        h('a', { class: 'btn btn-primary', href: '#/map' }, t('Знайти розетку')));
    } else {
      body = h('ul', { class: 'charges-list' }, charges.map((c) =>
        h('li', { class: 'charge' },
          h('div', { class: 'charge-main' },
            h('b', {}, t(c.spot_title)),
            h('span', { class: 'muted' }, `${c.district ? `${t(c.district)} · ` : ''}${when(c.charged_at)}`),
            h('span', {}, `${formatKwh(c.kwh)} · ${formatUAH(c.total)}`)),
          h('a', { class: 'btn btn-secondary btn-sm', href: `#/spot/${c.spot_id}` }, t('Забронювати знову')))));
    }
    chargesBox.replaceChildren(...[
      h('h2', { class: 'panel-title' }, t('Мої зарядки')),
      body,
      hasQueries && h('button', { type: 'button', class: 'link-btn clear-searches', onclick: () => {
        userHistory.clearQueries();
        notify(t('Історію пошуку очищено'));
      } }, t('Очистити історію пошуку')),
    ].filter(Boolean));
  }

  const pilotBox = h('div');
  const chatsBox = h('div');
  const drawPilot = () => {
    pilotBox.replaceChildren(pilot.panel());
    chatsBox.replaceChildren(pilot.chatsPanel());
  };
  function update() {
    const { status, user, profile } = session.getState();
    redrawForm = () => {}; // форми попереднього стану вже немає; нову форму підставить гілка signedIn
    if (status === 'loading') {
      root.replaceChildren(h('div', { class: 'container gate muted' }, t('Завантаження…')));
      return;
    }
    if (status === 'demo') {
      root.replaceChildren(h('div', { class: 'container gate' }, h('div', { class: 'gate-card card' },
        h('span', { class: 'gate-icon' }, icon('flask', { size: 40 })), h('h1', {}, t('Демо-режим')),
        h('p', { class: 'muted' }, t('У демо-режимі профілю немає. Щоб створити акаунт, потрібен інтернет.'))),
      resetLink()));
      return;
    }
    if (status !== 'signedIn') {
      draft = null;
      phoneSaved = undefined;
      errors = {}; // помилки попереднього акаунта не показуємо наступному
      activeSection = 'account';
      const gate = signInPrompt({
        title: t('Профіль доступний після входу'),
        text: t('Увійдіть або зареєструйтесь — це займе хвилину.'),
        reason: t('Увійдіть, щоб відкрити профіль'),
      }, session);
      gate.append(resetLink());
      root.replaceChildren(gate);
      return;
    }

    const box = h('div');

    function draw() {
      // Після успішного збереження draft = null — беремо щойно збережений профіль із сесії.
      if (!draft) {
        const saved = session.getState().profile ?? profile;
        draft = { name: saved.name, role: saved.role, phone: phoneSaved ?? saved.phone ?? '' };
      }
      box.replaceChildren(
        h('label', { class: 'form-field' }, h('span', { class: 'field-label' }, t('Юзернейм')),
          h('input', { class: 'input', type: 'text', maxlength: 60, value: draft.name, disabled: busy,
            oninput: (e) => { draft.name = e.target.value; } }),
          h('span', { class: 'hint' }, t('Так вас бачать інші учасники WattWay.')),
          errors.name && h('span', { class: 'field-error' }, errors.name)),
        h('label', { class: 'form-field' }, h('span', { class: 'field-label' }, t('Телефон')),
          h('input', { class: 'input', type: 'tel', autocomplete: 'tel', maxlength: 25, value: draft.phone ?? '', disabled: busy,
            placeholder: '+380 67 123 45 67', oninput: (e) => { draft.phone = e.target.value; } }),
          h('span', { class: 'hint' }, t('Бачать гості з бронюванням, а якщо ви обрали дзвінок чи месенджер — і всі, хто увійшов на сайт, кнопкою «Показати контакти».')),
          errors.phone && h('span', { class: 'field-error' }, errors.phone)),
        h('div', { class: 'form-field' }, h('span', { class: 'field-label' }, t('Ваша ціль')),
          h('div', { class: 'goal-choice' }, GOALS.map(([value, iconName, label]) =>
            h('button', { type: 'button', class: `goal-option${draft.role === value ? ' active' : ''}`, disabled: busy,
              'aria-pressed': String(draft.role === value), onclick: () => { draft.role = value; draw(); } },
            icon(iconName, { size: 20 }), t(label)))),
          errors.role && h('span', { class: 'field-error' }, errors.role)),
        h('div', { class: 'profile-actions' },
          h('button', { type: 'button', class: 'btn btn-ghost profile-logout', disabled: busy, onclick: () => logOut(session) }, t('Вийти')),
          h('button', { type: 'button', class: 'btn btn-paper', disabled: busy, onclick: save }, busy ? t('Зачекайте…') : t('Зберегти'))));
    }

    async function save() {
      if (busy) return;
      busy = true;
      errors = {};
      draw();
      try {
        const phone = validatePhone(draft.phone);
        if (!phone.ok) {
          errors = { phone: phone.error };
          return;
        }
        if (phone.phone !== (phoneSaved ?? profile.phone ?? null)) {
          await session.service.savePhone(user.uid, phone.phone);
          phoneSaved = phone.phone;
        }
        await session.saveProfile(draft);
        draft = null;
        notify(t('Профіль збережено'));
      } catch (e) {
        if (e.code === 'invalid-profile') errors = e.errors;
        else notify(t('Не вдалося зберегти профіль — перевірте інтернет'), { kind: 'error' });
      } finally {
        busy = false;
        // Актуальна форма — можливо, вже не та, з якої натиснули «Зберегти»: сесія могла
        // перемалювати її під час запиту (і saveProfile так робить завжди), тож малюємо завжди.
        redrawForm();
      }
    }

    redrawForm = draw;
    draw();
    drawCharges();
    drawPilot();
    const account = h('div', {},
      h('div', { class: 'card profile-card' },
        // Як у макеті: аватар, ім'я та прізвище з реєстрації й пошта.
        h('div', { class: 'profile-head' },
          h('span', { class: 'avatar profile-avatar' }, nameInitial(draft.name || user.email)),
          h('div', { class: 'profile-who' },
            h('h2', { class: 'profile-name' }, [user.firstName, user.lastName].filter(Boolean).join(' ') || draft.name),
            h('span', { class: 'profile-email' }, user.email))),
        box),
      pushCard(session.service),
      h('p', { class: 'profile-privacy' }, t('Хто бачить ваші дані й як їх видалити — у '),
        h('a', { href: '#/privacy' }, t('Політиці конфіденційності')), '.'),
      resetLink());
    const sections = [
      ['account', t('Профіль'), account],
      ['bookings', t('Мої бронювання'), pilotBox],
      ['chats', t('Чати'), chatsBox],
      ['charges', t('Історія зарядок'), chargesBox],
    ];
    const menu = h('nav', { class: 'cabinet-menu card', 'aria-label': t('Меню особистого кабінету') });
    const content = h('div', { class: 'cabinet-content' });
    // «Мої точки» (кабінет господаря) — пункт меню-посилання; з шапки його прибрано, тепер він тут.
    const myPoints = h('a', { class: 'cabinet-menu-item', href: '#/host' }, t('Мої точки'));
    const items = sections.map(([id, label, body]) => {
      const panel = h('div', { id: `cabinet-${id}` }, body);
      const button = h('button', {
        type: 'button',
        class: 'cabinet-menu-item',
        'aria-controls': panel.id,
        onclick: () => { activeSection = id; showSection(); },
      }, label);
      menu.append(button);
      if (id === 'account') menu.append(myPoints); // одразу після «Профіль»
      content.append(panel);
      return { id, panel, button };
    });
    function showSection() {
      for (const { id, panel, button } of items) {
        const selected = id === activeSection;
        panel.hidden = !selected;
        button.setAttribute('aria-pressed', String(selected));
      }
    }
    showSection();
    root.replaceChildren(h('div', { class: 'container cabinet-page' },
      h('h1', {}, t('Особистий кабінет')),
      h('div', { class: 'cabinet-layout' }, menu, content)));
  }

  update();
  const offSession = session.subscribe(update);
  const offPilot = pilot.subscribe(drawPilot);
  const offHistory = userHistory.subscribe(drawCharges);
  return () => { offSession(); offHistory(); offPilot(); };
}

