// Звернення з контактної форми: перевірка полів, антиспам, ліміти й захист від повторного надсилання.
import { isEmail } from './mailer.js';
import { TOPICS, adminEmail, clientEmail } from './templates.js';

export const LIMITS = { name: [2, 100], message: [10, 3000], links: 3, minFillMs: 3000 };
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/g;
const URL_LIKE = /(https?:\/\/|www\.)/gi;
const HAS_URL = /(https?:\/\/|www\.)/i;

export function validateContact(input) {
  const str = (v) => (typeof v === 'string' ? v : '');
  const name = str(input.name).replace(CONTROL, '').replace(/\s+/g, ' ').trim();
  const email = str(input.email).trim();
  const topic = str(input.topic) || 'other';
  const message = str(input.message).replace(/\r\n?/g, '\n').replace(CONTROL, '').trim();
  const errors = {};
  if (name.length < LIMITS.name[0] || name.length > LIMITS.name[1]) errors.name = `Ім'я — від ${LIMITS.name[0]} до ${LIMITS.name[1]} символів.`;
  else if (HAS_URL.test(name) || /[<>]/.test(name)) errors.name = 'Ім\'я не може містити посилань чи знаків < >.';
  if (!isEmail(email)) errors.email = 'Вкажіть коректний email.';
  if (!Object.hasOwn(TOPICS, topic)) errors.topic = 'Оберіть тему зі списку.';
  if (message.length < LIMITS.message[0] || message.length > LIMITS.message[1]) errors.message = `Повідомлення — від ${LIMITS.message[0]} до ${LIMITS.message[1]} символів.`;
  else if ((message.match(URL_LIKE) ?? []).length > LIMITS.links) errors.message = `Не більше ${LIMITS.links} посилань у повідомленні.`;
  const ok = Object.keys(errors).length === 0;
  return { ok, errors, data: ok ? { name, email, topic, message } : null };
}

// Ковзне вікно в пам'яті: на Render один екземпляр, тож цього досить.
export function createRateLimiter({ limit, windowMs, now = Date.now }) {
  const hits = new Map();
  return {
    take(key) {
      const t = now();
      const recent = (hits.get(key) ?? []).filter((x) => t - x < windowMs);
      if (recent.length >= limit) { hits.set(key, recent); return { ok: false, retryAfter: Math.ceil((recent[0] + windowMs - t) / 1000) }; }
      recent.push(t);
      hits.set(key, recent);
      if (hits.size > 5000) for (const [k, v] of hits) if (t - v[v.length - 1] >= windowMs) hits.delete(k);
      return { ok: true };
    },
  };
}

const reply = (status, body = {}) => ({ status, body: { ok: status === 200, ...body } });
const JOB_TTL = 24 * 3600e3;

export function createContactHandler({ mailer, from, to, site, log = () => {}, now = Date.now }) {
  const perIp = createRateLimiter({ limit: 5, windowMs: 10 * 60e3, now });
  const perEmail = createRateLimiter({ limit: 3, windowMs: 3600e3, now });
  const overall = createRateLimiter({ limit: 50, windowMs: 3600e3, now }); // ліміт Brevo free — 300 листів/добу
  const jobs = new Map(); // requestId → { at, promise }: повтор того самого запиту не надсилає лист удруге
  const domain = from?.address.split('@')[1] ?? 'wattway.local';

  async function deliver(id, data) {
    try {
      await mailer.send({ from, to, replyTo: { name: data.name, address: data.email },
        subject: `Звернення з сайту: ${TOPICS[data.topic]} — ${data.name}`, messageId: `<${id}.contact@${domain}>`,
        ...adminEmail(data, { date: new Date(now()), site }) });
    } catch (e) {
      log(`[contact ${id}] не надіслано (${e.stage}): ${e.message}`);
      return reply(502, { code: e.uncertain ? 'uncertain' : 'send_failed' });
    }
    let confirmation = true;
    try {
      await mailer.send({ from, to: [{ name: data.name, address: data.email }], subject: 'WattWay: ми отримали ваше звернення',
        messageId: `<${id}.confirm@${domain}>`, ...clientEmail(data, { site }) });
    } catch (e) {
      confirmation = false;
      log(`[contact ${id}] підтвердження клієнтові не надіслано (${e.stage}): ${e.message}`);
    }
    log(`[contact ${id}] надіслано${confirmation ? ' + підтвердження' : ''}`);
    return reply(200, { confirmation });
  }

  return async function handle(body, { ip = '' } = {}) {
    if (!mailer.configured || !from || !to?.length) return reply(503, { code: 'not_configured' });
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400, { code: 'bad_request' });
    const id = typeof body.requestId === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(body.requestId) ? body.requestId : null;
    if (!id) return reply(400, { code: 'bad_request' });

    const t = now();
    for (const [k, job] of jobs) if (t - job.at > JOB_TTL) jobs.delete(k);
    const existing = jobs.get(id);
    if (existing) return existing.promise;

    if (typeof body.contact_ref === 'string' && body.contact_ref.trim()) return reply(422, { code: 'rejected' }); // приховане поле-пастка
    if (!(Number(body.elapsedMs) >= LIMITS.minFillMs)) return reply(422, { code: 'too_fast' });
    const { ok, errors, data } = validateContact(body);
    if (!ok) return reply(422, { code: 'invalid', fields: errors });
    for (const [limiter, key] of [[perIp, ip], [perEmail, data.email.toLowerCase()], [overall, '*']]) {
      const r = limiter.take(key);
      if (!r.ok) return reply(429, { code: 'rate_limited', retryAfter: r.retryAfter });
    }

    const job = { at: t, promise: deliver(id, data) };
    jobs.set(id, job);
    const result = await job.promise;
    if (result.body.code === 'send_failed') jobs.delete(id); // лист точно не пішов — повтор дозволено
    return result;
  };
}
