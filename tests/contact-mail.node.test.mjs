// Поштовий сервіс (server/) і клієнт форми (js/contact-form.js): node --test tests/contact-mail.node.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import net from 'node:net';
import tls from 'node:tls';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sendSmtp, createMailer, buildMime, encodeHeader, parseAddress, MailError } from '../server/mailer.js';
import { validateContact, createContactHandler } from '../server/contact.js';
import { adminEmail, clientEmail, TOPICS } from '../server/templates.js';
import { createApp, loadConfig, clientIp } from '../server/index.js';
import { CONTACT_TOPICS } from '../scripts/seo/content.mjs';
import { validate, postContact, messageFor } from '../js/contact-form.js';

const valid = { name: 'Олена', email: 'olena@example.com', topic: 'booking', message: 'Хочу забронювати точку на суботу.' };
const decodeParts = (mime) => [...mime.matchAll(/base64\r\n\r\n([A-Za-z0-9+/=\r\n]+?)\r\n--/g)].map((m) => Buffer.from(m[1].replace(/\r\n/g, ''), 'base64').toString('utf8'));

// ---------- Самопідписаний сертифікат для тестового SMTP-сервера зі STARTTLS ----------
let cert = null;
try {
  const dir = mkdtempSync(join(tmpdir(), 'ww-smtp-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost',
    '-addext', 'subjectAltName=DNS:localhost', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem')], { stdio: 'ignore' });
  cert = { key: readFileSync(join(dir, 'k.pem')), cert: readFileSync(join(dir, 'c.pem')) };
  rmSync(dir, { recursive: true, force: true });
} catch { /* без openssl SMTP-тести пропускаються */ }
const needTls = { skip: cert ? false : 'немає openssl' };

function fakeSmtp({ startTls = true, authOk = true, silentAfterData = false, silent = false } = {}) {
  const state = { secureAtAuth: null, auth: null, from: null, rcpt: [], data: null, commands: [] };
  const server = net.createServer((raw) => {
    let sock = raw, buf = '', inData = false, data = '', secure = false;
    const write = (s) => sock.write(`${s}\r\n`);
    const onLine = (line) => {
      if (inData) {
        if (line !== '.') { data += `${line}\r\n`; return; }
        inData = false; state.data = data;
        if (!silentAfterData) write('250 2.0.0 queued');
        return;
      }
      state.commands.push(line.split(' ')[0].toUpperCase());
      if (/^EHLO/i.test(line)) sock.write(`250-fake.local\r\n${startTls && !secure ? '250-STARTTLS\r\n' : ''}250 AUTH LOGIN PLAIN\r\n`);
      else if (/^STARTTLS/i.test(line)) {
        write('220 2.0.0 ready');
        raw.removeListener('data', onData);
        sock = new tls.TLSSocket(raw, { isServer: true, ...cert });
        secure = true;
        sock.on('data', onData);
      } else if (/^AUTH PLAIN /i.test(line)) {
        state.secureAtAuth = secure;
        state.auth = Buffer.from(line.slice(11), 'base64').toString('utf8');
        write(authOk ? '235 2.7.0 ok' : '535 5.7.8 Authentication failed');
      } else if (/^MAIL FROM:/i.test(line)) { state.from = line.slice(10); write('250 ok'); }
      else if (/^RCPT TO:/i.test(line)) { state.rcpt.push(line.slice(8)); write('250 ok'); }
      else if (/^DATA/i.test(line)) { inData = true; write('354 go'); }
      else if (/^QUIT/i.test(line)) { write('221 bye'); sock.end(); }
      else write('500 ?');
    };
    const onData = (chunk) => {
      buf += chunk.toString('utf8');
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 2); onLine(line); }
    };
    raw.on('data', onData);
    raw.on('error', () => {});
    if (!silent) write('220 fake ESMTP');
  });
  return new Promise((resolve) => server.listen(0, () => resolve({ state, port: server.address().port, close: () => server.close() })));
}

const smtpCfg = (port, extra = {}) => ({ host: 'localhost', port, user: 'login@smtp-brevo.com', pass: 's3cret-key', timeoutMs: 2000, tlsOptions: { ca: cert?.cert }, ...extra });
const message = (extra = {}) => ({ from: parseAddress('WattWay <noreply@wattway.test>'), to: [parseAddress('admin@wattway.test')],
  replyTo: { name: valid.name, address: valid.email }, subject: 'Тест', messageId: '<id.contact@wattway.test>', ...adminEmail(valid), ...extra });

// ---------- Валідація й шаблони ----------
test('валідація: правильне звернення проходить, поля нормалізуються', () => {
  const r = validateContact({ ...valid, name: '  Олена \n Петрівна ', message: 'Рядок 1\r\nРядок 2 — досить довго' });
  assert.equal(r.ok, true);
  assert.equal(r.data.name, 'Олена Петрівна');
  assert.equal(r.data.message, 'Рядок 1\nРядок 2 — досить довго');
});

test('валідація: помилки по кожному полю, посилання в імені, забагато посилань, невідома тема', () => {
  const r = validateContact({ name: 'x', email: 'bad@', topic: 'hack', message: 'коротко' });
  assert.deepEqual(Object.keys(r.errors).sort(), ['email', 'message', 'name', 'topic']);
  assert.equal(validateContact({ ...valid, name: 'Купи www.spam.ua' }).errors.name !== undefined, true);
  assert.equal(validateContact({ ...valid, name: 'Bob <b>' }).errors.name !== undefined, true);
  assert.equal(validateContact({ ...valid, message: 'a https://1 b https://2 c https://3 d https://4' }).errors.message !== undefined, true);
  assert.equal(validateContact({ ...valid, email: 'a@b.ua\r\nBcc: x@y.ua' }).errors.email !== undefined, true);
  assert.equal(validateContact({ ...valid, name: 123 }).errors.name !== undefined, true);
});

test('теми форми на сайті збігаються з темами сервера', () => assert.deepEqual(CONTACT_TOPICS, TOPICS));

test('лист адміністраторові: усі поля, дані користувача екрановано', () => {
  const evil = { name: '<script>alert(1)</script>', email: 'x"onmouseover="a@b.ua', topic: 'spot', message: '<img src=x onerror=alert(1)>\nрядок 2' };
  const { html, text } = adminEmail(evil);
  assert.equal(html.includes('<script>alert'), false);
  assert.equal(html.includes('<img src=x'), false);
  assert.equal(html.includes('"onmouseover="'), false);
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;<br>рядок 2'));
  assert.ok(html.includes('Точка зарядки'));
  for (const v of [evil.name, evil.email, 'Точка зарядки', 'рядок 2']) assert.ok(text.includes(v));
});

test('підтвердження клієнтові: без тексту повідомлення (не можна розсилати спам на чужі адреси)', () => {
  const { html, text } = clientEmail({ ...valid, message: 'КУПУЙТЕ http://spam' }, { site: 'https://wattway.onrender.com' });
  assert.equal(html.includes('КУПУЙТЕ') || text.includes('КУПУЙТЕ'), false);
  assert.ok(html.includes('Олена') && html.includes('Бронювання'));
});

test('заголовки: CRLF не пропускає ін\'єкцію, кирилиця кодується словами ≤ 75 символів', () => {
  const subject = encodeHeader('Звернення\r\nBcc: evil@x.ua — '.repeat(5));
  assert.equal(/\r\n(?! )/.test(subject), false);
  for (const w of subject.split('\r\n ')) assert.ok(w.length <= 75, w);
  const mime = buildMime(message({ replyTo: { name: 'Ім\'я\r\nBcc: evil@x.ua', address: valid.email } }));
  assert.equal(/^Bcc:/m.test(mime), false);
  assert.ok(/^Reply-To: =\?UTF-8\?B\?/m.test(mime));
});

// ---------- SMTP ----------
test('SMTP: STARTTLS до входу, AUTH PLAIN, конверт і лист з екранованим HTML', needTls, async () => {
  const srv = await fakeSmtp();
  try {
    const r = await sendSmtp(smtpCfg(srv.port), message());
    assert.equal(srv.state.secureAtAuth, true);
    assert.equal(srv.state.auth, '\0login@smtp-brevo.com\0s3cret-key');
    assert.equal(srv.state.from, '<noreply@wattway.test>');
    assert.deepEqual(srv.state.rcpt, ['<admin@wattway.test>']);
    assert.ok(srv.state.commands.indexOf('STARTTLS') < srv.state.commands.indexOf('AUTH'));
    assert.ok(/^Reply-To: =\?UTF-8\?B\?.+<olena@example.com>$/m.test(srv.state.data));
    const [text, html] = decodeParts(srv.state.data);
    assert.ok(text.includes(valid.message) && html.includes(valid.message));
    assert.equal(r.messageId, '<id.contact@wattway.test>');
  } finally { srv.close(); }
});

test('SMTP: без STARTTLS не надсилає облікові дані', needTls, async () => {
  const srv = await fakeSmtp({ startTls: false });
  try {
    await assert.rejects(sendSmtp(smtpCfg(srv.port), message()), (e) => e.stage === 'starttls');
    assert.equal(srv.state.auth, null);
  } finally { srv.close(); }
});

test('SMTP: помилка входу не містить пароля', needTls, async () => {
  const srv = await fakeSmtp({ authOk: false });
  try {
    await assert.rejects(sendSmtp(smtpCfg(srv.port), message()), (e) => {
      assert.equal(e.stage, 'auth');
      assert.equal(e.message.includes('s3cret-key') || e.message.includes(Buffer.from('\0login@smtp-brevo.com\0s3cret-key').toString('base64')), false);
      return true;
    });
  } finally { srv.close(); }
});

test('SMTP: таймаут без привітання — помилка, лист точно не пішов', async () => {
  const srv = await fakeSmtp({ silent: true });
  try {
    const t0 = Date.now();
    await assert.rejects(sendSmtp(smtpCfg(srv.port, { timeoutMs: 300 }), message()), (e) => e.stage === 'greeting' && !e.uncertain && e.transient);
    assert.ok(Date.now() - t0 < 2000);
  } finally { srv.close(); }
});

test('SMTP: тиша після DATA — «невідомо», повтор заборонено', needTls, async () => {
  const srv = await fakeSmtp({ silentAfterData: true });
  try {
    await assert.rejects(sendSmtp(smtpCfg(srv.port, { timeoutMs: 300 }), message()), (e) => e.stage === 'sent' && e.uncertain);
  } finally { srv.close(); }
});

test('SMTP: перевірка з\'єднання без листа', needTls, async () => {
  const srv = await fakeSmtp();
  try {
    assert.deepEqual(await sendSmtp(smtpCfg(srv.port), null), { verified: true });
    assert.equal(srv.state.commands.includes('MAIL'), false);
  } finally { srv.close(); }
});

test('mailer: порт закритий — запасний шлях через Brevo HTTPS API', async () => {
  const closed = net.createServer();
  await new Promise((r) => closed.listen(0, r));
  const port = closed.address().port;
  closed.close();
  const original = globalThis.fetch;
  let call;
  globalThis.fetch = async (url, init) => { call = { url, init }; return new Response(JSON.stringify({ messageId: '<api@brevo>' }), { status: 201 }); };
  try {
    const mailer = createMailer({ smtp: smtpCfg(port, { timeoutMs: 500 }), brevoApiKey: 'xkeysib-test' });
    const r = await mailer.send(message());
    assert.equal(call.url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(call.init.headers['api-key'], 'xkeysib-test');
    const body = JSON.parse(call.init.body);
    assert.deepEqual(body.to, [{ email: 'admin@wattway.test' }]);
    assert.deepEqual(body.replyTo, { email: valid.email, name: valid.name });
    assert.equal(r.messageId, '<api@brevo>');
  } finally { globalThis.fetch = original; }
});

test('mailer: тимчасовий збій повторює раз, «невідомо» — не повторює', async () => {
  let n = 0;
  const flaky = createMailer({ retryDelayMs: 1, send: async () => { if (++n === 1) throw new MailError('x', { stage: 'connect', transient: true }); return { ok: 1 }; } });
  assert.deepEqual(await flaky.send({}), { ok: 1 });
  assert.equal(n, 2);
  let m = 0;
  const unsure = createMailer({ retryDelayMs: 1, send: async () => { m++; throw new MailError('x', { stage: 'sent', transient: true, uncertain: true }); } });
  await assert.rejects(unsure.send({}));
  assert.equal(m, 1);
});

// ---------- HTTP-ендпоінт ----------
const ORIGIN = 'https://wattway.onrender.com';
const config = { ...loadConfig({ SMTP_FROM: 'WattWay <noreply@wattway.test>', SMTP_TO: 'admin@wattway.test' }) };

async function startApp({ send, configured = true } = {}) {
  const sent = [];
  const logs = [];
  const mailer = { configured, send: async (msg) => { sent.push(msg); return send ? send(msg, sent.length) : { messageId: msg.messageId }; } };
  const handle = createContactHandler({ mailer, from: config.from, to: config.to, site: config.site, log: (l) => logs.push(l) });
  const server = http.createServer(createApp({ config, handle, verify: async () => ({}), log: (l) => logs.push(l) }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const request = (method, path, body, headers = {}) => new Promise((resolve, reject) => {
    const payload = body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body);
    const req = http.request({ host: '127.0.0.1', port: server.address().port, method, path,
      headers: { origin: ORIGIN, 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7', ...headers } }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data ? JSON.parse(data) : null }));
    });
    req.on('error', reject);
    req.end(payload);
  });
  const post = (fields = {}, headers) => request('POST', '/api/contact', { ...valid, requestId: `req-${Math.random().toString(36).slice(2)}-0000000000`, elapsedMs: 9000, ...fields }, headers);
  return { sent, logs, request, post, close: () => server.close() };
}

test('ендпоінт: успіх — лист адміністраторові з усіма полями + підтвердження клієнтові', async () => {
  const app = await startApp();
  try {
    const r = await app.post();
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { ok: true, confirmation: true });
    assert.equal(r.headers['access-control-allow-origin'], ORIGIN);
    assert.equal(app.sent.length, 2);
    const [admin, client] = app.sent;
    assert.deepEqual(admin.to, config.to);
    assert.deepEqual(admin.replyTo, { name: valid.name, address: valid.email });
    for (const v of [valid.name, valid.email, 'Бронювання', valid.message]) assert.ok(admin.text.includes(v), v);
    assert.deepEqual(client.to, [{ name: valid.name, address: valid.email }]);
    assert.equal(client.text.includes(valid.message), false);
    assert.equal(app.logs.some((l) => l.includes(valid.email) || l.includes(valid.message)), false, 'особисті дані не потрапляють у лог');
  } finally { app.close(); }
});

test('ендпоінт: CORS — preflight для свого сайту, чужий Origin відхилено', async () => {
  const app = await startApp();
  try {
    const pre = await app.request('OPTIONS', '/api/contact', undefined, { 'access-control-request-method': 'POST' });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers['access-control-allow-origin'], ORIGIN);
    const bad = await app.post({}, { origin: 'https://evil.example' });
    assert.equal(bad.status, 403);
    assert.equal(bad.headers['access-control-allow-origin'], undefined);
    const noOrigin = await app.post({}, { origin: '' });
    assert.equal(noOrigin.status, 403);
    assert.equal(app.sent.length, 0);
  } finally { app.close(); }
});

test('ендпоінт: повтор того самого requestId (і паралельний) не дублює листи', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const app = await startApp({ send: async (msg, n) => { if (n === 1) await gate; return {}; } });
  try {
    const body = { requestId: 'same-request-id-123456' };
    const a = app.post(body);
    const b = app.post(body);
    await new Promise((r) => setTimeout(r, 50));
    release();
    const [ra, rb] = await Promise.all([a, b]);
    const rc = await app.post(body);
    assert.deepEqual([ra.status, rb.status, rc.status], [200, 200, 200]);
    assert.equal(app.sent.length, 2, 'один лист адміністраторові + одне підтвердження');
  } finally { app.close(); }
});

test('ендпоінт: антиспам — поле-пастка, надто швидке заповнення, невалідні поля', async () => {
  const app = await startApp();
  try {
    assert.deepEqual((await app.post({ contact_ref: 'http://spam' })).body, { ok: false, code: 'rejected' });
    assert.deepEqual((await app.post({ elapsedMs: 500 })).body, { ok: false, code: 'too_fast' });
    assert.deepEqual((await app.post({ elapsedMs: undefined })).body, { ok: false, code: 'too_fast' });
    const inv = await app.post({ email: 'nope' });
    assert.equal(inv.status, 422);
    assert.equal(inv.body.code, 'invalid');
    assert.ok(inv.body.fields.email);
    assert.equal((await app.post({ requestId: 'short' })).status, 400);
    assert.equal((await app.request('POST', '/api/contact', '{oops')).status, 400);
    assert.equal((await app.request('POST', '/api/contact', JSON.stringify(valid), { 'content-type': 'text/plain' })).status, 415);
    assert.equal((await app.request('POST', '/api/contact', JSON.stringify({ ...valid, message: 'x'.repeat(20000) }))).status, 413);
    assert.equal(app.sent.length, 0);
  } finally { app.close(); }
});

test('ендпоінт: ліміт запитів з однієї адреси — 429 з Retry-After', async () => {
  const app = await startApp();
  try {
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await app.post({ email: `u${i}@example.com` })).status);
    assert.deepEqual(codes, [200, 200, 200, 200, 200, 429]);
    const r = await app.post({ email: 'other@example.com' });
    assert.ok(Number(r.headers['retry-after']) > 0);
    assert.equal((await app.post({ email: 'u9@example.com' }, { 'x-forwarded-for': '198.51.100.1' })).status, 200);
  } finally { app.close(); }
});

test('ендпоінт: ліміт на один email — 3 на годину', async () => {
  const app = await startApp();
  try {
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await app.post({}, { 'x-forwarded-for': `198.51.100.${i}` })).status);
    assert.deepEqual(codes, [200, 200, 200, 429]);
  } finally { app.close(); }
});

test('ендпоінт: збій відправки — помилка, не успіх; повтор того самого запиту надсилає знову', async () => {
  let fail = true;
  const app = await startApp({ send: async () => { if (fail) throw new MailError('SMTP auth: 535', { stage: 'auth' }); return {}; } });
  try {
    const body = { requestId: 'retry-after-failure-1' };
    const r1 = await app.post(body);
    assert.equal(r1.status, 502);
    assert.deepEqual(r1.body, { ok: false, code: 'send_failed' });
    fail = false;
    const r2 = await app.post(body);
    assert.equal(r2.status, 200);
    assert.equal(app.sent.length, 3);
  } finally { app.close(); }
});

test('ендпоінт: «можливо надіслано» — повтор не надсилає вдруге', async () => {
  const app = await startApp({ send: async () => { throw new MailError('SMTP sent: таймаут', { stage: 'sent', transient: true, uncertain: true }); } });
  try {
    const body = { requestId: 'uncertain-request-01' };
    assert.deepEqual((await app.post(body)).body, { ok: false, code: 'uncertain' });
    assert.deepEqual((await app.post(body)).body, { ok: false, code: 'uncertain' });
    assert.equal(app.sent.length, 1);
  } finally { app.close(); }
});

test('ендпоінт: збій підтвердження клієнтові не скасовує успіх', async () => {
  const app = await startApp({ send: async (msg, n) => { if (n === 2) throw new MailError('550 mailbox', { stage: 'envelope', code: 550 }); return {}; } });
  try {
    assert.deepEqual((await app.post()).body, { ok: true, confirmation: false });
  } finally { app.close(); }
});

test('ендпоінт: пошту не налаштовано — 503; /health відповідає', async () => {
  const app = await startApp({ configured: false });
  try {
    assert.deepEqual((await app.post()).body, { ok: false, code: 'not_configured' });
    assert.deepEqual((await app.request('GET', '/health')).body, { ok: true });
    assert.equal((await app.request('GET', '/api/contact')).status, 405);
  } finally { app.close(); }
});

// ---------- Клієнт форми ----------
test('клієнт: перевірка полів', () => {
  assert.deepEqual(validate({ name: 'Олена', email: 'o@e.ua', message: 'достатньо довго' }), {});
  assert.deepEqual(Object.keys(validate({ name: 'О', email: 'o@', message: 'мало' })).sort(), ['email', 'message', 'name']);
});

test('клієнт: успіх лише при { ok: true } від сервера', async () => {
  const reply = (status, body) => async () => new Response(JSON.stringify(body), { status });
  assert.equal((await postContact('/x', {}, { fetchImpl: reply(200, { ok: true }) })).ok, true);
  assert.equal((await postContact('/x', {}, { fetchImpl: reply(200, { ok: false }) })).ok, false);
  assert.equal((await postContact('/x', {}, { fetchImpl: reply(502, { ok: false, code: 'send_failed' }) })).data.code, 'send_failed');
  assert.equal((await postContact('/x', {}, { fetchImpl: async () => new Response('<html>', { status: 500 }) })).ok, false);
  assert.match(messageFor('send_failed'), /Не вдалося надіслати/);
});

test('клієнт: мережевий збій — один повтор з тим самим requestId; таймаут — без повтору', async () => {
  const bodies = [];
  const flaky = async (url, init) => { bodies.push(JSON.parse(init.body)); if (bodies.length === 1) throw new TypeError('Failed to fetch'); return new Response('{"ok":true}', { status: 200 }); };
  assert.equal((await postContact('/x', { requestId: 'abc' }, { fetchImpl: flaky, retryDelayMs: 1 })).ok, true);
  assert.deepEqual(bodies.map((b) => b.requestId), ['abc', 'abc']);
  let calls = 0;
  const hang = (url, init) => { calls++; return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))); };
  assert.deepEqual(await postContact('/x', {}, { fetchImpl: hang, timeoutMs: 30 }), { ok: false, data: { code: 'timeout' } });
  assert.equal(calls, 1);
  const down = async () => { throw new TypeError('Failed to fetch'); };
  assert.deepEqual(await postContact('/x', {}, { fetchImpl: down, retryDelayMs: 1 }), { ok: false, data: { code: 'network' } });
});

test('clientIp: адреса від Cloudflare важливіша за X-Forwarded-For, який клієнт може підробити', () => {
  const req = (headers) => ({ headers, socket: { remoteAddress: '10.0.0.1' } });
  assert.equal(clientIp(req({ 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '1.2.3.4, 203.0.113.9' })), '203.0.113.9');
  // True-Client-IP клієнт може надіслати сам — йому не віримо; з X-Forwarded-For — остання адреса (дописав проксі).
  assert.equal(clientIp(req({ 'true-client-ip': '203.0.113.8', 'x-forwarded-for': '1.2.3.4' })), '1.2.3.4');
  assert.equal(clientIp(req({ 'x-forwarded-for': '6.6.6.6, 198.51.100.5' })), '198.51.100.5');
  assert.equal(clientIp(req({ 'x-forwarded-for': ' , ' })), '10.0.0.1');
  assert.equal(clientIp(req({})), '10.0.0.1');
});

test('/health/smtp: назовні лише крок збою, без тексту помилки', async () => {
  const logs = [];
  const handler = createApp({ config: { origins: [] }, handle: async () => ({}), log: (m) => logs.push(m),
    verify: async () => { throw new MailError('SMTP auth: 535 bad creds at smtp-relay.brevo.com:587', { stage: 'auth' }); } });
  const server = http.createServer(handler).listen(0);
  try {
    const { port } = server.address();
    const body = await new Promise((resolve, reject) => http.get(`http://127.0.0.1:${port}/health/smtp`, (res) => {
      let s = ''; res.on('data', (c) => { s += c; }); res.on('end', () => resolve({ status: res.statusCode, json: JSON.parse(s) }));
    }).on('error', reject));
    assert.equal(body.status, 503);
    assert.deepEqual(body.json, { ok: false, stage: 'auth' });
    assert.ok(logs.some((m) => m.includes('535')), 'деталі — у лозі');
  } finally { server.close(); }
});
