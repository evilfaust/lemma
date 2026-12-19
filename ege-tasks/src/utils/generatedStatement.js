/**
 * Задание генератора с чертежом-моделью («Производная и график», «Графики и
 * диаграммы»: `plot`/`plots`/`chart` + `question`) → условие разметкой Markdown
 * с блоками ```plot/```chart. Им живут полный вариант базы и тест для учеников
 * (v3.9.598). Модуль лёгкий: без генераторов, только запись чертежа.
 */
import { chartToSpec, emptyChartDoc } from './chartSpec';

const MATCH_LETTERS = ['А', 'Б', 'В', 'Г'];

/** Модель существующего генератора → редактируемый chart DSL, без файлов и URL. */
export function generatedChartSpec(chart) {
  const doc = emptyChartDoc();
  doc.type = chart.type;
  for (const key of ['x', 'y']) {
    const axis = chart[key];
    doc[key] = { min: axis.min, max: axis.max, step: axis.grid || 1, label: axis.labelEvery || null, decimals: axis.decimals };
    doc[`${key}title`] = axis.title || '';
    doc[`${key}unit`] = axis.unit || '';
  }
  doc.series = (chart.series || []).map(s => ({ ...s, color: 'ink' }));
  doc.bars = (chart.bars || []).map((b, i) => ({ v: b.v, label: chart.x.ticks[i]?.label || String(i + 1) }));
  doc.xlabels = chart.x.ticks?.[0]?.v === chart.x.min
    ? chart.x.ticks.map(t => t.label).join(' | ') : '';
  if (chart.type !== 'bar' && chart.x.ticks?.length > 1) {
    doc.x.label = chart.x.ticks[1].v - chart.x.ticks[0].v;
  }
  doc.groups = (chart.x.groups || []).map(g => `(${g.from}; ${g.to}) ${g.label}`).join(' | ');
  doc.size = { w: 600, h: 340 };
  return chartToSpec(doc);
}
export function generatedTaskStatement(task) {
  const parts = [task.question];
  if (task.plots?.length) {
    parts.push('{галерея}', `| ${task.plots.map((p, i) => `${MATCH_LETTERS[i]}) \`plot: ${p.replace(/\n/g, '; ')}\``).join(' | ')} |`);
  }
  if (task.plot) parts.push('```plot\n' + task.plot + '\n```');
  if (task.chart) parts.push('```chart\n' + generatedChartSpec(task.chart) + '\n```');
  const m = task.matching;
  if (m) {
    const val = s => m.plain ? s : `$${s}$`;
    if (m.kind === 'graphs') {
      parts.push(`| ${m.valuesTitle || 'ХАРАКТЕРИСТИКИ'} |\n| --- |\n` + m.values.map((v, i) => `| ${i + 1}) ${val(v)} |`).join('\n'));
    } else {
      parts.push(`| ${m.leftTitle || 'ТОЧКИ'} | ${m.valuesTitle || 'ЗНАЧЕНИЯ ПРОИЗВОДНОЙ'} |\n| --- | --- |\n` + m.points.map((p, i) => `| ${MATCH_LETTERS[i]}) ${p} | ${i + 1}) ${val(m.values[i])} |`).join('\n'));
    }
  }
  if (task.note) parts.push(task.note);
  if (m) parts.push('| А | Б | В | Г |\n| --- | --- | --- | --- |\n|  |  |  |  |');
  return parts.filter(Boolean).join('\n\n');
}

/** Лист заданий-чертежей → задания теста для учеников: условие текстом, ответ — LaTeX. */
export const statementTasks = (tasksData) => tasksData?.map(variant => variant.map(task => ({
  statement_md: generatedTaskStatement(task),
  answer: task.resultLatex,
})));
