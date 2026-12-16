import './cutLine.css';

/**
 * Линия отреза между блоками печатного листа: пунктир на всю ширину и ✂.
 * Общая для отрезного листа марафона и экзаменационных билетов — чтобы
 * все листы, которые режут на полосы, выглядели и резались одинаково.
 *
 * Высота полосы — `heightMm` (по умолчанию 5 мм); её же учитывает расчёт
 * раскладки листа, поэтому задаётся inline, а не только в CSS.
 */
export default function CutLine({ heightMm = 5, className = '' }) {
  return (
    <div
      className={`cut-line${className ? ` ${className}` : ''}`}
      style={{ flexBasis: `${heightMm}mm`, height: `${heightMm}mm` }}
      aria-hidden="true"
    >
      <div className="cut-line__dash" />
      <span className="cut-line__icon">✂</span>
      <div className="cut-line__dash" />
    </div>
  );
}
