import { useMemo } from 'react';
import { Badge, Button, Checkbox, Popover, Select } from 'antd';
import { FilterOutlined } from '@ant-design/icons';
import { DIFFICULTIES, MODES, activeFilters, clearFilters } from '../../utils/taskDesk';

const plain = (text) => String(text || '').toLowerCase().replace(/ё/g, 'е');
const byLabel = (input, option) => plain(option?.label).includes(plain(input));
const EXTRA = [
  ['picture', 'С рисунком'], ['solution', 'С решением'], ['noAnswer', 'Без ответа'],
  ['review', 'Проверить формулы'], ['noTopic', 'Без темы'],
];

/** Строка фильтров: класс, где стояла, сложность, источник и остальное под кнопкой. */
export default function DeskFilters({ view, onChange, groups, entries, tags }) {
  const sources = useMemo(() => {
    const counts = new Map();
    entries.forEach(({ source }) => source && counts.set(source, (counts.get(source) || 0) + 1));
    return [...counts].sort((a, b) => a[0].localeCompare(b[0], 'ru')).map(([value, n]) => ({ value, label: value, n }));
  }, [entries]);
  const years = useMemo(() => [...new Set(entries.map(({ year }) => year).filter(Boolean))]
    .sort((a, b) => b - a).map((year) => ({ value: String(year), label: String(year) })), [entries]);
  const extra = EXTRA.filter(([key]) => view[key]).length + (view.tags.length ? 1 : 0) + (view.year ? 1 : 0);
  const set = (patch) => onChange({ ...view, ...patch });

  return (
    <div className="td-filters">
      <div className="td-class">
        <Select aria-label="Класс" value={view.group || undefined} placeholder="Класс" allowClear
          popupMatchSelectWidth={false} options={groups.map(({ id, name }) => ({ value: id, label: name }))}
          onChange={(group) => set({ group: group || '', mode: group ? view.mode : '' })} />
        {view.group && (
          <div className="td-seg" role="group" aria-label="Как решал класс">
            {MODES.map(({ value, label }) => (
              <button key={value} type="button" aria-pressed={view.mode === value} onClick={() => set({ mode: value })}>{label}</button>
            ))}
          </div>
        )}
      </div>
      <Button className={view.free ? 'is-on' : ''} aria-pressed={view.free} onClick={() => set({ free: !view.free })}>Нигде не стояла</Button>
      <Select aria-label="Сложность" placeholder="Сложность" allowClear value={view.difficulty || undefined}
        popupMatchSelectWidth={false} onChange={(difficulty) => set({ difficulty: difficulty || '' })}
        options={DIFFICULTIES.slice(1).map((name, i) => ({ value: String(i + 1), label: `${i + 1}, ${name}` }))} />
      <Select className="td-source" aria-label="Источник" placeholder="Источник" allowClear showSearch
        value={view.source || undefined} options={sources} filterOption={byLabel} popupMatchSelectWidth={380}
        notFoundContent="Такого источника нет" onChange={(source) => set({ source: source || '' })}
        optionRender={({ data }) => <span className="td-option"><span>{data.label}</span><small>{data.n}</small></span>} />
      <Popover trigger="click" placement="bottomLeft" content={(
        <div className="td-extra">
          {EXTRA.map(([key, label]) => (
            <Checkbox key={key} checked={view[key]} onChange={(event) => set({
              [key]: event.target.checked, ...(key === 'noTopic' && event.target.checked ? { topic: '', sub: '' } : {}),
            })}>{label}</Checkbox>
          ))}
          <Select aria-label="Теги" mode="multiple" placeholder="Теги" value={view.tags} filterOption={byLabel}
            options={tags.map(({ id, title }) => ({ value: id, label: title }))} onChange={(next) => set({ tags: next })} />
          <Select aria-label="Год" placeholder="Год" allowClear value={view.year || undefined} options={years}
            onChange={(year) => set({ year: year || '' })} />
        </div>
      )}>
        <Badge count={extra} size="small"><Button className={extra ? 'is-on' : ''} icon={<FilterOutlined />}>Ещё фильтры</Button></Badge>
      </Popover>
      {activeFilters(view) > 0 && <Button type="link" onClick={() => onChange(clearFilters(view))}>Сбросить фильтры</Button>}
    </div>
  );
}
