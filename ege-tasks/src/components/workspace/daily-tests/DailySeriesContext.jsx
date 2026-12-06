import { Checkbox, Select, Tag } from 'antd';
import DailySeriesMenu from './DailySeriesMenu';

/** Выбор серии, её метки, меню настроек и ссылки на работы и журнал класса. */
export default function DailySeriesContext({ allSeries, series, selected, onSelect, showArchived, onShowArchived, canEdit, busy, loading, show, mutate }) {
  return <section className="edt-series-context" aria-label="Выбор серии">
    <div className="edt-series-main">
      <label className="edt-series-select"><span>Серия</span>
        <Select aria-label="Серия домашних тестов" placeholder="Выберите серию" value={selected || undefined} onChange={onSelect} disabled={busy || loading}
          options={allSeries.filter(s => showArchived || s.state !== 'archived' || s.id === selected)
            .map(s => ({ value: s.id, label: `${s.state === 'archived' ? '[Архив] ' : ''}${s.title} · ${s.group_name}${s.year ? ` · ${s.year}` : ''}` }))} />
      </label>
      {series && <div className="edt-series-meta">
        <Tag>{series.group_name}</Tag>{series.year && <Tag>{series.year}</Tag>}
        <Tag color={series.state === 'archived' ? undefined : 'success'}>{series.state === 'archived' ? 'В архиве' : 'Активная'}</Tag>
        {series.remediation === false && <Tag>Без работы над ошибками</Tag>}
      </div>}
      {series && <div className="edt-series-settings"><DailySeriesMenu key={series.id} series={series} canEdit={canEdit} busy={busy || loading} show={show} mutate={mutate} /></div>}
    </div>
    <div className="edt-series-links">
      <Checkbox checked={showArchived} onChange={e => onShowArchived(e.target.checked)}>Показывать архивные серии</Checkbox>
      <nav aria-label="Материалы серии"><a href="/app/works">Мои работы</a>
        {series && <a href={`/app/journal?group=${encodeURIComponent(series.group)}`}>Журнал класса</a>}
      </nav>
    </div>
  </section>;
}
