import { Alert, Button } from 'antd';
import { plural } from '../../../utils/todayDesk';

const NAMES_SHOWN = 6;

/**
 * Что подсвечено в сетке после «Внести» из «За мной»: у кого и сколько пустых
 * клеток, в порядке журнала. missing — `classJournal.missingCells`; hasTotal — среди колонок есть
 * части экзамена, их можно закрыть одним «Итогом».
 */
export default function JournalGapsBar({ missing, students, hasTotal, onClose }) {
  const empty = [...missing.values()].flat();
  const cells = empty.length;
  const names = students.map((s) => {
    const n = empty.filter((x) => x.id === s.id).length;
    return n > 1 ? `${s.name || 'без имени'} (${n})` : n && (s.name || 'без имени');
  }).filter(Boolean);
  const rest = names.length - NAMES_SHOWN;
  return (
    <Alert
      type={cells ? 'warning' : 'success'}
      showIcon
      style={{ marginBottom: 12 }}
      message={cells
        ? `Без отметки ${cells} ${plural(cells, 'клетка', 'клетки', 'клеток')}: ${names.slice(0, NAMES_SHOWN).join(', ')}${rest > 0 ? ` и ещё ${rest}` : ''}`
        : 'Пустых клеток не осталось'}
      description={cells
        ? `Они подсвечены. Не сдавал — поставьте «н» или «—»${hasTotal ? '; если выставить «Итог», части можно не заполнять' : ''}.`
        : undefined}
      action={<Button size="small" onClick={onClose}>{cells ? 'Убрать подсветку' : 'Закрыть'}</Button>}
    />
  );
}
