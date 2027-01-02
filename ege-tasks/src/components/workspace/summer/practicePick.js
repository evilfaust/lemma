// Подбор задач на отработку (v3.9.660) — чистые правила, без сети.
//
// Раньше программа брала случайные задачи слабой темы: ученик мог снова
// получить решённое, задачу из общей работы класса или задачу без ответа, а
// то, на чём он ошибся, на подбор не влияло. Теперь сначала идут похожие на
// задачи с ошибкой, затем подтемы ошибок, затем остальная тема.

import { WEAK_STATUS } from '../../../shared/utils/weaknessProfile';
import { isCopy } from '../../../utils/workEditor';

const WEAK = new Set([WEAK_STATUS.RED, WEAK_STATUS.AMBER]);
/** Больше двух похожих на одну ошибку подряд не ставим: пусть хватит и другим. */
export const PER_MISTAKE = 2;

export const isWeak = (row) => WEAK.has(row?.status);

/** Темы без раздела считаем алгеброй: раньше они молча выпадали из сборки. */
export const blockOf = (section) => (section === 'Геометрия' ? 'geometry' : 'algebra');

export function topicLabel(topic) {
  if (!topic) return 'тема';
  return topic.ege_number ? `№${topic.ege_number} — ${topic.title || ''}`.trim() : (topic.title || 'тема');
}

const subtopicsOf = (task) => [task?.subtopic || []].flat().filter(Boolean);

/**
 * Что ученик уже решал.
 * answers — с expand.task; dateByAttempt — Map(id попытки → дата).
 * → { seen: Set(id задач), mistakes: Map(id темы → [{ id, code, subtopics }]) }
 *   Ошибка — если неверен ПОСЛЕДНИЙ ответ на задачу; свежие — первыми.
 */
export function answerHistory(answers = [], dateByAttempt = new Map()) {
  const last = new Map();
  for (const answer of answers) {
    if (!answer?.task) continue;
    const at = Date.parse(dateByAttempt.get(answer.attempt) || '') || 0;
    const prev = last.get(answer.task);
    if (!prev || at >= prev.at) last.set(answer.task, { answer, at });
  }
  const mistakes = new Map();
  for (const [id, { answer }] of [...last].sort((a, b) => b[1].at - a[1].at)) {
    const task = answer.expand?.task;
    const topic = task?.expand?.topic?.id || task?.topic;
    if (answer.is_correct || !topic) continue;
    if (!mistakes.has(topic)) mistakes.set(topic, []);
    mistakes.get(topic).push({ id, code: task.code || '', subtopics: subtopicsOf(task) });
  }
  return { seen: new Set(last.keys()), mistakes };
}

/**
 * Темы профиля в порядке «что отрабатывать раньше»: слабые, где ответов
 * достаточно → слабые по одному-двум ответам → остальные с ошибками → прочие.
 */
export function practiceTopics({ profile = [], history, topicsById = new Map() }) {
  const rank = (row) => {
    if (isWeak(row)) return row.lowConfidence ? 1 : 0;
    return row.mistakes.length ? 2 : 3;
  };
  return profile
    .filter((p) => p.topicId)
    .map((p, index) => ({
      ...p,
      index,
      label: topicLabel(topicsById.get(p.topicId)),
      block: blockOf(p.section),
      mistakes: history?.mistakes.get(p.topicId) || [],
    }))
    .sort((a, b) => rank(a) - rank(b) || a.index - b.index);
}

/** Годится ли задача для самостоятельной работы с проверкой по ответу. */
export function canPractice(task) {
  return !!String(task?.answer ?? '').trim() && !task.latex_needs_review && Number(task.exam_part) !== 2;
}

const shuffle = (list, random) => {
  const next = [...list];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
};

/** От простых к трудным; внутри одной сложности порядок прежний. */
export const byDifficulty = (picks) => [...picks]
  .sort((a, b) => (Number(a.task.difficulty) || 1) - (Number(b.task.difficulty) || 1));

/**
 * Задачи одной темы.
 * pool — все задачи темы; similar — [{ code, ids }] похожие на каждую ошибку;
 * exclude — Set id из других работ программы; taken — уже взятые задачи.
 * → [{ task, reason: { kind: 'similar' | 'subtopic' | 'topic' | 'again', code? } }]
 */
export function pickForTopic({
  count, pool = [], similar = [], mistakes = [], seen = new Set(), exclude = new Set(), taken = [], random = Math.random,
}) {
  const suitable = pool.filter((t) => canPractice(t) && !exclude.has(t.id));
  const fresh = suitable.filter((t) => !seen.has(t.id));
  const byId = new Map(fresh.map((t) => [t.id, t]));
  const picks = [];
  const free = (task) => task && !taken.some((t) => isCopy(t, task)) && !picks.some((p) => isCopy(p.task, task));
  const add = (task, reason) => {
    if (picks.length < count && free(task)) picks.push({ task, reason });
  };
  // По кругу: сначала по одной похожей на каждую ошибку, потом по второй.
  for (let i = 0; i < PER_MISTAKE; i += 1) {
    for (const group of similar) add(group.ids.map((id) => byId.get(id)).find(free), { kind: 'similar', code: group.code });
  }
  const weakSubtopics = new Set(mistakes.flatMap((m) => m.subtopics));
  const mixed = shuffle(fresh, random);
  for (const task of mixed) if (subtopicsOf(task).some((s) => weakSubtopics.has(s))) add(task, { kind: 'subtopic' });
  for (const task of mixed) add(task, { kind: 'topic' });
  // Новых задач темы не хватило — те, где была ошибка.
  const wrong = new Set(mistakes.map((m) => m.id));
  for (const task of suitable) if (wrong.has(task.id)) add(task, { kind: 'again' });
  return byDifficulty(picks);
}

export function reasonText(reason) {
  if (reason?.kind === 'similar') return `Похожа на ${reason.code || 'задачу'} — там ошибка`;
  if (reason?.kind === 'subtopic') return 'Подтема, где была ошибка';
  if (reason?.kind === 'again') return 'Решал с ошибкой — ещё раз';
  return 'Из той же темы';
}
