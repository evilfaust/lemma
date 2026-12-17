import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  LEVELS, LEVEL_COUNT, TASKS_PER_LEVEL, STEP_NAMES, LADDER_LABELS, generateTask, ladder,
} from '../../../utils/lab/intervalTrainer';
import {
  LIVES, ANSWER_KEYS, answerValues, tokenTex, answerTex, newRound, roundReducer, currentStep,
  roundPayload, ratingOf, starsOf, levelsDone, parseRoot,
} from '../../../utils/lab/intervalGame';
import { Alert, Button } from 'antd';
import { LeftOutlined } from '@ant-design/icons';
import NumberLine from './NumberLine';
import { Tex, TexText, speak } from './Tex';
import '../../student/studentHome.css';
import './trainer.css';

const INSTRUCTIONS = {
  roots: ['Найди корни всех множителей числителя и знаменателя и запиши каждый.', 'Набери число и нажми «Добавить корень». Примеры: 3 · −2/5 · √7 · 1+√2. У трёхчлена без корней записывать нечего.'],
  order: ['Нажимай на корни по порядку — слева направо.', 'Чтобы убрать точку с прямой, нажми на неё.'],
  mult: ['Отметь корни чётной кратности: нажми на точку, и под ней появится чашечка. Нечётные оставь без пометки.', 'Если корень есть и в числителе, и в знаменателе, сложи показатели: (x−2)³ сверху и (x−2) снизу дают кратность 3 + 1 = 4.'],
  fill: ['Нажимай на точки: закрашенная входит в ответ, выколотая — нет.'],
  signs: ['Нажимай на промежутки и ставь знак выражения: «+» или «−».'],
  roofs: ['Поставь крыши над промежутками, которые входят в ответ: нажми на промежуток.', 'Закрашенную точку, которая входит в ответ отдельно, отметь нажатием на неё — над ней появится «домик».'],
  answer: ['Запиши ответ, собирая его из кнопок.', 'Промежуток: (a; b] · отдельные точки: {a; b} · объединение: ∪ · пустое множество: ∅'],
};

const PRIMARY = { type: 'primary', size: 'large', className: 'sh-btn' };
const MSG_TYPE = { err: 'error', ok: 'success', info: 'info' };

const ROOT_KEYS = ['7', '8', '9', '/', '√', '4', '5', '6', ',', '-', '1', '2', '3', '+', 'bs', '0'];
const keyLabel = (k) => (k === '-' ? '−' : k === 'bs' ? '⌫' : k);

const Stars = ({ n, label }) => (
  <span className="ivt-stars" aria-label={label ?? `${n} из 3 звёзд`}>
    {'★'.repeat(n)}<span className="is-off">{'★'.repeat(3 - n)}</span>
  </span>
);

const Heart = ({ on }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.2 0 3.6 1.2 5.3 3.2 1.7-2 3.1-3.2 5.3-3.2 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z"
      fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

/** Пример для карточки уровня: дробь покороче. */
function exampleTask(level) {
  let best = null, width = Infinity;
  for (let i = 0; i < 60; i++) {
    const t = generateTask(level, { d: 0, taskNo: 0 });
    const w = t.tex.length + (t.hasDenom ? 0 : 40);
    if (w < width) { best = t; width = w; }
    if (t.hasDenom && w < 70) break;
  }
  return best;
}

function Ladder() {
  const rows = useMemo(() => ladder(), []);
  return (
    <div className="sh-card ivt-ladder-wrap">
      <table className="ivt-ladder">
        <thead><tr><th className="ivt-ladder-head">Шаг</th>{LEVELS.map((_, i) => <th key={i}>{i + 1}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, k) => (
            <tr key={r.key}>
              <td className="ivt-ladder-name"><b>{k + 1}</b>{LADDER_LABELS[r.key]}</td>
              {r.cells.map((c, i) => (
                <td key={i} className={`ivt-cell is-${c}${c === 'self' && i + 1 === r.from && r.from > 1 ? ' is-first' : ''}`}
                  title={`Уровень ${i + 1}: ${c === 'self' ? 'делаешь сам' : c === 'auto' ? 'делается автоматически' : 'не нужно'}`} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ivt-ladder-key">
        <span><i className="is-self" />делаешь сам</span>
        <span><i className="is-auto" />делается автоматически</span>
        <span>столбцы — номера уровней; новый шаг обведён рамкой</span>
      </div>
    </div>
  );
}

function LevelsScreen({ progress, onStart, onRestart, intro, busy }) {
  const examples = useMemo(() => LEVELS.map((_, i) => exampleTask(i + 1)), []);
  return <>
    <header className="ivt-hero">
      <h1>Метод интервалов</h1>
      <p>Десять уровней по пять заданий. Задания каждый раз новые и внутри уровня постепенно усложняются.</p>
      {intro}
    </header>
    <div className="sh-card ivt-kpi">
      <div><span>Рейтинг</span><b>{ratingOf(progress)}</b></div>
      <div><span>Звёзды</span><b>{starsOf(progress)}<small> из {3 * LEVEL_COUNT}</small></b></div>
      <div><span>Уровни</span><b>{levelsDone(progress)}<small> из {LEVEL_COUNT}</small></b></div>
    </div>
    <section className="sh-section">
      <div className="sh-section-head"><h2 className="sh-section-title">Уровни</h2></div>
      <div className="ivt-levels">
      {LEVELS.map((L, i) => {
        const n = i + 1, best = progress?.best?.[n], run = progress?.run?.[n];
        return (
          <div className="ivt-level-wrap" key={n}>
            <button type="button" className="sh-card ivt-level" disabled={busy} onClick={() => onStart(n)}>
              <span className="ivt-level-n">{n}</span>
              <span className="ivt-level-name">{L.name}</span>
              <Stars n={best?.stars || 0} />
              <span className="ivt-level-about">{L.about}</span>
              {examples[i] && <span className="ivt-level-ex"><Tex tex={`\\displaystyle ${examples[i].tex}`} /></span>}
              {run ? <span className="ivt-level-run">Продолжить: задание {run.taskNo + 1} из {TASKS_PER_LEVEL} · {run.score} очк.</span>
                : best ? <span className="ivt-level-best">Рекорд: {best.score} очк.</span> : null}
            </button>
            {run && <button type="button" className="sh-more ivt-restart" disabled={busy} onClick={() => onRestart(n)}>Начать уровень заново</button>}
          </div>
        );
      })}
      </div>
    </section>
    <section className="sh-section">
      <div className="sh-section-head"><h2 className="sh-section-title">Что делаешь на каждом уровне</h2></div>
      <Ladder />
      <p className="ivt-foot">На задание — три жизни. После трёх ошибок на шаге тренажёр покажет правильный вариант. Рейтинг — сумма рекордов по уровням, незаконченный уровень можно продолжить.</p>
    </section>
  </>;
}

function RootsInput({ s, dispatch }) {
  const R = s.revealed;
  const parsed = s.rootInput ? parseRoot(s.rootInput) : null;
  return (
    <div className="ivt-roots">
      <div className="ivt-roots-list">
        {s.roots.length ? s.roots.map((r, i) => (
          <span className="ivt-root-chip" key={`${r.tex}${i}`}>
            <Tex tex={`x=${r.tex}`} />
            {!R && <Button type="text" size="small" aria-label={`Убрать корень ${speak(r.tex)}`} onClick={() => dispatch({ type: 'removeRoot', i })}>×</Button>}
          </span>
        )) : <span className="ivt-hint">Здесь появятся записанные корни</span>}
      </div>
      {!R && <>
        <div className="ivt-root-display" aria-live="polite">
          <Tex tex="x=" />
          {s.rootInput ? (parsed ? <Tex tex={parsed.tex} /> : <span className="ivt-raw">{s.rootInput.replace(/-/g, '−')}</span>) : <span className="ivt-caret" />}
        </div>
        <div className="ivt-root-keys">
          {ROOT_KEYS.map(k => (
            <Button key={k} size="large" className="ivt-key" aria-label={k === 'bs' ? 'Стереть' : keyLabel(k)}
              onClick={() => dispatch({ type: 'rootKey', key: k })}>{keyLabel(k)}</Button>
          ))}
          <Button size="large" type="primary" className="ivt-key is-add" onClick={() => dispatch({ type: 'addRoot' })}>Добавить корень</Button>
        </div>
      </>}
    </div>
  );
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
    <div className="ivt-cup-hint">
      <svg width="150" height="58" viewBox="0 0 150 58" aria-hidden="true">
        <rect x="2" y="6" width="34" height="20" rx="3" className="ivt-bg-minus" /><text x="19" y="21" textAnchor="middle" fontWeight="700" fontSize="16" className="ivt-fg-minus">−</text>
        <rect x="42" y="6" width="34" height="20" rx="3" className="ivt-bg-plus" /><text x="59" y="21" textAnchor="middle" fontWeight="700" fontSize="16" className="ivt-fg-plus">+</text>
        <rect x="80" y="6" width="32" height="20" rx="3" className="ivt-bg-plus" /><text x="96" y="21" textAnchor="middle" fontWeight="700" fontSize="16" className="ivt-fg-plus">+</text>
        <rect x="118" y="6" width="30" height="20" rx="3" className="ivt-bg-plus" /><text x="133" y="21" textAnchor="middle" fontWeight="700" fontSize="16" className="ivt-fg-plus">+</text>
        <line x1="0" y1="28" x2="150" y2="28" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="39" cy="28" r="4.5" className="ivt-hollow" />
        <path d="M102 28 A13 13 0 0 0 128 28" fill="none" className="ivt-ink" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="115" cy="28" r="4.5" className="ivt-hollow" />
        <text x="39" y="52" textAnchor="middle" fontSize="11" className="ivt-muted-fill">нечётная</text>
        <text x="115" y="56" textAnchor="middle" fontSize="11" className="ivt-muted-fill">чётная</text>
      </svg>
      <span><b>Чашечка</b> — пометка корня чётной кратности. Через такую точку знак выражения <b>не меняется</b>, через точку без чашечки — меняется. Это пригодится на шаге «Знаки».</span>
    </div>
  );
}

function GameScreen({ s, dispatch, level, taskNo, run, progress, save, onNext, onLevels }) {
  const step = currentStep(s), L = LEVELS[level - 1], D = s.done;
  const score = (run?.score || 0) + (D && s.result ? s.result.points : 0);
  const [main, small] = INSTRUCTIONS[step] || [];
  return <>
    <div className="ivt-bar">
      <button type="button" className="sh-more ivt-back" onClick={onLevels}><LeftOutlined /> Уровни</button>
      <div className="ivt-bar-mid">
        <b>Уровень {level} · {L.name}</b>
        <span>Задание {taskNo + 1} из {TASKS_PER_LEVEL} · рейтинг {ratingOf(progress)}</span>
      </div>
      <div className="ivt-bar-stats">
        <div className="ivt-hearts" aria-label={`Жизни: ${s.hearts} из ${LIVES}`}>
          {Array.from({ length: LIVES }, (_, i) => <Heart key={i} on={i < s.hearts} />)}
        </div>
        <div className="ivt-score" aria-label={`Очки: ${score}`}>{score}<small>очк.</small></div>
      </div>
    </div>
    <section className="sh-card ivt-sheet">
      <div className="ivt-ineq"><Tex tex={`\\displaystyle ${s.task.tex}`} /></div>
      <ol className="ivt-steps" aria-label="Шаги решения">
        {s.steps.map((k, i) => (
          <li key={k} className={D || i < s.si ? 'is-done' : i === s.si ? 'is-current' : ''} aria-current={!D && i === s.si ? 'step' : undefined}>{STEP_NAMES[k]}</li>
        ))}
      </ol>
      {!D && main && <p className="ivt-instr">{main}{small && <small>{small}</small>}</p>}
      {!D && step === 'mult' && <CupHint />}
      {step === 'roots' && !D ? <RootsInput s={s} dispatch={dispatch} /> : <NumberLine s={s} dispatch={dispatch} />}
      {step === 'order' && !D && (
        <div className="ivt-tray">
          {s.tray.filter(i => !s.placed.includes(i)).map(i => (
            <Button key={i} size="large" className="ivt-chip" aria-label={speak(s.task.points[i].tex)} disabled={s.revealed}
              onClick={() => dispatch({ type: 'place', i })}><Tex tex={s.task.points[i].tex} /></Button>
          ))}
        </div>
      )}
      {(step === 'answer' || D) && <AnswerInput s={s} dispatch={dispatch} />}
      <div key={`${s.si}-${s.hearts}`} className={`ivt-msg${s.msg?.kind === 'err' ? ' is-shake' : ''}`} role="status">
        {s.msg && <Alert type={MSG_TYPE[s.msg.kind] || 'info'} message={<TexText text={s.msg.text} />} />}
        {D && save.error && <Alert type="error" showIcon message={save.error} />}
      </div>
      <div className="ivt-actions">
        {D ? (
          save.error && !save.conflict
            ? <Button {...PRIMARY} onClick={save.retry}>Сохранить ещё раз</Button>
            : save.conflict
              ? <Button {...PRIMARY} onClick={onLevels}>К уровням</Button>
              : <Button {...PRIMARY} loading={save.busy} disabled={!save.busy && !save.done} onClick={onNext}>
                {save.busy ? 'Сохраняю…' : save.done?.outcome.levelDone ? 'Итоги уровня' : 'Следующее задание'}
              </Button>
        ) : s.revealed
          ? <Button {...PRIMARY} onClick={() => dispatch({ type: 'next' })}>Дальше</Button>
          : <Button {...PRIMARY} onClick={() => dispatch({ type: 'check' })}>Проверить</Button>}
      </div>
    </section>
  </>;
}

function ResultScreen({ level, result, progress, onLevels, onAgain, onNextLevel }) {
  const { stars } = result;
  return <>
    <div className="ivt-bar"><button type="button" className="sh-more ivt-back" onClick={onLevels}><LeftOutlined /> Уровни</button></div>
    <section className="sh-card ivt-sheet ivt-result">
      <p className="sh-section-title">Уровень {level} · {LEVELS[level - 1].name}</p>
      <div className="ivt-result-stars"><Stars n={stars} /></div>
      <h2>{stars === 3 ? 'Отлично!' : stars === 2 ? 'Хорошо!' : 'Уровень пройден'}</h2>
      <dl>
        <div><dt>Очки</dt><dd>{result.score}</dd></div>
        <div><dt>Ошибки</dt><dd>{result.errors}</dd></div>
        <div><dt>Рекорд уровня</dt><dd>{result.record}</dd></div>
        <div><dt>Рейтинг</dt><dd>{ratingOf(progress)}</dd></div>
      </dl>
      {result.newBest && <p className="ivt-new-best">Новый рекорд уровня — рейтинг вырос.</p>}
      <div className="ivt-actions is-center">
        <Button size="large" className="sh-btn" onClick={onAgain}>Пройти ещё раз</Button>
        {level < LEVEL_COUNT && <Button {...PRIMARY} onClick={onNextLevel}>Уровень {level + 1}</Button>}
      </div>
    </section>
  </>;
}

/**
 * Тренажёр целиком. Хранение — снаружи:
 * onTaskDone(payload) → Promise<{ progress, outcome }> (ошибка с status 409 и
 * response.progress — прогресс изменился в другом месте);
 * onRestart(level) → Promise<progress>.
 */
export default function IntervalTrainer({ progress, onProgress, onTaskDone, onRestart, intro, onPlaying }) {
  const [screen, setScreen] = useState('levels');
  const [level, setLevel] = useState(1);
  const [taskNo, setTaskNo] = useState(0);
  const [startRun, setStartRun] = useState(null);
  const [round, dispatch] = useReducer(roundReducer, null);
  const [save, setSave] = useState({ busy: false, done: null, error: '', conflict: false });
  const [levelResult, setLevelResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const recent = useRef([]);
  const submitted = useRef(null);
  const top = useRef(null);

  const scrollTop = () => top.current?.scrollIntoView?.({ block: 'start' });

  const startTask = useCallback((lv, prog) => {
    const run = prog?.run?.[lv] || { taskNo: 0, streak: 0 };
    const task = generateTask(lv, { d: run.taskNo / (TASKS_PER_LEVEL - 1), taskNo: run.taskNo, avoid: recent.current.flat() });
    recent.current = [...recent.current, task.points.map(p => p.v)].slice(-3);
    setLevel(lv);
    setTaskNo(run.taskNo);
    setStartRun(run);
    setSave({ busy: false, done: null, error: '', conflict: false });
    submitted.current = null;
    dispatch({ type: 'reset', state: newRound(task, lv, { streak: run.streak || 0 }) });
    setScreen('game');
  }, []);

  const submit = useCallback(async () => {
    if (!round?.done) return;
    setSave({ busy: true, done: null, error: '', conflict: false });
    try {
      const out = await onTaskDone(roundPayload(round, taskNo));
      onProgress?.(out.progress);
      setSave({ busy: false, done: out, error: '', conflict: false });
    } catch (e) {
      if (e?.status === 409) {
        if (e.response?.progress) onProgress?.(e.response.progress);
        setSave({ busy: false, done: null, error: 'Прогресс уже изменился на другом устройстве. Вернись к уровням — продолжим с сохранённого места.', conflict: true });
      } else {
        setSave({ busy: false, done: null, error: 'Не удалось сохранить результат. Проверь интернет и попробуй ещё раз.', conflict: false });
      }
    }
  }, [round, taskNo, onTaskDone, onProgress]);

  // Задание решено — результат сохраняется один раз.
  useEffect(() => {
    if (round?.done && submitted.current !== round) {
      submitted.current = round;
      submit();
    }
  }, [round, submit]);

  // Пока задание решается, страницу не перезагружаем (обновление приложения).
  const playing = screen === 'game' && !!round && !round.done;
  useEffect(() => { onPlaying?.(playing); }, [playing, onPlaying]);

  // Корни можно набирать и с клавиатуры компьютера.
  useEffect(() => {
    if (screen !== 'game' || !round || round.done || round.revealed || currentStep(round) !== 'roots') return undefined;
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, [contenteditable="true"]')) return;
      let k = e.key;
      if (k === '.') k = ',';
      if (k === 'r' || k === 'R' || k === 'к' || k === 'К') k = '√';
      if (k === 'Backspace') { e.preventDefault(); dispatch({ type: 'rootKey', key: 'bs' }); return; }
      if (k === 'Enter') { e.preventDefault(); dispatch({ type: 'addRoot' }); return; }
      if (ROOT_KEYS.includes(k)) { e.preventDefault(); dispatch({ type: 'rootKey', key: k }); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [screen, round]);

  const restart = async (lv) => {
    setBusy(true);
    try { const p = await onRestart(lv); onProgress?.(p); startTask(lv, p); scrollTop(); }
    finally { setBusy(false); }
  };

  const next = () => {
    const out = save.done;
    if (!out) return;
    if (out.outcome.levelDone) { setLevelResult(out.outcome.levelDone); setScreen('result'); }
    else startTask(level, out.progress);
    scrollTop();
  };

  return (
    <div className="ivt" ref={top}>
      <div className="ivt-wrap">
        {screen === 'levels' && <LevelsScreen progress={progress} intro={intro} busy={busy} onStart={(n) => { startTask(n, progress); scrollTop(); }} onRestart={restart} />}
        {screen === 'game' && round && (
          <GameScreen s={round} dispatch={dispatch} level={level} taskNo={taskNo} run={startRun} progress={progress}
            save={{ ...save, retry: submit }} onNext={next} onLevels={() => { setScreen('levels'); scrollTop(); }} />
        )}
        {screen === 'result' && levelResult && (
          <ResultScreen level={level} result={levelResult} progress={progress}
            onLevels={() => { setScreen('levels'); scrollTop(); }}
            onAgain={() => { startTask(level, progress); scrollTop(); }}
            onNextLevel={() => { startTask(level + 1, progress); scrollTop(); }} />
        )}
      </div>
    </div>
  );
}
