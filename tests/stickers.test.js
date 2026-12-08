import { test, eq } from './runner.js';
import { STICKERS, EMOJI, stickerBody, parseSticker, stickerSrc, stickerThumb, insertAt } from '../js/stickers.js';

test('stickers: тіло повідомлення туди й назад', () => {
  const s = parseSticker(stickerBody('1f44d'));
  eq([s?.id, s?.emoji], ['1f44d', '👍']);
  eq(parseSticker(' [sticker:26a1] ')?.emoji, '⚡');
});

test('stickers: невідомий id, зайвий текст і порожнє тіло — звичайний текст', () => {
  eq([parseSticker('[sticker:dead]'), parseSticker('ок [sticker:1f44d]'), parseSticker('[sticker:../x]'), parseSticker(null), parseSticker('')],
    [null, null, null, null, null]);
});

test('stickers: id унікальні, тіло вміщується в ліміт бази, шлях до файлу', () => {
  const ids = STICKERS.map((s) => s.id);
  eq(new Set(ids).size, ids.length);
  eq(ids.every((id) => stickerBody(id).length <= 2000 && /^[0-9a-f_]+$/.test(id)), true);
  eq(stickerSrc('1f44d'), 'assets/stickers/1f44d.webp');
  eq(EMOJI.length > 0 && new Set(EMOJI).size === EMOJI.length, true);
});

test('stickers: анімація й значок кожного стікера є на сервері, значки легкі', async () => {
  const missing = [];
  let thumbs = 0;
  for (const s of STICKERS) {
    for (const src of [stickerSrc(s.id), stickerThumb(s.id)]) {
      const r = await fetch(`../${src}`);
      if (!r.ok) { missing.push(src); continue; }
      if (src === stickerThumb(s.id)) thumbs += (await r.arrayBuffer()).byteLength;
    }
  }
  eq(missing, []);
  // Панель вантажить усі значки одразу — тримаємо їх разом до 100 КБ.
  eq(thumbs < 100 * 1024, true, `значки разом ${thumbs} Б`);
});

test('insertAt: у курсор, замість виділення, у кінець', () => {
  eq(insertAt('ab', 1, 1, '🙂'), { value: 'a🙂b', caret: 1 + '🙂'.length });
  eq(insertAt('abcd', 1, 3, '!'), { value: 'a!d', caret: 2 });
  eq(insertAt('ab', undefined, undefined, '!'), { value: 'ab!', caret: 3 });
});
