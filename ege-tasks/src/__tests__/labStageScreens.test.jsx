// Экраны тренажёров «цепочкой шагов» 3.9.653: каждый шаг каждого уровня
// рисуется; отметки на графике нажимаются мышью и с клавиатуры.
import { useReducer } from 'react';
import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { loadTrainer } from '../components/lab/trainer/loadTrainer';
import { trainerByKey } from '../utils/lab/trainers';

const KEYS = ['derivgraph', 'wordprob', 'trigeq', 'expeq', 'expsub'];

function Play({ mod, state }) {
  const [s, dispatch] = useReducer(mod.reducer, state);
  const { Statement, Board } = mod;
  return <><Statement s={s} dispatch={dispatch} /><Board s={s} dispatch={dispatch} /><button type="button" onClick={() => dispatch({ type: 'check' })}>Проверить</button><output>{s.msg?.text || ''}|{s.si}</output></>;
}

describe.each(KEYS)('экраны «%s»', (key) => {
  it('все шаги всех уровней', async () => {
    const mod = await loadTrainer(key);
    expect(mod.title).toBe(trainerByKey(key).title);
    for (let level = 1; level <= mod.LEVEL_COUNT; level++) {
      if (key === 'wordprob') expect(mod.exampleTex(level)).toBe(''); else expect(mod.exampleTex(level)).toBeTruthy();
      const { round } = mod.startRound(level, { taskNo: 0, streak: 0 }, []);
      for (let si = 0; si < round.steps.length; si++) {
        const s = { ...round, si };
        const instr = mod.INSTRUCTIONS[round.steps[si]];
        expect((typeof instr === 'function' ? instr(s) : instr)[0]).toMatch(/[.?]$/);
        const { container, unmount } = render(<Play mod={mod} state={s} />);
        expect(container.querySelector('.katex-error')).toBeNull();
        expect(container.textContent).not.toMatch(/undefined|NaN/);
        unmount();
      }
      render(<Play mod={mod} state={{ ...round, si: round.steps.length, done: true }} />).unmount();
    }
  });
});

it('график: участок отмечается нажатием и пробелом, снимается, проверяется', async () => {
  const mod = await loadTrainer('derivgraph');
  const { round } = mod.startRound(1, { taskNo: 0, streak: 0 }, []);
  const { container } = render(<Play mod={mod} state={{ ...round, si: 1 }} />);
  const marks = screen.getAllByRole('button', { name: /Участок/ });
  const { items } = round.task.stages[1];
  expect(marks).toHaveLength(items.length);
  fireEvent.click(marks[0]);
  expect(marks[0]).toHaveAttribute('aria-pressed', 'true');
  fireEvent.keyDown(marks[0], { key: ' ' });
  expect(marks[0]).toHaveAttribute('aria-pressed', 'false');
  items.forEach((it, i) => it.ok && fireEvent.click(marks[i]));
  fireEvent.click(screen.getByText('Проверить'));
  expect(container.querySelector('output').textContent).toMatch(/\|2$/);
  expect(screen.queryAllByRole('button', { name: /Участок/ })).toHaveLength(0); // отметки остались рисунком
  expect(container.querySelectorAll('.dg-piece.is-on')).toHaveLength(items.filter(i => i.ok).length);
});
