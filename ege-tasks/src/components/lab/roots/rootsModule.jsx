// Тренажёр «Отбор корней на окружности» (ЕГЭ профиль №13 б) для общей
// оболочки тренажёров (TrainerShell): уровни, генератор, ход задания, экраны.
import {
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS, generateTask, ladder, kAngle,
} from '../../../utils/lab/rootsTrainer';
import { newRound, roundReducer, currentStep, ROOTS_CONFIG } from '../../../utils/lab/rootsGame';
import { piTex } from '../../../utils/trig/angles';
import { Tex } from '../trainer/Tex';
import StepHint from '../trainer/StepHint';
import RootsCircle from './RootsCircle';
import './roots.css';

const INSTRUCTIONS = {
  series: ['Отметь на окружности точки, которые дают серии корней.', 'Подставь n = 0, 1, 2… — точки начнут повторяться через полный оборот.'],
  arc: ['Отметь дугу отрезка: нажми на его начало, потом на конец.', 'Сначала найди на окружности точку начала отрезка, потом — точку конца.'],
  pick: ['Выбери точки серий, которые лежат на дуге.', 'Концы отрезка ему принадлежат.'],
  values: ['Назови корень каждой точки на дуге.', 'Считай от начала отрезка против часовой стрелки: точка та же, но корень — с нужным оборотом.'],
};

function exampleTex(level) {
  const t = generateTask(level, { taskNo: 0 });
  return `${t.famTex};\\ ${t.seg.tex}`;
}

function startRound(level, run, avoid) {
  const task = generateTask(level, { taskNo: run.taskNo, avoid });
  return { round: newRound(task, level, { streak: run.streak || 0 }), key: task.key };
}

function Statement({ s }) {
  const t = s.task;
  return (
    <div className="rc-task">
      {t.eqTex
        ? <p className="rc-q">Уравнение <Tex tex={t.eqTex} /> имеет корни (пункт а):</p>
        : <p className="rc-q">Корни уравнения:</p>}
      <div className="ivt-ineq rc-series"><Tex tex={t.famTex} /></div>
      <p className="rc-q">Отберите корни, принадлежащие отрезку <Tex tex={t.seg.tex} />.</p>
      {s.done && <p className="rc-answer">б) <Tex tex={t.answerTex} /></p>}
    </div>
  );
}

/** Отрезок на окружности: дуга от начала против часовой стрелки до конца. */
function ArcHint() {
  return (
    <StepHint figure={(
      <svg width="96" height="80" viewBox="0 0 96 80" aria-hidden="true">
        <line x1="14" y1="40" x2="82" y2="40" stroke="currentColor" strokeWidth="1" opacity="0.4" />
        <line x1="48" y1="6" x2="48" y2="74" stroke="currentColor" strokeWidth="1" opacity="0.4" />
        <circle cx="48" cy="40" r="28" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M48 68 A28 28 0 0 0 48 12" fill="none" className="rc-arc" style={{ strokeWidth: 6 }} />
        <path d="M54 8 L47 12 L54 16" fill="none" className="ivt-ink" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="48" cy="68" r="4.5" className="ivt-ink-fill" />
        <circle cx="48" cy="12" r="4.5" className="ivt-ink-fill" />
        <text x="58" y="78" fontSize="11" className="ivt-muted-fill">начало</text>
        <text x="58" y="9" fontSize="11" className="ivt-muted-fill">конец</text>
      </svg>
    )}>
      Отрезок на окружности — <b>дуга от начала против часовой стрелки</b> до конца: угол растёт. Целые обороты не видны:
      {' '}<Tex tex="\tfrac{5\pi}{2} = \tfrac{\pi}{2} + 2\pi" /> — та же точка, что <Tex tex="\tfrac{\pi}{2}" />.
    </StepHint>
  );
}

function Board({ s, dispatch }) {
  const t = s.task, step = currentStep(s), live = !s.done && !s.revealed;
  if (s.done) return null;
  const si = (key) => s.steps.indexOf(key);
  const passed = (key) => !s.steps.includes(key) || si(key) < s.si;
  const series = step === 'series' ? s.marks : t.pts;
  const chosen = step === 'pick' ? s.chosen : passed('pick') ? t.roots.map(r => r.k) : [];
  const arc = s.arc;
  const tap = live && step !== 'values' ? (k) => dispatch({ type: 'tap', k }) : null;
  return <>
    <div className="rc-board">
      <RootsCircle
        series={series} chosen={chosen} arc={arc}
        labels={passed('series')}
        arcLabels={passed('arc') ? { lo: piTex(t.seg.lo), hi: piTex(t.seg.hi) } : null}
        numbers={step === 'values' ? t.roots.map(r => r.k) : null}
        onTap={tap}
        tappable={(k) => (step === 'pick' ? t.pts.includes(k) : true)}
      />
    </div>
    {step === 'arc' && live && <ArcHint />}
    {step === 'arc' && (
      <p className="rc-hint">{arc.length === 0 ? 'Нажми на начало отрезка.' : arc.length === 1 ? 'Теперь — на конец отрезка.' : 'Дуга отмечена. Новое нажатие начнёт её заново.'}</p>
    )}
    {step === 'values' && (
      <ol className="rc-values" aria-label="Корни на отрезке">
        {t.roots.map((r, i) => (
          <li key={i}>
            <span className="rc-values-pt"><b>{i + 1}</b> точка <Tex tex={piTex(kAngle(r.k))} /></span>
            <span className="rc-values-opts" role="radiogroup" aria-label={`Корень для точки ${i + 1}`}>
              {r.options.map((o, oi) => (
                <button key={oi} type="button" role="radio" aria-checked={s.values[i] === oi} disabled={!live}
                  className={`sh-card rc-opt${s.values[i] === oi ? ' is-on' : ''}`}
                  onClick={() => dispatch({ type: 'value', i, v: oi })}>
                  <Tex tex={piTex(o)} />
                </button>
              ))}
            </span>
          </li>
        ))}
      </ol>
    )}
  </>;
}

export default {
  key: 'roots',
  title: 'Отбор корней на окружности',
  heroText: 'Восемь уровней по пять заданий, как пункт б) №13 профильного ЕГЭ: серии корней и отрезок. Точки серий, дугу отрезка и точки на ней отмечаешь на окружности сам, потом называешь каждый корень с нужным оборотом.',
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS,
  config: ROOTS_CONFIG,
  ladder, exampleTex, startRound, INSTRUCTIONS, Statement, Board,
  reducer: roundReducer,
  keypad: () => null,
};
