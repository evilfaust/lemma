export const STUDENT_BADGES = {
  crown: { emoji: '👑', label: 'Корона' },
  star: { emoji: '⭐', label: 'Звезда' },
  medal: { emoji: '🏅', label: 'Медаль' },
  fire: { emoji: '🔥', label: 'Огонь' },
  rocket: { emoji: '🚀', label: 'Ракета' },
  sparkles: { emoji: '✨', label: 'Искры' },
};

export const STUDENT_IMAGE_TYPES = 'image/jpeg,image/png,image/webp';
export const STUDENT_IMAGE_HINT = 'JPG, PNG или WebP до 2 МБ';

export function isStudentImage(file) {
  return STUDENT_IMAGE_TYPES.split(',').includes(file.type) && file.size <= 2 * 1024 * 1024;
}
