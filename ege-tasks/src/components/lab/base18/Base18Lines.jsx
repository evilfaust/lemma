import { Tex, speak } from '../trainer/Tex';
import { numTex } from '../../../utils/base18Tasks';

const range = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);

/**
 * Прямая с целыми засечками (масштаб настоящий): отрезки [k; k + 1] —
 * кнопки для оценки, отметки m и A–D — как на рисунке задания. onPick(k) —
 * выбор отрезка; onChoose(i) — выбор точки (отметки с `target`).
 * optionNos — номера правого столбца над отрезками-ответами (k → номер).
 */
export function RulerLine({ lo, hi, marks = [], est = null, onPick, chosen = null, onChoose, optionNos }) {
  const pct = (v) => 3 + ((v - lo) / (hi - lo)) * 91;
  return (
    <div className="ivt-line b18-ruler" role="group" aria-label="Числовая прямая">
      <div className="ivt-axis" />
      <span className="ivt-axis-x"><Tex tex="x" /></span>
      {range(lo, hi).map(k => {
        const no = optionNos?.get(k);
        const cls = `b18-seg${est === k ? ' is-on' : ''}${no ? ' is-option' : ''}`;
        const style = { left: `${pct(k)}%`, width: `${pct(k + 1) - pct(k)}%` };
        const label = no ? <span className="b18-seg-no">{no}</span> : null;
        return onPick
          ? <button key={k} type="button" className={cls} style={style} aria-pressed={est === k}
            aria-label={`Отрезок от ${speak(numTex(k))} до ${speak(numTex(k + 1))}`} onClick={() => onPick(k)}>{label}</button>
          : <span key={k} className={cls} style={style}>{label}</span>;
      })}
      {range(lo, hi + 1).map(v => (
        <span key={`t${v}`}>
          <span className="b18-tick" style={{ left: `${pct(v)}%` }} />
          <span className="ivt-lab" style={{ left: `${pct(v)}%` }}><Tex tex={numTex(v)} /></span>
        </span>
      ))}
      {marks.map((mk, i) => {
        const style = { left: `${pct(mk.v)}%` };
        const pick = onChoose && mk.target != null;
        const on = chosen != null && chosen === mk.target;
        return (
          <span key={`m${i}`}>
            <span className={`b18-dot${mk.label === 'm' ? ' is-m' : ''}${on ? ' is-on' : ''}`} style={style} />
            {pick
              ? <button type="button" className={`b18-mark${on ? ' is-on' : ''}`} style={style} aria-pressed={on}
                aria-label={`Точка ${mk.label}`} onClick={() => onChoose(mk.target)}><Tex tex={mk.label} /></button>
              : <span className={`b18-mark${mk.label === 'm' ? ' is-m' : ''}`} style={style}><Tex tex={mk.label} /></span>}
          </span>
        );
      })}
    </div>
  );
}

/**
 * Прямая для решения неравенства: особые точки на равных расстояниях,
 * промежутки и точки — кнопки «входит / не входит».
 */
export function ShadeLine({ crit, shade, live, onGap, onPoint }) {
  const n = crit.length;
  const xs = crit.map((_, i) => ((i + 1) / (n + 1)) * 94);
  const at = (i) => (i < 0 ? 0 : i >= n ? 96 : xs[i]);
  return (
    <div className="ivt-line b18-shade" role="group" aria-label="Решение на числовой прямой">
      <div className="ivt-axis" />
      <span className="ivt-axis-x"><Tex tex="x" /></span>
      {shade.gaps.map((g, i) => {
        const a = at(i - 1), b = at(i);
        const cls = `ivt-gap b18-gap ${g === true ? 'is-in' : g === false ? 'is-out' : 'is-empty'}`;
        const style = { left: `${a}%`, width: `calc(${b - a}% - 6px)` };
        const sign = <span className="ivt-sign">{g === true ? 'да' : g === false ? 'нет' : '?'}</span>;
        const name = `${i === 0 ? 'минус бесконечность' : speak(numTex(crit[i - 1]))}; ${i === n ? 'плюс бесконечность' : speak(numTex(crit[i]))}`;
        return live
          ? <button key={`g${i}`} type="button" className={cls} style={style}
            aria-label={`Промежуток (${name}): ${g === true ? 'входит в решение' : g === false ? 'не входит' : 'не отмечен'}`}
            onClick={() => onGap(i)}>{sign}</button>
          : <span key={`g${i}`} className={cls} style={style}>{sign}</span>;
      })}
      {shade.gaps.map((g, i) => (g ? <span key={`h${i}`} className="b18-hatch" style={{ left: `${at(i - 1)}%`, width: `${at(i) - at(i - 1)}%` }} /> : null))}
      {crit.map((r, i) => {
        const style = { left: `${xs[i]}%` };
        const cls = `ivt-pt${shade.pts[i] ? ' is-filled' : ''}`;
        return (
          <span key={`p${i}`}>
            {live
              ? <button type="button" className={cls} style={style} aria-pressed={!!shade.pts[i]}
                aria-label={`Точка ${speak(numTex(r))}: ${shade.pts[i] ? 'входит' : 'выколота'}`} onClick={() => onPoint(i)} />
              : <span className={cls} style={style} />}
            <span className="ivt-lab" style={style}><Tex tex={numTex(r)} /></span>
          </span>
        );
      })}
    </div>
  );
}
