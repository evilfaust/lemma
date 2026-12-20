// Тренажёр «Метод интервалов» для общей оболочки тренажёров (TrainerShell):
// уровни, генератор, ход задания и экраны условия и шагов.
import { Button } from 'antd';
import {
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS, generateTask, ladder,
} from '../../../utils/lab/intervalTrainer';
import {
  ANSWER_KEYS, answerValues, tokenTex, answerTex, newRound, roundReducer, currentStep, INTERVAL_CONFIG,
} from '../../../utils/lab/intervalGame';
import NumberLine from './NumberLine';
import RootPad from '../trainer/RootPad';
import StepHint from '../trainer/StepHint';
import { Tex, speak } from '../trainer/Tex';

const INSTRUCTIONS = {
  roots: ['Найди корни всех множителей числителя и знаменателя и запиши каждый.', 'Набери число и нажми «Добавить корень». Примеры: 3 · −2/5 · √7 · 1+√2. У трёхчлена без корней записывать нечего.'],
  order: ['Нажимай на корни по порядку — слева направо.', 'Чтобы убрать точку с прямой, нажми на неё.'],
  mult: ['Отметь корни чётной кратности: нажми на точку, и под ней появится знак «!». Нечётные оставь без пометки.', 'Если корень есть и в числителе, и в знаменателе, сложи показатели: (x−2)³ сверху и (x−2) снизу дают кратность 3 + 1 = 4.'],
  fill: ['Нажимай на точки: закрашенная входит в ответ, выколотая — нет.'],
  signs: ['Нажимай на промежутки и ставь знак выражения: «+» или «−».'],
  roofs: ['Поставь крыши над промежутками, которые входят в ответ: нажми на промежуток.', 'Закрашенную точку, которая входит в ответ отдельно, отметь нажатием на неё — над ней появится «домик».'],
  answer: ['Запиши ответ, собирая его из кнопок.', 'Промежуток: (a; b] · отдельные точки: {a; b} · объединение: ∪ · пустое множество: ∅'],
};

/** Пример для карточки уровня: дробь покороче. */
function exampleTex(level) {
  let best = null, width = Infinity;
  for (let i = 0; i < 60; i++) {
    const t = generateTask(level, { d: 0, taskNo: 0 });
    const w = t.tex.length + (t.hasDenom ? 0 : 40);
    if (w < width) { best = t; width = w; }
    if (t.hasDenom && w < 70) break;
  }
  return best?.tex || null;
}

function startRound(level, run, avoid) {
  const task = generateTask(level, { d: run.taskNo / (TASKS_PER_LEVEL - 1), taskNo: run.taskNo, avoid });
  return { round: newRound(task, level, { streak: run.streak || 0 }), key: task.points.map(p => p.v) };
}

function AnswerInput({ s, dispatch }) {
  const t = s.task, editable = !s.done && !s.revealed;
  return <>
    <div className="ivt-answer" aria-live="polite">
      <Tex tex={answerTex(s.tokens, t)} />
      {editable && <span className="ivt-caret" />}
    </div>
    {editable && (
      <div className="ivt-answer-keys">
        <div className="ivt-key-row">
          {ANSWER_KEYS.map((k, i) => (
            <Button key={i} size="large" className="ivt-key" onClick={() => dispatch({ type: 'token', token: k })}><Tex tex={tokenTex(k, t)} /></Button>
          ))}
        </div>
        <div className="ivt-key-row">
          {answerValues(t.K).map((k, i) => (
            <Button key={i} size="large" className="ivt-key is-value" onClick={() => dispatch({ type: 'token', token: k })}><Tex tex={tokenTex(k, t)} /></Button>
          ))}
        </div>
        <div className="ivt-key-row">
          <Button onClick={() => dispatch({ type: 'backspace' })}>⌫ Стереть</Button>
          <Button type="text" onClick={() => dispatch({ type: 'clear' })}>Очистить</Button>
        </div>
      </div>
    )}
  </>;
}

function CupHint() {
  return (
    <StepHint figure={(
      <svg width="150" height="58" viewBox="0 0 150 58" aria-hidden="true">
        <rect x="2" y="6" width="34" height="20" rx="3" className="ivt-bg-minus" /><text x="19" y="21" textAnchor="middle" fontWeight="700" fontSize="16" className="ivt-fg-minus">−</text>
        <rect x="42" y="6" width="34" height="20" rx="3" className="ivt-bg-plus" /><text x="59" y="21" textAnchor="middle" fontWeight="700" fontSize="16" className="ivt-fg-plus">+</text>
        <rect x="80" y="6" width="32" height="20" rx="3" className="ivt-bg-plus" /><text x="96" y="21" textAnchor="middle" fontWeight="700" fontSize="16" className="ivt-fg-plus">+</text>
        <rect x="118" y="6" width="30" height="20" rx="3" className="ivt-bg-plus" /><text x="133" y="21" textAnchor="middle" fontWeight="700" fontSize="16" className="ivt-fg-plus">+</text>
        <line x1="0" y1="28" x2="150" y2="28" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="39" cy="28" r="4.5" className="ivt-hollow" />
        <circle cx="115" cy="28" r="4.5" className="ivt-hollow" />
        <text x="115" y="47" textAnchor="middle" fontWeight="800" fontSize="16" className="ivt-ink-fill">!</text>
        <text x="39" y="52" textAnchor="middle" fontSize="11" className="ivt-muted-fill">нечётная</text>
        <text x="115" y="57" textAnchor="middle" fontSize="11" className="ivt-muted-fill">чётная</text>
      </svg>
    )}>
      <b>Знак «!»</b> — пометка корня чётной кратности. Через такую точку знак выражения <b>не меняется</b>, через точку без «!» — меняется. Это пригодится на шаге «Знаки».
    </StepHint>
  );
}

function Statement({ s }) {
  return <div className="ivt-ineq"><Tex tex={`\\displaystyle ${s.task.tex}`} /></div>;
}

function Board({ s, dispatch }) {
  const step = currentStep(s), D = s.done;
  return <>
    {!D && step === 'mult' && <CupHint />}
    {step === 'roots' && !D
      ? <RootPad roots={s.roots} input={s.rootInput} revealed={s.revealed} dispatch={dispatch} />
      : <NumberLine s={s} dispatch={dispatch} />}
    {step === 'order' && !D && (
      <div className="ivt-tray">
        {s.tray.filter(i => !s.placed.includes(i)).map(i => (
          <Button key={i} size="large" className="ivt-chip" aria-label={speak(s.task.points[i].tex)} disabled={s.revealed}
            onClick={() => dispatch({ type: 'place', i })}><Tex tex={s.task.points[i].tex} /></Button>
        ))}
      </div>
    )}
    {(step === 'answer' || D) && <AnswerInput s={s} dispatch={dispatch} />}
  </>;
}

export default {
  key: 'interval',
  title: 'Метод интервалов',
  heroText: 'Десять уровней по пять заданий. Задания каждый раз новые и внутри уровня постепенно усложняются.',
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_KEYS, STEP_NAMES, LADDER_LABELS,
  config: INTERVAL_CONFIG,
  ladder, exampleTex, startRound, INSTRUCTIONS, Statement, Board,
  reducer: roundReducer,
  keypad: (s) => (currentStep(s) === 'roots' ? 'add' : null),
};
