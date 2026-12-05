import { test, eq } from './runner.js';
import { PHOTO_LIMITS, AVATAR_RESIZE, checkPhotos, photoPath, scaledSize, resizeImage } from '../js/photos.js';

const file = (type, size, name = 'a') => ({ type, size, name });

test('checkPhotos: формат, розмір і ліміт кількості', () => {
  const r1 = checkPhotos([file('text/plain', 10, 'note.txt')], 0);
  eq(r1.ok.length, 0); eq(/формат/i.test(r1.errors[0]), true);
  const r2 = checkPhotos([file('image/jpeg', 3 * 1024 * 1024, 'big.jpg')], 0);
  eq(r2.ok.length, 0); eq(r2.errors[0].includes('2 МБ'), true);
  const r3 = checkPhotos([file('image/png', 100, 'a.png'), file('image/webp', 100, 'b.webp')], 4);
  eq(r3.ok.length, 1); eq(r3.errors.length, 1); eq(r3.errors[0].includes('5'), true);
});

test('checkPhotos: великий файл до стискання допускається, якщо стиснення ще попереду', () => {
  eq(checkPhotos([file('image/jpeg', 8 * 1024 * 1024)], 0, { beforeResize: true }).ok.length, 1);
  // А завеликий оригінал — повідомлення про ліміт до стискання (25 МБ), не про 2 МБ.
  eq(checkPhotos([file('image/jpeg', 30 * 1024 * 1024, 'huge.jpg')], 0, { beforeResize: true }).errors[0].includes('25 МБ'), true);
});

// Фото з шуму (не стискається): 1600×1200 у PNG — понад 7 МБ, як фото, збережене телефоном у PNG.
// resizeImage отримує canvas, а не File: createImageBitmap приймає обидва, а декодування файлу
// в headless Chrome з віртуальним часом (tests/run-headless.sh) не завершується.
function noisyPng(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(width, height);
  for (let i = 0; i < img.data.length; i += 65536) crypto.getRandomValues(img.data.subarray(i, i + 65536));
  ctx.putImageData(img, 0, 0); // альфа теж випадкова — для PNG так навіть важче стиснути
  return Object.assign(canvas, { type: 'image/png' });
}
const pngSize = (canvas) => new Promise((r) => canvas.toBlob((b) => r(b.size), 'image/png'));
// Ширина й висота JPEG із маркера SOF — без декодування картинки.
async function jpegSize(blob) {
  const b = new Uint8Array(await blob.arrayBuffer());
  for (let i = 2; i < b.length;) {
    const marker = b[i + 1];
    if (marker >= 0xc0 && marker <= 0xc3) return [(b[i + 7] << 8) | b[i + 8], (b[i + 5] << 8) | b[i + 6]];
    i += 2 + ((b[i + 2] << 8) | b[i + 3]);
  }
  return null;
}

let bigPng = null; // один на два тести
const bigNoisyPng = () => (bigPng ??= noisyPng(1600, 1200));

test('resizeImage: великий PNG після стискання вміщається в ліміт сховища (баг беты: 413 на аватарці)', async () => {
  const source = bigNoisyPng();
  eq(await pngSize(source) > PHOTO_LIMITS.bytes, true); // без виправлення такий файл ішов у Storage як є
  const blob = await resizeImage(source);
  eq([blob.size <= PHOTO_LIMITS.bytes, blob.type], [true, 'image/jpeg']);
});

test('resizeImage: невеликий PNG лишається PNG (прозорість)', async () => {
  const blob = await resizeImage(noisyPng(200, 150));
  eq(blob.type, 'image/png');
});

test('resizeImage для аватарки: JPEG до 512 px', async () => {
  const blob = await resizeImage(bigNoisyPng(), AVATAR_RESIZE);
  eq(blob.type, 'image/jpeg');
  eq(await jpegSize(blob), [512, 384]);
});

test('resizeImage: якщо не вміщається навіть JPEG — помилка photo/too-large', async () => {
  let error = null;
  try { await resizeImage(noisyPng(400, 300), { maxBytes: 100 }); } catch (e) { error = e; }
  eq(error?.code, 'photo/too-large');
});

test('photoPath і scaledSize', () => {
  eq(photoPath('u1', 's1', 'image/webp', 'x'), 'u1/s1/x.webp');
  eq(photoPath('u1', 's1', 'image/jpeg', 'x'), 'u1/s1/x.jpg');
  eq(scaledSize(4000, 3000), { width: 1600, height: 1200 });
  eq(scaledSize(800, 600), { width: 800, height: 600 });
  eq(PHOTO_LIMITS.max, 5);
});

test('resizeImage: прозора аватарка в JPEG — на білому тлі, а не на чорному', async () => {
  const source = Object.assign(document.createElement('canvas'), { width: 64, height: 64, type: 'image/png' }); // повністю прозора
  const original = HTMLCanvasElement.prototype.toBlob;
  const seen = [];
  HTMLCanvasElement.prototype.toBlob = function (cb, type, quality) {
    if (this !== source) seen.push([type, [...this.getContext('2d').getImageData(0, 0, 1, 1).data]]);
    return original.call(this, cb, type, quality);
  };
  try { await resizeImage(source, AVATAR_RESIZE); } finally { HTMLCanvasElement.prototype.toBlob = original; }
  eq(seen[0], ['image/jpeg', [255, 255, 255, 255]]);
});
