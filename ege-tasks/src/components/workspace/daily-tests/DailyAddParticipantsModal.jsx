import { useEffect, useState } from 'react';
import { Alert, Checkbox, Modal, Spin } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import { dailyError, dailyMoscow } from '../../../utils/dailyTests';
import { addDays, at, dayKey, momentText, students as count, timeText } from '../../../utils/dailyDesk';

/** Добавить учеников в выданный тест: кого не было в классе при публикации. */
export default function DailyAddParticipantsModal({ row, now, busy, onSave, onClose }) {
  const [current, setCurrent] = useState(row.classes[0]);
  const [data, setData] = useState(null), [error, setError] = useState('');
  const [chosen, setChosen] = useState([]);
  const late = Date.parse(row.deadline) <= now;
  const [due, setDue] = useState(() => (late ? { day: addDays(dayKey(now), 1), time: timeText(row.deadline) } : null));
  const { series, id: testId } = current.test;

  useEffect(() => {
    let alive = true;
    setData(null); setError(''); setChosen([]);
    api.getDailyTests(series).then(result => { if (alive) setData(result); }).catch(err => { if (alive) setError(dailyError(err)); });
    return () => { alive = false; };
  }, [series]);

  const free = (data?.students || []).filter(student => !data.assignments.some(item => item.test === testId && item.student === student.id));
  const deadline = due ? at(due.day, due.time) : '';
  const wrong = !!due && !(Date.parse(deadline) > now);
  return <Modal open title={`${row.title}: добавить учеников`} okText={chosen.length ? `Выдать ${chosen.length}` : 'Выдать'} cancelText="Отмена" confirmLoading={busy}
    okButtonProps={{ disabled: !chosen.length || wrong }} onCancel={() => !busy && onClose()}
    onOk={() => onSave('add_participants', { id: testId, students: chosen, deadline: deadline && dailyMoscow(deadline).toISOString() })}>
    <div className="hw hw-dialog">
      {row.classes.length > 1 && <div className="hw-seg" role="group" aria-label="Класс">{row.classes.map(group => <button type="button" key={group.id}
        aria-pressed={group.id === current.id} onClick={() => setCurrent(group)}>{group.name}</button>)}</div>}
      {error ? <Alert type="error" showIcon message={error} /> : !data ? <Spin /> : !free.length ? <p>Тест уже есть у всех учеников класса ({count(data.students.length)}).</p>
        : <div className="hw-people">{free.map(student => <Checkbox key={student.id} checked={chosen.includes(student.id)}
          onChange={event => setChosen(event.target.checked ? [...chosen, student.id] : chosen.filter(id => id !== student.id))}>{student.name}</Checkbox>)}</div>}
      {!!free.length && <>
        <Checkbox checked={!!due} disabled={late} onChange={event => setDue(event.target.checked ? { day: dayKey(row.deadline), time: timeText(row.deadline) } : null)}>Свой срок сдачи</Checkbox>
        {due ? <div className="hw-fields"><span className="hw-pair"><label>Сдать до <input type="date" value={due.day} onChange={event => event.target.value && setDue({ ...due, day: event.target.value })} /></label>
          <label>в <input type="time" aria-label="Время сдачи" value={due.time} onChange={event => setDue({ ...due, time: event.target.value })} /></label></span></div>
          : <p className="hw-note">Срок общий: до {momentText(row.deadline)}.</p>}
        {wrong && <p className="hw-bad">Новый срок уже прошёл</p>}
        {row.intake_closed && <p className="hw-warn">Приём закрыт. Откройте его, иначе ученики не смогут решать.</p>}
      </>}
    </div>
  </Modal>;
}
