import { blockKindLabel, columnScale, columnView, dayOf, formatAvg, journalColumnGroup, shortDay, SCALE_LABELS } from './classJournal';
import { cutsText, placeText } from './examRating';
import { vacationSummary, vacationWorkState } from './vacationJournal';
import { columnLetter } from './xlsxWriter';

const cell = (v, s = 'cellCenter') => ({ v, s });

// Только обычные числа: «4+», «.4−», «w», «н», проценты и пересдачи
// остаются текстом. Подсказка пустого итога не является оценкой.
function valueOf(entry) {
  if (!entry || entry.kind === 'hint') return '';
  const text = String(entry.text || '');
  return /^\d+(?:[.,]\d+)?$/.test(text) ? Number(text.replace(',', '.')) : text;
}

const average = (value) => (value == null ? '' : Number(formatAvg(value).replace(',', '.')));

/** Вид журнала или отдельный блок → лист настоящей книги Excel. */
export function journalSheets(grid, columns, { groupName = '', block = null, blocks = [], mode = 'raw' } = {}) {
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const title = block ? `${blockKindLabel(block)} · ${block.title || ''}` : 'Журнал класса';
  const withAverage = !block;
  const width = columns.length + 2 + (withAverage ? 1 : 0);
  const last = columnLetter(width - 1);
  const rows = [
    [cell(title, 'title')],
    [cell([groupName, block && shortDay(String(block.date_from || '').slice(0, 10))].filter(Boolean).join(' · '), 'muted')],
    [],
    ['№', 'Ученик', ...columns.map((col) => {
      if (col.topicSummary) return `${col.title}\nСдано работ · средний результат`;
      if (col.computed) return col.title;
      const owner = byId.get(journalColumnGroup(col));
      const label = !block && owner ? `${blockKindLabel(owner)} · ${owner.title}\n` : '';
      const view = columnView(col, mode) || columnScale(col);
      const scale = view === 'points' ? `Баллы из ${col.max_score ?? col.max ?? ''}`
        : view === 'percent' ? 'Проценты' : SCALE_LABELS[view] || '';
      return `${label}${col.title}${col.day ? ` (${shortDay(col.day)})` : ''}\n${scale}`;
    }), ...(withAverage ? ['Средний'] : [])].map((v) => cell(v, 'header')),
  ];
  const headerRow = rows.length;
  grid.rows.forEach((row, index) => {
    rows.push([
      cell(index + 1),
      cell(`${row.student.name || ''}${row.student.former ? ' (выбыл)' : ''}`, 'cell'),
      ...row.cells.map((entry, i) => cell(valueOf(entry), columns[i].role === 'total' || columns[i].computed ? 'totalCenter' : 'cellCenter')),
      ...(withAverage ? [cell(average(row.summary.avg))] : []),
    ]);
  });
  const endRow = rows.length;
  rows.push([
    cell('', 'total'), cell('Средняя оценка', 'total'),
    // Средняя сумма — не оценка: в строке «Средняя оценка» её нет.
    ...grid.colStats.map((stat, i) => cell(columns[i].computed ? '' : average(stat.avg), 'totalCenter')),
    ...(withAverage ? [cell('', 'totalCenter')] : []),
  ]);
  return [{
    name: block ? blockKindLabel(block) : 'Журнал', rows,
    cols: [5, 34, ...columns.map(() => 24), ...(withAverage ? [12] : [])],
    freeze: { row: headerRow, col: 2 },
    merges: [`A1:${last}1`, `A2:${last}2`],
    autoFilter: `A${headerRow}:${last}${endRow}`,
  }];
}

/**
 * Каникулы (v3.9.663): лист «Каникулы» — части, свои колонки, сколько сдано и
 * верно от всех заданных задач, итог; лист «Работы» — каждая работа строкой.
 */
export function vacationSheets(grid, columns, options = {}) {
  const at = columns.findIndex((c) => c.role === 'total');
  const place = at < 0 ? columns.length : at;
  const extra = ['Сдано работ', 'Задано работ', 'Верно задач', 'Задано задач', 'Верно, %']
    .map((title, i) => ({ key: `vacation:${i}`, title, computed: 'vacation' }));
  const insert = (list, items) => [...list.slice(0, place), ...items, ...list.slice(place)];
  const worksOf = (row) => columns.flatMap((col, i) => (col.vacationId ? row.cells[i].status?.works || [] : []));
  const rows = grid.rows.map((row) => {
    const sum = vacationSummary(worksOf(row));
    const values = sum.works ? [sum.done, sum.works, sum.score, sum.total, sum.pct] : extra.map(() => null);
    return { ...row, cells: insert(row.cells, values.map((v) => ({ kind: 'computed', text: v == null ? '' : String(v) }))) };
  });
  const [main] = journalSheets(
    { rows, colStats: insert(grid.colStats, extra.map(() => ({ avg: null }))) }, insert(columns, extra), options,
  );

  const list = grid.rows.flatMap((row) => columns.flatMap((col, i) => (col.vacationId ? row.cells[i].status?.works || [] : [])
    .map((w) => [
      cell(`${row.student.name || ''}${row.student.former ? ' (выбыл)' : ''}`, 'cell'),
      cell(`${col.title}${col.day ? ` (с ${shortDay(col.day)})` : ''}`, 'cell'), cell(w.title, 'cell'), cell(vacationWorkState(w)),
      cell(w.done ? w.score : ''), cell(w.size || ''),
      cell(w.done && w.size ? Math.round((w.score * 100) / w.size) : ''), cell(w.at ? w.at.toLocaleDateString('ru-RU') : ''),
    ])));
  if (!list.length) return [main];
  return [main, {
    name: 'Работы',
    rows: [
      [cell(`Работы · ${options.block?.title || ''}`, 'title')], [],
      ['Ученик', 'Часть', 'Работа', 'Состояние', 'Верно', 'Задач', '%', 'Сдана'].map((v) => cell(v, 'header')),
      ...list,
    ],
    cols: [34, 30, 46, 22, 9, 9, 9, 13],
    freeze: { row: 3, col: 1 },
    merges: ['A1:H1'],
    autoFilter: `A3:H${3 + list.length}`,
  }];
}

/** Рейтинг экзамена (v3.9.618) — лист «как в ведомости»: места, части, сумма, итог. */
export function ratingSheets({ block, merged, rows, cuts = null, names = '', note = '' }) {
  const common = merged.classes.length > 1;
  const head = [
    'Место', ...(common ? ['Место в классе'] : []), 'Ученик', ...(common ? ['Класс'] : []),
    ...merged.parts.map((p) => p.title), 'Сумма', 'Итог', 'По сумме',
  ];
  const last = columnLetter(head.length - 1);
  const place = (p) => { const t = placeText(p); return /^\d+$/.test(t) ? Number(t) : t; };
  const info = [names, dayOf(block.date_from)?.split('-').reverse().join('.'), cutsText(cuts), note];
  const body = rows.map((r) => [
    cell(place(r.place), 'totalCenter'), ...(common ? [cell(place(r.classPlace))] : []),
    cell(r.student.name || '', 'cell'), ...(common ? [cell(r.group?.name || '')] : []),
    ...merged.parts.map((_, i) => cell(valueOf(r.cells[i]))),
    cell(r.sum ?? '', 'totalCenter'), cell(r.total?.stored ? valueOf(r.total) : '', 'totalCenter'), cell(r.grade ?? ''),
  ]);
  return [{
    name: 'Рейтинг',
    rows: [
      [cell(`${blockKindLabel(block)} · ${block.title || ''}`, 'title')],
      [cell(info.filter(Boolean).join(' · '), 'muted')],
      [],
      head.map((v) => cell(v, 'header')),
      ...body,
    ],
    cols: [9, ...(common ? [10] : []), 34, ...(common ? [16] : []), ...merged.parts.map(() => 16), 10, 10, 10],
    freeze: { row: 4, col: common ? 3 : 2 },
    merges: [`A1:${last}1`, `A2:${last}2`],
    autoFilter: `A4:${last}${4 + body.length}`,
  }];
}
