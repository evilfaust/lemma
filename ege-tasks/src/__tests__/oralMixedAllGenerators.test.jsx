import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { ORAL_TYPES, ORAL_TYPE_GROUPS } from '../hooks/oralMixedRegistry';
import { SHEET_GENERATORS, sheetKind } from '../utils/sheetRegistry';
import OralMixedPrintLayout from '../components/trig/OralMixedPrintLayout';

// «Смешанная работа» (v3.9.600) собирает разделы из ВСЕХ листовых генераторов.
// 🚨 Новый генератор в реестре листов → и раздел в hooks/oralMixedRegistry.js.

const sectionSettings = (meta) => ({
  variantsCount: 2,
  questionsCount: meta.defaultCount ?? 3,
  categories: { ...meta.defaultCategories },
  decimalOnly: false,
  level: 2,
});

describe('Смешанная работа — все генераторы', () => {
  it('каждый листовой генератор с генерацией есть среди разделов', () => {
    const covered = new Set(ORAL_TYPES.map(t => t.sheetType));
    const missing = Object.entries(SHEET_GENERATORS)
      .filter(([type, meta]) => meta.generate && sheetKind(type) === 'flat')
      .map(([type]) => type)
      .filter(type => !covered.has(type));
    expect(missing).toEqual([]);
  });

  it('типы разделов уникальны, у каждого есть группа меню', () => {
    const types = ORAL_TYPES.map(t => t.type);
    expect(new Set(types).size).toBe(types.length);
    const groups = new Set(ORAL_TYPE_GROUPS.map(g => g.key));
    expect(ORAL_TYPES.filter(t => !groups.has(t.group)).map(t => t.type)).toEqual([]);
  });

  it.each(ORAL_TYPES.map(t => [t.type, t]))('%s: умолчания раздела дают задания', (_, meta) => {
    const variants = meta.generator(sectionSettings(meta));
    expect(variants).toHaveLength(2);
    for (const tasks of variants) {
      expect(tasks.length).toBeGreaterThan(0);
      for (const q of tasks) {
        if (meta.kind === 'text') {
          expect(q.statement_md).toBeTruthy();
          expect(String(q.answer ?? '')).not.toBe('');
        } else if (meta.kind === 'graph') {
          expect(q.question).toBeTruthy();
          expect(q.plot || q.plots || q.chart || q.matching).toBeTruthy();
        } else {
          expect(q.exprLatex).toBeTruthy();
          expect(q.resultLatex).toBeTruthy();
        }
      }
    }
  });
});

describe('Смешанная работа — лист с текстовыми задачами и графиками', () => {
  const meta = (type) => ORAL_TYPES.find(t => t.type === type);
  const section = (type) => {
    const m = meta(type);
    const tasks = m.generator({ ...sectionSettings(m), variantsCount: 1, questionsCount: 1 })[0];
    return { id: type, label: m.label, instruction: m.instruction, kind: m.kind, promptMode: m.promptMode, tasks };
  };

  it('печатает формулы, текстовую задачу и задание по графику с ответами в ключе', () => {
    const variants = [{
      number: 1,
      sections: [section('oral_counting'), section('percent_calc'), section('graph_derivative')],
    }];
    const { container } = render(
      <OralMixedPrintLayout variants={variants} title="Смешанная" settings={{ showTeacherKey: true, variantsPerPage: 1 }} />,
    );
    const page = container.querySelector('.oral-page');
    expect(page.querySelectorAll('.oral-task--rich')).toHaveLength(2);
    expect(page.querySelector('.oral-rich-body svg')).toBeTruthy(); // график
    expect(page.textContent).toContain(variants[0].sections[1].tasks[0].statement_md.slice(0, 20));
    // текстовые и графические разделы — в одну колонку
    const grids = page.querySelectorAll('.oral-mixed-section .oral-grid');
    expect(grids[1].className).toContain('oral-grid--1col');
    // в ключе — все задания, нумерация сквозная
    const keyRows = container.querySelectorAll('.oral-key-row');
    expect(keyRows).toHaveLength(variants[0].sections.reduce((n, s) => n + s.tasks.length, 0));
  });
});
