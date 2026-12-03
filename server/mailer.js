// Відправлення листів без залежностей: SMTP зі STARTTLS (Brevo relay) і запасний шлях — Brevo HTTPS API.
import net from 'node:net';
import tls from 'node:tls';
import { randomBytes } from 'node:crypto';

// stage — на якому кроці збій; transient — можна повторити; uncertain — лист міг уже піти (повтор дасть дубль).
export class MailError extends Error {
  constructor(message, { stage, code = 0, transient = false, uncertain = false } = {}) {
    super(message);
    this.name = 'MailError';
    Object.assign(this, { stage, code, transient, uncertain });
  }
}

const ADDRESS = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;
export const isEmail = (s) => typeof s === 'string' && s.length <= 254 && ADDRESS.test(s);

// «Ім'я <a@b.ua>» або «a@b.ua» → { name, address }.
export function parseAddress(value) {
  const s = String(value ?? '').trim();
  const m = s.match(/^(.*)<([^<>]+)>$/);
  const name = m ? m[1].trim().replace(/^"(.*)"$/, '$1') : '';
  const address = (m ? m[2] : s).trim();
  if (!isEmail(address)) throw new Error(`Некоректна адреса «${s}»`);
  return { name, address };
}

const oneLine = (s) => String(s ?? '').replace(/[\r\n\u2028\u2029\t]+/g, ' ').trim();
const ascii = (s) => /^[\x20-\x7e]*$/.test(s);

// RFC 2047: кодовані слова до 75 символів, UTF-8 не розриваємо посеред символу.
export function encodeHeader(value) {
  const s = oneLine(value);
  if (ascii(s)) return s;
  const words = [];
  let chunk = '';
  for (const ch of s) {
    if (Buffer.byteLength(chunk + ch) > 45) { words.push(chunk); chunk = ''; }
    chunk += ch;
  }
  if (chunk) words.push(chunk);
  return words.map((w) => `=?UTF-8?B?${Buffer.from(w).toString('base64')}?=`).join('\r\n ');
}

const mailbox = ({ name, address }) => {
  const n = oneLine(name);
  if (!n) return `<${address}>`;
  return `${ascii(n) ? `"${n.replace(/["\\]/g, '\\$&')}"` : encodeHeader(n)} <${address}>`;
};
const base64Lines = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/.{76}(?=.)/g, '$&\r\n');

export function buildMime({ from, to, replyTo, subject, text, html, messageId, date = new Date() }) {
  const boundary = `=_ww_${randomBytes(12).toString('hex')}`;
  const headers = [
    `From: ${mailbox(from)}`,
    `To: ${to.map(mailbox).join(', ')}`,
    replyTo && `Reply-To: ${mailbox(replyTo)}`,
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${date.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: ${messageId}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ].filter(Boolean);
  const part = (type, body) => `--${boundary}\r\nContent-Type: ${type}; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${base64Lines(body)}\r\n`;
  return `${headers.join('\r\n')}\r\n\r\n${part('text/plain', text)}${part('text/html', html)}--${boundary}--\r\n`;
}

// ---------- SMTP ----------
class Connection {
  constructor(socket, timeoutMs) {
    this.timeoutMs = timeoutMs;
    this.replies = [];
    this.pending = [];
    this.buffer = '';
    this.waiter = null;
    this.error = null;
    this.attach(socket);
  }

  attach(socket) {
    this.socket = socket;
    this.error = null;
    socket.setTimeout(this.timeoutMs);
    socket.on('timeout', () => socket.destroy(new Error(`таймаут ${this.timeoutMs / 1000} с`)));
    socket.on('data', (chunk) => this.onData(chunk));
    socket.on('error', (e) => this.fail(e));
    socket.on('close', () => this.fail(new Error('з\'єднання закрито')));
  }

  detach() {
    for (const ev of ['timeout', 'data', 'error', 'close']) this.socket.removeAllListeners(ev);
    this.socket.on('error', () => {});
    this.socket.setTimeout(0);
  }

  onData(chunk) {
    this.buffer += chunk.toString('utf8');
    let i;
    while ((i = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, i).replace(/\r$/, '');
      this.buffer = this.buffer.slice(i + 1);
      this.pending.push(line);
      if (/^\d{3}(?:\s|$)/.test(line)) {
        this.replies.push({ code: Number(line.slice(0, 3)), lines: this.pending.map((l) => l.slice(4)) });
        this.pending = [];
      }
    }
    this.flush();
  }

  fail(e) { this.error ??= e; this.flush(); }

  flush() {
    const w = this.waiter;
    if (!w) return;
    if (this.replies.length) { this.waiter = null; w.resolve(this.replies.shift()); }
    else if (this.error) { this.waiter = null; w.reject(this.error); }
  }

  async cmd(line, expect, stage) {
    if (line != null) this.socket.write(`${line}\r\n`);
    let reply;
    try { reply = await new Promise((resolve, reject) => { this.waiter = { resolve, reject }; this.flush(); }); }
    catch (e) { throw new MailError(`SMTP ${stage}: ${e.message}`, { stage, transient: true, uncertain: stage === 'sent' }); }
    if (!expect.includes(reply.code)) {
      throw new MailError(`SMTP ${stage}: ${reply.code} ${reply.lines.join(' ').slice(0, 200)}`,
        { stage, code: reply.code, transient: reply.code >= 400 && reply.code < 500 });
    }
    return reply;
  }
}

function open({ host, port, implicitTls, tlsOptions, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const s = implicitTls ? tls.connect({ host, port, servername: host, ...tlsOptions }) : net.connect({ host, port });
    const timer = setTimeout(() => { s.destroy(); reject(new MailError(`SMTP connect: таймаут ${host}:${port}`, { stage: 'connect', transient: true })); }, timeoutMs);
    s.once(implicitTls ? 'secureConnect' : 'connect', () => { clearTimeout(timer); s.removeAllListeners('error'); resolve(s); });
    s.once('error', (e) => { clearTimeout(timer); reject(new MailError(`SMTP connect ${host}:${port}: ${e.code || e.message}`, { stage: 'connect', transient: true })); });
  });
}

function startTls(socket, host, tlsOptions) {
  return new Promise((resolve, reject) => {
    const s = tls.connect({ socket, servername: host, ...tlsOptions });
    s.once('secureConnect', () => { s.removeAllListeners('error'); resolve(s); });
    s.once('error', (e) => reject(new MailError(`SMTP STARTTLS: ${e.code || e.message}`, { stage: 'starttls' })));
  });
}

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const dotStuff = (s) => s.replace(/(^|\r\n)\./g, '$1..');

// msg = null — лише перевірка: з'єднання, STARTTLS і вхід, без листа.
export async function sendSmtp({ host, port, user, pass, timeoutMs = 10000, tlsOptions = {}, clientName = 'wattway-mail' }, msg) {
  const implicitTls = Number(port) === 465;
  const conn = new Connection(await open({ host, port, implicitTls, tlsOptions, timeoutMs }), timeoutMs);
  const deadline = setTimeout(() => conn.socket.destroy(new Error('загальний таймаут')), timeoutMs * 3);
  try {
    await conn.cmd(null, [220], 'greeting');
    let ehlo = await conn.cmd(`EHLO ${clientName}`, [250], 'ehlo');
    if (!implicitTls) {
      if (!ehlo.lines.some((l) => /^STARTTLS\b/i.test(l))) throw new MailError('SMTP: сервер не пропонує STARTTLS — без шифрування не надсилаємо', { stage: 'starttls' });
      await conn.cmd('STARTTLS', [220], 'starttls');
      conn.detach();
      conn.attach(await startTls(conn.socket, host, tlsOptions));
      ehlo = await conn.cmd(`EHLO ${clientName}`, [250], 'ehlo');
    }
    if (user) {
      const auth = ehlo.lines.find((l) => /^AUTH\b/i.test(l)) ?? '';
      if (/\bPLAIN\b/i.test(auth)) await conn.cmd(`AUTH PLAIN ${b64(`\0${user}\0${pass}`)}`, [235], 'auth');
      else {
        await conn.cmd('AUTH LOGIN', [334], 'auth');
        await conn.cmd(b64(user), [334], 'auth');
        await conn.cmd(b64(pass), [235], 'auth');
      }
    }
    if (!msg) return { verified: true };
    await conn.cmd(`MAIL FROM:<${msg.from.address}>`, [250], 'envelope');
    for (const r of msg.to) await conn.cmd(`RCPT TO:<${r.address}>`, [250, 251], 'envelope');
    await conn.cmd('DATA', [354], 'data');
    const reply = await conn.cmd(`${dotStuff(buildMime(msg))}.`, [250], 'sent');
    await conn.cmd('QUIT', [221], 'quit').catch(() => {});
    return { messageId: msg.messageId, response: reply.lines.join(' ').slice(0, 200) };
  } finally {
    clearTimeout(deadline);
    conn.socket.destroy();
  }
}

// ---------- Brevo HTTPS API (порт 443, якщо SMTP-порт закритий хостингом) ----------
const contact = ({ name, address }) => ({ email: address, ...(name && { name }) });

export async function sendBrevoApi({ apiKey, timeoutMs = 15000, fetchImpl = fetch }, msg) {
  let res;
  try {
    res = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: contact(msg.from), to: msg.to.map(contact), ...(msg.replyTo && { replyTo: contact(msg.replyTo) }),
        subject: oneLine(msg.subject), htmlContent: msg.html, textContent: msg.text,
      }),
    });
  } catch (e) {
    const timeout = e.name === 'TimeoutError';
    throw new MailError(`Brevo API: ${timeout ? 'таймаут' : e.message}`, { stage: 'api', transient: true, uncertain: timeout });
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new MailError(`Brevo API: HTTP ${res.status} ${body.slice(0, 200)}`, { stage: 'api', code: res.status, transient: res.status === 429 || res.status >= 500 });
  }
  const data = await res.json().catch(() => ({}));
  return { messageId: data.messageId ?? msg.messageId };
}

// SMTP — основний шлях; якщо порт недоступний і задано BREVO_API_KEY — HTTPS API.
// Тимчасовий збій, після якого лист точно не пішов, повторюємо один раз.
export function createMailer({ smtp, brevoApiKey, log = () => {}, retryDelayMs = 1500, send: sendImpl }) {
  const hasSmtp = Boolean(smtp?.host && smtp.user && smtp.pass);
  async function once(msg) {
    if (sendImpl) return sendImpl(msg);
    if (hasSmtp) {
      try { return await sendSmtp(smtp, msg); }
      catch (e) {
        if (!brevoApiKey || !['connect', 'greeting', 'ehlo', 'starttls'].includes(e.stage)) throw e;
        log(`SMTP недоступний (${e.message}) — надсилаю через Brevo API`);
      }
    }
    if (brevoApiKey) return sendBrevoApi({ apiKey: brevoApiKey }, msg);
    throw new MailError('Пошту не налаштовано', { stage: 'config' });
  }
  return {
    configured: Boolean(sendImpl || hasSmtp || brevoApiKey),
    async send(msg) {
      try { return await once(msg); }
      catch (e) {
        if (!e.transient || e.uncertain) throw e;
        await new Promise((r) => setTimeout(r, retryDelayMs));
        return once(msg);
      }
    },
    verify: () => (hasSmtp ? sendSmtp(smtp, null) : Promise.reject(new MailError('SMTP не налаштовано', { stage: 'config' }))),
  };
}
