// Ученик в журнале класса: отметки, долги и комментарии одной карточкой
// (v3.9.647). Одни и те же правила у панели в журнале и у вкладки «Журнал» на
// странице ученика: числа обязаны совпадать со строкой журнала, поэтому всё
// считает та же `buildGrid`.

import {
  blockKindLabel, buildGrid, collectOnline, columnScale, columnView, formatNumber, indexAttendance, indexMarks,
  isPartsBlock, mergeColumns, sortJournalColumns,
} from './classJournal';
import { collectDailyJournal } from './dailyTestJournal';
import { collectVacationJournal, vacationBlocks, vacationSessions } from './vacationJournal';

/** Блоки журнала: записи из базы и каникулярные задания класса (v3.9.663). */
export function journalBlocks({ blocks = [], vacation, attempts = [] }) {
  return vacationBlocks(blocks, { vacation, attempts });
}

/**
 * Онлайн-колонки и клетки журнала: попытки, домашние тесты, каникулы.
 * blocks — от `journalBlocks`, columns — записи колонок класса.
 */
export function journalOnline({ attempts = [], daily, vacation, students = [], blocks = [], columns = [], now }) {
  // Работы задания идут в его блок — иначе они считались бы дважды. Работу,
  // которую учитель сам завёл колонкой, не трогаем: в ней могут быть отметки.
  const inVacation = vacationSessions(blocks, vacation);
  const pinned = new Set(columns.flatMap((c) => [c.work, c.session]).filter(Boolean));
  const apart = (a) => !inVacation.has(a.session) || pinned.has(a.session) || pinned.has(a.expand?.session?.work);
  return collectVacationJournal(
    collectDailyJournal(collectOnline(inVacation.size ? attempts.filter(apart) : attempts), daily),
    { blocks, vacation, attempts, students, now },
  );
}

/** Все колонки журнала: из базы и найденные по попыткам. */
export function journalColumns({ columns = [], deadlines, blocks = [], lessons = [], groupId, sessions }, online) {
  return mergeColumns(columns, online.columns, {
    sessionDeadlines: deadlines || new Map(), blocks, lessons, groupId, sessions,
  });
}

function debtReason({ kind, cell }) {
  if (kind === 'waits') return 'вейтинг, ждём пересдачи';
  if (kind === 'retakes') return `дозачёт, стоит ${cell.text}`;
  if (kind === 'overdue') return cell.status?.debt || cell.status?.tip || 'Не сдал в срок';
  if (!cell.fromAttendance) return 'не писал';
  return cell.excused ? 'не был на уроке, уважительная причина' : 'не был на уроке';
}

// Пояснение к отметке: «18» — из 20, оценка 5. Вид «Оценка» его не требует.
function scaleNote(col, cell, mode) {
  const view = columnView(col, mode);
  if (cell.grade == null || view === 'grade' || columnScale(col) === 'grade') return '';
  const outOf = columnScale(col) === 'points' && view !== 'percent' && col.max_score
    ? `из ${formatNumber(col.max_score)}, ` : '';
  return `${outOf}оценка ${cell.grade}`;
}

const newestFirst = (a, b) => String(b.day || '').localeCompare(String(a.day || ''));

/**
 * Карточка ученика по журналу → { avg, count, debts, entries, comments }.
 * columns — те же колонки, по которым журнал считает строку; options — то, что
 * получает `buildGrid`. Подсказки («≈4,3») — не отметки, их в карточке нет.
 *   debts: [{ key, col, title, day, reason }], entries: [{ key, col, title,
 *   place, day, text, tone, textTone, note, tip, comment }] — новые сверху.
 */
export function studentReport(student, columns, { marksIndex, onlineCells, ...options }) {
  const { cells, summary } = buildGrid([student], columns, marksIndex, onlineCells, options).rows[0];
  const blocksById = new Map((options.blocks || []).map((b) => [b.id, b]));
  const nameOf = (block) => `${blockKindLabel(block)} «${block.title}»`;

  const debts = summary.debtList.map((debt) => {
    const { col } = debt;
    const block = blocksById.get(col.blockId);
    return {
      key: col.key,
      col,
      // Зачёт — один долг целиком, а не та его часть, по которой он найден.
      title: isPartsBlock(block) ? nameOf(block) : col.title,
      day: col.day,
      reason: debtReason(debt),
    };
  }).sort(newestFirst);

  const entries = [];
  // Колонки идут по возрастанию даты: с конца — новые сверху и внутри дня.
  for (let i = columns.length - 1; i >= 0; i -= 1) {
    const col = columns[i];
    const cell = cells[i];
    const marked = cell.text && cell.kind !== 'hint';
    if (!marked && !cell.comment) continue;
    const block = blocksById.get(col.blockId || col.topicId);
    entries.push({
      key: col.key,
      col,
      title: col.title,
      place: block ? nameOf(block) : '',
      day: col.day,
      text: marked ? cell.text : '—',
      tone: marked ? cell.tone : null,
      textTone: marked ? cell.textTone : 'muted',
      note: marked ? scaleNote(col, cell, options.mode) : '',
      tip: marked ? cell.tip : '',
      comment: cell.comment || '',
    });
  }
  entries.sort(newestFirst);

  return {
    avg: summary.avg, count: summary.count, debts, entries,
    comments: entries.filter((e) => e.comment).length,
  };
}

/**
 * Карточка по загруженному журналу целиком (`loadJournal`) — за весь год, без
 * скрытых колонок: так же, как журнал считает строку, пока ничего не отобрано.
 */
export function journalStudentReport(data, student) {
  const blocks = journalBlocks(data);
  const online = journalOnline({ ...data, blocks });
  const allColumns = journalColumns({ ...data, blocks }, online);
  const columns = sortJournalColumns(allColumns.filter((c) => !c.hidden), new Map(blocks.map((b) => [b.id, b])));
  // Ученика нет в журнале — в этом классе он уже не учится: долгов класса за ним нет.
  const own = data.students.find((s) => s.id === student.id) || { ...student, former: true };
  return studentReport(own, columns, {
    marksIndex: indexMarks(data.marks),
    onlineCells: online.cells,
    attendance: indexAttendance(data.attendance),
    blocks,
    blockColumns: allColumns.filter((c) => c.blockId),
    allColumns,
  });
}

/**
 * Классы ученика, чьи журналы открыты этому учителю, новые годы сверху.
 * groups — классы учителя, ids — все классы, где ученик числился,
 * yearOf — учебный год класса.
 */
export function studentJournalGroups(groups = [], ids = [], yearOf = (g) => g.year || '') {
  const wanted = new Set(ids);
  return groups
    .filter((g) => wanted.has(g.id))
    .map((group) => ({ group, year: yearOf(group) }))
    .sort((a, b) => b.year.localeCompare(a.year)
      || Number(!!a.group.archived) - Number(!!b.group.archived)
      || String(a.group.name).localeCompare(String(b.group.name), 'ru'));
}
