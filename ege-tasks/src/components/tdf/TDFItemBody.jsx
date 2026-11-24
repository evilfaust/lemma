import TdfText from './TdfText';
import TdfDrawing from './TdfDrawing';
import { tdfDrawing, tdfItemLayout } from '../../utils/tdfContent';
import { parseFormulas } from '../../utils/tdfSheet';
import { DrawingPrintContext } from '../shared/drawingPrintContext';

/** Один и тот же блок в редакторе, зоне измерения и на готовом листе. */
export default function TDFItemBody({ item, view = 'etalon', drawingPercent = 35, widthMm = 185, textPt = 12 }) {
  const control = view === 'gaps';
  const drawing = tdfDrawing(item, control);
  const layout = tdfItemLayout(item);
  const percent = layout.drawingPercent || drawingPercent;
  const mode = control ? 'gaps' : 'etalon';
  const hideFormula = control && item.type === 'geometry_formula' && item.formula_control_hidden !== false;
  const textWidth = drawing.exists && layout.position === 'right' ? widthMm * (1 - percent / 100) - 4 : widthMm;
  return (
    <DrawingPrintContext.Provider value={{ widthMm: textWidth, heightMm: 60, letterMm: textPt * 0.3528 * 1.12 }}>
      <div className={`tdfs-item__content${drawing.exists ? ` tdfs-item__content--fig tdfs-item__content--${layout.position}` : ''}`}>
        <div className="tdfs-item__text">
          {item.formulation_md && <TdfText md={item.formulation_md} mode={mode} seed={item.id} />}
          {item.short_notation_md && (
            <div className="tdfs-item__notation">
              {hideFormula
                ? parseFormulas(item.short_notation_md).map((formula, idx) => (
                  <div key={idx} className="tdfs-formula-slot"><TdfText md={formula.lhs} /> <span /></div>
                ))
                : <TdfText md={item.short_notation_md} mode={mode} seed={item.id} />}
            </div>
          )}
        </div>
        {drawing.exists && (
          <div className="tdfs-item__fig" style={{ width: `${percent}%` }}>
            <TdfDrawing item={item} control={control} widthMm={widthMm * percent / 100} textPt={textPt} />
          </div>
        )}
      </div>
    </DrawingPrintContext.Provider>
  );
}
