// @vitest-environment jsdom
// Сторож ЕГЭ база №2 «Единицы измерения»: напечатанная таблица разбирается,
// значения переводятся в базовые единицы СВОЕЙ таблицей перевода, и среди
// всех 24 сопоставлений правдоподобным должно быть ровно одно — из ответа.
import { App } from 'antd';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import TextTaskGenerator from '../components/text-tasks/TextTaskGenerator';
import { CLASH_FACTOR, EGE_BASE_2_TYPES, UNIT_ITEMS, generateUnitsMatchVariants, makeUnitsTask } from '../utils/egeBase2Tasks';
import { buildSheetMarkdown } from '../utils/sheetMarkdown';
import { parseWorkMarkdown } from '../utils/workImportFormat';
import { buildImportRows } from '../utils/workImportPlan';
import { sheetGeneratorRoute } from '../utils/sheetRegistry';

// Своя таблица перевода: слово единицы → [вид величины, множитель к базовой].
const TO_BASE = {
  мм: ['length', 1e-3], см: ['length', 1e-2], м: ['length', 1], км: ['length', 1e3],
  мг: ['mass', 1e-6], г: ['mass', 1e-3], кг: ['mass', 1], т: ['mass', 1e3],
  секунда: ['time', 1], секунды: ['time', 1], секунд: ['time', 1],
  минута: ['time', 60], минуты: ['time', 60], минут: ['time', 60],
  час: ['time', 3600], часа: ['time', 3600], часов: ['time', 3600],
  суток: ['time', 86400], сутки: ['time', 86400],
  год: ['time', 365.25 * 86400], года: ['time', 365.25 * 86400], лет: ['time', 365.25 * 86400],
  'кв. мм': ['area', 1e-6], 'кв. см': ['area', 1e-4], 'кв. м': ['area', 1], 'кв. км': ['area', 1e6],
  мл: ['volume', 1e-6], л: ['volume', 1e-3], 'м³': ['volume', 1], 'км³': ['volume', 1e9],
};
const ITEM_BY_LABEL = new Map(Object.values(UNIT_ITEMS).flat().map(item => [item.label, item]));

function parseTask(st) {
  const rows = [...st.matchAll(/^\| ([АБВГ])\) (.+?) \| (\d)\) (.+?) \|$/gm)];
  return rows.map(([, letter, label, num, raw]) => {
    const [, value, unit] = raw.replace(/\u00a0/g, '').match(/^([\d,]+) (.+)$/);
    const [kind, k] = TO_BASE[unit];
    return { letter, item: ITEM_BY_LABEL.get(label), num: Number(num), base: Number(value.replace(',', '.')) * k, kind };
  });
}
/** Значение правдоподобно для объекта: тот же вид величины и в растянутом диапазоне. */
const plausible = (item, v) => v.kind === item.kind && v.base >= item.min / CLASH_FACTOR && v.base <= item.max * CLASH_FACTOR;
function permutations(list) {
  if (list.length <= 1) return [list];
  return list.flatMap((x, i) => permutations([...list.slice(0, i), ...list.slice(i + 1)]).map(p => [x, ...p]));
}

const TYPES = Object.keys(EGE_BASE_2_TYPES);

describe('ЕГЭ база №2 · единицы измерения', () => {
  it('подтемы — как в банке; единицы каталога есть в таблице перевода', () => {
    expect(new Set(TYPES.map(t => EGE_BASE_2_TYPES[t].subtopic))).toEqual(new Set([
      'Единицы измерения длины', 'Единицы измерения массы', 'Единицы измерения времени',
      'Единицы измерения площади', 'Единицы измерения объёма', 'Различные единицы измерения',
    ]));
    for (const item of Object.values(UNIT_ITEMS).flat()) expect(item.min).toBeLessThanOrEqual(item.max);
  });

  it.each(TYPES)('%s: ответ — единственное правдоподобное сопоставление', type => {
    const seen = new Set();
    for (let i = 0; i < 80; i++) {
      const task = makeUnitsTask(type);
      expect(task).toBeTruthy();
      expect(task.answer).toMatch(/^[1-4]{4}$/);
      expect(new Set(task.answer).size).toBe(4);
      expect(task.answer).not.toBe('1234');
      const rows = parseTask(task.statement_md);
      expect(rows).toHaveLength(4);
      expect(rows.every(r => r.item)).toBe(true);
      const values = Object.fromEntries(rows.map(r => [r.num, r]));
      // ответ ставит каждому объекту значение из его СОБСТВЕННОГО диапазона
      [...task.answer].forEach((d, i) => {
        const v = values[Number(d)];
        expect(v.base).toBeGreaterThanOrEqual(rows[i].item.min - 1e-12);
        expect(v.base).toBeLessThanOrEqual(rows[i].item.max + 1e-12);
      });
      const good = permutations([1, 2, 3, 4]).filter(p => p.every((n, i) => plausible(rows[i].item, values[n])));
      expect(good.map(p => p.join('')), task.statement_md).toEqual([task.answer]);
      if (type === 'mixed') expect(new Set(rows.map(r => r.item.kind)).size).toBe(4);
      seen.add(task.statement_md);
    }
    expect(seen.size).toBeGreaterThanOrEqual(60);
  });

  it('возвращается через импорт работы в тему №2 с подтемой банка', () => {
    const tasksData = generateUnitsMatchVariants({ categories: { length: true, mixed: true }, questionsCount: 2, variantsCount: 1 });
    const topic = { id: 'topic2', title: 'ЕГЭ-База. №2 Размеры и единицы измерения', exam_type: 'ege_base' };
    const subtopics = ['Единицы измерения длины', 'Различные единицы измерения'].map((name, i) => ({ id: `s${i}`, name, topic: topic.id }));
    const parsed = parseWorkMarkdown(buildSheetMarkdown({ generator: 'units_match', tasksData }, { format: 'work' }));
    expect(parsed.errors).toEqual([]);
    const rows = buildImportRows(parsed, { topics: [topic], subtopics });
    expect(rows.map(r => r.subtopicId)).toEqual(['s0', 's1']);
    expect(rows.map(({ task }) => task.answer)).toEqual(tasksData[0].map(t => t.answer));
  });

  it('экран: формирование и экспорт с темой №2', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={[sheetGeneratorRoute('units_match')]}>
        <App><TextTaskGenerator generator="units_match" examNumber={2} /></App>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'Разные величины в одном задании' }));
    fireEvent.click(screen.getByRole('button', { name: /Сформировать/ }));
    expect(container.querySelector('.ps-page table')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Экспорт .md/ }));
    const md = within(await screen.findByRole('dialog')).getByRole('textbox').value;
    expect(md).toContain('тема: ЕГЭ-База. №2 Размеры и единицы измерения');
    expect(md).toContain('подтема: Различные единицы измерения');
  });
});
