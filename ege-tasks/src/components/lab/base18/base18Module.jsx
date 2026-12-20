// Тренажёр «Числа и неравенства» (ЕГЭ база №18) для общей оболочки
// тренажёров (TrainerShell): уровни, генератор, ход задания, экраны.
import NumberLineSVG from '../../shared/NumberLineSVG';
import {
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS, generateTask, ladder,
} from '../../../utils/lab/base18Trainer';
import { newRound, roundReducer, currentStep, answerCells, BASE18_CONFIG } from '../../../utils/lab/base18Game';
import { LETTERS } from '../../../utils/base18Tasks';
import RootPad from '../trainer/RootPad';
import StepHint from '../trainer/StepHint';
import { Tex } from '../trainer/Tex';
import { RulerLine, ShadeLine } from './Base18Lines';
import './base18.css';

const KIND_WORDS = {
  segments: 'Каждому числу соответствует отрезок, которому оно принадлежит.',
  mvalue: 'Каждому числу соответствует отрезок, которому оно принадлежит.',
  points: 'На прямой отмечены точки A, B, C и D. Каждой точке соответствует одно из чисел.',
  mline: 'На прямой отмечены число m и точки A, B, C и D. Каждой точке соответствует одно из чисел.',
  mnseg: 'На прямой отмечены числа m и n. Каждому числу соответствует отрезок, которому оно принадлежит.',
  mnline: 'На прямой отмечены числа m, n и точки A, B, C и D. Каждой точке соответствует одно из чисел.',
  ineq: 'Каждому неравенству соответствует множество его решений.',
};

const INSTRUCTIONS = {
  estimate: (s) => [
    'Между какими целыми числами лежит число? Нажми на этот отрезок прямой.',
    s.task.kind === 'mnseg' || s.task.kind === 'mnline'
      ? 'Прочитай m и n по рисунку, подставь в выражение и прикинь значение.'
      : s.task.kind === 'mline' || s.task.kind === 'mvalue'
      ? 'Сначала прикинь m, потом подставь его в выражение.'
      : 'Корень — между соседними квадратами, логарифм — между степенями основания, дробь — сколько целых в ней помещается.',
  ],
  bounds: ['Запиши особые точки: где обе части равны и где выражение теряет смысл.', 'У логарифма — граница области определения, у дроби — нуль знаменателя.'],
  shade: ['Отметь решение: какие промежутки входят и какие точки закрашены.', 'Сомневаешься — подставь число из промежутка.'],
  match: (s) => (s.task.kind === 'ineq'
    ? ['Найди это решение в правом столбце.', 'Сравни границы, направления и закрашенные точки.']
    : ['Какая точка на прямой соответствует числу? Нажми на её букву.', 'Сравни с соседними точками того же отрезка.']),
};

function exampleTex(level) {
  return generateTask(level, { taskNo: 0 }).items[0].tex;
}

function startRound(level, run, avoid) {
  const task = generateTask(level, { taskNo: run.taskNo, avoid });
  return { round: newRound(task, level, { streak: run.streak || 0 }), key: task.key };
}

function TargetView({ t, form }) {
  if (t.pieces && form === 'line') return <span className="b18-numline"><NumberLineSVG spec={t.numline} /></span>;
  return <Tex tex={t.tex} />;
}

/** Условие: два столбца и таблица ответа, текущая строка выделена. */
function Statement({ s }) {
  const t = s.task;
  const cells = answerCells(s);
  const byItems = t.lettersOn === 'items';
  const cur = s.done ? -1 : s.row;
  return (
    <div className="b18-task">
      <p className="b18-q">{KIND_WORDS[t.kind]}</p>
      {t.kind === 'mvalue' && <div className="ivt-ineq"><Tex tex={`m = ${t.m.tex}`} /></div>}
      <div className={`b18-cols${byItems ? '' : ' is-points'}`}>
        <ol className="b18-col" aria-label="Левый столбец">
          {byItems
            ? t.items.map((it, i) => (
              <li key={i} className={`${i === cur ? 'is-current' : ''}${s.picks[i] != null ? ' is-done' : ''}`}>
                <b>{LETTERS[i]})</b> <Tex tex={it.tex} />
              </li>
            ))
            : t.targets.map((tg, i) => <li key={i}><b>{LETTERS[i]})</b> <Tex tex={tg.label} /></li>)}
        </ol>
        <ol className="b18-col" aria-label="Правый столбец">
          {byItems
            ? t.targets.map((tg, i) => <li key={i}><b>{i + 1})</b> <TargetView t={tg} form={t.form} /></li>)
            : t.items.map((it, i) => (
              <li key={i} className={`${i === cur ? 'is-current' : ''}${s.picks[i] != null ? ' is-done' : ''}`}>
                <b>{i + 1})</b> <Tex tex={it.tex} />
              </li>
            ))}
        </ol>
      </div>
      <table className="b18-answer" aria-label="Ответ">
        <thead><tr>{LETTERS.map(l => <th key={l}>{l}</th>)}</tr></thead>
        <tbody><tr>{cells.map((c, i) => <td key={i}>{c ?? ''}</td>)}</tr></tbody>
      </table>
    </div>
  );
}

/** Закрашенная и выколотая точка. */
function ShadeHint() {
  return (
    <StepHint figure={(
      <svg width="140" height="48" viewBox="0 0 140 48" aria-hidden="true">
        <rect x="2" y="6" width="34" height="16" rx="3" className="ivt-bg-plus" />
        <rect x="104" y="6" width="34" height="16" rx="3" className="ivt-bg-plus" />
        <line x1="0" y1="24" x2="140" y2="24" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="36" cy="24" r="5" className="ivt-ink-fill" />
        <circle cx="104" cy="24" r="5" className="ivt-hollow" />
        <text x="36" y="44" textAnchor="middle" fontSize="12" className="ivt-muted-fill">⩽, ⩾</text>
        <text x="104" y="44" textAnchor="middle" fontSize="12" className="ivt-muted-fill">&lt;, &gt;</text>
      </svg>
    )}>
      <b>Закрашенная</b> точка входит в решение — знак нестрогий. <b>Выколотая</b> — не входит: знак строгий, или в ней выражение теряет смысл (нуль знаменателя, граница логарифма). Нажатие на точку переключает её.
    </StepHint>
  );
}

function Board({ s, dispatch }) {
  const t = s.task, step = currentStep(s), D = s.done, live = !D && !s.revealed;
  if (D) return null;
  const item = t.items[s.row];
  const rowLabel = t.lettersOn === 'items' ? `${LETTERS[s.row]})` : `${s.row + 1})`;
  // Прямая шага: отметки рисунка (m, n, A–D — кнопками только точки-ответы)
  // и отрезки правого столбца с номерами; масштаб — чтобы влезло всё.
  const lineOf = () => {
    const marks = (t.line?.marks || []).map(mk => {
      const ti = t.targets.findIndex(tg => tg.label === mk.label);
      return { ...mk, target: ti >= 0 ? ti : null };
    });
    const ks = t.targets.every(tg => tg.lo != null) ? t.targets.map(tg => tg.lo) : [];
    const los = [...ks, ...(t.line ? [t.line.lo] : [])], his = [...ks.map(k => k + 1), ...(t.line ? [t.line.hi] : [])];
    return {
      lo: Math.min(...los), hi: Math.max(...his), marks,
      optionNos: ks.length ? new Map(ks.map((k, i) => [k, i + 1])) : undefined,
    };
  };
  return <>
    <div className="b18-current">
      <span className="b18-current-row">{rowLabel}</span>
      <Tex tex={item.tex} />
    </div>
    {(step === 'estimate' || (step === 'match' && t.kind !== 'ineq')) && (() => {
      const L = lineOf();
      return (
        <RulerLine lo={L.lo} hi={L.hi} marks={L.marks} optionNos={L.optionNos}
          est={step === 'estimate' ? s.est : Math.floor(item.v)}
          onPick={step === 'estimate' && live ? (k) => dispatch({ type: 'estimate', k }) : null}
          chosen={step === 'match' ? s.choice : null}
          onChoose={step === 'match' && live ? (i) => dispatch({ type: 'choose', i }) : null} />
      );
    })()}
    {step === 'bounds' && (
      <RootPad roots={s.roots} input={s.rootInput} revealed={s.revealed} dispatch={dispatch}
        addLabel="Добавить точку" emptyHint="Здесь появятся особые точки" />
    )}
    {step === 'shade' && live && item.crit && <ShadeHint />}
    {(step === 'shade' || (step === 'match' && t.kind === 'ineq')) && item.crit && (
      <ShadeLine crit={item.crit} shade={s.shade} live={step === 'shade' && live}
        onGap={(i) => dispatch({ type: 'gap', i })} onPoint={(i) => dispatch({ type: 'point', i })} />
    )}
    {step === 'match' && t.kind === 'ineq' && (
      <div className="b18-options" role="radiogroup" aria-label="Решения из правого столбца">
        {t.targets.map((tg, i) => (
          <button key={i} type="button" role="radio" aria-checked={s.choice === i} disabled={!live}
            className={`sh-card b18-option${s.choice === i ? ' is-on' : ''}`} onClick={() => dispatch({ type: 'choose', i })}>
            <b>{i + 1})</b> <TargetView t={tg} form={t.form} />
          </button>
        ))}
      </div>
    )}
  </>;
}

export default {
  key: 'base18',
  title: 'Числа и неравенства',
  heroText: 'Десять уровней по пять заданий, как №18 базового ЕГЭ: числа и отрезки, точки на прямой, число m, неравенства и их решения. Каждую строку решаешь сам — оценкой или на прямой — и только потом ищешь пару.',
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS,
  config: BASE18_CONFIG,
  ladder, exampleTex, startRound, INSTRUCTIONS, Statement, Board,
  reducer: roundReducer,
  keypad: (s) => (currentStep(s) === 'bounds' ? 'add' : null),
};
