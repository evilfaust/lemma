// Тренажёр «Логарифм числа» (ЕГЭ база №16, профиль №7) для общей оболочки
// тренажёров (TrainerShell): уровни, генератор, ход задания, экраны.
import {
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS, CANDIDATES,
  generateTask, ladder,
} from '../../../utils/lab/lognumTrainer';
import { newRound, roundReducer, currentStep, stepShown, LOGNUM_CONFIG } from '../../../utils/lab/lognumGame';
import RootPad from '../trainer/RootPad';
import StepHint from '../trainer/StepHint';
import { Tex } from '../trainer/Tex';
import './lognum.css';

const INSTRUCTIONS = {
  common: ['Выбери число t: и основание, и аргумент — его степени.', 'Обычно это самое маленькое число, из которого они «собраны».'],
  bpow: ['Запиши основание степенью числа t: набери показатель.', 'Целый показатель — числом, дробный — через «/»: 3/2, −1/2.'],
  npow: (s) => (s.task.unitBase
    ? ['Запиши аргумент степенью основания: набери показатель.', 'Этот показатель и есть логарифм.']
    : ['Запиши аргумент степенью числа t: набери показатель.', 'Целый показатель — числом, дробный — через «/»: 3/2, −1/2.']),
  value: (s) => (s.steps.length > 1
    ? ['Подели показатель аргумента на показатель основания и набери ответ.', 'Можно дробью или десятичной: 3/2 или 1,5.']
    : ['Вычисли логарифм и набери ответ.', 'Можно дробью или десятичной: 3/2 или 1,5.']),
};

const exampleTex = (level) => generateTask(level, { taskNo: 0 }).tex;

function startRound(level, run, avoid) {
  const task = generateTask(level, { taskNo: run.taskNo, avoid });
  return { round: newRound(task, level, { streak: run.streak || 0 }), key: task.key };
}

function Statement({ s }) {
  const t = s.task;
  return (
    <div className="lgn-task">
      <p className="lgn-q">Вычисли:</p>
      <div className="ivt-ineq"><Tex tex={`\\displaystyle ${t.tex}${s.done ? ` = ${t.valueTex}` : ''}`} /></div>
    </div>
  );
}

const Fig = ({ lines }) => (
  <span className="lgn-fig" aria-hidden="true">{lines.map(l => <Tex key={l} tex={l} />)}</span>
);

function DefinitionHint() {
  return (
    <StepHint figure={<Fig lines={['\\log_{2} 8 = 3', '2^{3} = 8']} />}>
      <b>Логарифм</b> <Tex tex="\log_t N" /> — показатель степени, в которую возводят <Tex tex="t" />, чтобы получить <Tex tex="N" />. Запиши аргумент степенью основания — показатель и есть ответ.
    </StepHint>
  );
}

function FormsHint() {
  return (
    <StepHint figure={<Fig lines={['\\frac{1}{t^{m}} = t^{-m}', '\\sqrt[q]{t^{p}} = t^{\\frac{p}{q}}', 't^{a}\\cdot t^{b} = t^{a+b}']} />}>
      Число <b>меньше 1</b> — показатель отрицательный. <b>Корень</b> — дробный показатель. <b>Число на корень</b> (<Tex tex="2\sqrt{2}" />) — показатели складываются.
    </StepHint>
  );
}

function CommonHint() {
  return (
    <StepHint figure={<Fig lines={['4 = 2^{2}', '8 = 2^{3}', '\\Rightarrow t = 2']} />}>
      Найди число <Tex tex="t" />, степенями которого записываются <b>и основание, и аргумент</b>: 4 и 8 — из двоек, <Tex tex="\tfrac{1}{9}" /> и <Tex tex="\sqrt{3}" /> — из троек, 0,04 и 125 — из пятёрок.
    </StepHint>
  );
}

function ValueHint({ short }) {
  return (
    <StepHint figure={<Fig lines={['\\log_{t^{\\beta}} t^{\\nu} = \\dfrac{\\nu}{\\beta}']} />}>
      {short && <>Запиши основание и аргумент степенями одного числа <Tex tex="t" /> — в уме. </>}
      <b>Показатель аргумента делим на показатель основания</b>: <Tex tex="\log_{4} 8 = \log_{2^{2}} 2^{3} = \tfrac{3}{2}" />.
    </StepHint>
  );
}

function Facts({ s }) {
  const t = s.task;
  const rows = [];
  if (stepShown(s, 'common')) rows.push(['Число', `t = ${t.tTex}`]);
  if (stepShown(s, 'bpow')) rows.push(['Основание', t.bForm.why]);
  if (stepShown(s, 'npow')) rows.push(['Аргумент', t.nForm.why]);
  if (!s.done && stepShown(s, 'value')) rows.push(['Ответ', t.solutionTex]);
  if (!rows.length) return null;
  return (
    <dl className="lgn-facts">
      {rows.map(([label, tex]) => (
        <div key={label} className="lgn-fact"><dt>{label}</dt><dd><Tex tex={tex} /></dd></div>
      ))}
    </dl>
  );
}

function Board({ s, dispatch }) {
  const t = s.task, step = currentStep(s), live = !s.done && !s.revealed;
  return <>
    <Facts s={s} />
    {live && step === 'common' && <>
      <CommonHint />
      <div className="lgn-cands" role="radiogroup" aria-label="Число t">
        {CANDIDATES.map(c => (
          <button key={c} type="button" role="radio" aria-checked={s.choice === c}
            className={`sh-card lgn-cand${s.choice === c ? ' is-on' : ''}`}
            onClick={() => dispatch({ type: 'choose', t: c })}>
            <Tex tex={`t = ${c}`} />
          </button>
        ))}
      </div>
    </>}
    {live && (step === 'bpow' || step === 'npow') && <>
      {t.unitBase && s.level === 1 ? <DefinitionHint /> : <FormsHint />}
      <RootPad single input={s.input} revealed={false} dispatch={dispatch}
        label={`${(step === 'bpow' ? t.bForm : t.nForm).tex} = ${t.tTex}^{x},\\ \\ x`} />
    </>}
    {live && step === 'value' && <>
      <ValueHint short={s.steps.length === 1} />
      <RootPad single input={s.input} revealed={false} dispatch={dispatch} label={t.tex} />
    </>}
  </>;
}

export default {
  key: 'lognum',
  title: 'Логарифм числа',
  heroText: 'Восемь уровней по пять заданий, как №16 базового и №7 профильного ЕГЭ. Один приём на всё: основание и аргумент — степени одного числа t, логарифм — показатель аргумента, делённый на показатель основания. К последнему уровню подсказки-шаги уходят, и логарифм считается сразу.',
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS,
  config: LOGNUM_CONFIG,
  ladder, exampleTex, startRound, INSTRUCTIONS, Statement, Board,
  reducer: roundReducer,
  keypad: (s) => (currentStep(s) === 'common' ? null : 'check'),
};
