// Тренажёр «Исследование функции» (ЕГЭ профиль №12) для общей оболочки
// тренажёров (TrainerShell): уровни, генератор, ход задания, экраны.
import { Button } from 'antd';
import {
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS, generateTask, ladder,
} from '../../../utils/lab/extremumTrainer';
import { newRound, roundReducer, currentStep, stepPassed, EXTREMUM_CONFIG } from '../../../utils/lab/extremumGame';
import RootPad from '../trainer/RootPad';
import StepHint from '../trainer/StepHint';
import { Tex, TexText } from '../trainer/Tex';
import ExtremumLine from './ExtremumLine';
import './extremum.css';

const INSTRUCTIONS = {
  deriv: ['Выбери производную функции.', 'Неверный вариант — типичная ошибка: тренажёр объяснит, в чём она.'],
  zeros: ['Реши уравнение f′(x) = 0 и запиши все его корни.', 'Набери число и нажми «Добавить корень». Если корней нет — нажми «Нулей нет».'],
  signs: ['Нажимай на промежутки и ставь знак производной: «+» или «−».', 'Подставь в f′(x) любое число из промежутка: на всём промежутке знак один и тот же.'],
  extrema: ['Отметь точки экстремума: одно нажатие — максимум, два — минимум, три — снять отметку.', 'Если знак f′ в точке не меняется, это не экстремум — оставь её без отметки.'],
  pick: (s) => [
    `Нажми на точку, где функция принимает ${s.task.ask === 'max' ? 'наибольшее' : 'наименьшее'} значение на отрезке.`,
    'Смотри на знаки производной на отрезке: где функция возрастает и где убывает.',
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

const HINT_SVG = { 'aria-hidden': true, className: 'ext-hint-fig' };

/** Знак производной → рост или убывание. */
function SignsHint() {
  return (
    <StepHint figure={(
      <svg width="150" height="44" viewBox="0 0 150 44" {...HINT_SVG}>
        <rect x="4" y="4" width="66" height="24" rx="3" className="ivt-bg-plus" />
        <text x="26" y="22" textAnchor="middle" fontWeight="700" fontSize="16" className="ivt-fg-plus">+</text>
        <text x="50" y="22" textAnchor="middle" fontSize="15" className="ivt-fg-plus">↗</text>
        <rect x="80" y="4" width="66" height="24" rx="3" className="ivt-bg-minus" />
        <text x="102" y="22" textAnchor="middle" fontWeight="700" fontSize="16" className="ivt-fg-minus">−</text>
        <text x="126" y="22" textAnchor="middle" fontSize="15" className="ivt-fg-minus">↘</text>
        <line x1="0" y1="30" x2="150" y2="30" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="75" cy="30" r="4.5" className="ivt-ink-fill" />
        <text x="75" y="43" textAnchor="middle" fontSize="11" className="ivt-muted-fill">f′ = 0</text>
      </svg>
    )}>
      Знак <b>f′</b> показывает, как ведёт себя функция: <b>«+»</b> — функция <b>возрастает</b> ↗, <b>«−»</b> — <b>убывает</b> ↘. Знак меняется только в нулях производной (и там, где её нет).
    </StepHint>
  );
}

/** Смена знака f′ → максимум или минимум. */
function ExtremaHint() {
  const half = (x0, a, b, curve, label) => (
    <g>
      <path d={curve} fill="none" className="ivt-ink" strokeWidth="2" strokeLinecap="round" />
      <rect x={x0} y="22" width="34" height="18" rx="3" className={a > 0 ? 'ivt-bg-plus' : 'ivt-bg-minus'} />
      <text x={x0 + 17} y="36" textAnchor="middle" fontWeight="700" fontSize="14" className={a > 0 ? 'ivt-fg-plus' : 'ivt-fg-minus'}>{a > 0 ? '+' : '−'}</text>
      <rect x={x0 + 38} y="22" width="34" height="18" rx="3" className={b > 0 ? 'ivt-bg-plus' : 'ivt-bg-minus'} />
      <text x={x0 + 55} y="36" textAnchor="middle" fontWeight="700" fontSize="14" className={b > 0 ? 'ivt-fg-plus' : 'ivt-fg-minus'}>{b > 0 ? '+' : '−'}</text>
      <line x1={x0 - 2} y1="42" x2={x0 + 74} y2="42" stroke="currentColor" strokeWidth="1.5" />
      <circle cx={x0 + 36} cy="42" r="4" className="ivt-ink-fill" />
      <text x={x0 + 36} y="57" textAnchor="middle" fontSize="11" fontWeight="700" className="ivt-ink-fill">{label}</text>
    </g>
  );
  return (
    <StepHint figure={(
      <svg width="170" height="60" viewBox="0 0 170 60" {...HINT_SVG}>
        {half(4, 1, -1, 'M8 18 Q40 -6 72 18', 'max')}
        {half(92, -1, 1, 'M96 2 Q128 26 160 2', 'min')}
      </svg>
    )}>
      <b>Максимум</b> — знак f′ меняется с «+» на «−»: функция росла, потом стала убывать. <b>Минимум</b> — с «−» на «+». Если знак не меняется, экстремума в точке нет.
    </StepHint>
  );
}

/** Наибольшее/наименьшее на отрезке: кандидаты — концы и экстремумы внутри. */
function PickHint() {
  return (
    <StepHint figure={(
      <svg width="150" height="58" viewBox="0 0 150 58" {...HINT_SVG}>
        <path d="M18 34 Q48 0 75 10 Q104 20 132 30" fill="none" className="ivt-ink" strokeWidth="2" strokeLinecap="round" />
        <line x1="2" y1="40" x2="148" y2="40" stroke="currentColor" strokeWidth="1.5" />
        <path d="M22 33 L18 33 L18 47 L22 47" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M128 33 L132 33 L132 47 L128 47" fill="none" stroke="currentColor" strokeWidth="2" />
        {[18, 75, 132].map(x => <circle key={x} cx={x} cy="40" r="7.5" fill="none" className="ivt-ink" strokeWidth="1.5" strokeDasharray="2.5 2" />)}
        <circle cx="75" cy="40" r="4" className="ivt-ink-fill" />
        <text x="18" y="57" textAnchor="middle" fontSize="11" className="ivt-muted-fill">a</text>
        <text x="75" y="57" textAnchor="middle" fontSize="11" className="ivt-muted-fill">экстремум</text>
        <text x="132" y="57" textAnchor="middle" fontSize="11" className="ivt-muted-fill">b</text>
      </svg>
    )}>
      Наибольшее и наименьшее значение на отрезке функция принимает <b>на конце отрезка</b> или <b>в точке экстремума внутри него</b>. Других кандидатов нет.
    </StepHint>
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
    {!D && step === 'signs' && <SignsHint />}
    {!D && step === 'extrema' && <ExtremaHint />}
    {!D && step === 'pick' && <PickHint />}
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
