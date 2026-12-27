import { memo, useCallback, useRef, useState } from 'react';
import { flagOf, heatLevel, percentOf } from '../../utils/resultsHeat';
import { cellLabel, taskOf, topicOf } from '../../utils/workResults';
import { AnswerText, GivenText, RowHead } from './resultParts';

const MARK = { slip: '!', hard: '★' };

/** Пояснение к цветам карты. */
export function HeatLegend({ heat }) {
  return (
    <div className="wr-legend is-heat">
      <span><i className="is-ok" />верно</span>
      <span><i className="is-miss" />ошибка</span>
      <span><i className="is-blank" />нет ответа</span>
      {heat.slips.length > 0 && <span><i className="is-miss">{MARK.slip}</i>неожиданно не решил</span>}
      {heat.hard.length > 0 && <span><i className="is-ok">{MARK.hard}</i>решил трудное</span>}
    </div>
  );
}

// Подсказка у клетки: на карте нет чисел, поэтому ответ нужен сразу, без паузы.
function Tip({ tip, results, heat }) {
  const { position, variant, left, top } = tip || {};
  const row = tip?.row ? heat.rows.find((r) => r.id === tip.row) : null;
  const item = row?.cells?.[position];
  const column = (variant ? heat.variants.find((v) => String(v.variant) === variant) : heat)?.columns.get(position);
  if (!column || (tip.row && !item)) return null;
  const { solved, of } = column;
  const topic = topicOf(results, position);
  const right = row && taskOf(results, position, row.variant)?.right;
  const flag = row && flagOf(heat, row, position);
  return (
    <div className="wr-tip" style={{ left, top }} aria-hidden="true">
      <b>{row ? row.name : variant ? `Вариант ${variant}` : 'Весь класс'}</b>
      <span>№ {position}{topic ? ` · ${topic}` : ''}</span>
      {item && (
        <span>
          {item.blank ? 'Нет ответа' : <>{item.correct ? 'Верно: ' : 'Ответ: '}<GivenText item={item} /></>}
          {!item.correct && right && <>, верный: <AnswerText value={right} /></>}
        </span>
      )}
      <span>{flag === 'slip' ? 'Неожиданно не решил: справились' : flag === 'hard' ? 'Решил трудное: справились' : 'Решили'} {solved} из {of}</span>
    </div>
  );
}

const Grid = memo(function Grid({ results, heat, narrow, currentId, currentPosition, onStudent, onTask, onCell, onHover }) {
  const { rows, positions } = heat;
  const withVariants = results.variants.some((v) => v != null) && results.variants.length > 1;
  const share = (line, position, open, label) => {
    const cell = line.get(position);
    const pct = percentOf(cell);
    return pct == null ? null : (
      <button type="button" className={`wr-hs is-h${heatLevel(cell)}`} onClick={open} aria-label={`${label}, задание ${position}: решили ${cell.solved} из ${cell.of}`}>
        {pct}
      </button>
    );
  };
  return (
    <div className="wr-mx is-heat" style={{ '--wr-n': positions.length, '--wr-lead': withVariants ? '284px' : '254px' }}>
      <table aria-label="Тепловая карта" onMouseOver={onHover} onFocus={onHover}>
        <thead>
          <tr>
            <th className="wr-nm" scope="col">Задание</th>
            {withVariants && !narrow && <th className="wr-vr" aria-label="Вариант" />}
            <th className="wr-sc" scope="col" aria-label="Результат" />
            {positions.map((position) => (
              <th key={position} className="wr-cc" scope="col">
                <button type="button" className="wr-cn" onClick={() => onTask(position)} aria-label={`Задание ${position}`}>{position}</button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="wr-hsum">
          <tr>
            <th className="wr-nm" scope="row">Решили, %</th>
            {withVariants && !narrow && <td className="wr-vr" />}
            <td className="wr-sc">{results.summary.avg == null ? '' : `${results.summary.avg}%`}</td>
            {positions.map((position) => (
              <td key={position} data-position={position}>{share(heat.columns, position, () => onTask(position), 'Весь класс')}</td>
            ))}
          </tr>
          {heat.variants.map((v) => (
            <tr key={v.variant}>
              <th className="wr-nm is-sub" scope="row">{narrow ? `Вар. ${v.variant}` : `Вариант ${v.variant}, ${v.count} чел.`}</th>
              {withVariants && !narrow && <td className="wr-vr" />}
              <td className="wr-sc is-sub">{v.pct == null ? '' : `${v.pct}%`}</td>
              {positions.map((position) => (
                <td key={position} data-position={position} data-variant={v.variant}>
                  {share(v.columns, position, () => onTask(position, null, v.variant), `Вариант ${v.variant}`)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <RowHead row={row} narrow={narrow} withVariants={withVariants} onStudent={onStudent} />
              {positions.map((position) => {
                const item = row.cells?.[position];
                if (!item) return <td key={position} />;
                const flag = flagOf(heat, row, position);
                const current = row.id === currentId && position === currentPosition;
                return (
                  <td key={position} data-position={position} data-row={row.id}>
                    <button
                      type="button"
                      className={`wr-hc ${item.correct ? 'is-ok' : item.blank ? 'is-blank' : 'is-miss'}${current ? ' is-cur' : ''}`}
                      onClick={() => onCell(row, position)} aria-label={cellLabel(row, position)}
                    >
                      {MARK[flag] || ''}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
});

/** Список под картой: имена и номера — кнопки. */
function Notes({ heat, onStudent, onTask, onCell }) {
  const { slips, hard, skews } = heat;
  if (!slips.length && !hard.length && !skews.length) return null;
  return (
    <div className="wr-hn">
      {slips.length > 0 && (
        <section>
          <h3>Неожиданно не решили</h3>
          <p>Для класса задание лёгкое, и сами они справились с более трудными.</p>
          <ul>
            {slips.map(({ row, positions }) => (
              <li key={row.key}>
                <button type="button" onClick={() => onStudent(row.attempt)}>{row.name}</button>:{' '}
                {positions.map((p, i) => (
                  <span key={p}>{i ? ', ' : ''}<button type="button" onClick={() => onCell(row, p)} aria-label={`${row.name}, открыть задание ${p}`}>№ {p}</button></span>
                ))}
              </li>
            ))}
          </ul>
        </section>
      )}
      {hard.length > 0 && (
        <section>
          <h3>Решили трудное</h3>
          <p>С заданием справились немногие. Можно попросить их объяснить остальным.</p>
          <ul>
            {hard.map(({ position, rows }) => (
              <li key={position}>
                <button type="button" onClick={() => onTask(position)} aria-label={`Открыть задание ${position}`}>№ {position}</button>:{' '}
                {rows.map((row, i) => (
                  <span key={row.key}>{i ? ', ' : ''}<button type="button" onClick={() => onCell(row, position)}>{row.name}</button></span>
                ))}
              </li>
            ))}
          </ul>
        </section>
      )}
      {skews.length > 0 && (
        <section>
          <h3>Варианты решили по-разному</h3>
          <p>Сравните трудность заданий и проверьте верный ответ в отстающем варианте.</p>
          <ul>
            {skews.map(({ position, parts }) => (
              <li key={position}>
                <button type="button" onClick={() => onTask(position)} aria-label={`Сравнить варианты задания ${position}`}>№ {position}</button>:{' '}
                {parts.map((x, i) => (
                  <span key={x.variant}>{i ? ', ' : ''}<button type="button" onClick={() => onTask(position, null, x.variant)}>вариант {x.variant} — {x.solved} из {x.of}</button></span>
                ))}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const TIP_HALF = 130;

/** Тепловая карта: та же таблица без чисел, где видно рисунок ошибок всего класса. */
export default function ResultsHeat({ results, heat, narrow, current, onStudent, onTask, onCell }) {
  const box = useRef(null);
  const [tip, setTip] = useState(null);

  // Обработчики приходят новыми на каждую перерисовку — сетку они трогать не должны.
  const handlers = useRef({});
  handlers.current = { onStudent, onTask, onCell };
  const student = useCallback((...args) => handlers.current.onStudent(...args), []);
  const task = useCallback((...args) => handlers.current.onTask(...args), []);
  const cell = useCallback((...args) => handlers.current.onCell(...args), []);

  const hover = useCallback((e) => {
    const td = e.target.closest('td[data-position]');
    if (!td || !box.current) { setTip(null); return; }
    const { position, row, variant } = td.dataset;
    const at = td.getBoundingClientRect();
    const around = box.current.getBoundingClientRect();
    const x = at.left + at.width / 2 - around.left;
    setTip({
      position: Number(position), row, variant,
      left: Math.max(TIP_HALF, Math.min(x, around.width - TIP_HALF)), top: at.bottom - around.top + 6,
    });
  }, []);

  return (
    <>
      <div className="wr-hb" ref={box} onMouseLeave={() => setTip(null)} onBlur={() => setTip(null)}>
        <Grid
          results={results} heat={heat} narrow={narrow} currentId={current?.id} currentPosition={current?.position}
          onStudent={student} onTask={task} onCell={cell} onHover={narrow ? undefined : hover}
        />
        <Tip tip={tip} results={results} heat={heat} />
      </div>
      <Notes heat={heat} onStudent={onStudent} onTask={onTask} onCell={onCell} />
    </>
  );
}
