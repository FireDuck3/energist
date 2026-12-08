// Емодзі й анімовані стікери для чату. Чисті функції.
// Стікер — звичайне повідомлення з тілом «[sticker:<id>]»: база, сповіщення й ліміти не змінюються.
// Малюнки — Noto Animated Emoji від Google (CC BY 4.0): анімація 128 px у assets/stickers/<id>.webp
// і нерухомий значок 96 px у assets/stickers/thumb/<id>.webp — панель вантажить лише значки (~2 КБ кожен).

export const STICKERS = [
  ['1f44d', '👍'], ['1f44b', '👋'], ['1f64f', '🙏'], ['1f44f', '👏'],
  ['1f602', '😂'], ['1f60a', '😊'], ['1f60d', '😍'], ['1f60e', '😎'],
  ['1f914', '🤔'], ['1f62e', '😮'], ['1f622', '😢'], ['1f621', '😡'],
  ['1f973', '🥳'], ['1f389', '🎉'], ['2764_fe0f', '❤️'], ['1f525', '🔥'],
  ['26a1', '⚡'], ['1f50b', '🔋'], ['1f50c', '🔌'], ['1f697', '🚗'],
  ['1f31e', '🌞'], ['23f0', '⏰'], ['1f4af', '💯'], ['2705', '✅'],
].map(([id, emoji]) => ({ id, emoji }));

const BY_ID = new Map(STICKERS.map((s) => [s.id, s]));

export const EMOJI = [
  '😀', '😁', '😂', '🙂', '😉', '😊', '😍', '😘', '😎', '🤔', '😮', '😅',
  '😢', '😡', '🥳', '😴', '👍', '👎', '👌', '👋', '🙏', '👏', '💪', '🤝',
  '❤️', '🔥', '⭐', '✅', '❌', '⚡', '🔋', '🔌', '🚗', '🏠', '☀️', '🌧️',
  '📍', '🕐', '⏰', '💳', '💵', '☕', '🎉', '💯', '❓', '❗', '🙌', '😇',
];

export const stickerBody = (id) => `[sticker:${id}]`;

// Невідомий id лишається звичайним текстом: зі старим або підробленим тілом нічого не зламається.
export function parseSticker(body) {
  const m = /^\[sticker:([0-9a-f_]+)\]$/.exec(String(body ?? '').trim());
  return (m && BY_ID.get(m[1])) || null;
}

export const stickerSrc = (id) => `assets/stickers/${id}.webp`;
export const stickerThumb = (id) => `assets/stickers/thumb/${id}.webp`;

// Вставка в поле вводу на місці курсора (або замість виділення); повертає новий текст і позицію курсора.
export function insertAt(value, start, end, text) {
  const a = Math.max(0, Math.min(start ?? value.length, value.length));
  const b = Math.max(a, Math.min(end ?? a, value.length));
  return { value: value.slice(0, a) + text + value.slice(b), caret: a + text.length };
}
