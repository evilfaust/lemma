/**
 * Расписание пар школы + расчёт времени уроков.
 * Единый источник истины: используется и календарём (TeacherCalendar), и
 * дашбордом «Сегодня» (TodayDashboard, hero «Идёт сейчас»).
 *
 * full   = [старт, конец] целой пары;
 * halves = [[1-я полупара], [2-я полупара]] (нулевая пара — без полупар).
 */
export const PAIRS = [
  { key: '0', label: 'Нулевая', full: ['09:00', '10:00'], halves: null },
  { key: '1', label: '1-я пара', full: ['10:15', '11:45'], halves: [['10:15', '11:00'], ['11:05', '11:45']] },
  { key: '2', label: '2-я пара', full: ['12:00', '13:45'], halves: [['12:00', '12:45'], ['12:50', '13:45']] },
  { key: '3', label: '3-я пара', full: ['14:05', '15:40'], halves: [['14:05', '14:50'], ['14:55', '15:40']] },
  { key: '4', label: '4-я пара', full: ['16:00', '17:35'], halves: [['16:00', '16:45'], ['16:50', '17:35']] },
  { key: '5', label: '5-я пара', full: ['17:45', '19:20'], halves: [['17:45', '18:30'], ['18:35', '19:20']] },
  // Вечерние пары — для дистанционных занятий (онлайн-курсы, интенсивы).
  { key: '6', label: 'Вечерняя 1', full: ['18:00', '19:30'], halves: [['18:00', '18:45'], ['18:45', '19:30']] },
  { key: '7', label: 'Вечерняя 2', full: ['19:40', '21:10'], halves: [['19:40', '20:25'], ['20:25', '21:10']] },
];

export const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

// Карта старт→конец для длительности на календаре. На пересечении старта целой и
// 1-й полупары приоритет у ЦЕЛОЙ (частый случай); 2-я полупара различима по старту.
const START_TO_END = (() => {
  const m = {};
  for (const p of PAIRS) {
    m[p.full[0]] = p.full[1];
    if (p.halves) m[p.halves[1][0]] = p.halves[1][1];
  }
  return m;
})();

// Конец события: по таблице расписания, иначе дефолт 45 мин.
export function endForStart(start) {
  const endStr = START_TO_END[hhmm(start)];
  if (!endStr) return new Date(start.getTime() + 45 * 60 * 1000);
  const [h, m] = endStr.split(':').map(Number);
  const end = new Date(start);
  end.setHours(h, m, 0, 0);
  return end;
}

// Угадать пару/часть по времени старта (для инициализации селектора). Для старта,
// совпадающего с целой/1-й полупарой, по умолчанию 'full'.
export function guessSlot(start) {
  const t = hhmm(start);
  for (const p of PAIRS) {
    if (p.full[0] === t) return { pair: p.key, part: 'full' };
    if (p.halves && p.halves[1][0] === t) return { pair: p.key, part: '2' };
  }
  return { pair: null, part: 'full' };
}

/**
 * Слот урока, который окно покажет при открытии: сохранённый код, иначе пара
 * ячейки сетки, иначе пара по времени начала. '' — своё время.
 */
export function slotCodeFrom({ timeSlot = '', slotPair = null, date } = {}) {
  if (timeSlot && slotRangeFromCode(timeSlot)) return timeSlot;
  if (slotPair) return slotPair;
  if (!date) return '';
  const { pair, part } = guessSlot(new Date(date));
  if (!pair) return '';
  return part === '2' ? `${pair}b` : pair;
}

const minutes = (str) => { const [h, m] = str.split(':').map(Number); return h * 60 + m; };

/**
 * Урок перетащили мышью → { date_plan, time_slot }. В «Месяце» меняется только
 * день, время и пара прежние. В «Дне» шаг сетки — полчаса, и ровно в начало
 * пары не попасть, поэтому урок с парой садится на ближайшую (половина — на
 * половину, интенсив сохраняет длину); урок со своим временем едет как есть.
 */
export function movedLesson(lesson, target, { keepTime = false } = {}) {
  const was = lessonStart(lesson);
  const start = new Date(target);
  const code = lesson.time_slot || '';
  const at = (h, m) => { start.setHours(h, m, 0, 0); return start.toISOString(); };
  if (keepTime || hhmm(start) === hhmm(was)) {
    return { date_plan: at(was.getHours(), was.getMinutes()), time_slot: code };
  }
  if (!slotRangeFromCode(code)) return { date_plan: start.toISOString(), time_slot: '' };

  const inten = /^(\d)-(\d)$/.exec(code);
  const half = /^\d[ab]$/.test(code);
  const span = inten ? Number(inten[2]) - Number(inten[1]) : 0;
  const options = PAIRS.flatMap((p) => {
    if (inten) return Number(p.key) + span <= Number(PAIRS[PAIRS.length - 1].key) ? [`${p.key}-${Number(p.key) + span}`] : [];
    if (half) return p.halves ? [`${p.key}a`, `${p.key}b`] : [];
    return [p.key];
  });
  const drop = start.getHours() * 60 + start.getMinutes();
  const away = (c) => Math.abs(minutes(slotRangeFromCode(c)[0]) - drop);
  const next = options.reduce((best, c) => (away(c) < away(best) ? c : best));
  const [h, m] = slotRangeFromCode(next)[0].split(':').map(Number);
  return { date_plan: at(h, m), time_slot: next };
}

// Диапазон [старт,конец] по коду time_slot: "0"|"N"|"Na"/"Nb"|"N-M" (интенсив).
export function slotRangeFromCode(code) {
  if (!code) return null;
  const inten = /^(\d)-(\d)$/.exec(code);
  if (inten) {
    const a = PAIRS.find((p) => p.key === inten[1]);
    const b = PAIRS.find((p) => p.key === inten[2]);
    return a && b ? [a.full[0], b.full[1]] : null;
  }
  const half = /^(\d)([ab])$/.exec(code);
  if (half) {
    const p = PAIRS.find((x) => x.key === half[1]);
    return p && p.halves ? (half[2] === 'a' ? p.halves[0] : p.halves[1]) : null;
  }
  const p = PAIRS.find((x) => x.key === code);
  return p ? p.full : null;
}

// Индексы пар [первая, последняя], которые занимает урок по коду time_slot.
// Интенсив "1-4" занимает четыре строки расписания, полупара — одну.
export function slotPairIndexes(code) {
  if (!code) return null;
  const inten = /^(\d)-(\d)$/.exec(code);
  if (inten) {
    const a = PAIRS.findIndex((p) => p.key === inten[1]);
    const b = PAIRS.findIndex((p) => p.key === inten[2]);
    return a >= 0 && b >= a ? [a, b] : null;
  }
  const half = /^(\d)([ab])$/.exec(code);
  const key = half ? half[1] : code;
  const i = PAIRS.findIndex((p) => p.key === key);
  return i >= 0 ? [i, i] : null;
}

// Конец события: приоритет у сохранённого time_slot (интенсивы/полупары), иначе по
// времени старта (обратная совместимость со старыми уроками), иначе 45 мин.
export function endForLesson(l, start) {
  const r = slotRangeFromCode(l.time_slot);
  if (r) {
    const [h, m] = r[1].split(':').map(Number);
    const end = new Date(start);
    end.setHours(h, m, 0, 0);
    return end;
  }
  return endForStart(start);
}

// Старт урока. Обычно это date_plan, но урок, созданный кликом по ячейке сетки
// (до v3.9.290), сохранился с полуночью и одним time_slot — время старта тогда
// берём из расписания пары, иначе он «идёт» с 00:00 и показывает «00:00».
export function lessonStart(l) {
  const start = new Date(l.date_plan);
  if (Number.isNaN(start.getTime()) || start.getHours() || start.getMinutes()) return start;
  const r = slotRangeFromCode(l.time_slot);
  if (!r) return start;
  const [h, m] = r[0].split(':').map(Number);
  start.setHours(h, m, 0, 0);
  return start;
}

// Пара Date {start, end} для урока (по date_plan + time_slot).
export function lessonStartEnd(l) {
  const start = lessonStart(l);
  return { start, end: endForLesson(l, start) };
}

// Доля прошедшего времени урока в [0..1] на момент `now` (Date).
// <0 — урок ещё не начался, >1 — уже закончился (вызывающий сам решает, как трактовать).
export function lessonProgress(l, now = new Date()) {
  const { start, end } = lessonStartEnd(l);
  const span = end.getTime() - start.getTime();
  if (span <= 0) return 0;
  return (now.getTime() - start.getTime()) / span;
}

// Подпись слота для карточки урока: «2-я пара», «2-я пара, 1-я половина»,
// «пары 1–3» (интенсив). Пустой/неизвестный код → ''.
export function slotLabel(code) {
  if (!code) return '';
  const inten = /^(\d)-(\d)$/.exec(code);
  if (inten) return `интенсив, пары ${inten[1]}–${inten[2]}`;
  const half = /^(\d)([ab])$/.exec(code);
  const p = PAIRS.find((x) => x.key === (half ? half[1] : code));
  if (!p) return '';
  return half ? `${p.label}, ${half[2] === 'a' ? '1-я' : '2-я'} половина` : p.label;
}
