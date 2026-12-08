// Поле вводу повідомлення: Enter — надіслати, Shift+Enter — новий рядок, авторозмір до 5 рядків.
// Кнопка зі смайликом відкриває панель: емодзі вставляються в текст, стікер надсилається одразу.
import { h } from '../ui.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { EMOJI, STICKERS, stickerThumb, insertAt } from '../stickers.js';

const MAX_ROWS = 5;
const TYPING_EVERY_MS = 3000;

// onSend отримує вже обрізаний текст; поле очищується одразу (повідомлення показується оптимістично).
// onSendSticker отримує id стікера (див. js/stickers.js).
export function createComposer({ onSend, onSendSticker, onTyping, now = () => Date.now() }) {
  let lastTyping = -Infinity;
  let tab = 'emoji';
  const textarea = h('textarea', { class: 'composer-input', rows: 1, maxlength: 2000, placeholder: t('Повідомлення…'), 'aria-label': t('Повідомлення') });
  const button = h('button', { type: 'submit', class: 'composer-send', 'aria-label': t('Надіслати') }, icon('send', { size: 18 }));

  const resize = () => {
    textarea.style.height = 'auto';
    const line = parseFloat(getComputedStyle(textarea).lineHeight) || 20;
    textarea.style.height = `${Math.min(textarea.scrollHeight, line * MAX_ROWS + 16)}px`;
  };

  function send() {
    const text = textarea.value.trim();
    if (!text || textarea.disabled) return;
    textarea.value = '';
    resize();
    void onSend(text);
  }

  // ---------- Панель емодзі й стікерів ----------
  const grid = h('div', { class: 'emoji-grid' });
  const tabs = ['emoji', 'stickers'].map((name) => h('button', {
    type: 'button', class: 'emoji-tab', role: 'tab', dataset: { tab: name },
    onclick: () => { tab = name; drawPanel(); },
  }, name === 'emoji' ? t('Емодзі') : t('Стікери')));
  const panel = h('div', { class: 'emoji-panel', hidden: true, role: 'dialog', 'aria-label': t('Емодзі й стікери') },
    h('div', { class: 'emoji-tabs', role: 'tablist' }, tabs), grid);
  const toggle = h('button', {
    type: 'button', class: 'composer-emoji', 'aria-label': t('Емодзі й стікери'), 'aria-expanded': 'false',
    onclick: () => setOpen(panel.hidden),
  }, icon('smile', { size: 22 }));

  // Клік повз панель її закриває; слухач живе лише поки панель відкрита.
  const outside = (e) => { if (!el.contains(e.target)) setOpen(false); };
  function setOpen(on) {
    panel.hidden = !on;
    toggle.setAttribute('aria-expanded', String(on));
    if (on) { drawPanel(); document.addEventListener('pointerdown', outside); }
    else document.removeEventListener('pointerdown', outside);
  }

  function insertEmoji(emoji) {
    const { value, caret } = insertAt(textarea.value, textarea.selectionStart, textarea.selectionEnd, emoji);
    if (value.length > 2000) return;
    textarea.value = value;
    textarea.setSelectionRange(caret, caret);
    textarea.dispatchEvent(new Event('input'));
    textarea.focus({ preventScroll: true });
  }

  function drawPanel() {
    tabs.forEach((b) => { const on = b.dataset.tab === tab; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });
    grid.className = `emoji-grid${tab === 'stickers' ? ' stickers' : ''}`;
    grid.replaceChildren(...(tab === 'emoji'
      ? EMOJI.map((e) => h('button', { type: 'button', class: 'emoji-btn', 'aria-label': e, onclick: () => insertEmoji(e) }, e))
      : STICKERS.map((s) => h('button', {
        type: 'button', class: 'sticker-btn', 'aria-label': `${t('Стікер')} ${s.emoji}`,
        onclick: () => { if (textarea.disabled) return; setOpen(false); void onSendSticker?.(s.id); },
      }, h('img', { src: stickerThumb(s.id), alt: s.emoji, width: 64, height: 64, loading: 'lazy', decoding: 'async' })))));
  }

  textarea.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) { e.preventDefault(); setOpen(false); return; }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); send(); }
  });
  textarea.addEventListener('input', () => {
    resize();
    const t = now();
    if (textarea.value.trim() && t - lastTyping >= TYPING_EVERY_MS) { lastTyping = t; onTyping?.(); }
  });

  const el = h('form', { class: 'composer', onsubmit: (e) => { e.preventDefault(); setOpen(false); send(); textarea.focus(); } }, panel, toggle, textarea, button);
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { setOpen(false); toggle.focus(); } });
  return {
    el,
    focus: () => textarea.focus({ preventScroll: true }),
    // Закритий чат: поле неактивне й пояснює чому.
    setDisabled(on) {
      textarea.disabled = on; button.disabled = on; toggle.disabled = on;
      if (on) setOpen(false);
      textarea.placeholder = on ? t('Чат закрито') : t('Повідомлення…');
    },
  };
}
