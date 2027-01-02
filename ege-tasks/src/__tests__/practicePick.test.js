/** Подбор задач на отработку (3.9.660): что взять первым и чего не давать. */
import { describe, expect, it } from 'vitest';
import { answerHistory, canPractice, pickForTopic, practiceTopics, reasonText } from '../components/workspace/summer/practicePick';
import { personalWorkTitle, usualFolder } from '../components/workspace/summer/personalWork';
import { titleForStudent, withoutOwnName } from '../shared/utils/personalTitle';

const task = (id, over = {}) => ({ id, answer: id, statement_md: `Условие ${id}`, ...over });
const ids = (picks) => picks.map((p) => p.task.id);

describe('answerHistory', () => {
  const answer = (taskId, attempt, ok) => ({ task: taskId, attempt, is_correct: ok, expand: { task: { topic: 'T', code: taskId, subtopic: 's1' } } });
  const dates = new Map([['a1', '2026-12-01 10:00:00Z'], ['a2', '2026-12-10 10:00:00Z']]);

  it('решает последний ответ: исправленное — не ошибка', () => {
    const { seen, mistakes } = answerHistory([answer('x', 'a2', true), answer('x', 'a1', false), answer('y', 'a1', false)], dates);
    expect([...seen].sort()).toEqual(['x', 'y']);
    expect(mistakes.get('T').map((m) => m.id)).toEqual(['y']);
  });
});

describe('practiceTopics', () => {
  it('слабые с данными → слабые по паре ответов → с ошибками → остальные', () => {
    const history = { seen: new Set(), mistakes: new Map([['ok', [{ id: 'm', subtopics: [] }]]]) };
    const rows = practiceTopics({ history, profile: [
      { topicId: 'fine', status: 'green' }, { topicId: 'ok', status: 'green' },
      { topicId: 'few', status: 'red', lowConfidence: true }, { topicId: 'bad', status: 'amber' },
    ] });
    expect(rows.map((r) => r.topicId)).toEqual(['bad', 'few', 'ok', 'fine']);
  });
});

describe('pickForTopic', () => {
  it('сначала похожие на каждую ошибку, потом подтема ошибки, потом тема', () => {
    const pool = [task('sim1'), task('sim2'), task('sub', { subtopic: ['s1'] }), task('rest')];
    const picks = pickForTopic({
      count: 4, pool, mistakes: [{ id: 'e1', subtopics: ['s1'] }, { id: 'e2', subtopics: [] }],
      similar: [{ code: 'Б1', ids: ['sim1'] }, { code: 'Б2', ids: ['sim2'] }], random: () => 0,
    });
    expect(ids(picks)).toEqual(['sim1', 'sim2', 'sub', 'rest']);
    expect(picks.map((p) => p.reason.kind)).toEqual(['similar', 'similar', 'subtopic', 'topic']);
    expect(reasonText(picks[0].reason)).toMatch(/Б1/);
  });

  it('не даёт решённое, занятое, без ответа и второй части', () => {
    const pool = [task('seen'), task('busy'), task('blank', { answer: '' }), task('part2', { exam_part: 2 }), task('good')];
    expect(ids(pickForTopic({ count: 5, pool, seen: new Set(['seen']), exclude: new Set(['busy']) }))).toEqual(['good']);
    expect(canPractice(task('q', { latex_needs_review: true }))).toBe(false);
  });

  it('новых не хватило — возвращает задачу, где была ошибка, но не верно решённую', () => {
    const picks = pickForTopic({ count: 3, pool: [task('wrong'), task('right')], seen: new Set(['wrong', 'right']), mistakes: [{ id: 'wrong', subtopics: [] }] });
    expect(ids(picks)).toEqual(['wrong']);
  });
});

describe('личная работа в «Моих работах»', () => {
  it('в названии пометка и имя, ученику — без имени', () => {
    const title = personalWorkTitle({ name: 'Иванов Иван ' }, 'Работа над ошибками');
    expect(title).toBe('Личная работа · Иванов Иван · Работа над ошибками');
    expect(titleForStudent(title)).toBe('Работа над ошибками');
    expect(titleForStudent('Личная работа · Иванов Иван')).toBe('Личная работа');
    expect(titleForStudent('Контрольная · вариант')).toBe('Контрольная · вариант');
  });

  it('своё имя из названия убирается, остальное цело', () => {
    expect(withoutOwnName('Индивидуальная часть · 8–12 января · Озеркина', 'Озёркина Анна')).toBe('Индивидуальная часть · 8–12 января');
    expect(withoutOwnName('Индивидуальная часть — Полевая (54)', 'Полевая Ира')).toBe('Индивидуальная часть');
    expect(withoutOwnName('11 БАЗА. Каникулярное ДЗ — Лугова Мария', 'Лугова Мария Олеговна')).toBe('11 БАЗА. Каникулярное ДЗ');
    expect(withoutOwnName('Алгебра — Крылов', 'Иванов Иван')).toBe('Алгебра — Крылов');
    expect(withoutOwnName('Иванов', 'Иванов Иван')).toBe('Иванов');
  });

  it('папка — где лежит большинство личных; общая для нескольких не в счёт', () => {
    const items = [['a', 'w1'], ['b', 'w2'], ['c', 'test'], ['d', 'test']].map(([id, workId]) => ({ id, params: { workId } }));
    const works = [
      { id: 'w1', folder: 'Зима', folder_path: ['Зима', 'Север'] }, { id: 'w2', folder: 'Зима', folder_path: ['Зима', 'Север'] },
      { id: 'test', folder: 'Тесты' },
    ];
    expect(usualFolder(items, works)).toEqual(['Зима', 'Север']);
    expect(usualFolder(items, [{ id: 'test', folder: 'Тесты' }])).toBeNull();
  });
});
