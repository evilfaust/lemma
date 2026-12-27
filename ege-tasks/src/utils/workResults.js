// Экран результатов работы (v3.9.622): строка на ученика, одинаковые ошибки,
// «что разобрать с классом», кто не сдал. Без сети и React — тест
// workResults.test.js. Данные приносит hooks/useWorkResults.js.
import { cleanAnswer, checkAnswer, normalizeAnswer } from './answerChecker';
import { answerModeOf, drillAnswerRows } from './drillTest';
import { isFinishedAttempt, pickBestAttempts, studentKey, taskPositions } from './resultsExport';
import { currentAnswer, currentScore, originalAnswer, remediationOf, remediationScore } from './workRemediation';

const LETTERS = 'АБВГДЕЖЗ';
const letterOf = (raw) => LETTERS[Number(raw)] ?? String(raw);
const timeOf = (value) => new Date(String(value || '').replace(' ', 'T')).getTime() || 0;
const lower = (value) => String(value || '').trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');

/** Номер варианта попытки; у обычной работы `mc_variant` в базе — 0, это не вариант. */
export function variantOf(attempt) {
  const number = attempt?.expand?.variant?.number ?? (Number(attempt?.mc_variant) > 0 ? attempt.mc_variant : null);
  return number == null || number === '' ? null : Number(number) || number;
}

/** Запись ответа для сравнения: «12,50 » и «12.50» — одна и та же ошибка. */
export const sameAnswerKey = (raw) => String(raw ?? '').replace(/\s/g, '').replace(/\./g, ',').replace(/−/g, '-').toLowerCase();

// Простая формула — обычным текстом («0{,}25» → «0,25»), сложная — через KaTeX.
function shown(source, latex) {
  const text = String(source ?? '').trim();
  const bare = text.replace(/^\$+|\$+$/g, '').replace(/\{,\}/g, ',').trim();
  if (!/[\\^_{}$]/.test(bare)) return { text: bare, math: false };
  return { text: latex ? `$${bare}$` : text, math: true };
}

/** Верный ответ: альтернативы через «|» — «13 или 15», без повторов по значению. */
export function rightAnswer(raw) {
  const source = String(raw ?? '').trim();
  if (!source) return null;
  if (/[\\$]/.test(source)) return shown(source, !source.includes('$'));
  const list = [];
  for (const part of source.split('|').map((x) => x.replace(/\{,\}/g, ',').trim()).filter(Boolean)) {
    const value = normalizeAnswer(part);
    if (!list.some((x) => x.text === part || (!Number.isNaN(value) && x.value === value))) list.push({ text: part, value });
  }
  return { text: list.map((x) => x.text).join(' или '), math: false };
}

/** Начало условия одной строкой: чертежи и формулы — многоточием. */
export function statementLead(md, max = 80) {
  const text = String(md || '')
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\${1,2}([^$]+)\${1,2}/g, (_, tex) => {
      const plain = tex.replace(/\{,\}/g, ',').trim();
      return /[\\^_{}]/.test(plain) ? '…' : plain;
    })
    .replace(/[*#>|]/g, ' ')
    .replace(/\s+/g, ' ').replace(/(… ?)+/g, '… ').replace(/ ([.,;:!?])/g, '$1').trim();
  return text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, '')}…` : text;
}

const variantData = (attempt, mcTest) => (mcTest?.variants || []).find(
  (v) => String(v.number) === String(attempt?.mc_variant ?? attempt?.variant),
);

const cell = (fields) => ({ ...fields, blank: !String(fields.raw ?? '').trim() });

/**
 * Ответы попытки по номерам заданий: { [номер]: клетка }.
 * Клетка: text — что стоит в таблице, full — полный ответ (у теста — формула
 * варианта), raw — как хранится, same — ключ «так же ошиблись», manual —
 * засчитан учителем, before — ответ до работы над ошибками.
 */
export function attemptCells(attempt, answers, mcTest) {
  const cells = {};
  const variant = variantData(attempt, mcTest);
  if (Array.isArray(attempt?.drill_answers)) {
    const choice = answerModeOf(mcTest) === 'choice';
    const raws = new Map(attempt.drill_answers.map((a) => [a.key, a.given]));
    for (const row of drillAnswerRows(attempt, mcTest)) {
      if (!Number.isFinite(row.position)) continue;
      const given = raws.get(row.key);
      const raw = given == null ? '' : String(given);
      cells[row.position] = cell({
        position: row.position, key: row.key, raw, correct: row.is_correct,
        manual: row.manual && row.is_correct,
        text: choice && raw ? letterOf(raw) : raw,
        full: raw ? shown(row.given, row.givenIsLatex) : null,
        same: choice ? raw : sameAnswerKey(raw),
        options: choice ? variant?.tasks?.find((t) => t.key === row.key)?.options || null : null,
        editable: !!row.position,
      });
    }
    return cells;
  }

  const positions = taskPositions(attempt, mcTest);
  const known = Object.keys(positions).length > 0;
  const isTest = !attempt?.expand?.variant && (!!mcTest || Number(attempt?.mc_variant) > 0);
  const optionsOf = new Map((variant?.tasks || []).map((t) => [t.task_id || t.id, t.options]));
  (answers || []).forEach((answer, i) => {
    const position = positions[answer.task] ?? (known ? null : i + 1);
    if (!position) return;
    const now = currentAnswer(attempt, answer);
    const raw = String(now.answer_raw ?? '');
    const options = Array.isArray(optionsOf.get(answer.task)) && isTest ? optionsOf.get(answer.task) : null;
    const expected = answer.expand?.task?.answer;
    const retried = remediationOf(attempt)?.answers?.[answer.task];
    const first = retried && originalAnswer(attempt, answer);
    cells[position] = cell({
      position, answer, raw, options, correct: !!now.is_correct,
      manual: !!now.is_correct && !options && !!raw.trim() && !!expected && !checkAnswer(raw, expected).isCorrect,
      text: options && raw ? letterOf(raw) : cleanAnswer(raw),
      full: options && raw ? shown(options[Number(raw)]?.text ?? raw, true) : shown(raw, false),
      same: options ? raw : sameAnswerKey(raw),
      before: first ? { text: String(first.answer_raw || ''), correct: !!first.is_correct } : null,
      // Без вариантов ответа номер выбранного не исправить: проверить его нечем.
      editable: !isTest || !!options,
    });
  });
  return cells;
}

/** Одна строка таблицы. Нет ответов (или снимка теста у тренировки) — клеток тоже нет: cells = null. */
export function attemptRow(attempt, answers, mcTest) {
  const drill = Array.isArray(attempt.drill_answers);
  const score = Number(currentScore(attempt)) || 0;
  const cells = (drill ? mcTest : answers) ? attemptCells(attempt, answers, mcTest) : null;
  const total = Number(attempt.total) || (cells ? Object.keys(cells).length : 0);
  return {
    key: studentKey(attempt), id: attempt.id, attempt, cells, score, total,
    name: String(attempt.student_name || '').trim() || 'Без имени',
    variant: variantOf(attempt),
    scoreText: String(remediationScore(attempt) ?? 0),
    retried: !!remediationOf(attempt),
    pct: total > 0 ? Math.round((score / total) * 100) : null,
  };
}

// Задания варианта: номер → { taskId | key, topic, code, right, … }
function collectTasks(rows, mcTest) {
  const byVariant = new Map();
  for (const row of rows) {
    if (!byVariant.has(row.variant)) byVariant.set(row.variant, new Map());
    const tasks = byVariant.get(row.variant);
    const data = row.attempt.expand?.variant ? null : variantData(row.attempt, mcTest);
    if (data) {
      if (tasks.size) continue;
      (data.tasks || []).forEach((t, i) => {
        const option = (t.options || []).find((o) => o.is_correct);
        tasks.set(i + 1, {
          position: i + 1, taskId: t.task_id || (t.key ? null : t.id) || null, key: t.key || null,
          statement: t.statement || '', question: t.question || '', instruction: t.instruction || '',
          options: t.options || null,
          right: t.answer != null && t.answer !== '' ? shown(t.answer, true) : option ? shown(option.text, true) : null,
          rightLetter: option ? letterOf(t.options.indexOf(option)) : '',
        });
      });
    } else {
      for (const [taskId, position] of Object.entries(taskPositions(row.attempt, mcTest))) {
        if (!tasks.has(position)) tasks.set(position, { position, taskId });
      }
    }
    for (const item of Object.values(row.cells || {})) {
      const task = item.answer?.expand?.task;
      if (!item.answer) continue;
      const known = tasks.get(item.position) || { position: item.position, taskId: item.answer.task };
      if (!task || known.code != null) { tasks.set(item.position, known); continue; }
      tasks.set(item.position, {
        ...known, code: task.code || '',
        topic: task.expand?.topic?.title || known.topic || '',
        right: known.right || rightAnswer(task.answer),
      });
    }
  }
  return byVariant;
}

export const sortRows = (rows, by = 'name') => [...rows].sort((a, b) => (
  (by === 'score' ? (b.pct ?? -1) - (a.pct ?? -1) : 0) || a.name.localeCompare(b.name, 'ru')
));

/**
 * Всё для экрана. answers — Map «попытка → строки ответов».
 * → { rows, taskCount, variants, tasks, repeats, summary }
 */
export function buildResults({ attempts = [], answers = new Map(), mcTest = null } = {}) {
  const finished = attempts.filter(isFinishedAttempt);
  const rows = sortRows(pickBestAttempts(finished).map((a) => attemptRow(a, answers.get(a.id), mcTest)));
  const taskCount = rows.reduce((max, r) => Math.max(max, r.total, ...Object.keys(r.cells || {}).map(Number)), 0);
  const variants = [...new Set(rows.map((r) => r.variant))].sort((a, b) => (a ?? 0) - (b ?? 0));

  // Сколько человек одного варианта записали одну и ту же ошибку.
  const repeats = new Map();
  for (const row of rows) for (const item of Object.values(row.cells || {})) {
    if (item.correct || item.blank) continue;
    const key = `${row.variant}|${item.position}|${item.same}`;
    repeats.set(key, (repeats.get(key) || 0) + 1);
  }

  const shares = rows.filter((r) => r.pct != null);
  return {
    rows, taskCount, variants, repeats, tasks: collectTasks(rows, mcTest),
    summary: {
      count: rows.length,
      avg: shares.length ? Math.round(shares.reduce((sum, r) => sum + r.score / r.total, 0) / shares.length * 100) : null,
      min: shares.length ? Math.min(...shares.map((r) => r.pct)) : null,
      max: shares.length ? Math.max(...shares.map((r) => r.pct)) : null,
    },
  };
}

/** Вид клетки: ok | none (нет ответа) | twin (так же ошибся ещё кто-то) | bad | '' (задания нет). */
export function cellKind(results, row, position) {
  const item = row.cells?.[position];
  if (!item) return '';
  if (item.correct) return 'ok';
  if (item.blank) return 'none';
  return results.repeats.get(`${row.variant}|${position}|${item.same}`) > 1 ? 'twin' : 'bad';
}

/** Клетка словами — для чтения с экрана. */
export function cellLabel(row, position) {
  const item = row.cells[position];
  return `${row.name}, задание ${position}: ${item.correct ? 'верно' : item.blank ? 'нет ответа' : `ответ ${item.text}`}`;
}

/** Сколько решили задание: { solved, of }; variant не задан — по всем вариантам. */
export function solvedOf(results, position, variant) {
  const list = results.rows.filter((r) => (variant === undefined || r.variant === variant) && r.cells?.[position]);
  return { solved: list.filter((r) => r.cells[position].correct).length, of: list.length };
}

/** Ответы на задание по значению: ошибки (частые первыми), «нет ответа», верные. */
export function answerGroups(results, position, variant) {
  const groups = new Map();
  for (const row of results.rows) {
    const item = row.cells?.[position];
    if (!item || (variant !== undefined && row.variant !== variant)) continue;
    const key = `${row.variant}|${item.blank ? '' : item.same}|${item.correct}`;
    if (!groups.has(key)) groups.set(key, { key, variant: row.variant, correct: item.correct, blank: item.blank, item, rows: [] });
    groups.get(key).rows.push(row);
  }
  const rank = (g) => (g.correct ? 2 : g.blank ? 1 : 0);
  return [...groups.values()].sort((a, b) => rank(a) - rank(b) || b.rows.length - a.rows.length);
}

/** Вариант, с которого открыть задание: где больше всего одинаковых ошибок. */
export function worstVariant(results, position) {
  const groups = answerGroups(results, position);
  return (groups.find((g) => !g.correct && !g.blank) || groups[0])?.variant ?? results.variants[0];
}

export const taskOf = (results, position, variant) => results.tasks.get(variant)?.get(position) || null;

/** Любое описание задания с этим номером (для строки, где вариант не важен). */
export function anyTaskOf(results, position) {
  for (const tasks of results.tasks.values()) if (tasks.has(position)) return tasks.get(position);
  return null;
}

/** Тема задания. Одна на всю работу — не различает задания, тогда ''. */
export function topicOf(results, position) {
  const topics = new Set();
  for (const tasks of results.tasks.values()) for (const task of tasks.values()) topics.add(task.topic || '');
  return topics.size > 1 ? anyTaskOf(results, position)?.topic || '' : '';
}

const MIN_CLASS = 3;

/**
 * «Что разобрать с классом»: задание решили меньше половины или трое и больше
 * ошиблись одинаково. Самые трудные первыми, не больше пяти.
 */
export function toDiscuss(results, limit = 5) {
  if (results.rows.length < MIN_CLASS) return [];
  const list = [];
  for (let position = 1; position <= results.taskCount; position += 1) {
    const { solved, of } = solvedOf(results, position);
    if (!of) continue;
    const groups = answerGroups(results, position);
    const top = groups.find((g) => !g.correct && !g.blank);
    const same = top?.rows.length || 0;
    if (solved / of >= 0.5 && same < 3) continue;
    const blank = groups.filter((g) => g.blank).reduce((n, g) => n + g.rows.length, 0);
    list.push({
      position, solved, of, same, blank,
      common: same > 1 ? { item: top.item, count: same, right: taskOf(results, position, top.variant)?.right || null } : null,
    });
  }
  return list.sort((a, b) => a.solved / a.of - b.solved / b.of || b.same - a.same || a.position - b.position).slice(0, limit);
}

const materialsOf = (lesson) => {
  const list = lesson?.materials;
  if (Array.isArray(list)) return list;
  try { return JSON.parse(list) || []; } catch { return []; }
};

/**
 * Уроки, где эту работу решали (онлайн или на бумаге), а не разбирали: показ
 * условий ничего не говорит о том, кто должен был сдать.
 */
export function lessonsGiven(lessons, { sourceId, sessionIds }, now = Date.now()) {
  const ids = new Set(sessionIds);
  return (lessons || []).flatMap((lesson) => {
    if (lesson.status === 'cancelled' || !(timeOf(lesson.date_plan) <= now)) return [];
    const items = materialsOf(lesson).filter((m) => (m?.type === 'session' ? ids.has(m.id)
      : (m?.type === 'work' || m?.type === 'mc_test') && m.id === sourceId
        && (m.deliver === 'online' || m.deliver === 'paper') && (!m.session || ids.has(m.session))));
    return items.length ? [{ lesson, homework: items.every((m) => m.role === 'homework') }] : [];
  });
}

/**
 * Кто из учеников этих уроков не сдал. Класс берём, только если из него уже
 * кто-то писал: бланки другого класса могли ещё не внести.
 * → { total, started, retaking, present, absent, unknown }; total === null —
 *   сколько человек должно было сдать, неизвестно.
 */
export function whoIsMissing({ given = [], rosters = new Map(), attendance = [], attempts = [] }) {
  const mine = new Map();
  for (const a of attempts) {
    const key = studentKey(a);
    if (!mine.has(key)) mine.set(key, []);
    mine.get(key).push(a);
  }
  const out = { total: null, started: [], retaking: [], present: [], absent: [], unknown: [] };
  for (const list of mine.values()) {
    const done = list.filter(isFinishedAttempt);
    const last = Math.max(0, ...done.map((a) => timeOf(a.created)));
    const open = list.filter((a) => a.status === 'started' && timeOf(a.created) >= last).at(-1);
    if (open) out[done.length ? 'retaking' : 'started'].push({ name: open.student_name || 'Без имени', attempt: open });
  }

  const wrote = (student, names) => mine.has(`s:${student.id}`)
    || (names.get(lower(student.name)) === 1 && mine.has(`n:${lower(student.name)}`));
  const students = new Map();
  for (const { lesson, homework } of given) {
    const roster = rosters.get(lesson.group) || [];
    const names = new Map();
    for (const s of roster) names.set(lower(s.name), (names.get(lower(s.name)) || 0) + 1);
    if (!roster.some((s) => wrote(s, names))) continue;
    for (const s of roster) {
      const known = students.get(s.id) || { student: s, wrote: wrote(s, names), marks: [] };
      if (!homework) known.marks.push(attendance.find((m) => m.lesson === lesson.id && m.student === s.id)?.status);
      students.set(s.id, known);
    }
  }
  if (students.size) {
    const inRoster = new Set([...students.values()].flatMap(({ student }) => [`s:${student.id}`, `n:${lower(student.name)}`]));
    const guests = [...mine].filter(([key, list]) => !inRoster.has(key) && list.some(isFinishedAttempt)).length;
    out.total = students.size + guests;
  }
  for (const { student, wrote: done, marks } of students.values()) {
    if (done) continue;
    const was = marks.some((m) => m === 'present' || m === 'late');
    const missed = marks.some((m) => m === 'absent' || m === 'excused');
    out[was ? 'present' : missed ? 'absent' : 'unknown'].push({ name: String(student.name || '').trim() });
  }
  for (const list of Object.values(out)) if (Array.isArray(list)) list.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  return out;
}

/** «Соколова Анна» → «Соколова А.» — для узкого экрана. */
export function shortName(name) {
  const [last, first] = String(name || '').trim().split(/\s+/);
  return first ? `${last} ${first[0]}.` : last || '';
}

/** Как писали: 'scan' — всё с бланков, 'online' — всё онлайн, 'both' — вперемешку. */
export function sourceOf(attempts) {
  const kinds = new Set((attempts || []).filter(isFinishedAttempt).map((a) => (a.source === 'scan' ? 'scan' : 'online')));
  return kinds.size > 1 ? 'both' : [...kinds][0] || '';
}
