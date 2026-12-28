/**
 * Маскот Лем: какую позу показать ученику (v3.9.563).
 *
 * Чистые правила без картинок — сами файлы подключает `student/LemMascot.jsx`.
 * Позы — исходники `design_handoff_lemma/lem/png`, в приложении — WebP
 * в `src/assets/lem/` (Vite даёт имена с хешем, кэш `immutable` не мешает).
 *
 * Позы 17–23 (v3.9.564): огорчение, недовольство, «не сдавайся», ожидание,
 * торжество, приветствие, спешка.
 * Позы 24–26 (v3.9.566, главная ученика): зимние каникулы, вечер, ночь —
 * правила главной — `utils/lemHome.js`.
 * Позы 27–32 (v3.9.583): хохот, скепсис, «хоть бы получилось», «ой»,
 * «обнимаю», подмигивание — разнообразят старт, итоги и ожидание.
 * Позы 33–38: запутался, азарт, «не подглядываю», спокойствие, тихая гордость,
 * растроган — старт, итоги, закрытые результаты и главная.
 */

/** Позы: ключ = имя файла в `src/assets/lem/<ключ>.webp`, размер — для разметки без скачка. */
export const LEM_POSES = {
  surprise: { title: 'Удивление', w: 308, h: 360 },
  determination: { title: 'Решимость', w: 292, h: 360 },
  shyness: { title: 'Смущение', w: 353, h: 360 },
  relief: { title: 'Облегчение', w: 360, h: 304 },
  thinking: { title: 'Раздумье', w: 272, h: 360 },
  idea: { title: 'Идея', w: 321, h: 360 },
  joy: { title: 'Радость', w: 360, h: 348 },
  question: { title: 'Вопрос', w: 360, h: 353 },
  discovery: { title: 'Открытие', w: 322, h: 360 },
  success: { title: 'Получилось', w: 360, h: 270 },
  tired: { title: 'Усталость', w: 360, h: 178 },
  pi: { title: 'Число π', w: 360, h: 273 },
  curiosity: { title: 'Любопытство', w: 360, h: 182 },
  reading: { title: 'Сосредоточенность', w: 360, h: 354 },
  gratitude: { title: 'Благодарность', w: 360, h: 257 },
  almost: { title: 'Почти', w: 360, h: 218 },
  sad: { title: 'Огорчение', w: 360, h: 308 },
  displeased: { title: 'Недовольство', w: 302, h: 360 },
  encouragement: { title: 'Не сдавайся', w: 302, h: 360 },
  waiting: { title: 'Ожидание', w: 271, h: 360 },
  perfect: { title: 'Торжество', w: 286, h: 360 },
  greeting: { title: 'Приветствие', w: 319, h: 360 },
  hurry: { title: 'Спешка', w: 360, h: 252 },
  winter: { title: 'Зимние каникулы', w: 295, h: 360 },
  evening: { title: 'Вечер', w: 282, h: 360 },
  night: { title: 'Ночь', w: 360, h: 329 },
  laughter: { title: 'Хохот', w: 360, h: 301 },
  skepticism: { title: 'Скепсис', w: 288, h: 360 },
  hope: { title: 'Хоть бы получилось!', w: 302, h: 360 },
  oops: { title: 'Ой!', w: 331, h: 360 },
  hug: { title: 'Обнимаю', w: 360, h: 291 },
  wink: { title: 'Подмигивание', w: 275, h: 360 },
  tangled: { title: 'Запутался', w: 360, h: 343 },
  eager: { title: 'Азарт', w: 357, h: 360 },
  peek: { title: 'Не подглядываю!', w: 320, h: 360 },
  calm: { title: 'Спокойствие', w: 317, h: 360 },
  proud: { title: 'Тихая гордость', w: 360, h: 354 },
  moved: { title: 'Растроган', w: 298, h: 360 },
};

/** Настроения → подходящие позы. */
export const LEM_MOODS = {
  // Перед началом работы — приветствие или любая «рабочая» поза.
  start: ['greeting', 'greeting', 'determination', 'thinking', 'idea', 'question', 'curiosity', 'reading', 'pi', 'surprise', 'discovery', 'hope', 'wink', 'eager', 'calm', 'peek'],
  // Срок сдачи — в ближайшие сутки или уже прошёл (а приём открыт).
  hurry: ['hurry'],
  // 100 %.
  perfect: ['perfect'],
  // 90–99 %.
  excellent: ['joy', 'success', 'laughter', 'proud', 'moved'],
  // 70–89 %.
  good: ['relief', 'discovery', 'success', 'wink', 'proud'],
  // 40–69 %: «почти», «ой, ошибся», запутался, не сдаёмся.
  almost: ['almost', 'determination', 'encouragement', 'oops', 'tangled'],
  // 20–39 %: огорчён или тоже запутался, но подбадривает и обнимает.
  low: ['sad', 'encouragement', 'hug', 'tangled'],
  // Ниже 20 %: огорчение, недовольство, скепсис — и объятие.
  veryLow: ['sad', 'displeased', 'skepticism', 'hug'],
  // Работа сдана, результаты закрыты учителем: ждёт, надеется, «не подглядывает», благодарит
  // (благодарность — с бьющимся сердцем, v3.9.587).
  submitted: ['waiting', 'hope', 'gratitude', 'peek'],
};

/** Настроение по проценту верных: пороги цвета балла (70 / 40) + 100, 90 и 20. */
export function moodForPercent(percent) {
  const p = Number(percent);
  if (!Number.isFinite(p)) return 'almost';
  if (p >= 100) return 'perfect';
  if (p >= 90) return 'excellent';
  if (p >= 70) return 'good';
  if (p >= 40) return 'almost';
  if (p >= 20) return 'low';
  return 'veryLow';
}

/** Сутки — порог «спешки» на экране «Начать работу». */
export const HURRY_MS = 24 * 60 * 60 * 1000;

/** Настроение экрана «Начать работу»: срок в ближайшие сутки или прошёл — спешка. */
export function startMood(deadline, now = Date.now()) {
  if (!deadline) return 'start';
  const t = new Date(deadline).getTime();
  if (!Number.isFinite(t)) return 'start';
  return t - now <= HURRY_MS ? 'hurry' : 'start';
}

/** Устойчивый хеш строки: один и тот же seed — одна и та же поза. */
function hashSeed(seed) {
  const s = String(seed ?? '');
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Поза для настроения. С `seed` (id попытки) — всегда одна и та же (Лем не
 * меняется при перерисовке и перезагрузке), без него — случайная.
 */
export function pickLemPose(mood, { seed, random = Math.random } = {}) {
  const list = LEM_MOODS[mood] || LEM_MOODS.start;
  const idx = seed != null && seed !== ''
    ? hashSeed(seed) % list.length
    : Math.floor(random() * list.length) % list.length;
  return list[idx];
}
