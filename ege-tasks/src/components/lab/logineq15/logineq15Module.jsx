// Тренажёр «Логарифмические неравенства: №15» (профиль, вторая часть) для
// общей оболочки тренажёров. Ход — `stageGame.js`, экран — `StageBoard`.
import {
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS, generateTask, ladder,
} from '../../../utils/lab/logineq15Trainer';
import { newRound, roundReducer, keypadOf } from '../../../utils/lab/stageGame';
import StageBoard from '../trainer/StageBoard';
import StepHint from '../trainer/StepHint';
import { Tex } from '../trainer/Tex';

const CONFIG = { steps: STEP_KEYS, tasks: TASKS_PER_LEVEL };
const CHOICE = 'Неверные варианты — частые ошибки: тренажёр объяснит, в чём она.';

const INSTRUCTIONS = {
  odz: ['Выбери ОДЗ неравенства.', 'Аргументы положительны, основание положительно и не равно 1.'],
  reduce: ['Выбери неравенство без логарифма.', CHOICE],
  subst: ['Замени t = log x: выбери неравенство относительно t.', CHOICE],
  tsol: ['Выбери решение неравенства относительно t.', 'Парабола с ветвями вверх: между корнями — меньше нуля.'],
  method: ['Выбери неравенство после рационализации.', CHOICE],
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
    <StepHint figure={<Fig lines={['\\log_{h} f:\\ f > 0,\\ h > 0,\\ h \\ne 1']} />}>
      Аргумент положителен; если в основании переменная — основание положительно и <b>не равно 1</b>. Для <Tex tex="x^{2} + px + q > 0" /> — <b>вне</b> корней.
    </StepHint>
  ),
  reduce: () => (
    <StepHint figure={<Fig lines={['n = \\log_a a^{n}', 'a > 1:\\ \\text{знак сохраняется}']} />}>
      Число справа — логарифм по тому же основанию. Основание больше 1 — знак сохраняется.
    </StepHint>
  ),
  subst: () => (
    <StepHint figure={<Fig lines={['t = \\log_a x', '\\log_a^{2} x = t^{2}']} />}>
      Квадрат логарифма — <Tex tex="t^{2}" />; знак неравенства замена не меняет.
    </StepHint>
  ),
  tsol: () => (
    <StepHint figure={<Fig lines={['(t - t_1)(t - t_2) \\le 0 \\Leftrightarrow t_1 \\le t \\le t_2']} />}>
      Ветви параболы вверх: <b>между</b> корнями — меньше нуля, <b>снаружи</b> — больше. Потом <Tex tex="x = a^{t}" />: при <Tex tex="a > 1" /> порядок сохраняется.
    </StepHint>
  ),
  method: () => (
    <StepHint figure={<Fig lines={['\\log_h f - \\log_h g \\ \\vee\\ 0', '\\Leftrightarrow (h - 1)(f - g) \\ \\vee\\ 0']} />}>
      <b>Метод рационализации</b> на ОДЗ: знак разности логарифмов совпадает со знаком <Tex tex="(h - 1)(f - g)" />. Число 1 — это <Tex tex="\log_x x" />.
    </StepHint>
  ),
  answer: (s) => (
    <StepHint figure={<Fig lines={['\\text{решение} \\cap \\text{ОДЗ}']} />}>
      {s.steps.length === 1 ? <>ОДЗ, переход без логарифма (или замена, или рационализация), решение. </> : null}
      Ответ — <b>пересечение</b> решения с ОДЗ.
    </StepHint>
  ),
};

const Board = ({ s, dispatch }) => <StageBoard s={s} dispatch={dispatch} hints={HINTS} />;

export default {
  key: 'logineq15',
  title: 'Логарифмические неравенства: №15',
  heroText: 'Продвинутый тренажёр: шесть уровней по пять заданий, как №15 профильного ЕГЭ. Квадрат под логарифмом, замена t = log x, переменное основание и метод рационализации — шаг за шагом; на последнем уровне — сразу ответ.',
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS,
  config: CONFIG,
  ladder, exampleTex, startRound, INSTRUCTIONS, Statement, Board,
  reducer: roundReducer,
  keypad: keypadOf,
};
