// Листи у стилі WattWay: м'ятна шапка, темно-зелений текст, зелений акцент. Таблична верстка й вбудовані стилі — для поштових клієнтів.
export const TOPICS = { booking: 'Бронювання', spot: 'Точка зарядки', partnership: 'Співпраця', other: 'Інше' };

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const multiline = (s) => esc(s).replace(/\n/g, '<br>');

const C = { mint: '#CFEDD8', green: '#16CC22', ink: '#103C21', muted: '#4A6B56', line: '#B4D3BE', paper: '#F1F1F1', white: '#FFFFFF' };
const FONT = "Rubik, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";

function layout({ preheader, title, content, footer }) {
  return `<!doctype html>
<html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light">
<title>${esc(title)}</title>
<style>@media (max-width:620px){.ww-card{border-radius:0!important}.ww-pad{padding:20px!important}.ww-row td{display:block!important;width:auto!important}}</style>
</head><body style="margin:0;padding:0;background:${C.paper};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.paper};"><tr><td align="center" style="padding:24px 8px;">
<table role="presentation" class="ww-card" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:${C.white};border:1px solid ${C.line};border-radius:20px;overflow:hidden;font-family:${FONT};color:${C.ink};">
<tr><td class="ww-pad" style="background:${C.mint};border-bottom:3px solid ${C.green};padding:20px 32px;font-size:24px;font-weight:700;letter-spacing:-.5px;color:${C.ink};">Watt<span style="color:${C.green};">way</span></td></tr>
<tr><td class="ww-pad" style="padding:28px 32px;">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:${C.ink};">${esc(title)}</h1>
${content}
</td></tr>
<tr><td class="ww-pad" style="padding:16px 32px;border-top:1px solid ${C.line};font-size:13px;line-height:1.5;color:${C.muted};">${footer}</td></tr>
</table></td></tr></table></body></html>`;
}

const row = (label, value) => `<tr class="ww-row"><td width="140" style="padding:10px 12px 10px 0;border-bottom:1px solid ${C.line};font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:${C.muted};vertical-align:top;">${esc(label)}</td><td style="padding:10px 0;border-bottom:1px solid ${C.line};font-size:15px;line-height:1.55;color:${C.ink};word-break:break-word;">${value}</td></tr>`;

const kyivTime = (date) => date.toLocaleString('uk-UA', { timeZone: 'Europe/Kyiv', dateStyle: 'long', timeStyle: 'short' });

// Адміністраторові — усі поля звернення.
export function adminEmail(data, { date = new Date(), site } = {}) {
  const topic = TOPICS[data.topic] ?? data.topic;
  const fields = [['Ім\'я', data.name], ['Email', data.email], ['Тема', topic], ['Повідомлення', data.message], ['Надіслано', kyivTime(date)]];
  const content = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
${row('Ім\'я', esc(data.name))}
${row('Email', `<a href="mailto:${esc(data.email)}" style="color:${C.ink};">${esc(data.email)}</a>`)}
${row('Тема', esc(topic))}
${row('Повідомлення', multiline(data.message))}
${row('Надіслано', esc(kyivTime(date)))}
</table>
<p style="margin:20px 0 0;"><a href="mailto:${esc(data.email)}" style="display:inline-block;background:${C.green};color:${C.white};text-decoration:none;font-weight:700;padding:12px 22px;border-radius:999px;">Відповісти</a></p>`;
  return {
    html: layout({ preheader: `${topic}: ${data.message.slice(0, 90)}`, title: 'Нове звернення з сайту', content,
      footer: `Лист із контактної форми ${site ? `<a href="${esc(site)}/contacts/" style="color:${C.muted};">${esc(site.replace(/^https?:\/\//, ''))}/contacts/</a>` : 'сайту'}. «Відповісти» в поштовому клієнті надішле відповідь клієнтові.` }),
    text: `Нове звернення з сайту WattWay\n\n${fields.map(([k, v]) => `${k}: ${v}`).join('\n')}\n`,
  };
}

// Клієнтові — лише підтвердження. Текст повідомлення не повторюємо: інакше форму можна використати для розсилки спаму на чужі адреси.
export function clientEmail(data, { site } = {}) {
  const topic = TOPICS[data.topic] ?? data.topic;
  const content = `<p style="margin:0 0 12px;font-size:16px;line-height:1.6;">Вітаємо, ${esc(data.name)}!</p>
<p style="margin:0 0 12px;font-size:16px;line-height:1.6;">Ми отримали ваше звернення на тему «${esc(topic)}» і відповімо на цю адресу якнайшвидше.</p>
<p style="margin:0;font-size:14px;line-height:1.6;color:${C.muted};">Якщо ви не заповнювали форму на сайті WattWay, просто проігноруйте цей лист.</p>
${site ? `<p style="margin:20px 0 0;"><a href="${esc(site)}/" style="display:inline-block;background:${C.green};color:${C.white};text-decoration:none;font-weight:700;padding:12px 22px;border-radius:999px;">Відкрити WattWay</a></p>` : ''}`;
  return {
    html: layout({ preheader: 'Ми отримали ваше повідомлення', title: 'Дякуємо за звернення', content, footer: 'Це автоматичний лист — відповідати на нього не потрібно.' }),
    text: `Вітаємо, ${data.name}!\n\nМи отримали ваше звернення на тему «${topic}» і відповімо на цю адресу якнайшвидше.\nЯкщо ви не заповнювали форму на сайті WattWay, просто проігноруйте цей лист.\n${site ? `\n${site}/\n` : ''}`,
  };
}
