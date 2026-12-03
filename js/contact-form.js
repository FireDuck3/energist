// Контактна форма на /contacts/: шле звернення на поштовий сервіс (server/), показує завантаження й результат.
// Успіх показуємо лише тоді, коли сервер відповів { ok: true }.
const SUPPORT_EMAIL = 'wattway.support@gmail.com';
const TIMEOUT_MS = 75000; // безкоштовний Render «прокидається» до хвилини
const SLOW_MS = 8000;

export const MESSAGES = {
  invalid: 'Перевірте виділені поля.',
  rate_limited: 'Забагато повідомлень поспіль. Спробуйте трохи пізніше.',
  too_fast: 'Форму надіслано надто швидко. Зачекайте кілька секунд і надішліть ще раз.',
  uncertain: `Не вдалося підтвердити надсилання — лист міг дійти. Щоб не дублювати, напишіть нам на ${SUPPORT_EMAIL}.`,
  timeout: 'Сервер не відповів вчасно. Надішліть ще раз — дубля не буде.',
  network: 'Немає зв\'язку з сервером. Перевірте інтернет і надішліть ще раз.',
  error: `Не вдалося надіслати повідомлення. Спробуйте ще раз або напишіть на ${SUPPORT_EMAIL}.`,
};
export const messageFor = (code) => MESSAGES[code] ?? MESSAGES.error;

export function validate({ name, email, message }) {
  const errors = {};
  if (name.length < 2) errors.name = 'Вкажіть ім\'я (щонайменше 2 символи).';
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(email)) errors.email = 'Вкажіть коректний email.';
  if (message.length < 10) errors.message = 'Повідомлення — щонайменше 10 символів.';
  return errors;
}

export function newRequestId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

// Мережевий збій — один автоматичний повтор із тим самим requestId: сервер не надішле лист двічі.
export async function postContact(endpoint, payload, { fetchImpl = fetch, timeoutMs = TIMEOUT_MS, retryDelayMs = 1500 } = {}) {
  for (let attempt = 0; ; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal: ctrl.signal, credentials: 'omit' });
      const data = await res.json().catch(() => ({}));
      return res.ok && data.ok === true ? { ok: true, data } : { ok: false, data: { ...data, code: data.code ?? 'error' } };
    } catch (e) {
      if (e.name === 'AbortError') return { ok: false, data: { code: 'timeout' } };
      if (attempt >= 1) return { ok: false, data: { code: 'network' } };
      await new Promise((r) => setTimeout(r, retryDelayMs));
    } finally { clearTimeout(timer); }
  }
}

function setup(form) {
  const endpoint = form.dataset.endpoint;
  const started = performance.now();
  const button = form.querySelector('button[type="submit"]');
  const label = button.textContent;
  const errorBox = form.querySelector('[data-contact-error]');
  const successBox = form.querySelector('[data-contact-success]');
  const waitBox = form.querySelector('[data-contact-wait]');
  let requestId = newRequestId();
  let busy = false;

  // Будимо сервіс, щойно людина почала заповнювати форму.
  form.addEventListener('focusin', () => { fetch(new URL('/health', endpoint), { mode: 'no-cors' }).catch(() => {}); }, { once: true });

  const showFieldErrors = (errors = {}) => {
    for (const el of form.querySelectorAll('[data-error-for]')) {
      const name = el.dataset.errorFor;
      el.textContent = errors[name] ?? '';
      el.hidden = !errors[name];
      form.elements[name]?.setAttribute('aria-invalid', String(Boolean(errors[name])));
    }
    const first = Object.keys(errors)[0];
    if (first) form.elements[first]?.focus();
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    errorBox.hidden = true;
    successBox.hidden = true;
    const values = Object.fromEntries(['name', 'email', 'topic', 'message', 'contact_ref'].map((k) => [k, String(form.elements[k]?.value ?? '').trim()]));
    const errors = validate(values);
    showFieldErrors(errors);
    if (Object.keys(errors).length) return;

    busy = true;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    button.textContent = 'Надсилаємо…';
    const slow = setTimeout(() => { waitBox.textContent = 'Сервер прокидається — це може тривати до хвилини. Не закривайте сторінку.'; waitBox.hidden = false; }, SLOW_MS);
    try {
      const { ok, data } = await postContact(endpoint, { ...values, requestId, elapsedMs: Math.round(performance.now() - started) });
      if (ok) {
        form.reset();
        showFieldErrors({});
        requestId = newRequestId();
        successBox.textContent = `Дякуємо! Повідомлення надіслано.${data.confirmation ? ` Підтвердження — на ${values.email}.` : ''}`;
        successBox.hidden = false;
        successBox.focus();
      } else {
        if (data.fields) showFieldErrors(data.fields);
        errorBox.textContent = data.code === 'rate_limited' && data.retryAfter
          ? `${MESSAGES.rate_limited} Можна буде через ${Math.ceil(data.retryAfter / 60)} хв.` : messageFor(data.code);
        errorBox.hidden = false;
      }
    } finally {
      clearTimeout(slow);
      waitBox.hidden = true;
      busy = false;
      button.disabled = false;
      button.removeAttribute('aria-busy');
      button.textContent = label;
    }
  });
}

if (typeof document !== 'undefined') {
  const form = document.querySelector('[data-contact-form]');
  if (form) setup(form);
}
