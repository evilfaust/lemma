// Тренажёр «Свойства логарифмов» (ЕГЭ база №16, профиль №7) для общей
// оболочки тренажёров (TrainerShell): уровни, генератор, ход задания, экраны.
import {
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS, RULE_TEX,
  generateTask, ladder,
} from '../../../utils/lab/logpropTrainer';
import { newRound, roundReducer, currentStage, acceptedChain, LOGPROP_CONFIG } from '../../../utils/lab/logpropGame';
import RootPad from '../trainer/RootPad';
import StepHint from '../trainer/StepHint';
import { Tex } from '../trainer/Tex';
import './logprop.css';

const CHOICE_TEXT = ['Выбери верное продолжение.', 'Неверные варианты — частые ошибки: тренажёр объяснит, в чём она.'];

const INSTRUCTIONS = {
  sum: CHOICE_TEXT,
  power: CHOICE_TEXT,
  base: CHOICE_TEXT,
  spot: ['Найди неверное равенство.', 'Верны три из четырёх — проверь каждое по свойствам.'],
  value: (s) => (s.steps.length === 1 && s.task.chain.length
    ? ['Вычисли значение и набери ответ.', 'Преобразования по свойствам — в уме.']
    : ['Вычисли значение и набери ответ.', 'Можно дробью или десятичной: 3/2 или 1,5.']),
};

const exampleTex = (level) => {
  const t = generateTask(level, { taskNo: 0 });
  return t.kind === 'spot' ? t.lines[0].tex : t.tex;
};

function startRound(level, run, avoid) {
  const task = generateTask(level, { taskNo: run.taskNo, avoid });
  return { round: newRound(task, level, { streak: run.streak || 0 }), key: task.key };
}

function Statement({ s }) {
  const t = s.task;
  if (t.kind === 'spot') return <p className="lgp-q">Найди неверное равенство и исправь его.</p>;
  return (
    <div className="lgp-task">
      <p className="lgp-q">Вычисли:</p>
      <div className="ivt-ineq"><Tex tex={`\\displaystyle ${t.tex}${s.done ? ` = ${t.valueTex}` : ''}`} /></div>
    </div>
  );
}

const Fig = ({ lines }) => (
  <span className="lgp-fig" aria-hidden="true">{lines.map(l => <Tex key={l} tex={l} />)}</span>
);

const HINTS = {
  sum: () => (
    <StepHint figure={<Fig lines={RULE_TEX.sum} />}>
      Основание одно и то же: при сложении логарифмов аргументы <b>умножаются</b>, при вычитании — <b>делятся</b>. Основание не меняется.
    </StepHint>
  ),
  power: () => (
    <StepHint figure={<Fig lines={['k\\log_a x = \\log_a x^{k}', '\\frac{1}{2}\\log_a x = \\log_a \\sqrt{x}']} />}>
      Множитель перед логарифмом становится <b>показателем степени аргумента</b> — и когда логарифм стоит в показателе: <Tex tex="a^{k\log_a b} = a^{\log_a b^{k}}" />.
    </StepHint>
  ),
  base: () => (
    <StepHint figure={<Fig lines={RULE_TEX.base} />}>
      Частное логарифмов с одним основанием — логарифм по <b>новому основанию</b>. В произведении «внутреннее» число <b>сокращается</b>. Степень основания — множитель <Tex tex="\tfrac{1}{k}" />.
    </StepHint>
  ),
  spot: () => (
    <StepHint figure={<Fig lines={[RULE_TEX.sum[0], RULE_TEX.power[0], RULE_TEX.base[0], RULE_TEX.base[2]]} />}>
      Сверь каждое равенство со свойствами. Неверное — ровно одно: потом выберешь, как должно быть.
    </StepHint>
  ),
};

function ValueHint({ s }) {
  const t = s.task;
  const identity = /\^\{(\\frac\{1\}\{2\}|\d)?\\(log|lg)/.test(t.last);
  if (identity) {
    return (
      <StepHint figure={<Fig lines={['a^{\\log_a b} = b']} />}>
        <b>Основное тождество</b>: число в степени «логарифм по тому же основанию» равно аргументу логарифма.
      </StepHint>
    );
  }
  return (
    <StepHint figure={<Fig lines={['\\log_6 36 = \\log_6 6^{2} = 2']} />}>
      {s.steps.length === 1 && t.chain.length ? <>Преобразуй по свойствам в уме, потом посчитай. </> : null}
      Запиши аргумент степенью основания — показатель и есть значение логарифма.
    </StepHint>
  );
}

function Chain({ s }) {
  const lines = acceptedChain(s);
  if (!lines.length) return null;
  return (
    <ol className="lgp-chain" aria-label="Преобразования">
      <li><Tex tex={s.task.tex} /></li>
      {lines.map((l, i) => <li key={i}><Tex tex={`= ${l}`} /></li>)}
    </ol>
  );
}

function Options({ s, st, dispatch }) {
  const lead = st.prefix || (s.si > 0 ? acceptedChain(s).slice(-1)[0] : s.task.tex);
  return <>
    <p className="lgp-lead"><Tex tex={`${lead} =`} /></p>
    <div className="lgp-options" role="radiogroup" aria-label="Варианты продолжения">
      {st.options.map((o, i) => (
        <button key={i} type="button" role="radio" aria-checked={s.choice === i} disabled={s.revealed}
          className={`sh-card lgp-option${s.choice === i ? ' is-on' : ''}${s.revealed && o.ok ? ' is-right' : ''}`}
          onClick={() => dispatch({ type: 'choose', i })}>
          <Tex tex={`= ${o.tex}`} />
        </button>
      ))}
    </div>
  </>;
}

function Lines({ s, dispatch }) {
  return (
    <div className="lgp-options" role="radiogroup" aria-label="Равенства">
      {s.task.lines.map((l, i) => (
        <button key={i} type="button" role="radio" aria-checked={s.choice === i} disabled={s.revealed}
          className={`sh-card lgp-option lgp-line${s.choice === i ? ' is-on' : ''}${s.revealed && !l.ok ? ' is-wrong' : ''}`}
          onClick={() => dispatch({ type: 'choose', i })}>
          <b>{i + 1}</b><Tex tex={l.tex} />
        </button>
      ))}
    </div>
  );
}

function Board({ s, dispatch }) {
  if (s.done) return <Chain s={s} />;
  const st = currentStage(s), live = !s.revealed;
  const Hint = HINTS[st.key];
  return <>
    <Chain s={s} />
    {st.kind === 'spot' && <>{live && <HINTS.spot />}<Lines s={s} dispatch={dispatch} /></>}
    {st.kind === 'choice' && <>
      {st.prefix && <Lines s={{ ...s, choice: s.task.wrong, revealed: true }} dispatch={() => {}} />}
      {live && Hint && <Hint />}
      <Options s={s} st={st} dispatch={dispatch} />
    </>}
    {st.kind === 'value' && live && <>
      <ValueHint s={s} />
      <RootPad single input={s.input} revealed={false} dispatch={dispatch} label={s.task.last} />
    </>}
  </>;
}

export default {
  key: 'logprop',
  title: 'Свойства логарифмов',
  heroText: 'Девять уровней по пять заданий, как №16 базового и №7 профильного ЕГЭ: сумма и разность логарифмов, множитель перед логарифмом, частное и произведение логарифмов, основное тождество. На каждом шаге выбираешь верное продолжение — неверные варианты это частые ошибки, тренажёр объяснит каждую. В конце — «Найди ошибку».',
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS,
  config: LOGPROP_CONFIG,
  ladder, exampleTex, startRound, INSTRUCTIONS, Statement, Board,
  reducer: roundReducer,
  keypad: (s) => (currentStage(s)?.kind === 'value' ? 'check' : null),
};
