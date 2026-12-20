// Тренажёр «Логарифмические уравнения: №13 а» (профиль, вторая часть) для
// общей оболочки тренажёров. Ход — `stageGame.js`, экран — `StageBoard`.
import {
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS, generateTask, ladder,
} from '../../../utils/lab/logeq13Trainer';
import { newRound, roundReducer, keypadOf } from '../../../utils/lab/stageGame';
import StageBoard from '../trainer/StageBoard';
import StepHint from '../trainer/StepHint';
import { Tex } from '../trainer/Tex';

const CONFIG = { steps: STEP_KEYS, tasks: TASKS_PER_LEVEL };
const ROOTS = 'Набери число и нажми «Добавить корень». Корень — через √: 1/√3, 2√2.';

const INSTRUCTIONS = {
  odz: ['Выбери ОДЗ уравнения.', 'Аргументы положительны, основание положительно и не равно 1.'],
  subst: ['Замени t = log x: выбери уравнение относительно t.', 'Неверные варианты — частые ошибки: тренажёр объяснит, в чём она.'],
  troots: ['Реши уравнение относительно t и запиши все корни.', 'Набери число и нажми «Добавить корень».'],
  back: ['Вернись к x: запиши корень для каждого t.', ROOTS],
  roots: ['Реши уравнение без логарифма и запиши все корни.', 'Набери число и нажми «Добавить корень».'],
  check: ['Отметь каждый корень: подходит или посторонний.', 'Подставь его в аргументы исходного уравнения.'],
  answer: ['Реши уравнение и запиши все его корни.', ROOTS],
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
    <StepHint figure={<Fig lines={['\\log_a x:\\ x > 0', '\\log_{x} a:\\ x > 0,\\ x \\ne 1']} />}>
      Аргумент логарифма положителен, основание положительно и <b>не равно 1</b>.
    </StepHint>
  ),
  subst: () => (
    <StepHint figure={<Fig lines={['\\log_a^{2} x = t^{2}', '\\log_{a^{k}} x = \\tfrac{1}{k}\\,t', '\\log_{x} a = \\tfrac{1}{t}']} />}>
      Сведи всё к одному логарифму <Tex tex="t = \log_a x" />: квадрат логарифма — <Tex tex="t^{2}" />, степень основания — множитель <Tex tex="\tfrac{1}{k}" />, «перевёрнутый» логарифм — <Tex tex="\tfrac{1}{t}" />.
    </StepHint>
  ),
  back: (s) => {
    const st = s.task.stages[s.si];
    return (
      <StepHint figure={<Fig lines={['\\log_a x = t \\Leftrightarrow x = a^{t}', 'a^{\\frac{1}{2}} = \\sqrt{a},\\ a^{-1} = \\tfrac{1}{a}']} />}>
        Из каждого значения <Tex tex="t" /> — свой корень по определению логарифма. Сейчас: <Tex tex={st.label} />.
      </StepHint>
    );
  },
  check: () => (
    <StepHint figure={<Fig lines={['f(x_0) > 0?']} />}>
      Подставь корень в аргументы <b>исходного</b> уравнения: хоть один не положителен — корень <b>посторонний</b>.
    </StepHint>
  ),
};

const Board = ({ s, dispatch }) => <StageBoard s={s} dispatch={dispatch} hints={HINTS} />;

export default {
  key: 'logeq13',
  title: 'Логарифмические уравнения: №13 а',
  heroText: 'Продвинутый тренажёр: семь уровней по пять заданий, как пункт а) №13 профильного ЕГЭ. Замена t = log x, разные основания, logₓ a и logₐ x, квадратное под логарифмом с отбором корней. На последнем уровне — сразу все корни.',
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS,
  config: CONFIG,
  ladder, exampleTex, startRound, INSTRUCTIONS, Statement, Board,
  reducer: roundReducer,
  keypad: keypadOf,
};
