import { useState } from 'react';
import { DatePicker, Modal, Select } from 'antd';
import { dailyDate } from '../../../utils/dailyTests';
import { pickerIso } from './dailyPicker';

/** Добавить учеников в опубликованный тест (уже выданное сохраняется). */
export default function DailyAddParticipantsModal({ test, students, assignments, busy, mutate, onClose }) {
  const [chosen, setChosen] = useState([]), [deadline, setDeadline] = useState(null);
  return <Modal open title={`Добавить учеников · ${test.title}`} onCancel={() => !busy && onClose()} confirmLoading={busy}
    okText="Назначить тест" okButtonProps={{ disabled: !chosen.length }}
    onOk={() => mutate('add_participants', { id: test.id, students: chosen, deadline: deadline ? pickerIso(deadline) : '' }, onClose)}>
    <p>Уже выданные варианты и ответы сохраняются. Для снятия обязанности используйте освобождение в окне назначения («Выполнение»).</p>
    <Select aria-label="Добавляемые ученики" mode="multiple" showSearch optionFilterProp="label" style={{ width: '100%' }} value={chosen} onChange={setChosen}
      placeholder="Выберите учеников без назначения" options={students.filter(student => !assignments.some(a => a.test === test.id && a.student === student.id))
        .map(student => ({ value: student.id, label: student.name }))} />
    <p>Индивидуальный срок, МСК (необязательно)</p>
    <DatePicker aria-label="Срок для добавляемых учеников" showTime={{ format: 'HH:mm' }} format="DD.MM.YYYY HH:mm" value={deadline} onChange={setDeadline} />
    <p className="edt-muted">Без изменения: {dailyDate(test.deadline)}. {test.intake_closed ? 'Приём закрыт — откройте его отдельно.' : 'Для теста с прошедшим сроком задайте новый срок при необходимости.'}</p>
  </Modal>;
}
