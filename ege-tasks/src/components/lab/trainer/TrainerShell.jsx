import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Alert, Button } from 'antd';
import { LeftOutlined } from '@ant-design/icons';
import { LIVES, currentStep, roundPayload, ratingOf, starsOf, levelsDone } from '../../../utils/lab/trainerGame';
import { Tex, TexText } from './Tex';
import { ROOT_KEYS } from './RootPad';
import '../../student/studentHome.css';
import './trainer.css';

const PRIMARY = { type: 'primary', size: 'large', className: 'sh-btn' };
const MSG_TYPE = { err: 'error', ok: 'success', info: 'info' };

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

function Ladder({ mod }) {
  const rows = useMemo(() => mod.ladder(), [mod]);
  return (
    <div className="sh-card ivt-ladder-wrap">
      <table className="ivt-ladder">
        <thead><tr><th className="ivt-ladder-head">Шаг</th>{mod.LEVELS.map((_, i) => <th key={i}>{i + 1}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, k) => (
            <tr key={r.key}>
              <td className="ivt-ladder-name"><b>{k + 1}</b>{mod.LADDER_LABELS[r.key]}</td>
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

function LevelsScreen({ mod, progress, onStart, onRestart, intro, busy }) {
  const examples = useMemo(() => mod.LEVELS.map((_, i) => mod.exampleTex(i + 1)), [mod]);
  const total = mod.LEVEL_COUNT;
  return <>
    <header className="ivt-hero">
      <h1>{mod.title}</h1>
      <p>{mod.heroText}</p>
      {intro}
    </header>
    <div className="sh-card ivt-kpi">
      <div><span>Рейтинг</span><b>{ratingOf(progress)}</b></div>
      <div><span>Звёзды</span><b>{starsOf(progress)}<small> из {3 * total}</small></b></div>
      <div><span>Уровни</span><b>{levelsDone(progress)}<small> из {total}</small></b></div>
    </div>
    <section className="sh-section">
      <div className="sh-section-head"><h2 className="sh-section-title">Уровни</h2></div>
      <div className="ivt-levels">
        {mod.LEVELS.map((L, i) => {
          const n = i + 1, best = progress?.best?.[n], run = progress?.run?.[n];
          return (
            <div className="ivt-level-wrap" key={n}>
              <button type="button" className="sh-card ivt-level" disabled={busy} onClick={() => onStart(n)}>
                <span className="ivt-level-n">{n}</span>
                <span className="ivt-level-name">{L.name}</span>
                <Stars n={best?.stars || 0} />
                <span className="ivt-level-about">{L.about}</span>
                {examples[i] && <span className="ivt-level-ex">{mod.textLog ? <TexText text={examples[i]} /> : <Tex tex={`\\displaystyle ${examples[i]}`} />}</span>}
                {run ? <span className="ivt-level-run">Продолжить: задание {run.taskNo + 1} из {mod.TASKS_PER_LEVEL} · {run.score} очк.</span>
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
      <Ladder mod={mod} />
      <p className="ivt-foot">На задание — три жизни. После трёх ошибок на шаге тренажёр покажет правильный вариант. Рейтинг — сумма рекордов по уровням, незаконченный уровень можно продолжить.</p>
    </section>
  </>;
}

function GameScreen({ mod, s, dispatch, level, taskNo, run, progress, save, onNext, onLevels }) {
  const step = currentStep(s), L = mod.LEVELS[level - 1], D = s.done;
  const score = (run?.score || 0) + (D && s.result ? s.result.points : 0);
  const instr = mod.INSTRUCTIONS[step];
  const [main, small] = (typeof instr === 'function' ? instr(s) : instr) || [];
  const { Statement, Board } = mod;
  return <>
    <div className="ivt-bar">
      <button type="button" className="sh-more ivt-back" onClick={onLevels}><LeftOutlined /> Уровни</button>
      <div className="ivt-bar-mid">
        <b>Уровень {level} · {L.name}</b>
        <span>Задание {taskNo + 1} из {mod.TASKS_PER_LEVEL} · рейтинг {ratingOf(progress)}</span>
      </div>
      <div className="ivt-bar-stats">
        <div className="ivt-hearts" aria-label={`Жизни: ${s.hearts} из ${LIVES}`}>
          {Array.from({ length: LIVES }, (_, i) => <Heart key={i} on={i < s.hearts} />)}
        </div>
        <div className="ivt-score" aria-label={`Очки: ${score}`}>{score}<small>очк.</small></div>
      </div>
    </div>
    <section className="sh-card ivt-sheet">
      <Statement s={s} dispatch={dispatch} />
      <ol className="ivt-steps" aria-label="Шаги решения">
        {s.steps.map((k, i) => (
          <li key={`${k}${i}`} className={D || i < s.si ? 'is-done' : i === s.si ? 'is-current' : ''} aria-current={!D && i === s.si ? 'step' : undefined}>{mod.STEP_NAMES[k]}</li>
        ))}
      </ol>
      {!D && main && <p className="ivt-instr">{main}{small && <small>{small}</small>}</p>}
      <Board s={s} dispatch={dispatch} />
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

function ResultScreen({ mod, level, result, progress, onLevels, onAgain, onNextLevel }) {
  const { stars } = result;
  return <>
    <div className="ivt-bar"><button type="button" className="sh-more ivt-back" onClick={onLevels}><LeftOutlined /> Уровни</button></div>
    <section className="sh-card ivt-sheet ivt-result">
      <p className="sh-section-title">Уровень {level} · {mod.LEVELS[level - 1].name}</p>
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
        {level < mod.LEVEL_COUNT && <Button {...PRIMARY} onClick={onNextLevel}>Уровень {level + 1}</Button>}
      </div>
    </section>
  </>;
}

/**
 * Тренажёр лаборатории целиком: экран уровней, задание, итоги уровня.
 * Своё у тренажёра — модуль `mod` (уровни, генератор, ход задания, экраны
 * условия и шагов). Хранение — снаружи:
 * onTaskDone(payload) → Promise<{ progress, outcome }> (ошибка с status 409 и
 * response.progress — прогресс изменился в другом месте);
 * onRestart(level) → Promise<progress>.
 */
export default function TrainerShell({ mod, progress, onProgress, onTaskDone, onRestart, intro, onPlaying }) {
  const [screen, setScreen] = useState('levels');
  const [level, setLevel] = useState(1);
  const [taskNo, setTaskNo] = useState(0);
  const [startRun, setStartRun] = useState(null);
  const [round, dispatch] = useReducer(mod.reducer, null);
  const [save, setSave] = useState({ busy: false, done: null, error: '', conflict: false });
  const [levelResult, setLevelResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const recent = useRef([]);
  const submitted = useRef(null);
  const top = useRef(null);

  const scrollTop = () => top.current?.scrollIntoView?.({ block: 'start' });

  const startTask = useCallback((lv, prog) => {
    const run = prog?.run?.[lv] || { taskNo: 0, streak: 0 };
    const { round: next, key } = mod.startRound(lv, run, recent.current.flat());
    recent.current = [...recent.current, key].slice(-3);
    setLevel(lv);
    setTaskNo(run.taskNo);
    setStartRun(run);
    setSave({ busy: false, done: null, error: '', conflict: false });
    submitted.current = null;
    dispatch({ type: 'reset', state: next });
    setScreen('game');
  }, [mod]);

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

  // Числа можно набирать и с клавиатуры компьютера.
  const pad = screen === 'game' && round && !round.done && !round.revealed ? mod.keypad?.(round) : null;
  useEffect(() => {
    if (!pad) return undefined;
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, [contenteditable="true"]')) return;
      let k = e.key;
      if (k === '.') k = ',';
      if (k === 'r' || k === 'R' || k === 'к' || k === 'К') k = '√';
      if (k === 'Backspace') { e.preventDefault(); dispatch({ type: 'rootKey', key: 'bs' }); return; }
      if (k === 'Enter') { e.preventDefault(); dispatch({ type: pad === 'add' ? 'addRoot' : 'check' }); return; }
      if (ROOT_KEYS.includes(k)) { e.preventDefault(); dispatch({ type: 'rootKey', key: k }); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [pad]);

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
        {screen === 'levels' && <LevelsScreen mod={mod} progress={progress} intro={intro} busy={busy} onStart={(n) => { startTask(n, progress); scrollTop(); }} onRestart={restart} />}
        {screen === 'game' && round && (
          <GameScreen mod={mod} s={round} dispatch={dispatch} level={level} taskNo={taskNo} run={startRun} progress={progress}
            save={{ ...save, retry: submit }} onNext={next} onLevels={() => { setScreen('levels'); scrollTop(); }} />
        )}
        {screen === 'result' && levelResult && (
          <ResultScreen mod={mod} level={level} result={levelResult} progress={progress}
            onLevels={() => { setScreen('levels'); scrollTop(); }}
            onAgain={() => { startTask(level, progress); scrollTop(); }}
            onNextLevel={() => { startTask(level + 1, progress); scrollTop(); }} />
        )}
      </div>
    </div>
  );
}
