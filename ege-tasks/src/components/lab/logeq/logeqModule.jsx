// Тренажёр «Логарифмические уравнения» (ЕГЭ профиль №6, база №17) для
// общей оболочки тренажёров (TrainerShell). Ход — общий движок шагов
// (`utils/lab/stageGame.js`), экран шага — `trainer/StageBoard`.
import {
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS, generateTask, ladder,
} from '../../../utils/lab/logeqTrainer';
import { newRound, roundReducer, keypadOf } from '../../../utils/lab/stageGame';
import StageBoard from '../trainer/StageBoard';
import StepHint from '../trainer/StepHint';
import { Tex } from '../trainer/Tex';

const CONFIG = { steps: STEP_KEYS, tasks: TASKS_PER_LEVEL };

const INSTRUCTIONS = {
  odz: ['Выбери ОДЗ уравнения.', 'Аргументы положительны, основание положительно и не равно 1.'],
  reduce: ['Выбери уравнение без логарифма.', 'Неверные варианты — частые ошибки: тренажёр объяснит, в чём она.'],
  roots: ['Реши уравнение и запиши все его корни.', 'Набери число и нажми «Добавить корень».'],
  check: ['Отметь каждый корень: подходит или посторонний.', 'Подставь его в аргументы и основание исходного уравнения.'],
  answer: (s) => [s.steps.length === 1 ? 'Реши уравнение и набери ответ.' : 'Набери ответ.', s.task.ask ? `В ответ — ${s.task.ask === 'min' ? 'меньший' : 'больший'} из корней.` : 'Корень проверь по ОДЗ.'],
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
    <StepHint figure={<Fig lines={['\\log_a f:\\ f > 0', '\\log_{g} f:\\ g > 0,\\ g \\ne 1']} />}>
      ОДЗ — где существуют все логарифмы: <b>аргументы положительны</b>, основание положительно и <b>не равно 1</b>. Условий несколько — берём их пересечение.
    </StepHint>
  ),
  reduce: () => (
    <StepHint figure={<Fig lines={['\\log_a f = n \\Leftrightarrow f = a^{n}', '\\log_a f = \\log_a g \\Rightarrow f = g']} />}>
      Сначала собери с каждой стороны по одному логарифму (свойства суммы и множителя), потом убери логарифм <b>по определению</b>.
    </StepHint>
  ),
  check: () => (
    <StepHint figure={<Fig lines={['f(x_0) > 0?', 'g(x_0) \\ne 1?']} />}>
      Подставь корень в аргументы и основание <b>исходного</b> уравнения. Хоть одно не положительно или основание равно 1 — корень <b>посторонний</b>.
    </StepHint>
  ),
  answer: (s) => (s.steps.length === 1 ? (
    <StepHint figure={<Fig lines={['\\log_a f = n \\Leftrightarrow f = a^{n}']} />}>
      Убери логарифм, реши уравнение и <b>проверь корни по ОДЗ</b> — в ответ только подходящие.
    </StepHint>
  ) : null),
};

const Board = ({ s, dispatch }) => <StageBoard s={s} dispatch={dispatch} hints={HINTS} />;

export default {
  key: 'logeq',
  title: 'Логарифмические уравнения',
  heroText: 'Девять уровней по пять заданий, как №6 профильного и №17 базового ЕГЭ: от log₂(3x + 1) = 4 до уравнений с посторонним корнем и неизвестным в основании. ОДЗ, уравнение без логарифма, корни и отбор — шаг за шагом; на последнем уровне — сразу ответ.',
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS,
  config: CONFIG,
  ladder, exampleTex, startRound, INSTRUCTIONS, Statement, Board,
  reducer: roundReducer,
  keypad: keypadOf,
};
