// Фото точок: перевірка файлів, шлях у Storage, стискання в браузері перед завантаженням.

import { t } from './i18n.js';

export const PHOTO_LIMITS = { max: 5, bytes: 2 * 1024 * 1024, width: 1600, types: ['image/jpeg', 'image/png', 'image/webp'] };
const ORIGINAL_MAX_BYTES = 25 * 1024 * 1024; // оригінал до стискання: телефонні фото бувають великими
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

// beforeResize: оригінал ще буде стиснено, тож ліміт 2 МБ перевіряємо після стискання.
export function checkPhotos(files, existingCount, { beforeResize = false } = {}) {
  const ok = [];
  const errors = [];
  for (const f of files) {
    if (!PHOTO_LIMITS.types.includes(f.type)) {
      errors.push(t('«{name}»: непідтримуваний формат — лише JPEG, PNG або WebP.', { name: f.name }));
    } else if (f.size > (beforeResize ? ORIGINAL_MAX_BYTES : PHOTO_LIMITS.bytes)) {
      const mb = (beforeResize ? ORIGINAL_MAX_BYTES : PHOTO_LIMITS.bytes) / 1024 / 1024;
      errors.push(t('«{name}»: файл завеликий — до {mb} МБ.', { name: f.name, mb }));
    } else if (existingCount + ok.length >= PHOTO_LIMITS.max) {
      errors.push(t('«{name}»: не більше {max} фото на точку.', { name: f.name, max: PHOTO_LIMITS.max }));
    } else {
      ok.push(f);
    }
  }
  return { ok, errors };
}

export const photoPath = (ownerId, spotId, type, id = crypto.randomUUID()) => `${ownerId}/${spotId}/${id}.${EXT[type] ?? 'jpg'}`;

export function scaledSize(width, height, maxWidth = PHOTO_LIMITS.width) {
  if (width <= maxWidth) return { width, height };
  return { width: maxWidth, height: Math.round((height * maxWidth) / width) };
}

// Аватарка: невелика й без прозорості — JPEG до 512 px (кілька десятків КБ).
export const AVATAR_RESIZE = { maxWidth: 512, type: 'image/jpeg' };

const encode = (canvas, type, quality) => new Promise((resolve, reject) =>
  canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('resize failed'))), type, quality));

// PNG лишається PNG (прозорість), решта — JPEG 0.85. Результат завжди вміщається в maxBytes (ліміт бакета):
// PNG, що не вмістився (фото, збережене телефоном у PNG), перезберігаємо в JPEG; не вміщається й так —
// помилка photo/too-large. Баг беты: аватарка-PNG понад 2 МБ → Storage 413, «Не вдалося зберегти контакти».
export async function resizeImage(file, { maxWidth = PHOTO_LIMITS.width, maxBytes = PHOTO_LIMITS.bytes, type } = {}) {
  const bitmap = await createImageBitmap(file);
  const { width, height } = scaledSize(bitmap.width, bitmap.height, maxWidth);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const draw = (background) => {
    ctx.clearRect(0, 0, width, height);
    if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, width, height); } // JPEG без прозорості — інакше чорне тло
    ctx.drawImage(bitmap, 0, 0, width, height);
  };
  try {
    const wanted = type ?? (file.type === 'image/png' ? 'image/png' : 'image/jpeg');
    draw(wanted === 'image/jpeg' ? '#fff' : null);
    let blob = await encode(canvas, wanted, 0.85);
    if (blob.size <= maxBytes) return blob;
    if (wanted !== 'image/jpeg') draw('#fff');
    for (const quality of wanted === 'image/jpeg' ? [0.7, 0.5] : [0.85, 0.7, 0.5]) {
      blob = await encode(canvas, 'image/jpeg', quality);
      if (blob.size <= maxBytes) return blob;
    }
    throw Object.assign(new Error('photo too large'), { code: 'photo/too-large' });
  } finally {
    bitmap.close?.();
  }
}
