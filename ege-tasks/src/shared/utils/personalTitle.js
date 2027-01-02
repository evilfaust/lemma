// Имя ученика в названии личной работы — для учителя: по нему работы находят в
// «Моих работах». Ученику его показывать незачем.

export const PERSONAL_MARK = 'Личная работа';

/** «Личная работа · Иванов Иван · Этап 2» → «Этап 2»; прочие названия — как есть. */
export function titleForStudent(title) {
  const text = String(title || '');
  const parts = text.split(' · ');
  return parts[0] === PERSONAL_MARK && parts.length > 1 ? parts.slice(2).join(' · ') || PERSONAL_MARK : text;
}

const norm = (s) => s.toLowerCase().replace(/ё/g, 'е').replace(/\s*\(\d+\)$/, '').replace(/\s+/g, ' ').trim();

/**
 * Убрать из названия имя самого ученика: «Индивидуальная часть · 8–12 января ·
 * Алешкина» → «Индивидуальная часть · 8–12 января». Имя снимается только целой
 * частью между « · » или « — », поэтому обычный текст не портится.
 */
export function withoutOwnName(title, name) {
  const text = titleForStudent(title);
  const words = norm(String(name || '')).split(' ').filter(Boolean);
  if (!words.length) return text;
  const own = new Set([words[0], words.slice(0, 2).join(' '), words.slice(0, 2).reverse().join(' '), words.join(' ')]);
  const parts = text.split(/(\s+[·—–]\s+)/);
  let out = '';
  for (let i = 0; i < parts.length; i += 2) {
    if (own.has(norm(parts[i]))) continue;
    out += (out ? parts[i - 1] : '') + parts[i];
  }
  return out.trim() || text;
}
