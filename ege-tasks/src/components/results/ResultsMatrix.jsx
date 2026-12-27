import { memo } from 'react';
import { cellKind, shortName, solvedOf } from '../../utils/workResults';

const CELL_CLASS = { ok: 'is-ok', bad: 'is-bad', twin: 'is-twin', none: 'is-none' };

/** Пояснение к цветам таблицы. */
export function MatrixLegend() {
  return (
    <div className="wr-legend">
      <span><i className="is-ok" />верно</span>
      <span><i className="is-bad">12</i>ошибка, внутри ответ ученика</span>
      <span><i className="is-twin">12</i>так же ошибся кто-то ещё</span>
      <span><i className="is-none">–</i>нет ответа</span>
    </div>
  );
}

function Cell({ results, row, position, current, dense, onOpen }) {
  const item = row.cells?.[position];
  if (!item) return null;
  const kind = cellKind(results, row, position);
  const text = item.correct ? (item.manual ? item.text : '') : item.text || '–';
  const size = !dense || text.length < 5 ? '' : text.length === 5 ? ' is-l5' : ' is-l6';
  return (
    <button
      type="button"
      className={`wr-cell ${CELL_CLASS[kind]}${size}${current ? ' is-cur' : ''}`}
      onClick={() => onOpen(row, position)}
      title={item.blank ? 'Нет ответа' : item.full?.math ? undefined : item.full?.text}
      aria-label={`${row.name}, задание ${position}: ${item.correct ? 'верно' : item.blank ? 'нет ответа' : `ответ ${item.text}`}`}
    >
      {text}
    </button>
  );
}

/** Таблица «ученик × задание». Имя открывает ученика, номер — задание, клетка — задание с этим учеником. */
function ResultsMatrix({ results, rows, narrow, current, onStudent, onTask, onCell }) {
  const positions = Array.from({ length: results.taskCount }, (_, i) => i + 1);
  const withVariants = results.variants.some((v) => v != null) && results.variants.length > 1;
  const dense = results.taskCount > 12;
  const size = { '--wr-n': results.taskCount, '--wr-lead': withVariants ? '284px' : '254px' };
  return (
    <div className="wr-mx" style={size}>
      <table>
        <thead>
          <tr>
            <th className="wr-nm" scope="col">Решили из {rows.length}</th>
            {withVariants && !narrow && <th className="wr-vr" aria-label="Вариант" />}
            <th className="wr-sc" scope="col" aria-label="Балл" />
            {positions.map((position) => {
              const { solved, of } = solvedOf(results, position);
              return (
                <th key={position} className="wr-cc" scope="col">
                  <button
                    type="button"
                    className={`wr-cn${of && solved / of < 0.5 ? ' is-low' : ''}`}
                    onClick={() => onTask(position)}
                    aria-label={`Задание ${position}, решили ${solved} из ${of}`}
                  >
                    {position}<small>{of ? solved : ''}</small>
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th className="wr-nm" scope="row">
                <button type="button" onClick={() => onStudent(row.attempt)} title={row.name}>
                  {narrow ? shortName(row.name) : row.name}
                </button>
              </th>
              {withVariants && !narrow && (
                <td className="wr-vr" title={row.variant ? `Вариант ${row.variant}` : undefined}>{row.variant ? `В${row.variant}` : ''}</td>
              )}
              <td className="wr-sc" title={row.retried ? `До и после работы над ошибками: ${row.scoreText}` : `${row.score} из ${row.total}`}>
                {row.score}{!narrow && row.pct != null && <small>{row.pct}%</small>}
              </td>
              {positions.map((position) => (
                <td key={position}>
                  <Cell
                    results={results} row={row} position={position} dense={dense || narrow}
                    current={current?.id === row.id && current.position === position} onOpen={onCell}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default memo(ResultsMatrix);
