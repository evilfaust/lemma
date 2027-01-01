import { Tex } from './Tex';

// Рисунок тренажёра на карточке: что именно ученик делает. Цвет темы —
// currentColor; чертежи считаются, а не рисуются на глаз.
const W = 160, H = 120;
const Svg = ({ children }) => <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">{children}</svg>;
const Dot = ({ x, y, open }) => <circle cx={x} cy={y} r="4.5" className={open ? 'tf-open' : 'tf-dot'} />;

/** Ломаная по функции: f от a до b, перевод в пиксели — px, py. */
function curve(f, a, b, px, py, n = 60) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const x = a + ((b - a) * i) / n;
    return `${i ? 'L' : 'M'}${px(x).toFixed(1)} ${py(f(x)).toFixed(1)}`;
  }).join(' ');
}

// (x + 1,5)·x·(x − 1,5): знаки − + − +
function Interval() {
  const px = (x) => 80 + x * 28, py = (y) => 66 - y * 17;
  const roots = [-1.5, 0, 1.5];
  return (
    <Svg>
      <rect className="tf-soft" x={px(-1.5)} y="26" width={px(0) - px(-1.5)} height="40" />
      <rect className="tf-soft" x={px(1.5)} y="26" width={W - 8 - px(1.5)} height="40" />
      <path className="tf-line is-thin" d={curve(x => (x + 1.5) * x * (x - 1.5), -1.76, 1.76, px, py)} />
      <line className="tf-axis" x1="6" y1="66" x2="154" y2="66" />
      {roots.map((r, i) => <Dot key={r} x={px(r)} y={66} open={i !== 1} />)}
      {['−', '+', '−', '+'].map((s, i) => <text key={i} className="tf-sign" x={[22, 59, 101, 138][i]} y="106">{s}</text>)}
    </Svg>
  );
}

// x³ − 3x: максимум в −1, минимум в 1; снизу — знаки производной
function Extremum() {
  const px = (x) => 80 + x * 30, py = (y) => 44 - y * 13;
  return (
    <Svg>
      <line className="tf-dash" x1={px(-1)} y1={py(2)} x2={px(-1)} y2="94" />
      <line className="tf-dash" x1={px(1)} y1={py(-2)} x2={px(1)} y2="94" />
      <path className="tf-line" d={curve(x => x ** 3 - 3 * x, -2.08, 2.08, px, py)} />
      <Dot x={px(-1)} y={py(2)} /><Dot x={px(1)} y={py(-2)} />
      <line className="tf-axis" x1="6" y1="94" x2="154" y2="94" />
      {['+', '−', '+'].map((s, i) => <text key={i} className="tf-sign is-small" x={[28, 80, 132][i]} y="112">{s}</text>)}
    </Svg>
  );
}

function Base18() {
  const px = (v) => 20 + (v - 1) * 40;
  const nums = [['√2', Math.SQRT2], ['√7', Math.sqrt(7)], ['3,7', 3.7]];
  return (
    <Svg>
      <line className="tf-axis" x1="6" y1="70" x2="154" y2="70" />
      {[1, 2, 3, 4].map(v => <g key={v}><line className="tf-axis" x1={px(v)} y1="64" x2={px(v)} y2="76" /><text className="tf-num" x={px(v)} y="94">{v}</text></g>)}
      {nums.map(([t, v]) => <g key={t}><Dot x={px(v)} y={70} /><text className="tf-label" x={px(v)} y="50">{t}</text></g>)}
    </Svg>
  );
}

// sin x = 1/2 на отрезке [π/2; 3π/2]: подходит только 5π/6
function Roots() {
  const R = 44, cx = 80, cy = 60, dx = R * Math.cos(Math.PI / 6), y = cy - R / 2;
  return (
    <Svg>
      <line className="tf-axis is-thin" x1={cx - 60} y1={cy} x2={cx + 60} y2={cy} />
      <line className="tf-axis is-thin" x1={cx} y1="6" x2={cx} y2="114" />
      <circle className="tf-ring" cx={cx} cy={cy} r={R} />
      <path className="tf-line is-thick" d={`M${cx} ${cy - R}A${R} ${R} 0 0 0 ${cx} ${cy + R}`} />
      <line className="tf-dash" x1={cx - dx} y1={y} x2={cx + dx} y2={y} />
      <Dot x={cx - dx} y={y} /><Dot x={cx + dx} y={y} open />
    </Svg>
  );
}

/** График y = log₂ x и прямая y = 2: корень 4 или решения log₂ x < 2. */
function LogGraph({ solve }) {
  const px = (x) => 26 + x * 23, py = (y) => 74 - y * 22;
  return (
    <Svg>
      {solve && <rect className="tf-soft" x={px(0)} y="12" width={px(4) - px(0)} height="96" />}
      <line className="tf-axis is-thin" x1="8" y1={py(0)} x2="154" y2={py(0)} />
      <line className="tf-axis is-thin" x1={px(0)} y1="8" x2={px(0)} y2="112" />
      <line className="tf-dash" x1={px(0)} y1={py(2)} x2="152" y2={py(2)} />
      <line className="tf-dash" x1={px(4)} y1={py(2)} x2={px(4)} y2={py(0)} />
      <path className="tf-line" d={curve(x => Math.log2(x), 0.36, 5.4, px, py)} />
      {solve
        ? <><line className="tf-line is-thick" x1={px(0)} y1={py(0)} x2={px(4)} y2={py(0)} /><Dot x={px(0)} y={py(0)} open /><Dot x={px(4)} y={py(0)} open /></>
        : <><Dot x={px(4)} y={py(2)} /><Dot x={px(4)} y={py(0)} /></>}
      <text className="tf-num" x={px(4)} y={py(0) + 20}>4</text>
    </Svg>
  );
}

const Formula = ({ top, bottom }) => (
  <div className="tf-formula" aria-hidden="true"><Tex tex={top} /><Tex tex={bottom} className="is-sub" /></div>
);

// Касательная к параболе: производная — её наклон
function DerivGraph() {
  const px = (x) => 62 + x * 30, py = (y) => 92 - y * 15, f = (x) => x * x, k = 2.4, x0 = 1.2;
  const line = (x) => f(x0) + k * (x - x0);
  return (
    <Svg>
      <line className="tf-axis is-thin" x1="8" y1={py(0)} x2="154" y2={py(0)} />
      <line className="tf-axis is-thin" x1={px(0)} y1="8" x2={px(0)} y2="112" />
      <path className="tf-line" d={curve(f, -1.5, 2.3, px, py)} />
      <line className="tf-dash" x1={px(0.15)} y1={py(line(0.15))} x2={px(2.8)} y2={py(line(2.8))} />
      <line className="tf-dash" x1={px(x0)} y1={py(f(x0))} x2={px(x0)} y2={py(0)} />
      <Dot x={px(x0)} y={py(f(x0))} />
      <text className="tf-label" x="132" y="84">f′ &gt; 0</text>
    </Svg>
  );
}

// Навстречу: два участника и таблица в одну строку
function WordProb() {
  return (
    <Svg>
      <line className="tf-axis" x1="14" y1="40" x2="146" y2="40" />
      <Dot x={14} y={40} /><Dot x={146} y={40} />
      <path className="tf-line" d="M24 26H64M56 19L65 26L56 33" />
      <path className="tf-line" d="M136 26H96M104 19L95 26L104 33" />
      {[['x', 35], ['t', 80], ['S', 125]].map(([t, x]) => (
        <g key={t}><rect className={t === 'x' ? 'tf-soft' : 'tf-none'} x={x - 22.5} y="66" width="45" height="34" /><rect className="tf-ring" x={x - 22.5} y="66" width="45" height="34" /><text className={t === 'x' ? 'tf-label' : 'tf-num'} x={x} y="88">{t}</text></g>
      ))}
    </Svg>
  );
}

// 2ˣ = 4: горизонталь и корень
function ExpGraph() {
  const px = (x) => 66 + x * 27, py = (y) => 98 - y * 16;
  return (
    <Svg>
      <line className="tf-axis is-thin" x1="8" y1={py(0)} x2="154" y2={py(0)} />
      <line className="tf-axis is-thin" x1={px(0)} y1="8" x2={px(0)} y2="112" />
      <line className="tf-dash" x1="10" y1={py(4)} x2="150" y2={py(4)} />
      <line className="tf-dash" x1={px(2)} y1={py(4)} x2={px(2)} y2={py(0)} />
      <path className="tf-line" d={curve(x => 2 ** x, -2, 2.42, px, py)} />
      <Dot x={px(2)} y={py(4)} /><Dot x={px(2)} y={py(0)} />
      <text className="tf-num" x={px(2)} y={py(0) + 17}>2</text>
    </Svg>
  );
}

const FIGURES = {
  derivgraph: <DerivGraph />,
  wordprob: <WordProb />,
  trigeq: <Formula top="\cos x = \tfrac{1}{2}" bottom="x = \pm\tfrac{\pi}{3} + 2\pi n" />,
  expeq: <ExpGraph />,
  expsub: <Formula top="t = 3^x > 0" bottom="9^x - 4\cdot 3^x + 3 = 0" />,
  interval: <Interval />,
  extremum: <Extremum />,
  base18: <Base18 />,
  roots: <Roots />,
  lognum: <Formula top="\log_2 8 = 3" bottom="2^3 = 8" />,
  logprop: <Formula top="\log_6 4 + \log_6 9" bottom="=\log_6 36 = 2" />,
  logeq: <LogGraph />,
  logineq: <LogGraph solve />,
  logeq13: <Formula top="t = \log_2 x" bottom="t^2 - 3t + 2 = 0" />,
  logineq15: <Formula top="\log_a f > \log_a g" bottom="(a-1)(f-g) > 0" />,
};

/** Рисунок по ключу тренажёра; новому тренажёру рисунок добавляют сюда же (сторож — labTrainerTeacher.test.jsx). */
export default function TrainerFigure({ trainer }) { return FIGURES[trainer] || null; }
export const FIGURE_KEYS = Object.keys(FIGURES);
