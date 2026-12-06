import { isStudentImage, STUDENT_IMAGE_TYPES } from './studentAvatar';

export const STUDENT_AVATAR_SOURCE_HINT = 'JPG, PNG или WebP до 10 МБ';

export function isStudentAvatarSource(file) {
  return STUDENT_IMAGE_TYPES.split(',').includes(file.type) && file.size <= 10 * 1024 * 1024;
}

// Координаты одного и того же квадратного кадра для превью и сохранения.
export function avatarCrop(width, height, zoom = 1, x = 50, y = 50) {
  const side = Math.min(width, height) / Math.max(1, Math.min(3, zoom));
  const clamp = (value) => Math.max(0, Math.min(100, value)) / 100;
  return { sx: (width - side) * clamp(x), sy: (height - side) * clamp(y), side };
}

export async function createStudentAvatar(image, crop) {
  const { sx, sy, side } = avatarCrop(image.naturalWidth, image.naturalHeight, crop.zoom, crop.x, crop.y);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.max(1, Math.min(1024, Math.round(side)));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Не удалось обработать фото. Попробуй другое изображение.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, sx, sy, side, side, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
  if (!blob) throw new Error('Не удалось обработать фото. Попробуй другое изображение.');
  const file = new File([blob], 'avatar.jpg', { type: 'image/jpeg' });
  if (!isStudentImage(file)) throw new Error('Не удалось уменьшить фото. Попробуй другое изображение.');
  return file;
}
