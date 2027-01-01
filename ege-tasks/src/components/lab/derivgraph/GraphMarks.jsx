import { useMemo } from 'react';
import CoordPlotSVG from '../../shared/CoordPlotSVG';
import { parseCoordPlot, plotGeometry } from '../../../utils/coordPlot';
import { currentStage } from '../../../utils/lab/stageGame';
import './derivgraph.css';

const SIZE = { width: 620, maxHeight: 400 };
const num = (v) => String(Math.round(v * 100) / 100).replace('.', ',').replace('-', '−');

/**
 * Чертёж задания и отметки поверх него (шаг `marks`): shape «piece» — кусок
 * графика между соседними вершинами или нулями, «point» — точка. Нажимается
 * полоса под куском или круг 44 px вокруг точки, с клавиатуры — Tab и пробел.
 */
export default function GraphMarks({ s, dispatch }) {
  const { plot } = s.task;
  const { g, fn } = useMemo(() => {
    const m = parseCoordPlot(plot);
    return { g: plotGeometry(m, SIZE), fn: m.curves[0].fn };
  }, [plot]);
  const st = s.done ? null : currentStage(s);
  // пройденные отметки остаются на рисунке
  const passed = s.task.stages.find((x, i) => x.kind === 'marks' && (s.done || i < s.si));
  const live = st?.kind === 'marks', stage = live ? st : passed;
  const isOn = (it, i) => (live ? s.marks.includes(i) : it.ok);
  const path = (a, b) => Array.from({ length: 33 }, (_, k) => {
    const x = a + ((b - a) * k) / 32, xx = Math.min(Math.max(x, a + 1e-6), b - 1e-6);
    return `${k ? 'L' : 'M'}${g.sx(x).toFixed(1)} ${g.sy(fn(xx)).toFixed(1)}`;
  }).join('');
  const press = (i) => (live && !s.revealed ? {
    role: 'button', tabIndex: 0, 'aria-pressed': s.marks.includes(i),
    onClick: () => dispatch({ type: 'mark', i }),
    onKeyDown: (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); dispatch({ type: 'mark', i }); } },
  } : {});
  return (
    <div className="dg-plot" style={{ maxWidth: g.W }}>
      <CoordPlotSVG spec={plot} width={SIZE.width} maxHeight={SIZE.maxHeight} style={{ display: 'block' }} />
      {stage && (
        <svg className={`dg-marks${live && !s.revealed ? ' is-live' : ''}`} viewBox={`0 0 ${g.W} ${g.H}`} role="group" aria-label="Отметки на графике">
          {stage.items.map((it, i) => (stage.shape === 'piece' ? (
            <g key={i} className={`dg-piece${isOn(it, i) ? ' is-on' : ''}`} {...press(i)} aria-label={`Участок от ${num(it.a)} до ${num(it.b)}`}>
              <rect x={g.sx(it.a)} y="2" width={g.sx(it.b) - g.sx(it.a)} height={g.H - 4} />
              <path d={path(it.a, it.b)} />
            </g>
          ) : (live || it.ok) && (
            <g key={i} className={`dg-point${isOn(it, i) ? ' is-on' : ''}`} {...press(i)} aria-label={`Точка x = ${num(it.x)}`}>
              <circle className="dg-hit" cx={g.sx(it.x)} cy={g.sy(it.y)} r={Math.min(22, g.cell * 0.72)} />
              <circle className="dg-dot" cx={g.sx(it.x)} cy={g.sy(it.y)} r="7" />
            </g>
          )))}
        </svg>
      )}
    </div>
  );
}
