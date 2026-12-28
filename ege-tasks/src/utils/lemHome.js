/**
 * Лем на главной ученика (v3.9.566): один персонаж, который реагирует на
 * происходящее. Чистое правило — по данным главной выбирается ОДНО состояние:
 * где стоит Лем (`slot`), в какой позе и что говорит. Компонент только рисует.
 *
 * Места (`slot`):
 *  - `head`   — в шапке рядом с «Привет» (по умолчанию, радость, каникулы);
 *  - `todo`   — подсказка первой строкой в «Сделать» (вопрос, спешка, всё сдано);
 *  - `tests`  — то же в «Тестах от учителя», когда «Сделать» нет;
 *  - `lesson` — в карточке «Ближайший урок» (скоро урок).
 *
 * Приоритет (выигрывает первое совпадение):
 *   скоро урок → горит срок → свежий хороший результат → каникулы →
 *   несколько заданий → всё сдано → приветствие по времени суток.
 * Грустного Лема на главной нет: за слабый результат здесь не стыдим.
 */
import dayjs from 'dayjs';
import { lessonWindow, relDayLabel } from './studentHome';

/** Урок ближе — Лем переходит в карточку урока. */
export const LESSON_SOON_MIN = 30;
/** Срок ближе — спешка. */
export const HURRY_HOURS = 24;
/** Результат свежее — радуемся. */
export const FRESH_RESULT_HOURS = 48;
/** С какого процента радуемся. */
export const CHEER_PCT = 90;

const TITLE_MAX = 38;

/** «Квадратные уравнения» → в кавычках, длинное — с многоточием. */
export function quoteTitle(title) {
  const t = String(title || '').trim().replace(/\s+/g, ' ');
  if (!t) return '';
  return `«${t.length > TITLE_MAX ? `${t.slice(0, TITLE_MAX - 1).trimEnd()}…` : t}»`;
}

/** Время суток: утро 5–11, день 12–17, вечер 18–22, ночь 23–4. */
export function dayPart(now = dayjs()) {
  const h = dayjs(now).hour();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 18) return 'day';
  if (h >= 18 && h < 23) return 'evening';
  return 'night';
}

/** Приветствие в шапке по времени суток. */
export const GREETINGS = {
  morning: 'Доброе утро',
  day: 'Привет',
  evening: 'Добрый вечер',
  night: 'Доброй ночи',
};

/** Позы приветствия по времени суток. */
const DAY_POSES = {
  morning: ['greeting'],
  day: ['greeting', 'curiosity', 'idea', 'pi', 'reading', 'wink', 'eager'],
  evening: ['evening'],
  night: ['night'],
};

/** Радость за свежий результат 90–99 %. */
export const CHEER_POSES = ['success', 'laughter', 'proud'];

/** Зимние каникулы — декабрь…февраль, у остальных своей позы пока нет. */
export function vacationPose(now = dayjs()) {
  const m = dayjs(now).month();
  return m === 11 || m <= 1 ? 'winter' : 'greeting';
}

/** Сегодня внутри дат каникул `{ startDate, endDate }` (включительно). */
export function inVacationRange(range, now = dayjs()) {
  if (!range?.startDate || !range?.endDate) return false;
  const day = dayjs(now).format('YYYY-MM-DD');
  return day >= String(range.startDate).slice(0, 10) && day <= String(range.endDate).slice(0, 10);
}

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
 * Дела ученика одним списком со сроком: ДЗ (срок — урок), тесты от учителя
 * (срок — deadline), каникулярные работы (без точного срока).
 * → [{ title, at: dayjs|null, overdue, source: 'todo'|'tests'|'vacation' }]
 */
export function openTasks({ todos = [], assigned = [], vacationRows = [], now = dayjs() } = {}) {
  const t = dayjs(now);
  const out = [];
  for (const r of todos) {
    if (r.done) continue;
    // Срок ДЗ — урок впереди. ДЗ «на уроке», который уже прошёл, — не срок.
    const at = r.due?.date_plan ? dayjs(r.due.date_plan) : null;
    out.push({ title: r.title, at: at && at.isAfter(t) ? at : null, overdue: false, source: 'todo' });
  }
  for (const s of assigned) {
    const at = s.deadline ? dayjs(s.deadline) : null;
    const valid = !!at?.isValid();
    out.push({ title: s.title, at: valid ? at : null, overdue: valid && at.isBefore(t), source: 'tests' });
  }
  for (const r of vacationRows) out.push({ title: r.title, at: null, overdue: false, source: 'vacation' });
  return out;
}

/** Ближайшее по сроку: просроченное — первым, без срока — в конце. */
function earliest(tasks) {
  const rank = (x) => (x.overdue ? -Infinity : x.at ? x.at.valueOf() : Infinity);
  return [...tasks].sort((a, b) => rank(a) - rank(b))[0] || null;
}

/** Когда срок, словами: «сегодня до 18:00», «к уроку завтра». */
function whenLabel(task, now) {
  const t = dayjs(now);
  if (!task.at) return '';
  if (task.source === 'tests') {
    return task.at.isSame(t, 'day') ? `сегодня до ${task.at.format('HH:mm')}` : `до ${relDayLabel(task.at, t)}`;
  }
  return `к уроку ${relDayLabel(task.at, t)}`;
}

/**
 * Свежий хороший результат, который ученик ещё не видел (или видел сегодня —
 * радость держится до конца дня). `seen` — { session, day } из хранилища.
 */
export function cheerResult(results = [], { now = dayjs(), seen = null } = {}) {
  const r = results[0];
  if (!r || r.hidden || !Number.isFinite(r.pct) || r.pct < CHEER_PCT || !r.date) return null;
  const t = dayjs(now);
  const d = dayjs(r.date);
  if (!d.isValid() || t.diff(d, 'hour', true) > FRESH_RESULT_HOURS) return null;
  if (seen?.session === r.sessionId && seen.day !== t.format('YYYY-MM-DD')) return null;
  return r;
}

/**
 * Состояние Лема на главной.
 * @param {object} p
 * @param {dayjs.Dayjs|Date} p.now
 * @param {string} p.seed            — id ученика: поза дня устойчива.
 * @param {object|null} p.nowLesson  — урок идёт: Лем в шапке не мешает «Сейчас».
 * @param {object|null} p.upcoming   — ближайший урок.
 * @param {Array} p.todos            — `todoList` (с выполненными).
 * @param {Array} p.assigned         — `assignedGroupTests`.
 * @param {{rows: Array, done: number}} p.vacation — `useVacationTodo`.
 * @param {number} p.dailyCount      — строк «Домашних тестов» в «Сделать».
 * @param {boolean} p.inVacation     — сейчас каникулы по кампании ученика.
 * @param {Array} p.results          — `recentResults`.
 * @param {object|null} p.seenCheer  — { session, day }: что уже праздновали.
 * @param {boolean} p.hasTodoSection — виден ли блок «Сделать».
 * → { slot, pose, title?, text?, cheerSession? }
 */
export function homeLemState({
  now = dayjs(), seed = '', nowLesson = null, upcoming = null,
  todos = [], assigned = [], vacation = { rows: [], done: 0 }, dailyCount = 0,
  inVacation = false, results = [], seenCheer = null, hasTodoSection = true,
} = {}) {
  const t = dayjs(now);
  const tasks = openTasks({ todos, assigned, vacationRows: vacation?.rows || [], now: t });
  const openCount = tasks.length + (dailyCount || 0);
  const listSlot = (task) => (task?.source === 'tests' || !hasTodoSection ? 'tests' : 'todo');

  // 1. Скоро урок — хвост «!» в карточке урока (отсчёт карточка пишет сама).
  if (upcoming && !nowLesson) {
    const w = lessonWindow(upcoming);
    const mins = w ? w.start.diff(t, 'minute', true) : Infinity;
    if (mins >= 0 && mins <= LESSON_SOON_MIN) return { slot: 'lesson', pose: 'discovery' };
  }

  // 2. Горит срок: прошёл (тест ещё принимают) или меньше суток.
  const urgent = earliest(tasks.filter((x) => x.overdue || (x.at && x.at.diff(t, 'hour', true) <= HURRY_HOURS)));
  if (urgent) {
    return {
      slot: listSlot(urgent),
      pose: 'hurry',
      title: urgent.overdue ? 'Срок уже прошёл' : 'Пора поторопиться',
      text: urgent.overdue
        ? `${quoteTitle(urgent.title)} — сдай, пока принимают.`
        : `${quoteTitle(urgent.title)} — ${whenLabel(urgent, t)}.`,
    };
  }

  // 3. Свежий результат от 90 % — радость в шапке: хвост ✓, хохот или гордость
  //    (поза — по выдаче, устойчиво), 100 % — кубок.
  const cheer = cheerResult(results, { now: t, seen: seenCheer });
  if (cheer) {
    return {
      slot: 'head',
      pose: cheer.pct >= 100 ? 'perfect' : CHEER_POSES[hashSeed(cheer.sessionId) % CHEER_POSES.length],
      text: cheer.pct >= 100
        ? `${cheer.score}/${cheer.total} за ${quoteTitle(cheer.title)} — без единой ошибки!`
        : `${cheer.score}/${cheer.total} за ${quoteTitle(cheer.title)} — отлично!`,
      cheerSession: cheer.sessionId,
    };
  }

  // 4. Каникулы — особая поза в шапке.
  if (inVacation) {
    const left = (vacation?.rows || []).length;
    return {
      slot: 'head',
      pose: vacationPose(t),
      text: left ? `Каникулы! В программе осталось ${left} — понемногу.` : 'Каникулы! Отдыхай и набирайся сил.',
    };
  }

  // 5. Накопились задания — хвост «?», подсказка с чего начать.
  if (openCount >= 2) {
    const first = earliest(tasks);
    const when = first ? whenLabel(first, t) : '';
    return {
      slot: listSlot(first),
      pose: 'question',
      title: 'С чего начать?',
      text: first
        ? (when ? `${quoteTitle(first.title)} — ${when}.` : `Начни с ${quoteTitle(first.title)}.`)
        : 'Начни с домашних тестов.',
    };
  }

  // 6. Всё сдано — отдыхает, хвост ∞. Только если было что сдавать.
  const doneSomething = todos.some((r) => r.done) || (vacation?.done || 0) > 0;
  if (openCount === 0 && doneSomething && hasTodoSection) {
    return { slot: 'todo', pose: 'tired', title: 'Всё сдано!', text: 'Можно отдохнуть.' };
  }

  // 7. Приветствие по времени суток.
  const part = dayPart(t);
  const list = DAY_POSES[part];
  return { slot: 'head', pose: list[hashSeed(`${seed}:${t.format('YYYY-MM-DD')}`) % list.length] };
}
