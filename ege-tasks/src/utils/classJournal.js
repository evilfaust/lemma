// Журнал класса (v3.9.236) — чистая логика: без сети и React, под тестами
// `__tests__/classJournal.test.js`.
//
// Журнал = ученики × колонки. Колонка — одна проверка любого происхождения:
//   • ручная (source 'manual') — отметку ставит учитель: устный счёт, опрос,
//     бумажная самостоятельная;
//   • онлайн-работа Lemma ('work' / 'session') — значение берётся из попыток
//     (лучшая по всем выдачам работы), запись в journal_marks — ручная правка
//     поверх результата («переписал на бумаге»).
// Колонки из БД (`journal_columns`) и «найденные» онлайн-работы (по попыткам
// учеников класса, записи ещё нет) сводит `mergeColumns`.
// Колонка может быть привязана к уроку календаря (`lesson`): тогда отсутствие
// по посещаемости урока само даёт «н» в пустой клетке (v3.9.239).
//
// Клетка хранится ТЕКСТОМ в каноническом виде (`journal_marks.value`):
//   «18», «7.5» — число (смысл задаёт шкала колонки)
//   «1» / «0»   — зачёт / незачёт
//   «н»         — не был / не писал
//   «4+», «4-», «4=» — оценка с плюсом/минусом (v3.9.241): в средний идёт
//                  цифрой, плюсы и минусы — суждение учителя, журнал их не
//                  переводит в доли
//   «w»         — вейтинг: пропустил по болезни, ждём пересдачи (долг, в
//                  средний не входит)
//   «—»         — не писал по уважительной причине (забрали на олимпиаду):
//                  не долг и не в среднем
//   «.4-», «.3» — оценка с точкой (v3.9.335): у ученика дозачёт, сдаст —
//                  оценка повысится. В средний идёт цифрой, в «Долги» — да
// Интенсив (v3.9.241) — блок колонок `journal_blocks`: у колонки есть `block`
// и роль `role` (work — работа дня, day — оценка за день, final — зачётная
// работа, total — итог). Подсказки «за день» и «итог» считает
// `intensiveSummary`; ставит оценки всё равно учитель.
// Зачёт / экзамен (v3.9.334) — тот же блок колонок с `kind` credit|exam:
// контрольное мероприятие одного дня, части (role work) письменные и устные
// (`journal_columns.format`), итог (total). Подсказку итога считает
// `examSummary`. Сумма баллов и место, в том числе по двум классам, —
// `utils/examRating.js` (v3.9.618): накладываются поверх готовой сетки.
// Числовое поле PocketBase не отличает «пусто» от нуля, а 0 баллов — законная
// отметка, поэтому текст.

import { collectAcademicYears, parseAcademicYear } from './academicYear';
import { dailyJournalStatus } from './dailyTestJournal';
import { deadlinePassed } from '../shared/utils/vacationProgram';
import { vacationPartStatus, vacationSummary, vacationTotalKey } from './vacationJournal';
import { journalLessonCandidates } from './journalLessonLinks';
import { currentScore, remediationOf } from './workRemediation';

export const ABSENT = 'н';
export const WAIT = 'w';
export const SKIP = '—';

/** Роли колонок интенсива. Пусто у колонки в интенсиве = работа. */
export const ROLES = ['work', 'day', 'final', 'total'];
export const ROLE_LABELS = {
  work: 'Работа дня',
  day: 'Оценка за день',
  final: 'Зачётная работа',
  total: 'Итог интенсива',
};
/** Доля зачётной работы в расчёте итога по умолчанию, %: дни делят остаток. */
export const DEFAULT_FINAL_SHARE = 40;

// ─── Виды блока: интенсив, зачёт, экзамен (v3.9.334) ────────────────────────

export const BLOCK_KINDS = ['intensive', 'credit', 'exam', 'topic', 'vacation'];
export const BLOCK_KIND_LABELS = { intensive: 'Интенсив', credit: 'Зачёт', exam: 'Экзамен', topic: 'Тема', vacation: 'Каникулы' };
// Родительный падеж: «итог зачёта», «часть экзамена».
const BLOCK_KIND_GEN = { intensive: 'интенсива', credit: 'зачёта', exam: 'экзамена', topic: 'темы', vacation: 'каникул' };

/** Вид блока; пусто и неизвестное — интенсив (так заведены все блоки до v3.9.334). */
export function blockKind(block) {
  return BLOCK_KINDS.includes(block?.kind) ? block.kind : 'intensive';
}

/** Зачёт или экзамен — контрольное мероприятие одного дня с частями. */
export function isExamBlock(block) {
  return block?.kind === 'credit' || block?.kind === 'exam';
}

export const isTopicBlock = (block) => block?.kind === 'topic';

/** Каникулярное задание (v3.9.663): части считаются сами, итог ставит учитель. */
export const isVacationBlock = (block) => block?.kind === 'vacation';

/** Блок из частей с одним итогом: зачёт, экзамен, каникулы. Сколько бы частей ни было не сдано, долг один. */
export const isPartsBlock = (block) => isExamBlock(block) || isVacationBlock(block);
export const journalColumnGroup = (column) => column?.topicId || column?.blockId || '';

export function blockKindLabel(block) {
  return BLOCK_KIND_LABELS[blockKind(block)];
}

export function blockKindGen(block) {
  return BLOCK_KIND_GEN[blockKind(block)];
}

// Свёрнутые блоки помнятся списком. Каникулы свёрнуты, пока их не раскрыли:
// у них наоборот, в списке — раскрытые.
const collapseKey = (block) => (isVacationBlock(block) ? `open:${block.campaign || block.id}` : block.id);

/** Показан ли блок одними итогами. set — запомненный список. */
export function isCollapsed(block, set) {
  return !!block && set.has(collapseKey(block)) !== isVacationBlock(block);
}

/** Список после свёртки (`true`) или раскрытия блоков. */
export function withCollapsed(set, blocks, value) {
  const next = new Set(set);
  for (const b of blocks) {
    if (!b) continue;
    if (value !== isVacationBlock(b)) next.add(collapseKey(b));
    else next.delete(collapseKey(b));
  }
  return next;
}

/** Роли колонок зачёта/экзамена: части и итог. */
export const EXAM_ROLES = ['work', 'total'];

/** Подпись роли колонки с учётом вида блока: «Часть зачёта», «Итог экзамена». */
export function roleLabel(block, role) {
  if (isVacationBlock(block) && role !== 'total') return 'Часть задания';
  if (!isPartsBlock(block)) return ROLE_LABELS[role] || '';
  return role === 'total' ? `Итог ${blockKindGen(block)}` : `Часть ${blockKindGen(block)}`;
}

/** Часть зачёта: письменная или устная (`journal_columns.format`). */
export const PART_FORMATS = ['written', 'oral'];
export const PART_FORMAT_LABELS = { written: 'Письменно', oral: 'Устно' };

/**
 * Заготовки частей зачёта — кнопки в окне создания. Сюжеты у каждого зачёта
 * свои, это только быстрый старт: название и шкала правятся тут же.
 */
export const EXAM_PART_PRESETS = [
  { key: 'oral_count', title: 'Устный счёт', format: 'written', scale: 'points', max_score: 10 },
  { key: 'written', title: 'Письменная работа', format: 'written', scale: 'points', max_score: 10 },
  { key: 'tasks', title: 'Задачи', format: 'written', scale: 'points', max_score: 5 },
  { key: 'ticket', title: 'Билет', format: 'oral', scale: 'grade' },
  { key: 'theory', title: 'Теория: определения', format: 'oral', scale: 'pass' },
];

export const SCALES = ['points', 'grade', 'pass', 'percent'];

export const SCALE_LABELS = {
  points: 'Баллы',
  grade: 'Оценка 2–5',
  pass: 'Зачёт',
  percent: 'Проценты',
};

/** Пороги перевода в оценку — доля от максимума, %. «5» от 85 %, «4» от 65 %, «3» от 45 %. */
export const DEFAULT_THRESHOLDS = Object.freeze({ 5: 85, 4: 65, 3: 45 });

/** Подсказки категорий — поле свободное, это только варианты для автодополнения. */
export const CATEGORY_SUGGESTIONS = [
  'Устный счёт', 'Самостоятельная', 'Контрольная', 'Интенсив', 'Опрос', 'Домашняя', 'Тест',
];

export const WEIGHT_OPTIONS = [1, 1.5, 2, 3];

const MONTHS = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
];

// ─── Колонка ────────────────────────────────────────────────────────────────

export function isOnlineSource(source) {
  return source === 'work' || source === 'session' || source === 'daily_test' || source === 'vacation';
}

/** Шкала колонки. Онлайн-колонка всегда в процентах: это доля верных в попытке. */
export function columnScale(col) {
  if (isOnlineSource(col?.source)) return 'percent';
  return SCALES.includes(col?.scale) ? col.scale : 'points';
}

/**
 * Вид клеток колонки (v3.9.312): вводится в шкале колонки, а показывать можно
 * иначе — баллы из 20 процентами или оценкой по порогам.
 */
export const VIEW_LABELS = { points: 'Баллы', percent: 'Проценты', grade: 'Оценка' };
const VIEW_SHORT = { points: 'баллы', percent: '%', grade: 'оценка' };

/** Какие виды доступны колонке. Пустой список — вид не выбирается. */
export function columnViews(col) {
  if (isOnlineSource(col?.source) || col?.online) return ['percent', 'grade', 'points'];
  const scale = columnScale(col);
  if (scale === 'points') {
    return (Number(col?.max_score ?? col?.max) || 0) > 0 ? ['points', 'percent', 'grade'] : [];
  }
  if (scale === 'percent') return ['percent', 'grade'];
  return [];
}

/**
 * Каким видом показать колонку: её собственный выбор, иначе общий
 * переключатель журнала (mode: raw | percent | grade), иначе — как вводили.
 */
export function columnView(col, mode = 'raw') {
  const views = columnViews(col);
  if (!views.length) return null;
  if (col?.view && views.includes(col.view)) return col.view;
  if (mode === 'grade' || mode === 'percent') return mode;
  return views[0];
}

/** Подпись вида в шапке колонки — только у колонки со своим выбором. */
export function viewBadge(col) {
  return col?.view && columnViews(col).includes(col.view) ? VIEW_SHORT[col.view] : '';
}

/**
 * Вес колонки в среднем. 0 — не учитывается. Пустой вес читается как 1:
 * числовое поле PocketBase хранит «не задано» нулём.
 */
export function columnWeight(col) {
  if (col?.no_avg || col?.noAvg) return 0;
  const w = Number(col?.weight);
  return w > 0 ? w : 1;
}

/** Пороги 5/4/3 в процентах; мусор и пропуски — из умолчаний, порядок гарантирован. */
export function normalizeThresholds(t) {
  const src = t && typeof t === 'object' ? t : {};
  const pick = (k) => {
    const v = Number(src[k]);
    return Number.isFinite(v) && v >= 0 && v <= 100 ? v : DEFAULT_THRESHOLDS[k];
  };
  const five = pick(5);
  const four = Math.min(pick(4), five);
  const three = Math.min(pick(3), four);
  return { 5: five, 4: four, 3: three };
}

/** Оценка по проценту выполнения. */
export function gradeFromPercent(pct, thresholds = DEFAULT_THRESHOLDS) {
  if (pct == null || !Number.isFinite(pct)) return null;
  const t = normalizeThresholds(thresholds);
  // Эпсилон: 13 из 20 = 65 %, а не 64,999…
  const p = pct + 1e-9;
  if (p >= t[5]) return 5;
  if (p >= t[4]) return 4;
  if (p >= t[3]) return 3;
  return 2;
}

/**
 * С какого балла начинается каждая оценка — подсказка учителю, который
 * думает баллами, а не процентами: «5 — от 17, 4 — от 13, 3 — от 9».
 */
export function thresholdPoints(max, thresholds) {
  const m = Number(max);
  if (!(m > 0)) return null;
  const t = normalizeThresholds(thresholds);
  const need = (pct) => Math.ceil((m * pct) / 100 - 1e-9);
  return { 5: need(t[5]), 4: need(t[4]), 3: need(t[3]) };
}

// ─── Даты ───────────────────────────────────────────────────────────────────

/** 'YYYY-MM-DD' из даты PocketBase («2026-09-25 12:00:00.000Z») или null. */
export function dayOf(value) {
  const m = String(value || '').match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

/** Местный день метки времени (created сессии — это UTC-время, не дата). */
export function localDay(value) {
  if (!value) return null;
  const d = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return dayOf(value);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Дата колонки для записи в PocketBase. Полдень UTC — чтобы день не уехал
 * ни в одном часовом поясе России (полночь МСК — это ещё вчера по UTC).
 */
export function toStoredDate(day) {
  const d = dayOf(day);
  return d ? `${d} 12:00:00.000Z` : '';
}

/** «25.09» */
export function shortDay(day) {
  const d = dayOf(day);
  if (!d) return '';
  const [, m, dd] = d.split('-');
  return `${dd}.${m}`;
}

export function monthKey(day) {
  const d = dayOf(day);
  return d ? d.slice(0, 7) : null;
}

export function monthLabel(key) {
  const m = Number(String(key || '').slice(5, 7));
  return MONTHS[m - 1] || 'Без даты';
}

/**
 * Окно учебного года для попыток: с 1 августа по 31 июля (граница года та же,
 * что в `academicYear.js`). Журнал — на год, иначе в новый класс приехали бы
 * прошлогодние онлайн-работы тех же учеников.
 */
export function yearWindow(year) {
  const start = parseAcademicYear(year);
  if (!start) return null;
  return { from: `${start}-08-01 00:00:00.000Z`, to: `${start + 1}-08-01 00:00:00.000Z` };
}

/** День урока: фактический, если урок перенесли, иначе плановый. */
export function lessonDay(lesson) {
  return localDay(lesson?.date_fact || lesson?.date_plan);
}

// ─── Посещаемость ───────────────────────────────────────────────────────────

/** Статусы посещаемости, которые в журнале читаются как «н». */
export const ABSENT_STATUSES = new Set(['absent', 'excused']);

/** Отметки посещаемости → Map<`${lesson}|${student}`, статус>. */
export function indexAttendance(rows = []) {
  const map = new Map();
  for (const r of rows) {
    if (r?.lesson && r?.student && r?.status) map.set(`${r.lesson}|${r.student}`, r.status);
  }
  return map;
}

// ─── Значение клетки ────────────────────────────────────────────────────────

const ABSENT_ALIASES = new Set(['н', 'нб', 'н/б', 'н\\б', 'n', 'y']); // y — «н» в латинской раскладке
// ц — «w» в русской раскладке
const WAIT_ALIASES = new Set(['w', 'ц', 'wait', 'waiting', 'вейт', 'вейтинг']);
// Одиночный дефис в шкале «зачёт» — незачёт, поэтому там «не писал» — только словом.
const SKIP_ALIASES = new Set(['—', '–', '-', '−', 'осв', 'не писал', 'нп']);
const SKIP_WORDS = new Set(['осв', 'не писал', 'нп']);
// «4+», «4 -», «4−», «4=» → цифра и модификатор.
const MOD_GRADE = /^([1-5])\s*([+\-−–=])$/;
// Оценка с точкой — дозачёт (v3.9.335): «.4», «.4-», «.4 −».
const RETAKE_GRADE = /^\.\s*([1-5])\s*([+\-−–=])?$/;
export const RETAKE_MARK = '.';
const MOD_CANON = { '+': '+', '-': '-', '−': '-', '–': '-', '=': '=' };
const MOD_SHOW = { '+': '+', '-': '−', '=': '=' };
const PASS_YES = new Set(['+', 'з', 'зач', 'зачет', 'зачёт', 'да', '1', '✓', 'v']);
const PASS_NO = new Set(['-', '−', '–', '—', 'нз', 'н/з', 'незач', 'незачет', 'незачёт', 'нет', '0', '✗', 'x', 'х']);

// Пересдача той же работы (v3.9.391): попытки в одной клетке через «/» —
// «9/11», «.4-/5». В средний идёт лучшая, прежние видны бледными.
export const ATTEMPT_SEP = '/';
export const MAX_ATTEMPTS = 5;

/** Хранимый текст → попытки по порядку: «9/11» → ['9', '11']. */
export function splitAttempts(stored) {
  const s = String(stored ?? '').trim();
  return s ? s.split(ATTEMPT_SEP).map((p) => p.trim()) : [];
}

/** Номер лучшей попытки: наибольшее значение, при равенстве — поздняя. */
function bestAttemptIndex(attempts) {
  let best = attempts.length - 1;
  attempts.forEach((a, i) => {
    if (a.value == null) return;
    if (attempts[best].value == null || a.value >= attempts[best].value) best = i;
  });
  return best;
}

/** Хранимая попытка, которая идёт в средний: у «9/11» — «11». */
export function countedStored(stored) {
  const parts = splitAttempts(stored);
  if (parts.length < 2) return String(stored ?? '').trim();
  return parts[bestAttemptIndex(parts.map(decodeOne))];
}

/**
 * Хранимый текст → { value: число|null, absent, wait?, skip?, mod?, retake? }.
 * У оценки с плюсом/минусом value — сама цифра, mod — «+», «-» или «=».
 * retake — оценка с точкой: дозачёт. У пересдачи («9/11») поля — от лучшей
 * попытки, плюс attempts (каждая попытка) и best (её номер).
 */
export function decodeValue(stored) {
  const parts = splitAttempts(stored);
  if (parts.length < 2) return decodeOne(stored);
  const attempts = parts.map(decodeOne);
  const best = bestAttemptIndex(attempts);
  return { ...attempts[best], attempts, best };
}

function decodeOne(stored) {
  const s = String(stored ?? '').trim();
  if (!s) return { value: null, absent: false };
  if (s === ABSENT) return { value: null, absent: true };
  if (s === WAIT) return { value: null, absent: false, wait: true };
  if (s === SKIP) return { value: null, absent: false, skip: true };
  const r = s.match(/^\.([1-5])([+\-=])?$/);
  if (r) return { value: Number(r[1]), absent: false, mod: r[2] || '', retake: true };
  const g = s.match(/^([1-5])([+\-=])$/);
  if (g) return { value: Number(g[1]), absent: false, mod: g[2] };
  const n = Number(s);
  return Number.isFinite(n) ? { value: n, absent: false } : { value: null, absent: false };
}

function parseNumber(s) {
  const t = String(s).replace(/\s+/g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Число в каноническую запись: «7.5», без хвостовых нулей. */
function canon(n) {
  return String(Math.round(n * 100) / 100);
}

/**
 * Онлайн-колонка в виде «Баллы» (v3.9.312) хранит правку процентом, но видит
 * учитель баллы — и набирает их же: «9» рядом с «8» — это 9 баллов, а не 9 %.
 * → сколько всего баллов (попытка ученика, иначе самая полная попытка класса);
 * 0 — никто не сдавал, всего баллов неизвестно; null — вводятся не баллы.
 */
export function inputTotal(col, cell = null) {
  if (!isOnlineSource(col?.source) || col.view !== 'points') return null;
  return Number(cell?.status?.total) || Number(col.total) || 0;
}

const withInputTotal = (col, cell) => {
  const total = inputTotal(col, cell);
  return total == null ? col : { ...col, inputTotal: total };
};

/**
 * Разбор ввода учителя по шкале колонки.
 * «9/11» — пересдача (попытки по порядку), «/11» — пересдача к тому, что уже
 * стоит в клетке (prev). paste — вставка из чужой таблицы: там «18/20» в
 * колонке «из 20» — баллы из максимума, а не две попытки.
 * cell — клетка ученика: у онлайн-колонки в виде «Баллы» из неё берётся число
 * заданий (`inputTotal`).
 * → { ok: true, stored } (stored '' = очистить клетку) | { ok: false, error }
 */
export function parseCellInput(raw, column, { prev = '', paste = false, cell = null } = {}) {
  const s = String(raw ?? '').trim().toLowerCase();
  const col = withInputTotal(column, cell);
  if (!s) return { ok: true, stored: '' };
  if (ABSENT_ALIASES.has(s)) return { ok: true, stored: ABSENT };
  if (WAIT_ALIASES.has(s)) return { ok: true, stored: WAIT };

  const scale = columnScale(col);
  if (scale === 'pass' ? SKIP_WORDS.has(s) : SKIP_ALIASES.has(s)) return { ok: true, stored: SKIP };
  if (s.includes(ATTEMPT_SEP) && !(scale === 'pass' && PASS_NO.has(s))) {
    const max = Number(col?.max_score ?? col?.max) || 0;
    const frac = s.match(/^(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)$/);
    if (!(paste && scale === 'points' && frac && max > 0 && parseNumber(frac[2]) === max)) {
      return parseAttempts(s, col, prev);
    }
  }
  return parseSingle(s, col, scale);
}

// «9/11», «/11» (дописать к prev). Каждая попытка — отметка по шкале колонки;
// «н», «w» и «—» попыткой не бывают: не пришёл на пересдачу — клетка как была.
function parseAttempts(s, col, prev) {
  const scale = columnScale(col);
  const typed = s.split(ATTEMPT_SEP).map((p) => p.trim());
  const append = typed[0] === '';
  if (append) typed.shift();
  const parts = [];
  for (const p of typed) {
    const one = p ? parseSingle(p, col, scale) : { ok: false };
    if (!one.ok || decodeOne(one.stored).value == null) {
      return {
        ok: false,
        error: `Пересдача — через «/»: 9/11 или «/11» к уже стоящей отметке. Каждая попытка — ${
          one.ok || !p ? 'число по шкале колонки' : one.error.replace(/ или «н».*$/, '')}`,
      };
    }
    parts.push(one.stored);
  }
  const base = append ? splitAttempts(prev) : [];
  // Пересдавать нечего (пусто, «н», «w») — это просто первая отметка.
  const all = base.length && decodeValue(prev).value != null ? [...base, ...parts] : parts;
  if (all.length > MAX_ATTEMPTS) return { ok: false, error: `Не больше ${MAX_ATTEMPTS} попыток в клетке` };
  return { ok: true, stored: all.join(ATTEMPT_SEP) };
}

function parseSingle(s, col, scale) {
  const tail = ' или «н» — не был, «w» — вейтинг';

  if (scale === 'pass') {
    if (PASS_YES.has(s)) return { ok: true, stored: '1' };
    if (PASS_NO.has(s)) return { ok: true, stored: '0' };
    return { ok: false, error: `Зачёт — «+» или «з», незачёт — «−» или «нз»${tail}` };
  }

  if (scale === 'grade') {
    const n = parseNumber(s);
    if (n != null && Number.isInteger(n) && n >= 1 && n <= 5) return { ok: true, stored: String(n) };
    const g = s.match(MOD_GRADE);
    if (g) return { ok: true, stored: `${g[1]}${MOD_CANON[g[2]]}` };
    const r = s.match(RETAKE_GRADE);
    if (r) return { ok: true, stored: `${RETAKE_MARK}${r[1]}${r[2] ? MOD_CANON[r[2]] : ''}` };
    return { ok: false, error: `Оценка — от 1 до 5, можно с «+», «−», «=», с точкой «.4» — дозачёт${tail}` };
  }

  if (scale === 'percent') {
    const n = parseNumber(s.replace(/%$/, ''));
    if (col.inputTotal != null && !s.endsWith('%')) {
      const total = col.inputTotal;
      if (!total) {
        return { ok: false, error: `Работу ещё никто не сдал, сколько в ней баллов — неизвестно. Введите процент со знаком: «90%»${tail}` };
      }
      if (n != null && n <= total) return { ok: true, stored: canon((n * 100) / total) };
      return { ok: false, error: `Баллы — число от 0 до ${formatNumber(total)} или процент со знаком: «90%»${tail}` };
    }
    if (n != null && n <= 100) return { ok: true, stored: canon(n) };
    return { ok: false, error: `Проценты — число от 0 до 100${tail}` };
  }

  // Баллы. «18/20» из чужой таблицы принимаем, если знаменатель — максимум колонки.
  const max = Number(col?.max_score ?? col?.max) || 0;
  let n = parseNumber(s);
  const frac = s.match(/^(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)$/);
  if (n == null && frac) {
    const den = parseNumber(frac[2]);
    if (max > 0 && den === max) n = parseNumber(frac[1]);
  }
  const range = max > 0 ? `от 0 до ${canon(max).replace('.', ',')}` : 'не меньше 0';
  if (n == null || (max > 0 && n > max)) {
    return { ok: false, error: `Баллы — число ${range}${tail}` };
  }
  return { ok: true, stored: canon(n) };
}

/** Текст для редактора, когда учитель правит уже стоящую отметку. */
export function editText(col, stored, cell = null) {
  const parts = splitAttempts(stored);
  if (parts.length > 1) return parts.map((p) => editText(col, p, cell)).join(ATTEMPT_SEP);
  const { value, absent, wait, skip, mod, retake } = decodeValue(stored);
  if (absent) return ABSENT;
  if (wait) return WAIT;
  if (skip) return SKIP;
  if (retake) return `${RETAKE_MARK}${value}${mod || ''}`;
  if (mod) return `${value}${mod}`;
  if (value == null) return '';
  if (columnScale(col) === 'pass') return value >= 1 ? 'з' : 'нз';
  const total = inputTotal(col, cell);
  if (total != null) return total ? formatNumber((value * total) / 100) : `${formatNumber(value)}%`;
  return formatNumber(value);
}

export function formatNumber(n) {
  if (n == null || !Number.isFinite(n)) return '';
  return canon(n).replace('.', ',');
}

/** Оценка для экрана: «4», «4+», «4−», «4=»; с точкой — «.4−» (дозачёт). */
export function formatGrade(value, mod, retake = false) {
  if (value == null) return '';
  return `${retake ? RETAKE_MARK : ''}${value}${mod ? MOD_SHOW[mod] || '' : ''}`;
}

/** Хранимая отметка — оценка с точкой (дозачёт). */
export function isRetake(stored) {
  return !!decodeValue(stored).retake;
}

/**
 * Комментарий клетки после правки: ученик сдал дозачёт — прежняя оценка с
 * точкой уходит в комментарий («до дозачёта: .4−»), чтобы история не
 * терялась. Другие правки комментарий не трогают.
 */
export function retakeHistoryComment(oldStored, newStored, comment = '', { day } = {}) {
  const c = String(comment || '').trim();
  const prepend = (line) => {
    if (c.includes(line)) return c;
    return c ? `${line}\n${c}` : line;
  };
  // Пересдача дописана через «/» — прежние попытки в самой клетке, в
  // комментарий уходит только дата.
  if (isAppendedAttempt(oldStored, newStored)) return day ? prepend(`пересдача ${shortDay(day)}`) : c;
  const old = decodeValue(oldStored);
  if (!old.retake || !newStored || isRetake(newStored)) return comment || '';
  return prepend(`до дозачёта: ${formatGrade(old.value, old.mod, true)}`);
}

/** Новая отметка = прежние попытки + пересдача. */
export function isAppendedAttempt(oldStored, newStored) {
  const before = splitAttempts(oldStored);
  const after = splitAttempts(newStored);
  return before.length > 0 && after.length > before.length && before.every((p, i) => p === after[i]);
}

/**
 * «Это пересдача колонки…»: отметки колонки-пересдачи (retake) дописываются
 * к основной (target) через «/»; колонка пересдачи потом удаляется.
 * «н», «w», «—» и пустые клетки пересдачи пропускаются — основная остаётся как
 * была. Не писал основную («н», пусто) — отметка пересдачи становится просто
 * отметкой. Пересдача, совпавшая с уже дописанной, второй раз не дописывается.
 * → { writes: [{ studentId, value, comment }], retaken, late, skipped }
 */
export function planRetakeMerge(target, retake, students, marksIndex) {
  const writes = [];
  let retaken = 0;
  let late = 0;
  let skipped = 0;
  const day = shortDay(retake.day);
  for (const s of students) {
    const r = marksIndex.get(markKey(retake.id, s.id));
    const rv = String(r?.value || '').trim();
    if (!rv) continue;
    if (decodeValue(rv).value == null) { skipped += 1; continue; }
    const t = marksIndex.get(markKey(target.id, s.id));
    const tv = String(t?.value || '').trim();
    const had = tv && decodeValue(tv).value != null;
    const before = had ? splitAttempts(tv) : [];
    const added = splitAttempts(rv);
    const tail = before.slice(-added.length);
    if (had && tail.length === added.length && tail.every((p, i) => p === added[i])) continue;
    const all = [...before, ...added];
    if (all.length > MAX_ATTEMPTS) { skipped += 1; continue; }
    const lines = [
      day ? (had ? `пересдача ${day}` : `написал(а) ${day}`) : '',
      String(t?.comment || '').trim(),
      String(r?.comment || '').trim(),
    ].filter(Boolean);
    writes.push({ studentId: s.id, value: all.join(ATTEMPT_SEP), comment: lines.join('\n') });
    if (had) retaken += 1; else late += 1;
  }
  return { writes, retaken, late, skipped };
}

/**
 * Колонки, пересдачей которых может быть col: ручные, та же шкала (у баллов —
 * тот же максимум), не части интенсива/зачёта. Ближайшие по дате раньше col —
 * первыми.
 */
export function retakeTargets(col, columns = []) {
  const manual = (c) => c && !c.online && !c.virtual && c.id && !c.blockId && !c.period;
  if (!manual(col)) return [];
  const scale = columnScale(col);
  const max = Number(col.max_score ?? col.max) || 0;
  return columns
    .filter((c) => c.id !== col.id && manual(c) && columnScale(c) === scale
      && (scale !== 'points' || (Number(c.max_score ?? c.max) || 0) === max))
    .sort((a, b) => {
      const ea = compareDays(a.day, col.day) <= 0 ? 0 : 1;
      const eb = compareDays(b.day, col.day) <= 0 ? 0 : 1;
      return ea - eb || compareDays(b.day, a.day);
    });
}

export function formatAvg(x, digits = 1) {
  return x == null ? '' : x.toFixed(digits).replace('.', ',');
}

/** Процент выполнения значения (для баллов и процентов), иначе null. */
export function percentOf(col, value) {
  if (value == null) return null;
  const scale = columnScale(col);
  if (scale === 'percent') return value;
  if (scale === 'points') {
    const max = Number(col?.max_score ?? col?.max) || 0;
    return max > 0 ? (value * 100) / max : null;
  }
  return null;
}

/** Оценка значения по шкале колонки. Зачёт оценкой не считается. */
export function gradeOfValue(col, value) {
  if (value == null) return null;
  const scale = columnScale(col);
  if (scale === 'grade') return value;
  if (scale === 'pass') return null;
  return gradeFromPercent(percentOf(col, value), col?.thresholds);
}

export const GRADE_TONE = { 5: 'teal', 4: 'blue', 3: 'amber', 2: 'rose', 1: 'rose' };

// ─── Онлайн-работы ──────────────────────────────────────────────────────────

/** Ключ онлайн-колонки: работа целиком (все её выдачи) либо отдельная выдача (тест A/B/C/D). */
export function onlineKey(session) {
  if (!session) return null;
  return session.work ? `w:${session.work}` : `s:${session.id}`;
}

function sessionTitle(s) {
  const e = s?.expand || {};
  return e.work?.title || s?.student_title || e.mc_test?.title || e.trig_mc_test?.title || 'Работа';
}

const attemptPct = (a) => (a?.total ? currentScore(a) / a.total : currentScore(a) / 1e6);

/**
 * Попытки учеников класса → онлайн-колонки и их клетки.
 * attempts — записи `attempts` с expand session (+ work / mc_test / trig_mc_test).
 * Одна работа = одна колонка, сколько бы выдач у неё ни было (летняя программа
 * заводит выдачу на каждого ученика) — берётся лучшая попытка по всем.
 * → { columns: Map<key, info>, cells: Map<`${studentId}|${key}`, agg> }
 */
export function collectOnline(attempts = []) {
  const columns = new Map();
  const cells = new Map();

  for (const att of attempts) {
    const sess = att?.expand?.session;
    if (!sess || !att.student) continue;
    const key = onlineKey(sess);

    let info = columns.get(key);
    if (!info) {
      info = {
        key,
        source: sess.work ? 'work' : 'session',
        workId: sess.work || '',
        sessionId: sess.work ? '' : sess.id,
        // Тест без работы (генератор, A/B/C/D): открывается в редакторе тестов.
        mcTestId: sess.work ? '' : (sess.mc_test || ''),
        title: sessionTitle(sess),
        total: 0, // всего баллов — по самой полной попытке класса
        sessions: new Map(),
      };
      columns.set(key, info);
    }
    info.total = Math.max(info.total, Number(att.total) || 0);
    let si = info.sessions.get(sess.id);
    if (!si) {
      si = { id: sess.id, created: sess.created, deadline: sess.deadline || '', students: new Set() };
      info.sessions.set(sess.id, si);
    }
    si.students.add(att.student);

    const ck = `${att.student}|${key}`;
    const agg = cells.get(ck) || { best: null, bestSession: null, started: false };
    if (att.status === 'submitted' || att.status === 'corrected') {
      if (!agg.best || attemptPct(att) > attemptPct(agg.best)) {
        agg.best = att;
        agg.bestSession = sess;
      }
    } else if (att.status === 'started') {
      agg.started = true;
    }
    cells.set(ck, agg);
  }

  for (const info of columns.values()) {
    const list = [...info.sessions.values()];
    const days = list.map((s) => localDay(s.created)).filter(Boolean).sort();
    info.day = days[0] || null;
    const maxDeadline = (arr) => arr.map((s) => s.deadline).filter(Boolean).sort().pop() || '';
    info.deadline = maxDeadline(list);
    // «Просрочено» тем, кто вообще не открывал работу, ставим только по выдаче
    // КЛАССУ — её открыли хотя бы двое. Персональные выдачи (летняя программа)
    // иначе объявили бы должниками всех, кому эту работу не давали.
    info.classDeadline = maxDeadline(list.filter((s) => s.students.size >= 2));
  }

  return { columns, cells };
}

/**
 * Статус онлайн-клетки. assigned — колонку учитель завёл сам («Работа Lemma»):
 * значит, выдана всему классу, и срок касается каждого.
 * → { kind: passed|late|failed|overdue|in_progress|none, pct, tip }
 */
export function onlineStatus(col, agg, { now = new Date(), assigned = false } = {}) {
  if (col?.dailyTestId) return col.dailyAvailable === false
    ? { kind: 'none', pct: null, tip: 'Данные ЕДТ временно недоступны' }
    : dailyJournalStatus(agg?.daily, now);
  if (col?.vacationId) return vacationPartStatus(agg?.vacation, now);
  const fmt = (v) => {
    const d = new Date(String(v).replace(' ', 'T'));
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const past = (v) => v && new Date(String(v).replace(' ', 'T')).getTime() < now.getTime();

  if (agg?.best) {
    const a = agg.best;
    const s = agg.bestSession || {};
    const score = currentScore(a);
    const pct = a.total ? Math.round((score * 100) / a.total) : null;
    const late = !!(s.deadline && a.submitted_at && a.submitted_at > s.deadline);
    const ps = Number(s.passing_score) || 0;
    let kind = late ? 'late' : 'passed';
    const parts = [`${score}${a.total ? ` из ${a.total}` : ''}`];
    const remediation = remediationOf(a);
    if (remediation) parts.push(`первоначально ${remediation.original_score} из ${remediation.total}; после РНО ${remediation.score} из ${remediation.total}`);
    if (ps >= 1) {
      const pass = score >= ps;
      if (!pass) kind = 'failed';
      parts.push(pass ? 'зачёт' : `незачёт (порог ${ps})`);
    }
    if (a.submitted_at) parts.push(`сдано ${fmt(a.submitted_at)}`);
    if (late) parts.push('после срока');
    if (a.source === 'scan') parts.push('бумажный бланк');
    return { kind, pct, score, total: a.total || 0, tip: parts.join(' · ') };
  }
  if (agg?.started) return { kind: 'in_progress', pct: null, tip: 'Начал, но не сдал' };
  const deadline = assigned ? col?.deadline : col?.classDeadline;
  if (past(deadline)) return { kind: 'overdue', pct: null, tip: `Не сдал, срок ${fmt(deadline)}` };
  return { kind: 'none', pct: null, tip: 'Не сдавал' };
}

// ─── Колонки журнала ────────────────────────────────────────────────────────

/**
 * Колонки из БД + найденные онлайн-работы → единый список по дате.
 * Колонка: { key, id, virtual, source, online, title, day, scale, max_score,
 *   thresholds, weight, no_avg, hidden, category, note, owner, workId,
 *   sessionId, mcTestId, deadline, classDeadline, assigned, created, record }
 * sessionDeadlines — Map<key, срок> выдач работ, которые учитель завёл в журнал
 * сам: по такой работе ещё может не быть ни одной попытки, а срок уже идёт
 * (только однозначный срок — `api.getJournalWorkDeadlines`).
 * blocks — интенсивы класса (`journal_blocks`): их колонки идут подряд, от
 * первого дня интенсива, зачёт и итог — в конце (`compareColumns`).
 */
export function mergeColumns(stored = [], online = new Map(), {
  sessionDeadlines = new Map(), blocks = [], lessons = [], groupId = '', sessions = new Map(),
} = {}) {
  const out = [];
  const used = new Set();
  const campaignOf = new Map(blocks.filter((b) => b.campaignId).map((b) => [b.id, b]));

  for (const rec of stored) {
    const source = rec.ref?.type === 'daily_test' ? 'daily_test' : rec.source || 'manual';
    const isOnline = isOnlineSource(source);
    // «Итог» каникул держит свой ключ и до записи в базу, и после: иначе
    // первый же введённый итог сбивал бы выбранную клетку.
    const vacation = rec.role === 'total' ? campaignOf.get(rec.block) : null;
    const totalKey = vacation && vacationTotalKey(vacation.campaignId);
    const key = totalKey && !used.has(totalKey) ? totalKey
      : source === 'work' && rec.work ? `w:${rec.work}`
      : source === 'session' && rec.session ? `s:${rec.session}`
        : source === 'daily_test' ? `d:${rec.ref.id}`
        : `m:${rec.id}`;
    const info = isOnline ? online.get(key) : null;
    used.add(key);
    out.push({
      key,
      id: rec.id,
      virtual: false,
      source,
      online: isOnline,
      title: rec.title || info?.title || 'Без названия',
      day: dayOf(rec.date) || info?.day || null,
      scale: isOnline ? 'percent' : columnScale(rec),
      max_score: Number(rec.max_score) || 0,
      thresholds: rec.thresholds || null,
      view: rec.view || '',
      weight: rec.weight,
      no_avg: !!rec.no_avg || !!info?.cancelled,
      hidden: !!rec.hidden || (!!totalKey && !!vacation.settings?.hidden),
      category: rec.category || '',
      note: rec.note || '',
      owner: rec.owner || '',
      workId: rec.work || info?.workId || '',
      sessionId: rec.session || info?.sessionId || '',
      mcTestId: info?.mcTestId || '',
      ...(source === 'daily_test' ? { dailyTestId: rec.ref.id, dailySeriesId: info?.dailySeriesId, dailyAvailable: !!info } : {}),
      lessonId: rec.lesson || '',
      // Материал без своей связи: { type: 'sheet', id, generator, title } —
      // лист генератора, из которого завели колонку (v3.9.240).
      ref: rec.ref && typeof rec.ref === 'object' ? rec.ref : null,
      // Интенсив (v3.9.241): колонка без роли внутри интенсива — работа дня.
      blockId: rec.block || '',
      role: rec.block ? (ROLES.includes(rec.role) ? rec.role : 'work') : '',
      // Часть зачёта: письменно / устно (v3.9.334).
      format: PART_FORMATS.includes(rec.format) ? rec.format : '',
      // Аттестация (v3.9.414): оценка за период '2026-09-01..2026-10-26'.
      period: !isOnline && parsePeriodRange(rec.period) ? rec.period : '',
      total: info?.total || 0,
      // Класс уже решает — его выдачи известны, и срок только их: у другого
      // класса та же работа со своим сроком дала бы здесь ложные долги.
      deadline: info?.deadline || (info?.sessions?.size ? '' : sessionDeadlines.get(key)) || '',
      classDeadline: info?.classDeadline || '',
      // Работа выдана классу целиком (учитель сам завёл колонку) — срок
      // касается каждого. Закреплённая ради правки одной клетки — нет.
      assigned: isOnline && !!rec.assigned,
      created: rec.created || '',
      record: rec,
    });
  }

  for (const info of online.values()) {
    if (used.has(info.key)) continue;
    const total = info.source === 'vacation_total';
    out.push({
      key: info.key,
      id: null,
      virtual: true,
      source: total ? 'manual' : info.source,
      online: !total,
      title: info.title,
      day: info.day,
      scale: total ? 'grade' : 'percent',
      max_score: 0,
      thresholds: info.thresholds || null,
      view: '',
      weight: 1,
      no_avg: !!info.cancelled,
      hidden: !!info.hidden,
      category: '',
      note: '',
      owner: '',
      workId: info.workId,
      sessionId: info.sessionId,
      mcTestId: info.mcTestId || '',
      ...(info.dailyTestId ? { dailyTestId: info.dailyTestId, dailySeriesId: info.dailySeriesId, dailyAvailable: true } : {}),
      // Каникулы (v3.9.663): части — только для чтения, «Итог» — клетки учителя.
      ...(info.vacationId ? { category: info.category, note: info.note || '' } : {}),
      // Блок целиком: по нему «Итог» заводит свою запись.
      ...(total ? { vacationBlock: info.block } : {}),
      ...(info.vacationId && !total ? {
        vacationId: info.vacationId, readOnly: true, vacationShared: info.vacationShared,
        partOrder: info.partOrder, resultsWorkId: info.resultsWorkId,
      } : {}),
      lessonId: '',
      ref: null,
      blockId: info.blockId || '',
      role: info.blockId ? (total ? 'total' : 'work') : '',
      format: '',
      period: '',
      total: info.total || 0,
      deadline: info.deadline,
      classDeadline: info.classDeadline,
      assigned: false,
      created: '',
      record: null,
    });
  }

  const candidates = journalLessonCandidates(out, lessons, groupId, sessions);
  for (const col of out) {
    if (!['work', 'session'].includes(col.source)) continue;
    const mode = col.ref?.journalLessonMode;
    col.lessonMode = mode === 'manual' || (col.lessonId && mode !== 'auto') ? 'manual' : 'auto';
    if (col.lessonMode === 'manual') continue;
    const matches = candidates.get(col.key) || [];
    const lesson = matches.length === 1 ? matches[0] : null;
    col.lessonId = lesson?.id || '';
    if (lesson) col.day = lessonDay(lesson) || col.day;
  }

  const blocksById = new Map(blocks.map((b) => [b.id, b]));
  for (const col of out) {
    if (!col.blockId) continue;
    const block = blocksById.get(col.blockId);
    if (isTopicBlock(block)) col.topicId = block.id;
    if (!block || col.topicId) { col.blockId = ''; col.role = ''; }
    else col.blockKind = blockKind(block);
  }
  return sortJournalColumns(out, blocksById);
}

const ROLE_ORDER = { work: 0, day: 1, final: 2, total: 3 };
const TAIL_ROLES = new Set(['final', 'total']);

function compareDays(a, b) {
  if (a === b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return a < b ? -1 : 1;
}

/**
 * Порядок колонок: по дате, но интенсив — одним куском с его первого дня:
 * внутри — по дням (работы, потом оценка за день), зачёт и итог в конце.
 */
export function sortJournalColumns(columns, blocksById) {
  const topicStarts = new Map();
  for (const { topicId, day } of columns) {
    if (!topicId || !day) continue;
    const first = topicStarts.get(topicId);
    if (!first || day < first) topicStarts.set(topicId, day);
  }
  return [...columns].sort((a, b) => compareColumns(a, b, blocksById, topicStarts));
}

export function compareColumns(a, b, blocksById = new Map(), topicStarts = new Map()) {
  const anchor = (c) => c.topicId ? topicStarts.get(c.topicId) || null
    : c.blockId ? dayOf(blocksById.get(c.blockId)?.date_from) || c.day : c.day;
  const byAnchor = compareDays(anchor(a), anchor(b));
  if (byAnchor) return byAnchor;
  const aGroup = journalColumnGroup(a);
  const bGroup = journalColumnGroup(b);
  if (aGroup !== bGroup) {
    // Обычные колонки дня — перед интенсивом, два интенсива с одного дня не смешиваем.
    if (!aGroup) return -1;
    if (!bGroup) return 1;
    return aGroup < bGroup ? -1 : 1;
  }
  if (a.blockId) {
    const tail = Number(TAIL_ROLES.has(a.role)) - Number(TAIL_ROLES.has(b.role));
    if (tail) return tail;
    if (!TAIL_ROLES.has(a.role)) {
      const byDay = compareDays(a.day, b.day);
      if (byDay) return byDay;
    }
    const byRole = ROLE_ORDER[a.role] - ROLE_ORDER[b.role];
    if (byRole) return byRole;
    // Части каникул — в порядке задания, свои колонки того же дня — за ними.
    const byPart = (a.partOrder || Infinity) - (b.partOrder || Infinity);
    if (byPart) return byPart;
  } else {
    const byDay = compareDays(a.day, b.day);
    if (byDay) return byDay;
  }
  if (a.created !== b.created) {
    if (!a.created) return 1;
    if (!b.created) return -1;
    return a.created < b.created ? -1 : 1;
  }
  return String(a.title).localeCompare(String(b.title), 'ru');
}

/** Месяцы, в которых есть колонки: [{ key: '2026-09', label: 'Сентябрь', count }]. */
export function columnMonths(columns = []) {
  const map = new Map();
  for (const c of columns) {
    const k = monthKey(c.day);
    if (!k) continue;
    map.set(k, (map.get(k) || 0) + 1);
  }
  return [...map.entries()].sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, count]) => ({ key, label: monthLabel(key), count }));
}

/**
 * Период журнала — строка: 'all', месяц '2026-09' или свой промежуток
 * '2026-09-01..2026-10-15' (концы включительно). Строкой — чтобы период
 * сравнивался и хранился в состоянии так же просто, как месяц.
 */
export function rangePeriod(from, to) {
  const a = dayOf(from);
  const b = dayOf(to);
  if (!a || !b) return 'all';
  return a <= b ? `${a}..${b}` : `${b}..${a}`;
}

/** '2026-09-01..2026-10-15' → { from, to }; месяц и 'all' → null. */
export function parsePeriodRange(period) {
  const m = String(period || '').match(/^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/);
  return m ? { from: m[1], to: m[2] } : null;
}

/** Границы месяца '2026-09' → свой период '2026-09-01..2026-09-30'. */
export function monthRange(key) {
  const m = String(key || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return null;
  const last = new Date(Number(m[1]), Number(m[2]), 0).getDate();
  return `${key}-01..${key}-${String(last).padStart(2, '0')}`;
}

export function inPeriod(col, period) {
  if (!period || period === 'all') return true;
  const range = parsePeriodRange(period);
  if (range) {
    const d = dayOf(col.day);
    return !!d && d >= range.from && d <= range.to;
  }
  return monthKey(col.day) === period;
}

// ─── Аттестация за период (v3.9.414) ───────────────────────────────────────
// Колонка с `period` — оценка за четверть, полугодие, год. Период выбирает
// учитель. Пустая клетка показывает средний ученика за период (подсказка, не
// отметка), «Выставить по среднему» пишет округлённые оценки обычными
// отметками — дальше учитель правит их как любые. В средний за год аттестация
// не входит: она сама из него сложена.

export const ATTESTATION_CATEGORY = 'Аттестация';
export const ATTESTATION_TITLES = [
  'I четверть', 'II четверть', 'III четверть', 'IV четверть', 'I полугодие', 'II полугодие', 'Год',
];
// С какой дробной части средний округляется вверх: 4,5 → 5 или 4,6 → 5.
export const ROUND_EDGES = [0.5, 0.6];
export const DEFAULT_ROUND_EDGE = 0.5;

/** Колонки, из которых складывается средний за период: видимые, не аттестации. */
export function periodColumns(columns = [], period) {
  if (!parsePeriodRange(period)) return [];
  return columns.filter((c) => !c.hidden && !c.period && inPeriod(c, period));
}

/** «01.09–26.10» — период аттестации подписью. */
export function periodLabel(period) {
  const r = parsePeriodRange(period);
  return r ? rangeLabel(r.from, r.to) : '';
}

/**
 * Средний → оценка: дробная часть от `edge` — вверх (4,5 → 5 при 0,5). Считаем
 * от того же числа, что на экране (два знака): «4,50» не может дать «4».
 */
export function roundAverage(exact, edge = DEFAULT_ROUND_EDGE) {
  if (exact == null || !Number.isFinite(exact)) return null;
  const avg = Number(exact.toFixed(2));
  const whole = Math.floor(avg + 1e-9);
  const grade = avg - whole >= edge - 1e-9 ? whole + 1 : whole;
  return Math.min(5, Math.max(1, grade));
}

function periodTip(col, s) {
  const span = periodLabel(col.period);
  if (s.avg == null) return `За ${span} оценок нет`;
  return `Средний за ${span}: ${formatAvg(s.avg, 2)} (оценок: ${s.count})`;
}

// Клетка аттестации: пустая — подсказка «≈4,36», заполненная — в подсказке
// средний за период. periodAvg/periodCount — для окна «Выставить по среднему».
function withPeriodAverage(col, cell, s) {
  const extra = { periodAvg: s.avg, periodCount: s.count };
  if (cell.kind === 'empty' && s.avg != null) {
    return {
      ...cell, ...extra, kind: 'hint', text: `≈${formatAvg(s.avg, 2)}`, textTone: 'hint',
      tip: `${periodTip(col, s)} — подсказка, оценку ставите вы`,
    };
  }
  return { ...cell, ...extra, tip: [cell.tip, periodTip(col, s)].filter(Boolean).join('\n') };
}

/** Следующее название: первая из четвертей (затем «Год»), которой ещё нет. */
export function suggestAttestationTitle(columns = []) {
  const used = new Set(columns.filter((c) => c.period).map((c) => String(c.title || '').trim()));
  return ['I четверть', 'II четверть', 'III четверть', 'IV четверть', 'Год'].find((t) => !used.has(t)) || '';
}

/** День после 'YYYY-MM-DD'. */
export function nextDay(day) {
  const d = dayOf(day);
  if (!d) return null;
  const t = new Date(`${d}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}

/**
 * Период новой аттестации: со дня после конца прошлой (раньше `today`), а
 * без неё — с начала учебного года; по сегодня. «Год» и «I полугодие» — всегда
 * с начала года.
 */
export function suggestAttestationPeriod(columns = [], { yearStart, today, title = '' } = {}) {
  const start = dayOf(yearStart);
  const end = dayOf(today);
  let from = start;
  if (!/^(Год|I полугодие)$/i.test(String(title).trim())) {
    const ends = columns
      .map((c) => parsePeriodRange(c.period)?.to)
      .filter((d) => d && (!end || d < end) && (!start || d >= start))
      .sort();
    if (ends.length) from = nextDay(ends[ends.length - 1]);
  }
  if (!from) from = end;
  return rangePeriod(from, end && end >= from ? end : from);
}

/**
 * Что записать «Выставить по среднему»: rows — [{ student, avg, stored,
 * comment }]. Без оценок за период и выбывших пропускаем; заполненные клетки
 * трогаем только при overwrite. → [{ student, value, comment }]
 */
export function planAttestationFill(rows = [], { edge = DEFAULT_ROUND_EDGE, overwrite = false } = {}) {
  const out = [];
  for (const row of rows) {
    if (!row?.student || row.student.former) continue;
    const grade = roundAverage(row.avg, edge);
    if (grade == null) continue;
    const stored = row.stored || '';
    if (stored && !overwrite) continue;
    const value = String(grade);
    if (stored === value) continue;
    out.push({ student: row.student, value, comment: row.comment || '' });
  }
  return out;
}

/** Шапка месяцев: подряд идущие колонки одного месяца → { key, label, span }. */
export function monthSpans(columns = []) {
  const spans = [];
  for (const c of columns) {
    const k = monthKey(c.day) || 'none';
    const last = spans[spans.length - 1];
    if (last && last.key === k) last.span += 1;
    else spans.push({ key: k, label: k === 'none' ? 'Без даты' : monthLabel(k), span: 1 });
  }
  return spans;
}

/** «18.09», «18–22.09», «29.09–02.10» — даты интенсива. */
export function rangeLabel(from, to) {
  const a = dayOf(from);
  const b = dayOf(to);
  if (!a) return shortDay(b);
  if (!b || a === b) return shortDay(a);
  if (a.slice(0, 7) === b.slice(0, 7)) return `${a.slice(8, 10)}–${shortDay(b)}`;
  return `${shortDay(a)}–${shortDay(b)}`;
}

/**
 * Верхняя строка шапки: подряд идущие колонки одного месяца → месяц, колонки
 * одного интенсива → его название.
 * → [{ key, label, span, blockId? }]
 */
export function headerSpans(columns = [], blocksById = new Map()) {
  const spans = [];
  for (const c of columns) {
    const block = blocksById.get(journalColumnGroup(c));
    const k = block ? `b:${block.id}` : `m:${monthKey(c.day) || 'none'}`;
    const last = spans[spans.length - 1];
    if (last && last.key === k) { last.span += 1; continue; }
    if (block) {
      const dates = rangeLabel(block.date_from, block.date_to);
      spans.push({
        key: k, span: 1, blockId: block.id,
        label: isTopicBlock(block) ? block.title : `${blockKindLabel(block)} · ${block.title}${dates ? ` · ${dates}` : ''}`,
      });
    } else {
      const m = monthKey(c.day);
      spans.push({ key: k, span: 1, label: m ? monthLabel(m) : 'Без даты' });
    }
  }
  return spans;
}

const hasSubmittedResult = (kind) => ['passed', 'late', 'failed'].includes(kind);

/** Свёртка меняет только представление. Итоги строк уже посчитаны по работам. */
export function projectJournalTopics(columns, grid, blocksById, expandedTopics) {
  const indicesByTopic = new Map();
  const projected = [];
  const indices = [];
  columns.forEach((column, index) => {
    const topic = blocksById.get(column.topicId);
    if (!topic || expandedTopics.has(topic.id)) {
      projected.push(column);
      indices.push([index]);
      return;
    }
    const members = indicesByTopic.get(topic.id);
    if (members) {
      members.push(index);
    } else {
      const first = [index];
      indicesByTopic.set(topic.id, first);
      projected.push({ key: `topic:${topic.id}`, topicId: topic.id, topicSummary: true, title: topic.title });
      indices.push(first);
    }
  });
  if (!indicesByTopic.size) return { columns, grid };
  const rows = grid.rows.map((row) => ({
    ...row,
    cells: projected.map((column, index) => {
      const members = indices[index];
      if (!column.topicSummary) return row.cells[members[0]];
      let completed = 0;
      let percentSum = 0;
      let scored = 0;
      for (const member of members) {
        const cell = row.cells[member];
        const submitted = cell.kind === 'online' && hasSubmittedResult(cell.status?.kind);
        if (cell.value != null || submitted) completed += 1;
        // Для попытки округляем только среднее. Ручная правка берётся из value.
        const percent = submitted && cell.status.total > 0
          ? (cell.status.score * 100) / cell.status.total
          : percentOf(columns[member], cell.value);
        if (Number.isFinite(percent)) {
          percentSum += percent;
          scored += 1;
        }
      }
      const average = scored ? Math.round(percentSum / scored) : null;
      const result = average == null ? '—' : `${average}%`;
      const summary = average == null ? 'средний результат пока недоступен' : `средний результат ${result}`;
      return {
        kind: 'topic',
        text: `${completed}/${members.length} · ${result}`,
        tone: average == null ? null : GRADE_TONE[gradeFromPercent(average)],
        tip: `Сдано ${completed} из ${members.length}, ${summary}. Процент считается по работам с результатом в баллах или процентах.`,
      };
    }),
  }));
  return {
    columns: projected.map((column, index) => column.topicSummary ? { ...column, topicSize: indices[index].length } : column),
    grid: {
      rows,
      colStats: projected.map((column, index) => column.topicSummary ? { avg: null } : grid.colStats[indices[index][0]]),
    },
  };
}

/** Колонка начинает новый день интенсива (или его хвост: зачёт, итог) — граница в сетке. */
export function startsBlockSection(columns, index) {
  const col = columns[index];
  const prev = columns[index - 1];
  if (!col?.blockId || !prev || prev.blockId !== col.blockId) return false;
  // «Сумма» и «Место» (v3.9.618, col.computed) стоят вместе с итогом.
  const section = (c) => (TAIL_ROLES.has(c.role) || c.computed ? 'tail' : c.day);
  return section(col) !== section(prev);
}

/**
 * Дни интенсива для окна создания: уроки класса в этих датах (сдвоенные,
 * интенсив «пары 1–4»), а без уроков — все дни, кроме воскресенья.
 * → [{ day, lesson|null }]
 */
export function intensiveDays(from, to, lessons = []) {
  const a = dayOf(from);
  const b = dayOf(to);
  if (!a || !b || a > b) return [];
  const byDay = new Map();
  for (const l of lessons) {
    const d = lessonDay(l);
    if (!d || d < a || d > b || l.status === 'cancelled') continue;
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(l);
  }
  // Один урок в день — его и привязываем (посещаемость → «н»); несколько —
  // угадывать не будем.
  const pick = (d) => (byDay.get(d)?.length === 1 ? byDay.get(d)[0] : null);
  if (byDay.size) {
    return [...byDay.keys()].sort().map((day) => ({ day, lesson: pick(day) }));
  }
  const out = [];
  const cur = new Date(`${a}T12:00:00Z`);
  const end = new Date(`${b}T12:00:00Z`);
  for (let i = 0; cur <= end && i < 60; i += 1) {
    if (cur.getUTCDay() !== 0) out.push({ day: cur.toISOString().slice(0, 10), lesson: null });
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

/** Доля зачёта интенсива, % (0–90); пусто — по умолчанию. */
export function finalShareOf(block) {
  const v = Number(block?.final_share);
  if (block?.final_share === '' || block?.final_share == null || !Number.isFinite(v)) return DEFAULT_FINAL_SHARE;
  return Math.min(90, Math.max(0, v));
}

const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

/**
 * Картина ученика по интенсиву — подсказки для «за день» и «итога».
 * entries — [{ col, cell }] колонок интенсива (включая свёрнутые работы).
 * День: оценка учителя за день; нет её — средняя по работам дня. Итог:
 * средняя по дням с долей (100 − share) % + зачёт с долей share %; без
 * зачёта — средняя по дням. «w» не входит в расчёт и помечает его: ждём
 * пересдачи.
 * → { days: [{ day, value, source: 'teacher'|'works'|null, works: [grade],
 *      wait, dayCol }], final: { grade, wait, skip } | null, value, pending,
 *      waits, share }
 */
export function intensiveSummary(block, entries = []) {
  const share = finalShareOf(block) / 100;
  const byDay = new Map();
  let final = null;
  let waits = 0;
  for (const { col, cell } of entries) {
    if (!cell) continue;
    if (cell.wait) waits += 1;
    if (col.role === 'total') continue;
    if (col.role === 'final') {
      if (!final || (final.grade == null && !final.wait)) {
        final = { grade: cell.grade, wait: !!cell.wait, skip: !!cell.skip, title: col.title };
      }
      continue;
    }
    const d = col.day || '';
    if (!byDay.has(d)) byDay.set(d, { day: d || null, works: [], teacher: null, wait: false, dayCol: null });
    const bucket = byDay.get(d);
    if (col.role === 'day') {
      bucket.dayCol = col;
      if (cell.wait) bucket.wait = true;
      else if (cell.grade != null) bucket.teacher = cell.grade;
    } else if (cell.grade != null) {
      bucket.works.push(cell.grade);
    }
  }
  const days = [...byDay.values()]
    .sort((x, y) => compareDays(x.day, y.day))
    .map((b) => {
      const worksAvg = mean(b.works);
      let value = null;
      let source = null;
      if (b.teacher != null) { value = b.teacher; source = 'teacher'; }
      else if (!b.wait && worksAvg != null) { value = worksAvg; source = 'works'; }
      return { day: b.day, value, source, works: b.works, worksAvg, wait: b.wait, dayCol: b.dayCol };
    });
  const daysAvg = mean(days.filter((d) => d.value != null).map((d) => d.value));
  let value = daysAvg;
  if (final && final.grade != null) {
    value = daysAvg == null ? final.grade : daysAvg * (1 - share) + final.grade * share;
  }
  const pending = !!final?.wait || days.some((d) => d.wait);
  return { days, final, value, daysAvg, pending, waits, share: Math.round(share * 100) };
}

function intensiveTip(summary, block) {
  const lines = [`Расчёт по интенсиву «${block?.title || ''}» — подсказка, итог ставит учитель.`];
  for (const d of summary.days) {
    const when = d.day ? shortDay(d.day) : 'без даты';
    if (d.wait) lines.push(`${when}: w — ждём пересдачи`);
    else if (d.source === 'teacher') lines.push(`${when}: ${formatNumber(d.value)} — оценка за день`);
    else if (d.source === 'works') lines.push(`${when}: ≈${formatAvg(d.value)} по работам (${d.works.join(', ')})`);
    else lines.push(`${when}: нет оценок`);
  }
  if (summary.final) {
    const f = summary.final;
    lines.push(`Зачёт: ${f.wait ? 'w — ждём пересдачи' : f.skip ? 'не писал' : f.grade != null ? f.grade : 'нет оценки'}`);
  }
  if (summary.final?.grade != null && summary.daysAvg != null) {
    lines.push(`Дни ${100 - summary.share} % + зачёт ${summary.share} % = ${formatAvg(summary.value)}`);
  }
  return lines.join('\n');
}

/**
 * Картина ученика по зачёту/экзамену — подсказка для итога (v3.9.334).
 * entries — [{ col, cell }] колонок блока. Часть: оценка (баллы и проценты —
 * по порогам колонки), зачёт/незачёт, «w»/«н» — не сдал, ждём (pending),
 * «—» — не писал по уважительной, не в счёт.
 * value — средняя оценок частей с весами колонок (зачётные части без оценки
 * в среднее не входят). failed — части с «2» или незачётом.
 * → { parts: [{ col, title, format, grade, pass, state }], value, pending,
 *     failed, missing, complete }
 *   state: done | fail | pass | wait | absent | skip | empty
 */
export function examSummary(block, entries = []) {
  const parts = [];
  let sum = 0;
  let wsum = 0;
  for (const { col, cell } of entries) {
    if (col.role === 'total') continue;
    const pass = columnScale(col) === 'pass';
    let state = 'empty';
    let grade = null;
    let passed = null;
    if (cell?.wait) state = 'wait';
    else if (cell?.absent) state = 'absent';
    else if (cell?.skip) state = 'skip';
    else if (pass) {
      if (cell?.value != null) {
        passed = cell.value >= 1;
        state = passed ? 'pass' : 'fail';
      }
    } else if (cell?.grade != null) {
      grade = cell.grade;
      state = grade <= 2 ? 'fail' : 'done';
    }
    const w = columnWeight(col);
    if (grade != null && w > 0) {
      sum += w * grade;
      wsum += w;
    }
    parts.push({
      col, title: col.title, format: col.format || '', grade, pass: passed, state, weight: w,
      retake: !!cell?.retake, gradeText: cell?.retake || cell?.mod ? cell.text : null,
    });
  }
  const pending = parts.some((p) => p.state === 'wait' || p.state === 'absent');
  const failed = parts.filter((p) => p.state === 'fail');
  const missing = parts.filter((p) => p.state === 'empty');
  return {
    parts,
    value: wsum ? sum / wsum : null,
    retake: parts.some((p) => p.retake),
    pending,
    failed,
    missing,
    complete: parts.length > 0 && !missing.length,
  };
}

const PART_STATE_TEXT = {
  wait: 'w — ждём пересдачи',
  absent: 'н — не был',
  skip: 'не писал — не в счёт',
  empty: 'нет отметки',
  pass: 'зачёт',
};

function examTip(summary, block) {
  const what = blockKind(block) === 'exam' ? 'экзамену' : 'зачёту';
  const lines = [`Расчёт по ${what} «${block?.title || ''}» — подсказка, итог ставит учитель.`];
  for (const p of summary.parts) {
    const fmt = p.format ? ` (${PART_FORMAT_LABELS[p.format].toLowerCase()})` : '';
    let res;
    if (p.grade != null) res = p.gradeText || String(p.grade);
    else if (p.state === 'fail') res = 'незачёт';
    else res = PART_STATE_TEXT[p.state] || '';
    const w = p.grade != null && p.weight !== 1 ? `, вес ×${formatNumber(p.weight)}` : '';
    lines.push(`${p.title}${fmt}: ${res}${w}`);
  }
  if (summary.value != null) lines.push(`Средняя по частям: ${formatAvg(summary.value)}`);
  if (summary.failed.length) lines.push(`Не сдано: ${summary.failed.map((p) => `«${p.title}»`).join(', ')}`);
  const retakes = summary.parts.filter((p) => p.retake);
  if (retakes.length) lines.push(`Дозачёт: ${retakes.map((p) => `«${p.title}»`).join(', ')} — итог с точкой`);
  return lines.join('\n');
}

/** «Устный счёт 3» → «Устный счёт 4»; без номера — то же название. */
export function suggestNextTitle(title) {
  const t = String(title || '').trim();
  const m = t.match(/^(.*?)(\d+)(\D*)$/);
  if (!m) return t;
  return `${m[1]}${Number(m[2]) + 1}${m[3]}`;
}

// ─── Колонка по листу генератора (v3.9.240) ─────────────────────────────────

/**
 * Настройки новой колонки по сохранённому листу генератора («В журнал» у листа
 * устного счёта): баллы, максимум = заданий в варианте (каждый ученик пишет
 * свой вариант целиком), категория — «Устный счёт» у листов устного счёта
 * (ключи `oral_*` реестра листов), иначе «Самостоятельная». Ссылка на лист
 * едет в `ref`. Реестр листов сюда не импортируется намеренно: он тянет код
 * всех генераторов.
 */
export function sheetColumnPreset(sheet) {
  if (!sheet?.id) return null;
  const generator = String(sheet.generator || '');
  const max = Number(sheet.questions_count) || 0;
  const title = String(sheet.title || '').trim() || 'Лист генератора';
  return {
    title,
    scale: 'points',
    ...(max > 0 ? { max_score: max } : {}),
    category: generator.startsWith('oral_') ? 'Устный счёт' : 'Самостоятельная',
    ref: { type: 'sheet', id: sheet.id, generator, title },
  };
}

/** Колонка журнала, уже заведённая по этому листу (чтобы не плодить вторую). */
export function findSheetColumn(columns = [], sheetId) {
  return findRefColumn(columns, 'sheet', sheetId);
}

/** Колонка журнала по материалу без своей связи (`ref.type` + `ref.id`). */
export function findRefColumn(columns = [], type, id) {
  if (!id) return null;
  return columns.find((c) => c?.ref?.type === type && c.ref.id === id) || null;
}

// ─── Колонка по работе раздела «Геометрия» ──────────────────────────────────

/**
 * Колонка по геометрической работе (`geometry_works`, GEOMETRY_TASKS_PLAN § 6):
 * баллы, максимум = позиций в работе (по баллу за задачу — учитель поправит),
 * категория «Контрольная», ссылка на работу — в `ref`.
 * work — { id, title, positions }.
 */
export function geometryWorkColumnPreset(work) {
  if (!work?.id) return null;
  const title = String(work.title || '').trim() || 'Работа по геометрии';
  const max = Number(work.positions) || 0;
  return {
    title,
    scale: 'points',
    ...(max > 0 ? { max_score: max } : {}),
    category: 'Контрольная',
    ref: { type: 'geometry_work', id: work.id, title },
  };
}

// ─── Клетки и сводки ────────────────────────────────────────────────────────

export const markKey = (colId, studentId) => `${colId}|${studentId}`;

export function indexMarks(marks = []) {
  const map = new Map();
  for (const m of marks) map.set(markKey(m.col, m.student), m);
  return map;
}

/**
 * Клетки, которые учителю осталось заполнить, — одно правило для «За мной» на
 * «Сегодня» и для подсветки в самом журнале. → Map(id колонки → [ученики]).
 * Не пробел: любая отметка («—», «н», «w»), пропуск урока колонки по
 * посещаемости (журнал сам ставит «н»), скрытая колонка и части блока, у
 * которого ученику уже стоит «Итог» (хоть «н»): итог закрывает экзамен.
 * columns — записи journal_columns, итоги ищутся среди них же; studentsOf —
 * колонка → ученики; only — Set id: искать лишь в этих колонках.
 */
export function missingCells({ columns = [], marks = [], attendance = [], studentsOf, only = null }) {
  const marked = new Set(marks.filter((m) => m.value).map((m) => markKey(m.col, m.student)));
  const missed = new Set(attendance.filter((a) => ABSENT_STATUSES.has(a.status)).map((a) => `${a.lesson}|${a.student}`));
  const totals = new Map();
  for (const col of columns) {
    if (col.block && col.role === 'total') totals.set(col.block, [...(totals.get(col.block) || []), col.id]);
  }
  const out = new Map();
  for (const col of columns) {
    if (col.hidden || (only && !only.has(col.id))) continue;
    const closing = totals.get(col.block) || [];
    const empty = (studentsOf(col) || []).filter((s) => !marked.has(markKey(col.id, s.id))
      && !(col.lesson && missed.has(`${col.lesson}|${s.id}`))
      && !closing.some((id) => marked.has(markKey(id, s.id))));
    if (empty.length) out.set(col.id, empty);
  }
  return out;
}

// Текст одной отметки в виде колонки: «18», «90%», «5», «4−», «.4», «зач».
function markText(col, { value, absent, mod, retake }, { view, views, mode, status }) {
  if (absent) return ABSENT;
  if (value == null) return '';
  if (retake || mod) return formatGrade(value, mod, retake);
  if (columnScale(col) === 'pass') return value >= 1 ? 'зач' : 'н/з';
  const grade = gradeOfValue(col, value);
  if ((view === 'grade' || (!views && mode === 'grade')) && grade != null) return String(grade);
  if (view === 'percent') return `${formatNumber(Math.round(percentOf(col, value)))}%`;
  if (view === 'points' && col.online) {
    // Правка поверх попытки хранится процентом — в баллы по числу заданий.
    const total = Number(status?.total) || Number(col.total) || 0;
    if (total) return formatNumber((value * total) / 100);
  }
  if (columnScale(col) === 'percent') return `${formatNumber(value)}%`;
  return formatNumber(value);
}

/**
 * Клетка «колонка × ученик».
 * → { kind: empty|manual|online|override|absent («н» из посещаемости), stored, absent, value, grade, text,
 *     tone, textTone, status, comment, tip, editable }
 */
export function resolveCell(col, mark, agg, {
  mode = 'raw', now, former = false, attendance, views = true,
} = {}) {
  const comment = mark?.comment || '';
  // Вид колонки (v3.9.312). views: false — показ «как ввели» (данные для ИИ).
  const view = views ? columnView(col, mode) : (mode === 'grade' ? 'grade' : null);
  const stored = mark?.value || '';
  // Выбывшему работы класса уже не выдаются — «долгом» его не считаем.
  const status = col.online
    ? onlineStatus(former ? { ...col, classDeadline: '' } : col, agg, { now, assigned: col.assigned && !former })
    : null;

  // Не был на уроке, к которому привязана колонка, — пустая клетка сама
  // становится «н». Ручная отметка главнее (написал позже — учитель вписал
  // балл), онлайн-результат тоже: работу могли сдать и из дома.
  const missed = !stored && ABSENT_STATUSES.has(attendance)
    && (!col.online || !status || status.kind === 'none' || status.kind === 'overdue');
  if (missed) {
    const excused = attendance === 'excused';
    return {
      kind: 'absent',
      stored: '', absent: true, value: null, grade: null,
      text: ABSENT, tone: null, textTone: 'muted', status, comment,
      excused, fromAttendance: true,
      tip: [
        excused ? 'Не был на уроке, уважительная причина (посещаемость)' : 'Не был на уроке (посещаемость)',
        comment || null,
      ].filter(Boolean).join('\n'),
    };
  }

  if (stored) {
    const { value, absent, wait, skip, mod, retake } = decodeValue(stored);
    if (wait || skip) {
      return {
        kind: col.online ? 'override' : 'manual',
        stored, absent: false, wait: !!wait, skip: !!skip, value: null, grade: null,
        text: wait ? WAIT : SKIP, tone: null, textTone: wait ? 'wait' : 'muted', status, comment,
        tip: [
          wait ? 'Вейтинг: пропустил, ждём пересдачи' : 'Не писал по уважительной причине — не учитывается',
          comment || null,
        ].filter(Boolean).join('\n'),
      };
    }
    const { attempts, best } = decodeValue(stored);
    const grade = absent ? null : gradeOfValue(col, value);
    const textOf = (d) => markText(col, d, { view, views, mode, status });
    // Пересдача: попытки по порядку, в средний — лучшая (её и цвет клетки).
    const tries = attempts ? attempts.map((d, i) => ({ text: textOf(d), best: i === best })) : null;
    const text = tries ? tries.map((t) => t.text).join(` ${ATTEMPT_SEP} `) : textOf({ value, absent, mod, retake });

    const tone = grade != null ? GRADE_TONE[grade] : null;
    let textTone = null;
    if (absent) textTone = 'muted';
    else if (columnScale(col) === 'pass') textTone = value >= 1 ? 'teal' : 'rose';

    const tip = [
      tries ? `Пересдача: ${tries.map((t) => t.text).join(' → ')}. В средний — лучшая: ${tries[best].text}` : null,
      retake ? 'Дозачёт: сдаст — оценка повысится' : null,
      col.online ? `Исправлено вручную. Из попыток: ${status?.tip || '—'}` : null,
      comment || null,
    ].filter(Boolean).join('\n');
    return {
      kind: col.online ? 'override' : 'manual',
      stored, absent, value, grade, mod: mod || '', retake: !!retake, text, tone, textTone, status, comment, tip,
      ...(tries ? { attempts: tries } : {}),
    };
  }

  if (col.online && status) {
    const submitted = hasSubmittedResult(status.kind);
    const grade = submitted && status.pct != null
      ? gradeFromPercent(status.pct, col.thresholds) : null;
    let text = '';
    let textTone = null;
    if (submitted) {
      if (view === 'grade' && grade != null) text = String(grade);
      else if (view === 'points' && status.total) text = formatNumber(status.score);
      else if (status.pct != null) text = `${status.pct}%`;
      else text = status.kind === 'failed' ? 'н/з' : 'сдал';
    } else if (status.kind === 'in_progress') {
      text = 'пишет';
      textTone = 'blue';
    } else if (status.kind === 'exempt') {
      text = '—';
      textTone = 'muted';
    } else if (status.kind === 'overdue') {
      text = 'долг';
      textTone = 'rose';
    }
    // Каникулы (v3.9.551): клетка пишется «4/10», кроме вида «Оценка».
    if (status.label && !(view === 'grade' && grade != null)) text = status.label;
    if (status.textTone) textTone = status.textTone;
    return {
      kind: status.kind === 'none' ? 'empty' : 'online',
      stored: '', absent: false, value: status.pct, grade,
      text, tone: grade != null ? GRADE_TONE[grade] : null, textTone,
      status, comment,
      tip: [status.tip, comment || null].filter(Boolean).join('\n'),
      late: status.kind === 'late',
      failed: status.kind === 'failed',
    };
  }

  return {
    kind: 'empty', stored: '', absent: false, value: null, grade: null,
    text: '', tone: null, textTone: null, status, comment, tip: comment,
  };
}

// Чем клетка попадает в «Долги»: не писал, вейтинг, дозачёт, не сдал в срок.
function debtOf(cell) {
  if (cell.absent) return 'absences';
  if (cell.wait) return 'waits';
  if (cell.retake) return 'retakes';
  return cell.kind === 'online' && cell.status?.kind === 'overdue' ? 'overdue' : null;
}

/**
 * Блоки, закрытые итогом: учитель поставил оценку, зачёт или «—». Несданные
 * части такого зачёта (интенсива) долгом больше не считаются. «н» и «w» в
 * итоге ничего не закрывают; оценка с точкой закрывает части, но сама — долг.
 */
export function closedBlocks(columns, cells) {
  const closed = new Set();
  columns.forEach((col, i) => {
    const cell = cells[i];
    if (!col.blockId || col.role !== 'total' || col.hidden || !cell) return;
    if (cell.value != null || cell.skip) closed.add(col.blockId);
  });
  return closed;
}

/**
 * Долги ученика списком → [{ kind: absences|waits|retakes|overdue, col, cell }].
 * Зачёт, экзамен или каникулы — один долг, сколько бы частей в нём ни было: пропущен один
 * раз, сдавать один раз. Причину берём у итога, а если он пуст — у первой
 * несданной части. Число в колонке «Долги» — длина этого списка.
 */
export function listDebts(columns, cells, closed = closedBlocks(columns, cells)) {
  const debts = [];
  const exams = new Map(); // блок → место его долга в списке
  columns.forEach((col, i) => {
    const cell = cells[i];
    if (!cell || col.hidden) return;
    const isTotal = col.role === 'total';
    if (col.blockId && !isTotal && closed.has(col.blockId)) return;
    const kind = debtOf(cell);
    if (!kind) return;
    const debt = { kind, col, cell };
    if (!col.blockId || !isPartsBlock({ kind: col.blockKind })) debts.push(debt);
    else if (!exams.has(col.blockId)) exams.set(col.blockId, debts.push(debt) - 1);
    else if (isTotal) debts[exams.get(col.blockId)] = debt;
  });
  return debts;
}

/**
 * Сводка строки: взвешенный средний балл и долги («н», «w», дозачёт и не сдал
 * онлайн в срок; правило и сам список `debtList` — `listDebts`). Скрытые колонки не считаются, даже
 * когда их показывают: иначе средний менялся бы от галочки «показать скрытые».
 * Интенсив входит в средний только итогом — его работы и дни уже в нём учтены.
 * closed — блоки, закрытые итогом (`closedBlocks`): итог бывает и вне columns.
 */
export function summarizeRow(columns, cells, closed = closedBlocks(columns, cells)) {
  let sum = 0;
  let wsum = 0;
  let count = 0;
  columns.forEach((col, i) => {
    const cell = cells[i];
    if (!cell || col.hidden) return;
    // Аттестация — итог периода, а не ещё одна отметка в нём.
    const w = (col.blockId && col.role !== 'total') || col.period ? 0 : columnWeight(col);
    if (cell.grade != null && w > 0) {
      sum += w * cell.grade;
      wsum += w;
      count += 1;
    }
  });
  const debtList = listDebts(columns, cells, closed);
  const byKind = { absences: 0, waits: 0, retakes: 0, overdue: 0 };
  for (const { kind } of debtList) byKind[kind] += 1;
  return { avg: wsum ? sum / wsum : null, count, ...byKind, debts: debtList.length, debtList };
}

/** Сводка колонки: сколько клеток заполнено, средняя оценка класса, сколько пересдали. */
export function summarizeColumn(cells) {
  let filled = 0;
  let sum = 0;
  let n = 0;
  let retaken = 0;
  for (const cell of cells) {
    if (cell.attempts) retaken += 1;
    if (cell.kind === 'manual' || cell.kind === 'override' || cell.kind === 'absent') filled += 1;
    else if (cell.kind === 'online' && !['in_progress', 'overdue'].includes(cell.status?.kind)) filled += 1;
    if (cell.grade != null) { sum += cell.grade; n += 1; }
  }
  return { filled, total: cells.length, avg: n ? sum / n : null, retaken };
}

/**
 * Вся сетка: строки учеников с клетками и сводкой + сводки колонок.
 * students — [{ id, … }], columns — видимые колонки, marksIndex — `indexMarks`,
 * onlineCells — `collectOnline(...).cells`, attendance — `indexAttendance`
 * (посещаемость уроков, к которым привязаны колонки). Выбывшие (`former`)
 * видны строкой, но в сводки класса («внесено N из M», средний по классу) не
 * входят. summaryColumns — колонки для сводки строки, если на экране не все:
 * свёрнутый зачёт долгов не прощает.
 */
export function buildGrid(students, columns, marksIndex, onlineCells, {
  mode = 'raw', now = new Date(), attendance = new Map(), blocks = [], blockColumns = null,
  views = true, allColumns = null, summaryColumns = columns,
} = {}) {
  const cellOf = (col, student) => resolveCell(
    col,
    col.id ? marksIndex.get(markKey(col.id, student.id)) : undefined,
    col.online ? onlineCells.get(`${student.id}|${col.key}`) : undefined,
    {
      mode,
      views,
      now,
      former: !!student.former,
      attendance: col.lessonId ? attendance.get(`${col.lessonId}|${student.id}`) : undefined,
    },
  );
  // Подсказки интенсива считаются по ВСЕМ его колонкам, в том числе свёрнутым
  // работам, которых в сетке сейчас нет.
  const blocksById = new Map(blocks.map((b) => [b.id, b]));
  const inBlocks = (blockColumns || columns).filter((c) => c.blockId && !c.hidden && blocksById.has(c.blockId));
  // Средний аттестации — по ВСЕМ колонкам её периода (allColumns), а не по
  // видимым: фильтр месяца и свёрнутый интенсив его менять не должны.
  const attest = columns
    .map((col, i) => (col.period ? { i, cols: periodColumns(allColumns || columns, col.period) } : null))
    .filter(Boolean);
  const indexOf = new Map(columns.map((c, i) => [c.key, i]));
  const totals = inBlocks.filter((c) => c.role === 'total');
  const rows = students.map((student) => {
    const cells = columns.map((col) => cellOf(col, student));
    const cellFor = (c) => (indexOf.has(c.key) ? cells[indexOf.get(c.key)] : cellOf(c, student));
    if (inBlocks.length) applyIntensiveHints(columns, cells, inBlocks, blocksById, (col) => {
      const i = columns.indexOf(col);
      return i >= 0 ? cells[i] : cellOf(col, student);
    }, now);
    for (const { i, cols } of attest) {
      cells[i] = withPeriodAverage(columns[i], cells[i], summarizeRow(cols, cols.map(cellFor)));
    }
    const closed = closedBlocks(totals, totals.map(cellFor));
    return { student, cells, summary: summarizeRow(summaryColumns, summaryColumns.map(cellFor), closed) };
  });
  const current = rows.filter((r) => !r.student.former);
  const colStats = columns.map((_, c) => summarizeColumn(current.map((r) => r.cells[c])));
  return { rows, colStats };
}

// Пустые клетки «за день» и «итог» получают подсказку «≈4,2» (kind 'hint'):
// не отметка — не считается заполненной и в средний не идёт.
function applyIntensiveHints(columns, cells, inBlocks, blocksById, cellFor, now) {
  const groups = new Map();
  for (const col of inBlocks) {
    if (!groups.has(col.blockId)) groups.set(col.blockId, []);
    groups.get(col.blockId).push({ col, cell: cellFor(col) });
  }
  for (const [blockId, entries] of groups) {
    const block = blocksById.get(blockId);
    if (isExamBlock(block)) {
      applyExamHints(columns, cells, blockId, block, entries);
      continue;
    }
    if (isVacationBlock(block)) {
      applyVacationHints(columns, cells, block, entries, now);
      continue;
    }
    const summary = intensiveSummary(block, entries);
    columns.forEach((col, i) => {
      if (col.blockId !== blockId || cells[i].kind !== 'empty') return;
      if (col.role === 'day') {
        const d = summary.days.find((x) => x.dayCol?.key === col.key);
        if (d?.worksAvg == null) return;
        cells[i] = {
          ...cells[i], kind: 'hint', text: `≈${formatAvg(d.worksAvg)}`, textTone: 'hint',
          tip: `Средняя по работам дня: ${d.works.join(', ')} — подсказка, оценку за день ставит учитель`,
        };
      } else if (col.role === 'total') {
        if (summary.final?.wait) {
          cells[i] = {
            ...cells[i], kind: 'hint', text: `${WAIT}?`, textTone: 'hint',
            tip: `${intensiveTip(summary, block)}\nЗачёт — вейтинг: итог после пересдачи`,
          };
        } else if (summary.value != null) {
          cells[i] = {
            ...cells[i], kind: 'hint', text: `≈${formatAvg(summary.value)}`, textTone: 'hint',
            tip: intensiveTip(summary, block), pending: summary.pending,
          };
        }
      }
    });
  }
}

// Итог зачёта в пустой клетке: «≈4,3» по частям (у оценки), «зач?»/«н/з?»
// (у шкалы зачёта), «w?» — часть не сдана: вейтинг или не был.
function applyExamHints(columns, cells, blockId, block, entries) {
  const summary = examSummary(block, entries);
  if (!summary.parts.length) return;
  const tip = examTip(summary, block);
  columns.forEach((col, i) => {
    if (col.blockId !== blockId || col.role !== 'total' || cells[i].kind !== 'empty') return;
    let text = '';
    if (summary.pending) text = `${WAIT}?`;
    else if (columnScale(col) === 'pass') {
      if (summary.failed.length) text = 'н/з?';
      else if (summary.complete) text = 'зач?';
    } else if (summary.value != null) text = `≈${summary.retake ? RETAKE_MARK : ''}${formatAvg(summary.value)}`;
    if (!text) return;
    cells[i] = {
      ...cells[i], kind: 'hint', text, textTone: 'hint',
      tip: summary.pending ? `${tip}\nЕсть несданные части — итог после пересдачи` : tip,
      pending: summary.pending,
    };
  });
}

/**
 * Подсказка итога каникул: оценка по доле верных от всех заданных задач. Свои
 * колонки учителя (тетрадь, устная защита) входят в неё со своим весом рядом с
 * оценкой за работы. Пока задание идёт — «сдано 3 из 4», а не оценка: в
 * середине каникул доля сделанного ничего не говорит о знаниях.
 */
function applyVacationHints(columns, cells, block, entries, now) {
  const works = entries.flatMap(({ cell }) => cell?.status?.works || []);
  const own = examSummary(block, entries.filter(({ col }) => !col.vacationId));
  if (!works.length && !own.parts.length) return;
  const sum = vacationSummary(works);
  const grade = sum.pct == null ? null : gradeFromPercent(sum.pct, block.settings?.thresholds);
  const graded = own.parts.filter((p) => p.grade != null && p.weight > 0);
  const weight = graded.reduce((n, p) => n + p.weight, 0) + (grade == null ? 0 : 1);
  const value = weight ? (graded.reduce((n, p) => n + p.weight * p.grade, 0) + (grade ?? 0)) / weight : null;
  const ready = !works.length || sum.complete || deadlinePassed(block.deadline || block.date_to, now);
  const tip = [
    works.length ? `Сдано работ: ${sum.done} из ${sum.works}` : null,
    works.length ? `Верно ${sum.total == null ? `${sum.pct}% заданного` : `${formatNumber(sum.score)} из ${sum.total} заданных задач — ${sum.pct}%`}` : null,
    ...own.parts.map((p) => `${p.title}: ${p.grade != null ? p.gradeText || p.grade : p.state === 'fail' ? 'незачёт' : PART_STATE_TEXT[p.state] || ''}`),
    ready ? 'Подсказка — итог ставите вы' : 'Оценку журнал подскажет, когда всё сдано или пройдёт срок',
  ].filter(Boolean).join('\n');
  columns.forEach((col, i) => {
    if (col.blockId !== block.id || col.role !== 'total') return;
    if (cells[i].kind !== 'empty') { cells[i] = { ...cells[i], tip: [cells[i].tip, tip].filter(Boolean).join('\n') }; return; }
    let text;
    if (!ready) text = `${sum.done}/${sum.works}`;
    else if (own.pending) text = `${WAIT}?`;
    else if (columnScale(col) === 'pass') text = own.failed.length || (grade != null && grade <= 2) ? 'н/з?' : 'зач?';
    else if (value != null) text = `≈${graded.length ? formatAvg(value) : grade}`;
    if (text) cells[i] = { ...cells[i], kind: 'hint', text, textTone: 'hint', tip, pending: !ready || own.pending };
  });
}

/** Ученики журнала: состав класса + выбывшие, у кого в журнале остались отметки. */
export function journalStudents(roster = [], former = []) {
  const seen = new Set(roster.map((s) => s.id));
  const extra = former
    .filter((s) => s && !seen.has(s.id))
    .map((s) => ({ ...s, former: true }))
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ru'));
  return [...roster, ...extra];
}

/**
 * Порядок строк журнала → id учеников. by: 'name' — как в составе класса,
 * 'avg' | 'debts' — по сводке; dir: 'asc' | 'desc'. Без среднего — после всех,
 * при любом направлении; выбывшие — в самом конце. Равные остаются по алфавиту.
 */
export function rowOrder(rows, { by = 'name', dir = 'desc' } = {}) {
  const sign = dir === 'asc' ? 1 : -1;
  const value = (row) => (by === 'avg' ? row.summary.avg : row.summary.debts);
  const list = by === 'name' ? rows : [...rows].sort((a, b) => {
    const former = Number(!!a.student.former) - Number(!!b.student.former);
    if (former) return former;
    const x = value(a);
    const y = value(b);
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    return sign * (x - y);
  });
  return list.map((row) => row.student.id);
}

/** Строки в заданном порядке (`rowOrder`); кого в нём нет — следом, как были. */
export function orderRows(rows, order) {
  const place = new Map(order.map((id, i) => [id, i]));
  const at = (row) => place.get(row.student.id) ?? order.length;
  return [...rows].sort((a, b) => at(a) - at(b));
}

/** Следующая сортировка по нажатию на заголовок: больше → меньше → по алфавиту. */
export function nextSort(sort, by) {
  if (by === 'name' || (sort.by === by && sort.dir === 'asc')) return { by: 'name', dir: 'asc' };
  return { by, dir: sort.by === by ? 'asc' : 'desc' };
}

/**
 * Последняя колонка, до которой дошёл день today, — на ней журнал открывается.
 * Свёрнутая тема своей даты не имеет, её работы уже были. −1 — таких нет.
 */
export function lastReachedColumn(columns, today) {
  for (let i = columns.length - 1; i >= 0; i -= 1) {
    if (columns[i].topicSummary || (columns[i].day && columns[i].day <= today)) return i;
  }
  return -1;
}

// ─── Запись отметок ─────────────────────────────────────────────────────────

/**
 * Отметки с правками поверх: записи { colId, studentId, value, comment };
 * пустые значение и комментарий — отметки нет. Так на экран ложится ещё не
 * записанное и то, что записать не удалось.
 */
export function overlayMarks(marks = [], entries = []) {
  if (!entries.length) return marks;
  const byKey = new Map(marks.map((m) => [markKey(m.col, m.student), m]));
  for (const e of entries) {
    const key = markKey(e.colId, e.studentId);
    if (!e.value && !e.comment) byKey.delete(key);
    else {
      const prev = byKey.get(key) || { id: `tmp:${key}`, col: e.colId, student: e.studentId };
      byKey.set(key, { ...prev, value: e.value, comment: e.comment });
    }
  }
  return [...byKey.values()];
}

const markState = (m) => ({ value: m?.value || '', comment: m?.comment || '' });
const sameMark = (a, b) => a.value === b.value && a.comment === b.comment;

/** Правка для «Отменить»: что было в клетках и что стало. Нет изменений — null. */
export function undoStep(entries, marksIndex) {
  const cells = entries.map((e) => ({
    colId: e.colId, studentId: e.studentId,
    before: markState(marksIndex.get(markKey(e.colId, e.studentId))), after: markState(e),
  })).filter((c) => !sameMark(c.before, c.after));
  return cells.length ? cells : null;
}

/**
 * Что записать, чтобы отменить правку. Клетку, которую после неё изменили ещё
 * раз, и клетку удалённой колонки не трогаем. → { entries, skipped }
 */
export function planUndo(cells, marksIndex, columnIds) {
  const entries = cells
    .filter((c) => columnIds.has(c.colId)
      && sameMark(markState(marksIndex.get(markKey(c.colId, c.studentId))), c.after))
    .map((c) => ({ colId: c.colId, studentId: c.studentId, ...c.before }));
  return { entries, skipped: cells.length - entries.length };
}

/**
 * «Заполнить пустые»: кому ставить значение. Кто не был на уроке колонки («н»
 * из посещаемости), не заполняется — клетка у него не пустая. Выбывших не
 * трогаем. → { rows, absent }
 */
export function planFill(rows, index) {
  const open = rows.filter((row) => !row.student.former && !row.cells[index]?.stored);
  const fill = open.filter((row) => row.cells[index]?.kind !== 'absent');
  return { rows: fill, absent: open.length - fill.length };
}

// ─── Вставка из таблицы ─────────────────────────────────────────────────────

/** Текст буфера (Google Таблицы, Excel) → строки × ячейки. */
export function parseClipboard(text) {
  const t = String(text ?? '').replace(/\r\n?/g, '\n');
  if (!t.includes('\t') && !t.includes('\n')) return [[t.trim()]];
  const lines = t.replace(/\n$/, '').split('\n');
  return lines.map((line) => line.split('\t').map((c) => c.trim()));
}

/**
 * Куда ляжет вставленный блок: от выбранной клетки вправо и вниз.
 * → { cells: [{ r, c, raw }], clipped } — clipped: сколько значений не влезло.
 */
export function planPaste(grid, { row, col, rowCount, colCount }) {
  const cells = [];
  let clipped = 0;
  grid.forEach((line, dr) => {
    line.forEach((raw, dc) => {
      const r = row + dr;
      const c = col + dc;
      if (r >= rowCount || c >= colCount) {
        if (raw !== '') clipped += 1;
        return;
      }
      cells.push({ r, c, raw });
    });
  });
  return { cells, clipped };
}

// ─── Выгрузка ───────────────────────────────────────────────────────────────

/** Таблица для выгрузки: шапка + ученики; клетки — как на экране. */
export function journalTable(grid, columns) {
  const head = ['Ученик', ...columns.map((c) => `${c.title}${c.day ? ` (${shortDay(c.day)})` : ''}`), 'Средний'];
  const body = grid.rows.map((row) => [
    row.student.name || '',
    // Подсказки интенсива («≈4,2») — не отметки, в выгрузку не идут.
    ...row.cells.map((cell) => (cell.kind === 'hint' ? '' : cell.text || '')),
    formatAvg(row.summary.avg),
  ]);
  return [head, ...body];
}

export function toTsv(table) {
  return table.map((r) => r.map((v) => String(v).replace(/[\t\n]/g, ' ')).join('\t')).join('\n');
}

/** CSV для Excel с русской локалью: разделитель «;», BOM добавляет вызывающий. */
export function toCsv(table, sep = ';') {
  const esc = (v) => {
    const s = String(v ?? '');
    return /[";\n\r]/.test(s) || s.includes(sep) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return table.map((r) => r.map(esc).join(sep)).join('\r\n');
}

// ─── Учебный год в выборе класса ────────────────────────────────────────────

/** «Все годы» в фильтре классов журнала. */
export const ALL_YEARS = '';

/** Год класса для фильтра; класс без года считается классом текущего года. */
export function journalGroupYear(group, currentYear) {
  return String(group?.year || '').trim() || currentYear;
}

/** Годы для фильтра — новые сверху; текущий есть всегда, даже без классов. */
export function journalYears(groups = [], currentYear) {
  return collectAcademicYears([currentYear, ...groups.map((g) => journalGroupYear(g, currentYear))]);
}

/** Классы выбранного года (ALL_YEARS — все). */
export function groupsOfYear(groups = [], year, currentYear) {
  if (year === ALL_YEARS) return groups;
  return groups.filter((g) => journalGroupYear(g, currentYear) === year);
}

/**
 * Класс, который открыть после смены года: текущий остаётся, если он в этом
 * году есть, иначе — первый действующий класс года, иначе первый архивный.
 */
export function pickGroupForYear(groups = [], year, currentYear, groupId) {
  const list = groupsOfYear(groups, year, currentYear);
  return list.find((g) => g.id === groupId)
    || list.find((g) => !g.archived)
    || list[0]
    || null;
}
