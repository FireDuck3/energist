// Поштовий сервіс WattWay для Render (Web Service): POST /api/contact, GET /health, GET /health/smtp.
// Сайт статичний, тож секрети SMTP живуть лише тут, у змінних середовища Render.
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createMailer, parseAddress } from './mailer.js';
import { createContactHandler } from './contact.js';

const list = (v) => String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

export function loadConfig(env = process.env) {
  return {
    port: Number(env.PORT) || 10000,
    smtp: { host: env.SMTP_HOST || 'smtp-relay.brevo.com', port: Number(env.SMTP_PORT) || 2525, user: env.SMTP_USER || '', pass: env.SMTP_PASS || '' },
    brevoApiKey: env.BREVO_API_KEY || '',
    from: env.SMTP_FROM ? parseAddress(env.SMTP_FROM) : null,
    to: list(env.SMTP_TO).map(parseAddress),
    origins: list(env.ALLOWED_ORIGINS || 'https://wattway.onrender.com'),
    site: (env.SITE_URL || 'https://wattway.onrender.com').replace(/\/+$/, ''),
  };
}

const MAX_BODY = 16 * 1024;
const httpError = (status, code) => Object.assign(new Error(code), { status, code });

function readJson(req) {
  if (Number(req.headers['content-length']) > MAX_BODY) return Promise.reject(httpError(413, 'too_large'));
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size <= MAX_BODY) chunks.push(c); });
    req.on('end', () => {
      if (size > MAX_BODY) return reject(httpError(413, 'too_large'));
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(httpError(400, 'bad_json')); }
    });
    req.on('error', () => reject(httpError(400, 'bad_request')));
  });
}

// Адреса клієнта для лімітів. Render стоїть за Cloudflare, а той сам виставляє CF-Connecting-IP
// (і True-Client-IP), перетираючи те, що надіслав клієнт. X-Forwarded-For Render лише доповнює,
// тож його першу адресу клієнт може підробити — це запасний варіант (і для того є загальний ліміт).
export const clientIp = (req) => {
  const single = (name) => String(req.headers[name] ?? '').trim();
  return single('cf-connecting-ip') || single('true-client-ip')
    || String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() || req.socket?.remoteAddress || '';
};

export function createApp({ config, handle, verify, log = console.log, now = Date.now }) {
  let smtpCheck = null; // { at, result } — /health/smtp не частіше разу на 5 хв
  return async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    const origin = req.headers.origin;
    const allowed = Boolean(origin && config.origins.includes(origin));
    const cors = allowed ? { 'access-control-allow-origin': origin, vary: 'Origin' } : {};
    const send = (status, body, extra = {}) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...cors, ...extra });
      res.end(JSON.stringify(body));
    };
    try {
      if (req.method === 'GET' && (pathname === '/' || pathname === '/health')) return send(200, { ok: true });
      if (req.method === 'GET' && pathname === '/health/smtp') {
        if (!smtpCheck || now() - smtpCheck.at > 5 * 60e3) {
          // Текст помилки SMTP (хост, коди, відповідь Brevo) — лише в лог: ендпоінт відкритий будь-кому.
          smtpCheck = { at: now(), result: verify().then(() => ({ ok: true }), (e) => {
            log(JSON.stringify({ event: 'smtp_check_failed', stage: e.stage, error: e.message }));
            return { ok: false, stage: e.stage };
          }) };
        }
        const result = await smtpCheck.result;
        return send(result.ok ? 200 : 503, result);
      }
      if (pathname !== '/api/contact') return send(404, { ok: false, code: 'not_found' });
      if (req.method === 'OPTIONS') {
        if (!allowed) return send(403, { ok: false, code: 'forbidden' });
        res.writeHead(204, { ...cors, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '600' });
        return res.end();
      }
      if (req.method !== 'POST') return send(405, { ok: false, code: 'method_not_allowed' }, { allow: 'POST, OPTIONS' });
      if (!allowed) return send(403, { ok: false, code: 'forbidden' });
      if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) return send(415, { ok: false, code: 'unsupported_media_type' });
      const result = await handle(await readJson(req), { ip: clientIp(req) });
      return send(result.status, result.body, result.body.retryAfter ? { 'retry-after': String(result.body.retryAfter) } : {});
    } catch (e) {
      if (e.status) return send(e.status, { ok: false, code: e.code });
      log(`Помилка обробки ${req.method} ${pathname}: ${e.message}`);
      return send(500, { ok: false, code: 'server_error' });
    }
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const config = loadConfig();
  const log = (m) => console.log(`${new Date().toISOString()} ${m}`);
  const mailer = createMailer({ smtp: config.smtp, brevoApiKey: config.brevoApiKey, log });
  const handle = createContactHandler({ mailer, from: config.from, to: config.to, site: config.site, log });
  const server = createServer(createApp({ config, handle, verify: mailer.verify, log }));
  server.requestTimeout = 15000;
  server.listen(config.port, () => {
    log(`Слухаю порт ${config.port}; SMTP ${config.smtp.host}:${config.smtp.port}; дозволені джерела: ${config.origins.join(', ')}`);
    if (!config.from || !config.to.length) log('Увага: не задано SMTP_FROM або SMTP_TO — форма відповідатиме 503');
    mailer.verify().then(() => log('SMTP: з\'єднання, STARTTLS і вхід — успішно'),
      (e) => log(`SMTP: перевірка не вдалася на кроці «${e.stage}»: ${e.message}${config.brevoApiKey ? ' (є BREVO_API_KEY — листи підуть через HTTPS API)' : ''}`));
  });
  process.on('SIGTERM', () => server.close(() => process.exit(0)));
}
