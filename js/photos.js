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
      errors.push(t('«{name}»: файл завеликий — до 2 МБ.', { name: f.name }));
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

// PNG лишається PNG (прозорість), решта — JPEG 0.85.
export async function resizeImage(file, { maxWidth = PHOTO_LIMITS.width } = {}) {
  const bitmap = await createImageBitmap(file);
  const { width, height } = scaledSize(bitmap.width, bitmap.height, maxWidth);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('resize failed'))), type, 0.85));
}
