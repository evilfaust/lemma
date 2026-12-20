import { Tex, speak } from '../trainer/Tex';
import { currentStep, roofMembers, runsOf } from '../../../utils/lab/intervalGame';

const W = 94;               // доля ширины под точки; справа — стрелка оси
const range = (n) => Array.from({ length: n }, (_, i) => i);

/** Пометка корня чётной кратности — восклицательный знак под точкой. */
const MARK = '!';

/**
 * Числовая прямая задания. Что на ней можно нажимать, решает текущий шаг:
 * порядок — точки снимаются; кратность — знак «!»; точки — закраска;
 * знаки и крыши — промежутки; крыши — ещё и «домик» над закрашенной точкой.
 */
export default function NumberLine({ s, dispatch }) {
  const t = s.task, K = t.K;
  const xs = range(K).map(i => ((i + 1) / (K + 1)) * W);
  const step = currentStep(s), D = s.done, R = s.revealed;
  const at = (key) => s.steps.indexOf(key);
  const showCups = s.steps.includes('mult') && (D || s.si >= at('mult'));
  const label = (i, x, key) => (
    <span key={key} className={`ivt-lab${showCups && s.cups[i] ? ' is-low' : ''}`} style={{ left: `${x}%` }}>
      <Tex tex={t.points[i].tex.replace(/\\frac/g, '\\dfrac')} />
    </span>
  );

  const items = [];
  if (step === 'order' && !D) {
    for (let j = 0; j < K; j++) {
      const p = s.placed[j];
      if (p === undefined) { items.push(<span key={`slot${j}`} className="ivt-slot" style={{ left: `${xs[j]}%` }} />); continue; }
      items.push(R
        ? <span key={`pt${j}`} className="ivt-pt is-new" style={{ left: `${xs[j]}%` }} />
        : <button key={`pt${j}`} type="button" className="ivt-pt is-new" style={{ left: `${xs[j]}%` }} aria-label={`Убрать точку ${speak(t.points[p].tex)} с прямой`} onClick={() => dispatch({ type: 'unplace', j })} />);
      items.push(label(p, xs[j], `lab${j}`));
    }
    return <Line items={items} />;
  }

  const showSigns = D || s.si >= at('signs');
  const showRoofs = D || (!s.autoRoofs && s.si >= at('roofs'));
  if (showSigns) {
    const active = !D && !R && (step === 'signs' || step === 'roofs');
    for (let i = 0; i <= K; i++) {
      const a = i ? xs[i - 1] : 0, b = i < K ? xs[i] : W + 2, v = s.signs[i];
      const cls = `ivt-gap ${v === 1 ? 'is-plus' : v === -1 ? 'is-minus' : 'is-empty'}`;
      const style = { left: `${a}%`, width: `calc(${b - a}% - 6px)` };
      const sign = <span className="ivt-sign">{v === 1 ? '+' : v === -1 ? '−' : '?'}</span>;
      const name = `${i ? speak(t.points[i - 1].tex) : 'минус бесконечность'}; ${i < K ? speak(t.points[i].tex) : 'плюс бесконечность'}`;
      items.push(active
        ? <button key={`gap${i}`} type="button" className={cls} style={style}
          aria-label={step === 'signs' ? `Знак на промежутке (${name}): ${v === 1 ? 'плюс' : v === -1 ? 'минус' : 'не задан'}` : `Крыша над промежутком (${name}): ${s.roofI[i] ? 'есть' : 'нет'}`}
          onClick={() => dispatch({ type: step === 'signs' ? 'sign' : 'roof', i })}>{sign}</button>
        : <span key={`gap${i}`} className={cls} style={style}>{sign}</span>);
    }
  }
  if (showRoofs) {
    for (const [p, q] of runsOf(roofMembers(s))) {
      if (p === q && p % 2) {
        const x = xs[(p - 1) / 2];
        items.push(
          <svg key={`tri${p}`} className="ivt-tri" style={{ left: `${x}%` }} viewBox="0 0 24 60" aria-hidden="true">
            <path d="M12 60 L6.5 2 L17.5 2 Z" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
          </svg>,
        );
        continue;
      }
      const xl = p === 0 ? 0 : p % 2 ? xs[(p - 1) / 2] : xs[p / 2 - 1];
      const xr = q === 2 * K ? W + 3 : q % 2 ? xs[(q - 1) / 2] : xs[q / 2];
      const gl = p > 0 && p % 2 === 0 ? 5 : 0, gr = q < 2 * K && q % 2 === 0 ? 5 : 0;
      items.push(<span key={`roof${p}`} className={`ivt-roof${p === 0 ? ' is-open-left' : ''}${q === 2 * K ? ' is-open-right' : ''}`}
        style={{ left: `calc(${xl}% + ${gl}px)`, width: `calc(${xr - xl}% - ${gl + gr}px)` }} />);
    }
  }
  const live = !D && !R;
  for (let i = 0; i < K; i++) {
    const f = s.fills[i];
    const cls = step === 'mult' && !D ? 'is-new' : f === null ? 'is-unset' : f ? 'is-filled' : '';
    if (showCups && s.cups[i]) {
      items.push(<span key={`cup${i}`} className="ivt-even" style={{ left: `${xs[i]}%` }} aria-hidden="true">{MARK}</span>);
    }
    const kind = !live ? null : step === 'mult' ? 'cup' : step === 'fill' ? 'fill' : step === 'roofs' && f ? 'pointRoof' : null;
    const name = speak(t.points[i].tex);
    const aria = kind === 'cup' ? `Знак «!» под точкой ${name}: ${s.cups[i] ? 'есть' : 'нет'}`
      : kind === 'fill' ? `Точка ${name}: ${f === null ? 'не отмечена' : f ? 'закрашена' : 'выколота'}`
        : `Домик над точкой ${name}`;
    items.push(kind
      ? <button key={`pt${i}`} type="button" className={`ivt-pt ${cls}`} style={{ left: `${xs[i]}%` }} aria-label={aria} onClick={() => dispatch({ type: kind, i })} />
      : <span key={`pt${i}`} className={`ivt-pt ${cls}`} style={{ left: `${xs[i]}%` }} />);
    items.push(label(i, xs[i], `lab${i}`));
  }
  return <>
    <Line items={items} />
    {showCups && step !== 'mult' && s.cups.some(Boolean) && (
      <p className="ivt-legend">
        <svg width="44" height="30" viewBox="0 -6 44 30" aria-hidden="true">
          <line x1="0" y1="0" x2="44" y2="0" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="22" cy="0" r="5" className="ivt-ink-fill" />
          <text x="22" y="22" textAnchor="middle" fontWeight="800" fontSize="17" className="ivt-ink-fill">{MARK}</text>
        </svg>
        «!» под точкой — корень чётной кратности: знак через него не меняется
      </p>
    )}
  </>;
}

function Line({ items }) {
  return (
    <div className="ivt-line" role="group" aria-label="Числовая прямая">
      <div className="ivt-axis" />
      <span className="ivt-axis-x"><Tex tex="x" /></span>
      {items}
    </div>
  );
}
