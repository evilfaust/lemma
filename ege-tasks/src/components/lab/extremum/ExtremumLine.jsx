import { Tex, speak } from '../trainer/Tex';
import { currentStep, stepPassed } from '../../../utils/lab/extremumGame';

const W = 94;               // доля ширины под точки; справа — стрелка оси
const MARK = { max: 'max', min: 'min' };

/**
 * Числовая прямая задания «Исследование функции»: нули производной, граница
 * области определения, выколотые точки, отрезок. Что можно нажимать, решает
 * шаг: знаки — промежутки; экстремумы — нули производной; точка — нули и
 * концы отрезка.
 */
export default function ExtremumLine({ s, dispatch }) {
  const t = s.task, n = t.points.length;
  const step = currentStep(s), D = s.done, live = !D && !s.revealed;
  const xs = t.points.map((_, i) => ((i + 1) / (n + 1)) * W);
  const at = (i) => (i < 0 ? 0 : i >= n ? W + 2 : xs[i]);
  const showMarks = t.kind === 'point' && (step === 'extrema' || stepPassed(s, 'extrema'));
  const showPick = t.kind === 'segment' && (step === 'pick' || stepPassed(s, 'pick'));
  const items = [];

  if (t.hasBound) {
    items.push(<span key="out" className="ext-out" style={{ width: `${xs[0]}%` }} aria-hidden="true" />);
  }
  if (t.seg) {
    const ia = t.points.findIndex(p => p.end === 'a'), ib = t.points.findIndex(p => p.end === 'b');
    items.push(<span key="seg" className="ext-seg" style={{ left: `${xs[ia]}%`, width: `${xs[ib] - xs[ia]}%` }} aria-hidden="true" />);
    items.push(<span key="ba" className="ext-bracket is-a" style={{ left: `${xs[ia]}%` }} aria-hidden="true" />);
    items.push(<span key="bb" className="ext-bracket is-b" style={{ left: `${xs[ib]}%` }} aria-hidden="true" />);
  }

  const activeGaps = live && step === 'signs';
  t.gaps.forEach((g, k) => {
    const a = at(g.from), b = at(g.to), v = s.signs[k];
    const cls = `ivt-gap ${v === 1 ? 'is-plus' : v === -1 ? 'is-minus' : 'is-empty'}`;
    const style = { left: `${a}%`, width: `calc(${b - a}% - 6px)` };
    const sign = (
      <span className="ivt-sign ext-sign">
        {v === 1 ? '+' : v === -1 ? '−' : '?'}
        {v ? <span className="ext-arrow" aria-hidden="true">{v === 1 ? '↗' : '↘'}</span> : null}
      </span>
    );
    const name = `${g.from >= 0 ? speak(t.points[g.from].tex) : 'минус бесконечность'}; ${g.to < n ? speak(t.points[g.to].tex) : 'плюс бесконечность'}`;
    items.push(activeGaps
      ? <button key={`gap${k}`} type="button" className={cls} style={style}
        aria-label={`Знак производной на промежутке (${name}): ${v === 1 ? 'плюс' : v === -1 ? 'минус' : 'не задан'}`}
        onClick={() => dispatch({ type: 'sign', i: k })}>{sign}</button>
      : <span key={`gap${k}`} className={cls} style={style}>{sign}</span>);
  });

  t.points.forEach((p, i) => {
    const x = xs[i], name = speak(p.tex);
    const style = { left: `${x}%` };
    const pickable = p.end || p.kind === 'crit';
    let kind = null;
    if (live && step === 'extrema' && p.kind === 'crit') kind = 'mark';
    if (live && step === 'pick' && pickable) kind = 'pick';
    const picked = showPick && s.pick === i;
    const cls = [
      'ivt-pt', 'ext-pt', `is-${p.kind}`,
      p.kind === 'crit' || (p.kind === 'bound' && p.closed) ? 'is-filled' : '',
      p.kind === 'end' ? 'is-tick' : '',
      picked ? 'is-picked' : '',
    ].filter(Boolean).join(' ');
    const aria = kind === 'mark'
      ? `Точка ${name}: ${s.marks[i] === 'max' ? 'максимум' : s.marks[i] === 'min' ? 'минимум' : 'без отметки'}`
      : `Точка ${name}${p.end ? `, ${p.end === 'a' ? 'левый' : 'правый'} конец отрезка` : ''}${picked ? ': выбрана' : ''}`;
    items.push(kind
      ? <button key={`pt${i}`} type="button" className={cls} style={style} aria-label={aria}
        onClick={() => dispatch(kind === 'mark' ? { type: 'mark', i } : { type: 'pick', i })} />
      : <span key={`pt${i}`} className={cls} style={style} />);
    items.push(
      <span key={`lab${i}`} className={`ivt-lab${p.kind === 'end' || p.end ? ' is-end' : ''}`} style={style}>
        <Tex tex={p.tex.replace(/\\frac/g, '\\dfrac')} />
      </span>,
    );
    if (showMarks && s.marks[i]) {
      items.push(<span key={`mk${i}`} className={`ext-mark is-${s.marks[i]}`} style={style}>{MARK[s.marks[i]]}</span>);
    }
  });

  return (
    <div className="ivt-line ext-line" role="group" aria-label="Числовая прямая: знаки производной">
      <div className="ivt-axis" />
      <span className="ivt-axis-x"><Tex tex="x" /></span>
      {items}
    </div>
  );
}
