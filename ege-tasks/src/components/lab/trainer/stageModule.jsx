import { newRound, roundReducer, keypadOf } from '../../../utils/lab/stageGame';
import StageBoard from './StageBoard';
import { Tex } from './Tex';

/** Формулы столбиком — рисунок подсказки шага. */
export const Fig = ({ lines }) => <span className="stg-fig" aria-hidden="true">{lines.map(l => <Tex key={l} tex={l} />)}</span>;

function FormulaStatement({ s }) {
  return (
    <div>
      <p className="stg-q">{s.task.question}</p>
      <div className="ivt-ineq"><Tex tex={`\\displaystyle ${s.task.tex}`} /></div>
    </div>
  );
}

/**
 * Модуль тренажёра «цепочкой шагов» для TrainerShell: core — модуль заданий
 * (`utils/lab/…Trainer.js`), остальное — тексты и свои экраны. hints —
 * { ключ шага: (s) => подсказка }.
 */
export function stageModule({ core, hints = {}, ...own }) {
  const { LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS, generateTask, ladder } = core;
  return {
    LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS, ladder,
    config: { steps: STEP_KEYS, tasks: TASKS_PER_LEVEL },
    exampleTex: (level) => generateTask(level, { taskNo: 0 }).tex,
    startRound: (level, run, avoid) => {
      const task = generateTask(level, { taskNo: run.taskNo, avoid });
      return { round: newRound(task, level, { streak: run.streak || 0 }), key: task.key };
    },
    Statement: FormulaStatement,
    Board: ({ s, dispatch }) => <StageBoard s={s} dispatch={dispatch} hints={hints} />,
    reducer: roundReducer,
    keypad: keypadOf,
    ...own,
  };
}
