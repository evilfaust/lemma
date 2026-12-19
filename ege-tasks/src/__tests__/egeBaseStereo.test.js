// ЕГЭ база №11/№13 в полном варианте: связка с генератором стереометрии.
// Ответы самих типов сторожат тесты стереометрии; здесь — что каждая запись
// даёт задание своей подтемы банка, с чертежом и ответом «как в бланке».
import { describe, expect, it } from 'vitest';
import { STEREO_EXAM_ENTRIES } from '../utils/egeBaseStereoEntries';
import { makeStereoExamTask, plainAnswer } from '../utils/egeBaseStereoTasks';
import { EXAM_TYPES, generateExamTask } from '../utils/stereo/examTasks';
import { parseStereoBlock } from '../utils/stereo/dsl';

// Подтемы тем №11 и №13 в банке (выгрузка 19.12.2026).
const BANK_SUBTOPICS = {
  11: ['Многогранники: ребра, грани', 'Куб', 'Прямоугольный параллелепипед', 'Призма', 'Пирамида',
    'Площадь поверхности составного многогранника', 'Объем составного многогранника', 'Круглые тела'],
  13: ['Параллелепипед', 'Призма', 'Цилиндр', 'Конус', 'Шар', 'Пирамида', 'Комбинации тел'],
};

describe('ЕГЭ база №11/№13 · стереометрия в полном варианте', () => {
  it('записи покрывают все типы Б11/Б13 генератора стереометрии, подтемы — из банка', () => {
    const examTypes = Object.keys(EXAM_TYPES).filter(t => /^b1[13]_/.test(t)).sort();
    expect([...new Set(STEREO_EXAM_ENTRIES.map(e => e.type))].sort()).toEqual(examTypes);
    for (const e of STEREO_EXAM_ENTRIES) {
      expect(e.number).toBe(e.type.startsWith('b11_') ? 11 : 13);
      expect(BANK_SUBTOPICS[e.number]).toContain(e.subtopic);
    }
    expect(new Set(STEREO_EXAM_ENTRIES.map(e => e.id)).size).toBe(STEREO_EXAM_ENTRIES.length);
  });

  it.each(STEREO_EXAM_ENTRIES.map(e => [e.id, e]))('%s: условие своей формы, чертёж ```stereo, ответ числом', (_id, entry) => {
    const seen = new Set();
    for (let i = 0; i < 8; i++) {
      const task = makeStereoExamTask(entry);
      expect(task).toBeTruthy();
      if (entry.match) expect(task.statement_md).toContain(entry.match);
      const block = task.statement_md.match(/```stereo\n([\s\S]*?)\n```/);
      expect(block).toBeTruthy();
      expect(parseStereoBlock(block[1]).errors).toEqual([]);
      expect(task.answer).toMatch(/^-?\d+(,\d+)?$/);
      expect(task.statement_md).not.toMatch(/\$1\\pi\$|undefined|NaN/);
      seen.add(task.statement_md);
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });

  it('ответ LaTeX → запись в бланк', () => {
    expect(plainAnswer('$2{,}25$')).toBe('2,25');
    expect(plainAnswer('$7$')).toBe('7');
    expect(plainAnswer('$\\frac{1}{3}$')).toBeNull();
  });

  it('объём конуса без «1π»', () => {
    for (let seed = 1; seed < 400; seed++) {
      const task = generateExamTask({ type: 'b13_coneRadius', seed });
      expect(task.statement).not.toContain('$1\\pi$');
    }
  });
});
