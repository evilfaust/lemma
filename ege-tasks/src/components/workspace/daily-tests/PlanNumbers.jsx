import { Fragment, useState } from 'react';
import { Select } from 'antd';
import { TOPIC_SELECT } from '../../shared/topicSelect';
import { ANY, plural } from '../../../utils/dailyDesk';
import { generatorsOf } from './baseNumbers';

const EMPTY = { subtopics: [], generator: '' };

/** Типы генератора, сгруппированные по темам банка. */
function typeOptions(generators) {
  const names = [...new Set(generators.map(item => item.subtopic || ''))];
  const group = name => generators.filter(item => (item.subtopic || '') === name);
  return [{ value: ANY, label: 'Любой тип' }, ...(names.length > 1
    ? names.map(name => ({ label: name || 'Другие', options: group(name).map(item => ({ value: item.id, label: item.label })) }))
    : generators.map(item => ({ value: item.id, label: item.label })))];
}

function NumberPanel({ row, entry, onChange }) {
  const all = generatorsOf(row), available = generatorsOf(row, entry.subtopics);
  const change = more => {
    const next = { ...entry, ...more }, known = generatorsOf(row, next.subtopics);
    // Темы сменили: прежний тип мог к ним не относиться.
    if (next.generator && !known.some(item => item.id === next.generator)) next.generator = known.length ? ANY : '';
    onChange(next);
  };
  return <div className="hw-panel" role="group" aria-label={`Задание ${row.number}`}>
    <b>№{row.number}. {row.title}</b>
    {all.length > 0 ? <div className="hw-seg" role="group" aria-label="Откуда задача">
      <button type="button" aria-pressed={!entry.generator} onClick={() => change({ generator: '' })}>Из банка</button>
      <button type="button" aria-pressed={!!entry.generator} disabled={!available.length} title={available.length ? undefined : 'Для выбранных тем генератора нет'}
        onClick={() => change({ generator: entry.generator || ANY })}>Генератор</button>
    </div> : <span className="hw-note">Генератора для этого номера нет</span>}
    {entry.generator && <Select {...TOPIC_SELECT} aria-label="Тип задачи" value={entry.generator} optionFilterProp="label" options={typeOptions(available)} onChange={generator => change({ generator })} />}
    {row.subtopics.length > 1 && <Select {...TOPIC_SELECT} className="hw-topics" aria-label="Темы номера" mode="multiple" allowClear placeholder="Все темы номера" maxTagCount="responsive" optionFilterProp="label"
      value={entry.subtopics} options={row.subtopics.map(item => ({ value: item.id, label: item.name }))} onChange={subtopics => change({ subtopics })} />}
  </div>;
}

/** 21 номер: откуда берётся задача. Нажатие раскрывает настройку прямо под номером. */
export default function PlanNumbers({ numbers, plan, onChange }) {
  const [active, setActive] = useState(0);
  return <div className="hw-numbers">{numbers.map(row => {
    const entry = { ...EMPTY, ...plan[row.number] };
    const narrowed = entry.subtopics.length;
    return <Fragment key={row.number}>
      <button type="button" aria-expanded={active === row.number} disabled={!row.topic} onClick={() => setActive(active === row.number ? 0 : row.number)}>
        <b>{row.number}</b><span title={row.title}>{row.title || 'Тема не найдена'}</span>
        <small>{entry.generator ? 'генератор' : 'банк'}{narrowed ? `, ${narrowed} ${plural(narrowed, 'тема', 'темы', 'тем')}` : ''}</small>
      </button>
      {active === row.number && <NumberPanel row={row} entry={entry} onChange={next => onChange({ ...plan, [row.number]: next })} />}
    </Fragment>;
  })}</div>;
}
