import { api } from '../../services/pocketbase';
import { tdfDrawing } from '../../utils/tdfContent';
import TdfText from './TdfText';
import { DrawingPrintContext } from '../shared/drawingPrintContext';
import './TdfDrawing.css';

/** Исходник наших редакторов имеет приоритет; прежний файл сохраняется. */
export default function TdfDrawing({ item, control = false, maxHeightMm = 60, widthMm = 60, textPt = 12 }) {
  const drawing = tdfDrawing(item, control);
  if (!drawing.exists) return null;
  return (
    <div className="tdf-drawing" style={maxHeightMm ? { '--tdf-drawing-max': `${maxHeightMm}mm` } : undefined}>
      <DrawingPrintContext.Provider value={{ widthMm, heightMm: maxHeightMm, letterMm: textPt * 0.3528 * 1.12 }}>
      {drawing.md
        ? <TdfText md={drawing.md} seed={item.id} />
        : <img src={(control ? item._controlDrawingUrl : item._drawingUrl) || (control ? api.getTdfItemControlDrawingUrl(item) : api.getTdfItemDrawingUrl(item))} alt="Чертёж" />}
      </DrawingPrintContext.Provider>
    </div>
  );
}
