import { useState } from 'react';
import { Checkbox } from 'antd';
import { students } from '../../../utils/dailyDesk';

/** Кому: классы кнопками; по желанию учителя — отдельные ученики. value: [{ id, recipients: null | [id…] }]. */
export default function GroupsField({ classes, value, onChange }) {
  const open = classes.filter(group => group.open);
  const partial = value.some(item => item.recipients);
  const [people, setPeople] = useState(partial);
  const toggle = group => onChange(value.some(item => item.id === group.id) ? value.filter(item => item.id !== group.id)
    : [...value, { id: group.id, recipients: null }]);
  const mark = (group, id, on) => onChange(value.map(item => {
    if (item.id !== group.id) return item;
    const next = group.students.map(student => student.id).filter(other => (other === id ? on : !item.recipients || item.recipients.includes(other)));
    return { ...item, recipients: next.length === group.students.length ? null : next };
  }));
  const chosen = open.filter(group => value.some(item => item.id === group.id));
  return <>
    <div className="hw-classes" role="group" aria-label="Классы">{open.map(group => {
      const entry = value.find(item => item.id === group.id), size = group.students.length;
      return <button type="button" key={group.id} aria-pressed={!!entry} disabled={!size} onClick={() => toggle(group)}>
        {group.name}<small>{!size ? 'нет учеников с аккаунтами' : entry?.recipients ? `${entry.recipients.length} из ${size}` : students(size)}</small>
      </button>;
    })}</div>
    {!open.length && <p className="hw-note">Классов этого учебного года пока нет. Заведите класс в разделе «Классы».</p>}
    {!!chosen.length && !people && <button type="button" className="hw-link hw-people-link" onClick={() => setPeople(true)}>Не всему классу</button>}
    {people && chosen.map(group => {
      const entry = value.find(item => item.id === group.id);
      return <fieldset className="hw-people" key={group.id}><legend>{group.name}
        <button type="button" className="hw-link" onClick={() => onChange(value.map(item => (item.id === group.id ? { ...item, recipients: item.recipients ? null : [] } : item)))}>
          {entry.recipients ? 'Отметить всех' : 'Снять всех'}</button></legend>
        {group.students.map(student => <Checkbox key={student.id} checked={!entry.recipients || entry.recipients.includes(student.id)}
          onChange={event => mark(group, student.id, event.target.checked)}>{student.name}</Checkbox>)}
      </fieldset>;
    })}
  </>;
}
