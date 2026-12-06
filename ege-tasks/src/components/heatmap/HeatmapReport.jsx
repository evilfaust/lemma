import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button, Empty, Input, Segmented, Select, Switch, Tooltip, theme } from 'antd';
import { LeftOutlined, RightOutlined, SearchOutlined } from '@ant-design/icons';
import { buildHeatmap, heatmapVariantNumber, summarizeHeatmap } from '../../utils/errorHeatmap';
import HeatmapDetails from './HeatmapDetails';
import './heatmap.css';

const ATTEMPT_MODES = [
  { label: 'Лучшие', value: 'best' },
  { label: 'Последние', value: 'latest' },
  { label: 'Все', value: 'all' },
];

function PageButtons({ label, page, pageSize, total, onChange }) {
  const last = Math.max(0, Math.ceil(total / pageSize) - 1);
  if (!last) return null;
  const from = page * pageSize + 1;
  const to = Math.min((page + 1) * pageSize, total);
  return (
    <div className="eh-pages" role="group" aria-label={label}>
      <Button size="small" icon={<LeftOutlined />} aria-label={`${label}: предыдущая страница`}
        disabled={page === 0} onClick={() => onChange(page - 1)} />
      <span aria-live="polite">{label} {from}–{to} из {total}</span>
      <Button size="small" icon={<RightOutlined />} aria-label={`${label}: следующая страница`}
        disabled={page === last} onClick={() => onChange(page + 1)} />
    </div>
  );
}

function tone(summary) {
  if (!summary?.total) return 'missing';
  if (!summary.correct && summary.skipped === summary.total) return 'skipped';
  if (summary.percent === 100) return 'good';
  if (summary.percent >= 70) return 'mostly';
  return summary.percent >= 40 ? 'mixed' : 'error';
}

function percent(summary) {
  return summary.percent == null ? '—' : `${summary.percent}%`;
}

function countLabel(summary) {
  return summary.total ? `Верно ${summary.correct} из ${summary.total}${summary.skipped ? ` · пропусков ${summary.skipped}` : ''}` : 'Нет данных';
}

function topicNumber(title) {
  return title.match(/№\s*\d+/)?.[0].replace(/\s/g, '');
}

function Cell({ cell, row, column, onClick, byTopic }) {
  const summary = summarizeHeatmap([cell]);
  if (!cell) return <span className="eh-cell eh-cell--missing" aria-label="Нет данных">—</span>;
  const label = !byTopic && summary.total === 1
    ? summary.correct ? '✓' : summary.skipped ? '·' : '×'
    : percent(summary);
  return (
    <Tooltip title={countLabel(summary)}>
      <button type="button" className={`eh-cell eh-cell--${tone(summary)}`}
        aria-label={`${row.name}, ${column.title}. ${countLabel(summary)}`}
        onClick={onClick}
      >
        {label}
      </button>
    </Tooltip>
  );
}

export default function HeatmapReport({ data, byTopic = false, topics, mcTest }) {
  const { token } = theme.useToken();
  const [mode, setMode] = useState('best');
  const [query, setQuery] = useState('');
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [sort, setSort] = useState('order');
  const [variantFilter, setVariantFilter] = useState('all');
  const [details, setDetails] = useState(null);
  const [rowPage, setRowPage] = useState(0);
  const [columnPage, setColumnPage] = useState(0);
  const reportRef = useRef(null);
  const [layout, setLayout] = useState({ width: 0, height: 0 });
  const variants = byTopic ? [] : [...new Set(data.attempts.map(heatmapVariantNumber).filter(number => number != null).map(String))]
    .sort((a, b) => Number(a) - Number(b));
  const model = useMemo(
    () => buildHeatmap({
      ...data, mode, byTopic, topics, mcTest,
      attempts: variantFilter === 'all' ? data.attempts : data.attempts.filter(attempt => String(heatmapVariantNumber(attempt)) === variantFilter),
    }),
    [data, mode, byTopic, topics, mcTest, variantFilter],
  );

  const hasRows = model.rows.length > 0;
  useLayoutEffect(() => {
    const element = reportRef.current;
    if (!element) return;
    const measure = () => {
      const width = element.clientWidth;
      const height = window.innerHeight;
      setLayout(previous => previous.width === width && previous.height === height ? previous : { width, height });
    };
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(element);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [hasRows]);

  const resetPages = () => { setRowPage(0); setColumnPage(0); };

  const needle = query.trim().toLocaleLowerCase('ru');
  const rows = model.rows.filter(row => row.name.toLocaleLowerCase('ru').includes(needle));
  const allColumns = model.columns.map(column => {
    const cells = rows.map(row => row.cells.get(column.key)).filter(Boolean);
    return { ...column, summary: summarizeHeatmap(cells), studentCount: cells.length };
  });
  const columns = allColumns.filter(({ summary }) => !onlyErrors || summary.correct < summary.total);
  if (sort === 'difficulty') {
    columns.sort((a, b) => (a.summary.percent ?? Infinity) - (b.summary.percent ?? Infinity));
  }
  const total = summarizeHeatmap(allColumns.map(column => column.summary));
  const studentWidth = layout.width && layout.width < 540 ? 100 : 146;
  const totalWidth = 42;
  const columnsPerPage = layout.width ? Math.max(1, Math.floor((layout.width - studentWidth - totalWidth - 2) / 36)) : 21;
  const rowsPerPage = layout.height ? Math.max(4, Math.min(14, Math.floor((layout.height - 340) / 26))) : 12;
  const visibleRowPage = Math.max(0, Math.min(rowPage, Math.ceil(rows.length / rowsPerPage) - 1));
  const visibleColumnPage = Math.max(0, Math.min(columnPage, Math.ceil(columns.length / columnsPerPage) - 1));
  const visibleRows = rows.slice(visibleRowPage * rowsPerPage, (visibleRowPage + 1) * rowsPerPage);
  const visibleColumns = columns.slice(visibleColumnPage * columnsPerPage, (visibleColumnPage + 1) * columnsPerPage);
  const topicNumbers = new Map();
  if (byTopic) {
    for (const { title } of columns) {
      const number = topicNumber(title);
      if (number) topicNumbers.set(number, (topicNumbers.get(number) || 0) + 1);
    }
  }

  const palette = {
    '--eh-bg': token.colorBgContainer,
    '--eh-tint': token.colorFillQuaternary,
    '--eh-heading': token.colorBgElevated,
    '--eh-line': token.colorBorderSecondary,
    '--eh-text': token.colorText,
    '--eh-muted': token.colorTextSecondary,
    '--eh-primary': token.colorPrimary,
    '--eh-radius': `${token.borderRadiusLG}px`,
    '--eh-good-bg': token.colorSuccessBg,
    '--eh-mostly-bg': token.colorInfoBg,
  };

  if (!model.rows.length) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Нет завершённых попыток" />;

  return (
    <section ref={reportRef} className="eh-report" style={palette} aria-label={byTopic ? 'Карта по темам' : 'Карта по заданиям'}>
      <div className="eh-filters">
        <label className="eh-filter">
          <span>Попытки</span>
          <Tooltip title="Для каждой работы отдельно">
            <Segmented size="small" aria-label="Какие попытки учитывать" options={ATTEMPT_MODES} value={mode}
              onChange={value => { setMode(value); resetPages(); }} />
          </Tooltip>
        </label>
        {variants.length > 1 && (
          <label className="eh-filter">
            <span>Вариант</span>
            <Select size="small" aria-label="Вариант" value={variantFilter} onChange={value => { setVariantFilter(value); resetPages(); }} options={[
              { value: 'all', label: 'Все варианты' },
              ...variants.map(value => ({ value, label: `Вариант ${value}` })),
            ]} />
          </label>
        )}
        <label className="eh-filter">
          <span>Ученик</span>
          <Input size="small" prefix={<SearchOutlined />} allowClear placeholder="Поиск по имени" value={query}
            onChange={event => { setQuery(event.target.value); resetPages(); }} />
        </label>
        <label className="eh-filter">
          <span>Порядок столбцов</span>
          <Select size="small" aria-label="Порядок столбцов" value={sort} onChange={value => { setSort(value); setColumnPage(0); }} options={[
            { value: 'order', label: byTopic ? 'По темам' : 'По номерам' },
            { value: 'difficulty', label: 'От самых сложных' },
          ]} />
        </label>
        <label className="eh-switch"><Switch aria-label="Только столбцы с ошибками" size="small" checked={onlyErrors}
          onChange={value => { setOnlyErrors(value); setColumnPage(0); }} /> Только с ошибками</label>
      </div>

      <dl className="eh-summary">
        <div><dt>Учеников</dt><dd>{rows.length}</dd></div>
        <div><dt>Попыток учтено</dt><dd>{rows.reduce((count, row) => count + row.attemptCount, 0)}</dd></div>
        <div><dt><Tooltip title="От всех записанных ответов, включая пропуски">Верных ответов</Tooltip></dt>
          <dd>{percent(total)} <small>{total.correct} из {total.total}</small></dd>
        </div>
        <div><dt>Пропусков</dt><dd>{total.skipped}</dd></div>
      </dl>

      {rows.length && columns.length ? (
        <>
          <div className="eh-legend" aria-label="Легенда">
            {[
              ['good', '100%'], ['mostly', '70–99%'], ['mixed', '40–69%'], ['error', '0–39%'],
              ['skipped', 'Пропуск'], ['missing', 'Нет данных'],
            ].map(([type, label]) => (
              <span key={type}><i className={`eh-cell--${type}`} />{label}</span>
            ))}
          </div>

          <div className="eh-pagination">
            <PageButtons label="Ученики" page={visibleRowPage} pageSize={rowsPerPage} total={rows.length} onChange={setRowPage} />
            <PageButtons label={byTopic ? 'Темы' : 'Задания'} page={visibleColumnPage} pageSize={columnsPerPage} total={columns.length} onChange={setColumnPage} />
          </div>

          <div className="eh-grid-frame" role="region" aria-label="Таблица тепловой карты">
            <table className={`eh-grid ${byTopic ? 'eh-grid--topics' : ''}`}>
              <colgroup>
                <col style={{ width: studentWidth }} />
                <col style={{ width: totalWidth }} />
                {visibleColumns.map(column => <col key={column.key} />)}
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className="eh-student">Ученик</th>
                  <th scope="col" className="eh-total">Итог</th>
                  {visibleColumns.map(column => {
                    const number = byTopic ? topicNumber(column.title) : null;
                    const label = topicNumbers.get(number) === 1 ? number : column.shortTitle || column.title;
                    return (
                      <th scope="col" key={column.key} aria-label={byTopic ? column.title : undefined}>
                        <Tooltip title={column.title}><span className="eh-col-label">{label}</span></Tooltip>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                <tr className="eh-class">
                  <th scope="row" className="eh-student">Сводка</th>
                  <td className="eh-total">{percent(total)}</td>
                  {visibleColumns.map(column => (
                    <td key={column.key}>
                      {column.summary.total ? (
                        <Tooltip title={`Ответы: ${countLabel(column.summary).toLocaleLowerCase('ru')} · учеников с данными: ${column.studentCount}`}>
                          <button className={`eh-cell eh-cell--summary eh-cell--${tone(column.summary)}`} type="button"
                            aria-label={`Сводка по столбцу «${column.title}». ${countLabel(column.summary)}. Учеников с данными: ${column.studentCount}`}
                            onClick={() => setDetails({ column, rows })}
                          >
                            <span>{percent(column.summary)}</span>
                            <small>{column.summary.correct}/{column.summary.total}</small>
                            {column.studentCount !== column.summary.total && <small>{column.studentCount} уч.</small>}
                          </button>
                        </Tooltip>
                      ) : <span className="eh-cell eh-cell--missing" aria-label="Нет данных">—</span>}
                    </td>
                  ))}
                </tr>
                {visibleRows.map(row => (
                  <tr key={row.key}>
                    <th scope="row" className="eh-student">
                      <Tooltip title={row.name}><span className="eh-student-name">{row.name}</span></Tooltip>
                    </th>
                    <td className="eh-total">{percent(summarizeHeatmap(row.cells.values()))}</td>
                    {visibleColumns.map(column => (
                      <td key={column.key}>
                        <Cell cell={row.cells.get(column.key)} row={row} column={column} byTopic={byTopic}
                          onClick={() => setDetails({ column, rows: [row], studentName: row.name })} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={!rows.length ? 'Ученики по этому запросу не найдены' : onlyErrors ? 'Нет столбцов с ошибками' : 'Нет данных по заданиям'}
        >
          {(query || onlyErrors) && <Button onClick={() => { setQuery(''); setOnlyErrors(false); resetPages(); }}>Сбросить фильтры</Button>}
        </Empty>
      )}

      {details && (
        <HeatmapDetails details={details} workTitleBySession={data.workTitleBySession}
          onClose={() => setDetails(null)} />
      )}
    </section>
  );
}
