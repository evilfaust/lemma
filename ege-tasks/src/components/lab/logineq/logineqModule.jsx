// Тренажёр «Логарифмические неравенства» (основа №15) для общей оболочки
// тренажёров (TrainerShell). Ход — общий движок шагов (`stageGame.js`),
// экран шага — `trainer/StageBoard`.
import {
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS, generateTask, ladder,
} from '../../../utils/lab/logineqTrainer';
import { newRound, roundReducer, keypadOf } from '../../../utils/lab/stageGame';
import StageBoard from '../trainer/StageBoard';
import StepHint from '../trainer/StepHint';
import { Tex } from '../trainer/Tex';

const CONFIG = { steps: STEP_KEYS, tasks: TASKS_PER_LEVEL };

const INSTRUCTIONS = {
  odz: ['Выбери ОДЗ неравенства.', 'Аргументы логарифмов положительны.'],
  sign: ['Знак неравенства при переходе к аргументам сохраняется или меняется?', 'Смотри на основание: больше оно 1 или меньше.'],
  reduce: ['Выбери неравенство без логарифма.', 'Неверные варианты — частые ошибки: тренажёр объяснит, в чём она.'],
  answer: (s) => [s.steps.length === 1 ? 'Реши неравенство и выбери ответ.' : 'Выбери ответ — с учётом ОДЗ.', 'Круглая скобка — граница не входит, квадратная — входит.'],
};

const exampleTex = (level) => generateTask(level, { taskNo: 0 }).tex;

function startRound(level, run, avoid) {
  const task = generateTask(level, { taskNo: run.taskNo, avoid });
  return { round: newRound(task, level, { streak: run.streak || 0 }), key: task.key };
}

function Statement({ s }) {
  return (
    <div>
      <p className="stg-q">{s.task.question}</p>
      <div className="ivt-ineq"><Tex tex={`\\displaystyle ${s.task.tex}`} /></div>
    </div>
  );
}

const Fig = ({ lines }) => <span className="stg-fig" aria-hidden="true">{lines.map(l => <Tex key={l} tex={l} />)}</span>;

const HINTS = {
  odz: () => (
    <StepHint figure={<Fig lines={['\\log_a f:\\ f > 0']} />}>
      ОДЗ — где существуют все логарифмы: <b>каждый аргумент положителен</b>. Условий несколько — берём пересечение. Граница в ОДЗ не входит.
    </StepHint>
  ),
  sign: () => (
    <StepHint figure={<Fig lines={['a > 1:\\ \\log_a f > \\log_a g \\Leftrightarrow f > g', '0 < a < 1:\\ \\log_a f > \\log_a g \\Leftrightarrow f < g']} />}>
      При <b>основании больше 1</b> логарифм возрастает — знак <b>сохраняется</b>. При основании <b>меньше 1</b> — убывает, знак <b>меняется</b>.
    </StepHint>
  ),
  reduce: () => (
    <StepHint figure={<Fig lines={['n = \\log_a a^{n}']} />}>
      Запиши число справа логарифмом по тому же основанию: <Tex tex="3 = \log_2 2^{3}" />. Потом сравни аргументы — со знаком из прошлого шага.
    </StepHint>
  ),
  answer: (s) => (
    <StepHint figure={<Fig lines={['\\text{решение} \\cap \\text{ОДЗ}']} />}>
      {s.steps.length === 1 ? <>Найди ОДЗ, убери логарифм (основание меньше 1 — разверни знак). </> : null}
      Ответ — <b>пересечение</b> решения неравенства без логарифма с ОДЗ.
    </StepHint>
  ),
};

const Board = ({ s, dispatch }) => <StageBoard s={s} dispatch={dispatch} hints={HINTS} />;

export default {
  key: 'logineq',
  title: 'Логарифмические неравенства',
  heroText: 'Семь уровней по пять заданий — основа №15 профильного ЕГЭ: ОДЗ, знак по основанию, неравенство без логарифма и ответ с учётом ОДЗ. От log₂(x − 3) < 4 до суммы логарифмов; на последнем уровне — сразу ответ.',
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS,
  config: CONFIG,
  ladder, exampleTex, startRound, INSTRUCTIONS, Statement, Board,
  reducer: roundReducer,
  keypad: keypadOf,
};
