// Тренажёр «Исследование функции» (ЕГЭ профиль №12) для общей оболочки
// тренажёров (TrainerShell): уровни, генератор, ход задания, экраны.
import { Button } from 'antd';
import {
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS, generateTask, ladder,
} from '../../../utils/lab/extremumTrainer';
import { newRound, roundReducer, currentStep, stepPassed, EXTREMUM_CONFIG } from '../../../utils/lab/extremumGame';
import RootPad from '../trainer/RootPad';
import { Tex, TexText } from '../trainer/Tex';
import ExtremumLine from './ExtremumLine';
import './extremum.css';

const INSTRUCTIONS = {
  deriv: ['Выбери производную функции.', 'Неверный вариант — типичная ошибка: тренажёр объяснит, в чём она.'],
  zeros: ['Реши уравнение f′(x) = 0 и запиши все его корни.', 'Набери число и нажми «Добавить корень». Если корней нет — нажми «Нулей нет».'],
  signs: ['Нажимай на промежутки и ставь знак производной: «+» или «−».', 'Подставь в f′(x) любое число из промежутка. Где «+» — функция возрастает ↗, где «−» — убывает ↘.'],
  extrema: ['Отметь точки экстремума: одно нажатие — максимум, два — минимум, три — снять отметку.', 'Максимум — знак f′ меняется с «+» на «−», минимум — с «−» на «+».'],
  pick: (s) => [
    `Нажми на точку, где функция принимает ${s.task.ask === 'max' ? 'наибольшее' : 'наименьшее'} значение на отрезке.`,
    'Кандидаты — концы отрезка и точки экстремума внутри него. Смотри, где функция возрастает и где убывает.',
  ],
  value: ['Вычисли значение функции в выбранной точке и набери его.', 'Это и есть ответ задания.'],
};

const exampleTex = (level) => `y = ${generateTask(level, { d: 0, taskNo: 0 }).fTex}`;

function startRound(level, run, avoid) {
  const task = generateTask(level, { d: run.taskNo / (TASKS_PER_LEVEL - 1), taskNo: run.taskNo, avoid });
  return { round: newRound(task, level, { streak: run.streak || 0 }), key: task.key };
}

function Statement({ s }) {
  const t = s.task;
  return (
    <div className="ext-task">
      <div className="ext-q"><TexText text={t.question} /></div>
      <div className="ivt-ineq"><Tex tex={`\\displaystyle y = ${t.fTex}`} /></div>
    </div>
  );
}

function DerivOptions({ s, dispatch }) {
  return (
    <div className="ext-options" role="radiogroup" aria-label="Варианты производной">
      {s.options.map((o, i) => (
        <button key={i} type="button" role="radio" aria-checked={s.choice === i} disabled={s.revealed}
          className={`sh-card ext-option${s.choice === i ? ' is-on' : ''}${s.revealed && o.ok ? ' is-right' : ''}`}
          onClick={() => dispatch({ type: 'choose', i })}>
          <Tex tex={`f'(x) = ${o.tex}`} />
        </button>
      ))}
    </div>
  );
}

function Board({ s, dispatch }) {
  const t = s.task, step = currentStep(s), D = s.done;
  const showDf = s.autoDeriv || stepPassed(s, 'deriv');
  const showZeros = s.autoZeros || stepPassed(s, 'zeros');
  const showLine = D || s.si >= s.steps.indexOf('signs');
  const ans = t.points[t.answerIdx];
  return <>
    {showDf && (
      <div className="ext-fact">
        <Tex tex={`f'(x) = ${t.dfTex}`} />
        {s.autoDeriv && <span className="ext-given">дано</span>}
      </div>
    )}
    {step === 'deriv' && !D && <DerivOptions s={s} dispatch={dispatch} />}
    {showZeros && (
      <div className="ext-fact">
        <span className="ext-fact-label">Нули производной:</span>
        {t.zeros.length ? <Tex tex={t.zeros.map(z => `x = ${z.tex}`).join(',\\ \\ ')} /> : <span>нет</span>}
        {s.autoZeros && <span className="ext-given">дано</span>}
      </div>
    )}
    {step === 'zeros' && !D && (
      <RootPad roots={s.roots} input={s.rootInput} revealed={s.revealed} dispatch={dispatch} emptyHint="Здесь появятся нули производной"
        extra={(
          <Button type={s.noRoots ? 'primary' : 'default'} aria-pressed={s.noRoots} disabled={s.revealed}
            onClick={() => dispatch({ type: 'noRoots' })}>Нулей нет</Button>
        )} />
    )}
    {showLine && <ExtremumLine s={s} dispatch={dispatch} />}
    {step === 'value' && !D && (s.revealed
      ? <div className="ivt-root-display"><Tex tex={`y\\left(${ans.tex}\\right) = ${t.answer.tex}`} /></div>
      : <RootPad single input={s.rootInput} revealed={false} dispatch={dispatch} label={`y\\left(${ans.tex}\\right)`} />)}
    {D && t.kind === 'segment' && (
      <div className="ext-fact"><Tex tex={`y\\left(${ans.tex}\\right) = ${t.answer.tex}`} /></div>
    )}
  </>;
}

export default {
  key: 'extremum',
  title: 'Исследование функции',
  heroText: 'Девять уровней по пять заданий, как №12 профильного ЕГЭ: производная, её нули и знаки, точки максимума и минимума, наибольшее и наименьшее значение на отрезке.',
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS,
  config: EXTREMUM_CONFIG,
  ladder, exampleTex, startRound, INSTRUCTIONS, Statement, Board,
  reducer: roundReducer,
  keypad: (s) => (currentStep(s) === 'zeros' ? 'add' : currentStep(s) === 'value' ? 'check' : null),
};
