import { test, eq } from './runner.js';
import { createComposer } from '../js/views/chat-composer.js';
import { setLang } from '../js/i18n.js';

const key = (el, k, shift = false) => {
  const e = new KeyboardEvent('keydown', { key: k, shiftKey: shift, bubbles: true, cancelable: true });
  el.dispatchEvent(e);
  return e;
};

test('composer: Enter надсилає й очищує, Shift+Enter — ні, пробіли не надсилаються', async () => {
  const sent = [];
  const c = createComposer({ onSend: async (t) => { sent.push(t); }, onTyping: () => {} });
  const ta = c.el.querySelector('textarea');
  ta.value = '  Привіт  ';
  key(ta, 'Enter');
  await Promise.resolve();
  eq([sent, ta.value], [['Привіт'], '']);
  ta.value = 'рядок';
  const e = key(ta, 'Enter', true);
  eq([sent.length, e.defaultPrevented], [1, false]);
  ta.value = '   ';
  key(ta, 'Enter');
  eq(sent.length, 1);
});

test('composer: сигнал «друкує» не частіше разу на 3 с', () => {
  let t = 0;
  let typed = 0;
  const c = createComposer({ onSend: async () => {}, onTyping: () => typed++, now: () => t });
  const ta = c.el.querySelector('textarea');
  for (const ms of [0, 300, 900]) { t = ms; ta.value += 'a'; ta.dispatchEvent(new Event('input')); }
  t = 3100; ta.value += 'a'; ta.dispatchEvent(new Event('input'));
  eq(typed, 2);
});

test('composer англійською: підказка, кнопка, закритий чат', () => {
  setLang('en');
  try {
    const c = createComposer({ onSend: async () => {}, onTyping: () => {} });
    const ta = c.el.querySelector('textarea');
    const before = [ta.placeholder, ta.getAttribute('aria-label'), c.el.querySelector('.composer-send').getAttribute('aria-label')];
    c.setDisabled(true);
    eq([...before, ta.placeholder], ['Message…', 'Message', 'Send', 'Chat closed']);
  } finally { setLang('uk'); }
});

test('composer: смайлик відкриває панель, емодзі вставляється в курсор', () => {
  const c = createComposer({ onSend: async () => {}, onTyping: () => {} });
  document.body.append(c.el);
  try {
    const ta = c.el.querySelector('textarea');
    const panel = c.el.querySelector('.emoji-panel');
    eq(panel.hidden, true);
    c.el.querySelector('.composer-emoji').click();
    eq(panel.hidden, false);
    ta.value = 'ab';
    ta.setSelectionRange(1, 1);
    c.el.querySelector('.emoji-btn').click();
    eq([ta.value, ta.selectionStart, panel.hidden], ['a😀b', 1 + '😀'.length, false]);
  } finally { c.el.remove(); }
});

test('composer: стікер надсилається одразу й закриває панель; у закритому чаті — ні', () => {
  const stickers = [];
  const c = createComposer({ onSend: async () => {}, onSendSticker: async (id) => { stickers.push(id); }, onTyping: () => {} });
  document.body.append(c.el);
  try {
    const panel = c.el.querySelector('.emoji-panel');
    c.el.querySelector('.composer-emoji').click();
    c.el.querySelector('[data-tab="stickers"]').click();
    c.el.querySelector('.sticker-btn').click();
    eq([stickers, panel.hidden], [['1f44d'], true]);
    c.setDisabled(true);
    eq(c.el.querySelector('.composer-emoji').disabled, true);
  } finally { c.el.remove(); }
});

test('composer: клік повз панель і Esc її закривають', () => {
  const c = createComposer({ onSend: async () => {}, onTyping: () => {} });
  document.body.append(c.el);
  try {
    const panel = c.el.querySelector('.emoji-panel');
    c.el.querySelector('.composer-emoji').click();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    eq(panel.hidden, true);
    c.el.querySelector('.composer-emoji').click();
    c.el.querySelector('textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    eq(panel.hidden, true);
  } finally { c.el.remove(); }
});
