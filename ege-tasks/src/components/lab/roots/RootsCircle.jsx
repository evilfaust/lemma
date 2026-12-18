import { Tex, speak } from '../trainer/Tex';
import { piTex } from '../../../utils/trig/angles';
import { GRID, kAngle, shortTex } from '../../../utils/lab/rootsTrainer';

const SIZE = 360;
const C = SIZE / 2;
const R = 118;
const AXES = [0, 6, 12, 18];

/** «Точка 5π/6» для экранного диктора. */
export const speakAngle = (r) => speak(shortTex(piTex(r)).replace(/\\pi/g, 'π'));

const at = (k, r = R) => {
  const t = (k * Math.PI) / 12;
  return [C + r * Math.cos(t), C - r * Math.sin(t)];
};

function Label({ k, r, tex, className = '' }) {
  const [x, y] = at(k, r);
  const W = 62, H = 30;
  return (
    <foreignObject x={x - W / 2} y={y - H / 2} width={W} height={H} className={`rc-label ${className}`}>
      <div xmlns="http://www.w3.org/1999/xhtml"><Tex tex={shortTex(tex)} /></div>
    </foreignObject>
  );
}

/** Дуга от a против часовой стрелки до b (индексы сетки). */
function arcPath(a, b) {
  const steps = ((b - a) % GRID + GRID) % GRID;
  const [x1, y1] = at(a), [x2, y2] = at(b);
  return `M ${x1} ${y1} A ${R} ${R} 0 ${steps > GRID / 2 ? 1 : 0} 0 ${x2} ${y2}`;
}

/**
 * Единичная окружность тренажёра: 24 точки через π/12.
 * series — точки серий (отмеченные учеником или известные), chosen — точки
 * на дуге, arc — [начало, конец] или [начало], labels — подписывать точки
 * серий, arcLabels — {lo, hi} подписи концов отрезка, numbers — номера
 * корней у точек. onTap(k) — нажатие (tappable(k) — какие точки нажимаются).
 */
export default function RootsCircle({
  series = [], chosen = [], arc = [], labels = false, arcLabels = null, numbers = null,
  onTap = null, tappable = () => true,
}) {
  const axisLabels = AXES.filter(k => !(labels && series.includes(k)));
  return (
    <svg className="rc-circle" viewBox={`0 0 ${SIZE} ${SIZE}`} role="group" aria-label="Единичная окружность">
      <line className="rc-axis" x1={C - R - 22} y1={C} x2={C + R + 22} y2={C} />
      <line className="rc-axis" x1={C} y1={C + R + 22} x2={C} y2={C - R - 22} />
      <circle className="rc-ring" cx={C} cy={C} r={R} />
      {arc.length === 2 && <path className="rc-arc" d={arcPath(arc[0], arc[1])} />}
      {axisLabels.map(k => <Label key={`a${k}`} k={k} r={R + 24} tex={piTex(kAngle(k))} className="is-axis" />)}
      {labels && series.map(k => <Label key={`s${k}`} k={k} r={R + 26} tex={piTex(kAngle(k))} />)}
      {arcLabels && arc.length === 2 && <>
        <Label k={arc[0]} r={R - 34} tex={arcLabels.lo} className="is-arc" />
        <Label k={arc[1]} r={R - 34} tex={arcLabels.hi} className="is-arc" />
      </>}
      {[...Array(GRID).keys()].map(k => {
        const [x, y] = at(k);
        const isSeries = series.includes(k), isChosen = chosen.includes(k);
        const isEnd = arc.includes(k);
        const cls = `rc-pt${isSeries ? ' is-series' : ''}${isChosen ? ' is-chosen' : ''}${isEnd ? ' is-end' : ''}`;
        const live = onTap && tappable(k);
        const name = `Точка ${speakAngle(kAngle(k))}`;
        return (
          <g key={k}>
            <circle className={cls} cx={x} cy={y} r={isSeries || isChosen ? 7 : 3.5} />
            {isEnd && <circle className="rc-end" cx={x} cy={y} r={11} />}
            {live && (
              <circle
                className="rc-hit" cx={x} cy={y} r={13} role="button" tabIndex={0}
                aria-label={name} aria-pressed={isSeries || isChosen || isEnd}
                onClick={() => onTap(k)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTap(k); } }}
              />
            )}
          </g>
        );
      })}
      {numbers && numbers.map((k, i) => {
        const [x, y] = at(k, R - 16);
        return <text key={`n${i}`} className="rc-num" x={x} y={y} dy="0.35em" textAnchor="middle">{i + 1}</text>;
      })}
    </svg>
  );
}
