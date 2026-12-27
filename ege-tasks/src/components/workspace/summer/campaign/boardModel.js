// Таблица кампании «ученик × этап» (v3.9.632) — чистый расчёт, без сети и React.
//
// Клетка собирает всё, что ученик делает в этом этапе: общие работы класса и его
// личные. Факт — из попыток: у личной выдачи все попытки его, у общей — только
// с attempt.student (как в сводке и у самого ученика).

import { programPeriods } from '../../../../shared/utils/vacationProgram';
import { campaignStages, periodNumber, periodPhase, splitByPeriods } from '../../../../shared/utils/vacationStages';
import { sessionFacts } from '../campaignProgress';

/** Колонка работ без этапа: «на всё время» и те, чей этап убрали. */
export const ANY = 'any';

/**
 * Состояние работы:
 *   done — сдана · progress — начата · late — не сдана, этап кончился ·
 *   open — не начата, этап идёт · soon — этап впереди · none — без выдачи
 *   (файл, ссылка: факта не оставляет).
 */
function workState(session, fact, phase) {
  if (!session) return 'none';
  if (fact?.done) return 'done';
  if (phase === 'after') return 'late';
  if (fact) return 'progress';
  return phase === 'before' ? 'soon' : 'open';
}

/**
 * Колонки. Этапы показываем все; недели — только занятые (летом их девять, и
 * пустые съели бы экран), а если не занята ни одна — все.
 * → [{ key, week, name, label, phase, stage }]
 */
export function boardColumns({ campaign, items = [], blocks = [], now = new Date() }) {
  const staged = campaignStages(campaign).length > 0;
  const periods = programPeriods(null, campaign);
  const numbers = [...items.map((it) => periodNumber(it.params?.week)), ...blocks.filter((b) => b.session_id).map((b) => periodNumber(b.week))];
  const used = new Set(numbers.filter(Boolean));
  const column = (p) => ({
    key: String(p.week), week: p.week, name: p.name, label: p.label, phase: periodPhase(p, now), stage: p.stage,
  });
  let columns;
  if (staged || !used.size) columns = periods.map(column);
  else {
    // Программы бывают длиннее каникул кампании — их недели показываем без дат.
    columns = [...used].sort((a, b) => a - b).map((week) => {
      const p = periods.find((x) => x.week === week);
      return p ? column(p) : { key: String(week), week, name: `Неделя ${week}`, label: '', phase: null, stage: false };
    });
  }
  const known = new Set(columns.map((c) => c.week));
  if (numbers.some((n) => n == null || !known.has(n))) {
    columns = [{ key: ANY, week: null, name: 'На всё время', label: '', phase: null, stage: false }, ...columns];
  }
  return columns;
}

/**
 * → { columns, rows: [{ student, program, cells: { [key]: { works, done, total } } }] }
 *   works: [{ key, title, shared, state, fact, session, item, block }]
 *   У колонки ещё done/total — сколько учеников сдали в ней всё и у скольких есть что сдавать.
 */
export function buildBoard({
  students = [], programs = {}, items = [], attempts = [], blocks = [], campaign = null, now = new Date(),
}) {
  const columns = boardColumns({ campaign, items, blocks, now });
  const known = columns.filter((c) => c.week != null);
  const facts = sessionFacts(attempts);
  const itemsByProgram = new Map();
  for (const it of items) {
    if (!itemsByProgram.has(it.program)) itemsByProgram.set(it.program, []);
    itemsByProgram.get(it.program).push(it);
  }
  const shared = splitByPeriods(blocks, known, (b) => b.week);

  const rows = students.map((student) => {
    const program = programs[student.id] || null;
    // Недели у программы свои, у этапов — общие.
    const periods = programPeriods(program, campaign);
    const phaseOf = (week) => {
      const p = periods.find((x) => x.week === week);
      return p ? periodPhase(p, now) : 'now';
    };
    const own = splitByPeriods(program ? itemsByProgram.get(program.id) || [] : [], known);
    const ownFacts = sessionFacts(attempts.filter((a) => a.student === student.id));
    const cells = {};
    for (const c of columns) {
      const phase = c.week == null ? 'now' : phaseOf(c.week);
      const cellBlocks = c.week == null ? [...shared.rest, ...shared.lost] : shared.byWeek.get(c.week) || [];
      const cellItems = c.week == null ? [...own.rest, ...own.lost] : own.byWeek.get(c.week) || [];
      const works = [
        ...cellBlocks.filter((b) => b.session_id).map((b) => {
          const fact = ownFacts.get(b.session_id) || null;
          return {
            key: `b:${b.id}`, title: b.title || b.work_title || 'Общая работа', shared: true,
            session: b.session_id, fact, state: workState(b.session_id, fact, phase), block: b,
          };
        }),
        ...cellItems.map((it) => {
          const fact = it.session ? facts.get(it.session) || null : null;
          return {
            key: `i:${it.id}`, title: it.title || 'Работа', shared: false,
            session: it.session || null, fact, state: workState(it.session, fact, phase), item: it,
          };
        }),
      ];
      const counted = works.filter((w) => w.session);
      cells[c.key] = { works, total: counted.length, done: counted.filter((w) => w.state === 'done').length };
    }
    return { student, program, cells };
  });

  return {
    columns: columns.map((c) => {
      const withWork = rows.filter((r) => r.cells[c.key].total > 0);
      return { ...c, total: withWork.length, done: withWork.filter((r) => r.cells[c.key].done === r.cells[c.key].total).length };
    }),
    rows,
  };
}
