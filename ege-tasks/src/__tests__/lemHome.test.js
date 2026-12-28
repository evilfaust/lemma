import { describe, it, expect } from 'vitest';
import dayjs from 'dayjs';
import {
  homeLemState, dayPart, quoteTitle, cheerResult, vacationPose, openTasks, GREETINGS, inVacationRange, CHEER_POSES,
} from '../utils/lemHome';
import { LEM_POSES } from '../utils/lemMascot';

// Среда, 16 декабря 2026, 14:00 (местное время теста).
const NOW = dayjs('2026-12-16T14:00:00');
const at = (h, m = 0, d = 16) => NOW.date(d).hour(h).minute(m).second(0);
const lesson = (when, extra = {}) => ({ id: `l${when.valueOf()}`, date_plan: when.toISOString(), ...extra });
const todo = (title, due, extra = {}) => ({ key: title, title, due: due ? lesson(due) : null, done: false, ...extra });
const result = (pct, hoursAgo, extra = {}) => ({
  sessionId: 's1', title: 'Тригонометрия', score: pct / 10, total: 10, pct,
  date: NOW.subtract(hoursAgo, 'hour').toISOString(), ...extra,
});

describe('Лем на главной: позы и мелочи', () => {
  it('каждая поза из правил существует', () => {
    for (const pose of ['greeting', 'curiosity', 'idea', 'pi', 'reading', 'evening', 'night',
      'winter', 'discovery', 'hurry', 'success', 'perfect', 'question', 'tired', 'laughter', 'wink', 'eager', 'proud']) {
      expect(LEM_POSES[pose], pose).toBeTruthy();
    }
  });

  it('время суток', () => {
    expect(dayPart(at(7))).toBe('morning');
    expect(dayPart(at(12))).toBe('day');
    expect(dayPart(at(18))).toBe('evening');
    expect(dayPart(at(23))).toBe('night');
    expect(dayPart(at(4))).toBe('night');
    expect(GREETINGS.morning).toBe('Доброе утро');
  });

  it('название в кавычках, длинное — с многоточием', () => {
    expect(quoteTitle('Векторы')).toBe('«Векторы»');
    const long = quoteTitle('Очень длинное название самостоятельной работы по геометрии');
    expect(long.length).toBeLessThanOrEqual(40);
    expect(long.endsWith('…»')).toBe(true);
    expect(quoteTitle('')).toBe('');
  });

  it('зимние каникулы — winter, остальные — приветствие', () => {
    expect(vacationPose(NOW)).toBe('winter');
    expect(vacationPose(dayjs('2027-01-05'))).toBe('winter');
    expect(vacationPose(dayjs('2027-03-25'))).toBe('greeting');
  });

  it('каникулы по датам кампании, концы включительно', () => {
    const range = { startDate: '2026-12-29', endDate: '2027-01-11' };
    expect(inVacationRange(range, NOW)).toBe(false);
    expect(inVacationRange(range, dayjs('2026-12-29T08:00'))).toBe(true);
    expect(inVacationRange(range, dayjs('2027-01-11T22:00'))).toBe(true);
    expect(inVacationRange(range, dayjs('2027-01-12T08:00'))).toBe(false);
    expect(inVacationRange(null, NOW)).toBe(false);
  });

  it('сданное ДЗ и ДЗ «на прошедшем уроке» сроком не считаются', () => {
    const tasks = openTasks({
      todos: [todo('Сдано', at(16, 0, 17), { done: true }), todo('На уроке', at(9))],
      now: NOW,
    });
    expect(tasks).toHaveLength(1);
    expect(tasks[0].at).toBeNull();
  });
});

describe('Лем на главной: приоритеты', () => {
  it('по умолчанию — приветствие в шапке, поза устойчива в течение дня', () => {
    const a = homeLemState({ now: at(14), seed: 'st1' });
    const b = homeLemState({ now: at(15, 30), seed: 'st1' });
    expect(a.slot).toBe('head');
    expect(a.pose).toBe(b.pose);
    expect(homeLemState({ now: at(8), seed: 'st1' }).pose).toBe('greeting');
    expect(homeLemState({ now: at(20), seed: 'st1' }).pose).toBe('evening');
    expect(homeLemState({ now: at(23, 30), seed: 'st1' }).pose).toBe('night');
  });

  it('урок через 30 минут и меньше — Лем в карточке урока', () => {
    const s = homeLemState({ now: NOW, upcoming: lesson(at(14, 15)) });
    expect(s).toMatchObject({ slot: 'lesson', pose: 'discovery' });
    expect(homeLemState({ now: NOW, upcoming: lesson(at(15)) }).slot).toBe('head');
  });

  it('урок уже идёт — в карточку следующего Лем не уходит', () => {
    const s = homeLemState({ now: NOW, nowLesson: lesson(at(13, 30)), upcoming: lesson(at(14, 20)) });
    expect(s.slot).not.toBe('lesson');
  });

  it('срок меньше суток — спешка в «Сделать»', () => {
    const s = homeLemState({ now: NOW, todos: [todo('Квадратные уравнения', at(10, 0, 17)), todo('Векторы', at(10, 0, 18))] });
    expect(s).toMatchObject({ slot: 'todo', pose: 'hurry' });
    expect(s.text).toBe('«Квадратные уравнения» — к уроку завтра.');
  });

  it('просроченный тест учителя — спешка в «Тестах от учителя»', () => {
    const s = homeLemState({
      now: NOW,
      assigned: [{ id: 't', title: 'Степени', deadline: at(9).toISOString() }],
      hasTodoSection: false,
    });
    expect(s).toMatchObject({ slot: 'tests', pose: 'hurry', title: 'Срок уже прошёл' });
    expect(s.text).toContain('«Степени»');
  });

  it('тест учителя сегодня — «сегодня до …»', () => {
    const s = homeLemState({ now: NOW, assigned: [{ id: 't', title: 'Степени', deadline: at(20).toISOString() }] });
    expect(s.slot).toBe('tests');
    expect(s.text).toBe('«Степени» — сегодня до 20:00.');
  });

  it('свежий результат от 90 % — радость в шапке; 100 % — торжество', () => {
    const s = homeLemState({ now: NOW, results: [result(90, 3)] });
    expect(s).toMatchObject({ slot: 'head', cheerSession: 's1' });
    expect(CHEER_POSES).toContain(s.pose);
    // Поза радости устойчива для выдачи: перерисовка её не меняет.
    expect(homeLemState({ now: NOW, results: [result(95, 3)] }).pose).toBe(s.pose);
    expect(s.text).toBe('9/10 за «Тригонометрия» — отлично!');
    expect(homeLemState({ now: NOW, results: [result(100, 3)] }).pose).toBe('perfect');
  });

  it('не радуемся: старому, слабому, скрытому и уже показанному вчера', () => {
    expect(cheerResult([result(90, 60)], { now: NOW })).toBeNull();
    expect(cheerResult([result(80, 1)], { now: NOW })).toBeNull();
    expect(cheerResult([result(100, 1, { hidden: true, pct: null })], { now: NOW })).toBeNull();
    expect(cheerResult([result(95, 30)], { now: NOW, seen: { session: 's1', day: '2026-12-15' } })).toBeNull();
    // Показан сегодня — радость держится до конца дня.
    expect(cheerResult([result(95, 3)], { now: NOW, seen: { session: 's1', day: '2026-12-16' } })).not.toBeNull();
  });

  it('за слабый результат грустного Лема на главной нет', () => {
    const s = homeLemState({ now: NOW, seed: 'x', results: [result(20, 1)] });
    expect(['sad', 'displeased', 'encouragement']).not.toContain(s.pose);
    expect(s.slot).toBe('head');
  });

  it('каникулы — особая поза в шапке', () => {
    const s = homeLemState({ now: NOW, inVacation: true, vacation: { rows: [{ title: 'Неделя 1' }], done: 0 } });
    expect(s).toMatchObject({ slot: 'head', pose: 'winter' });
    expect(s.text).toContain('осталось 1');
  });

  it('несколько заданий без горящих сроков — «С чего начать?» с ближайшим', () => {
    const s = homeLemState({ now: NOW, todos: [todo('Векторы', at(10, 0, 21)), todo('Квадратные уравнения', at(10, 0, 18))] });
    expect(s).toMatchObject({ slot: 'todo', pose: 'question', title: 'С чего начать?' });
    expect(s.text).toContain('«Квадратные уравнения»');
  });

  it('одно задание — Лем остаётся в шапке', () => {
    expect(homeLemState({ now: NOW, seed: 's', todos: [todo('Векторы', at(10, 0, 21))] }).slot).toBe('head');
  });

  it('всё сдано — отдыхает (∞), но только если было что сдавать', () => {
    const s = homeLemState({ now: NOW, todos: [todo('Векторы', null, { done: true })] });
    expect(s).toMatchObject({ slot: 'todo', pose: 'tired', title: 'Всё сдано!' });
    expect(homeLemState({ now: NOW, seed: 's', todos: [] }).slot).toBe('head');
  });

  it('порядок: урок > спешка > радость > каникулы > вопрос > всё сдано', () => {
    const base = {
      now: NOW,
      todos: [todo('A', at(10, 0, 17)), todo('B', at(10, 0, 20))],
      results: [result(100, 1)],
      inVacation: true,
      upcoming: lesson(at(14, 10)),
    };
    expect(homeLemState(base).slot).toBe('lesson');
    expect(homeLemState({ ...base, upcoming: null }).pose).toBe('hurry');
    const calm = { ...base, upcoming: null, todos: [todo('A', at(10, 0, 19)), todo('B', at(10, 0, 20))] };
    expect(homeLemState(calm).pose).toBe('perfect');
    expect(homeLemState({ ...calm, results: [] }).pose).toBe('winter');
    expect(homeLemState({ ...calm, results: [], inVacation: false }).pose).toBe('question');
  });
});
