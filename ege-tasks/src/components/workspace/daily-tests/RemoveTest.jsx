import { useState } from 'react';
import { Modal, Radio } from 'antd';
import { studentsOf } from '../../../utils/dailyDesk';

/** Убрать выданный тест: отменить (сданное остаётся) или удалить вместе с ответами. */
export default function RemoveTest({ row, busy, onSave, onClose }) {
  const [mode, setMode] = useState(row.submitted || row.started ? 'pack_cancel' : 'delete');
  return <Modal open title={`Убрать «${row.title}»?`} okText={mode === 'delete' ? 'Удалить совсем' : 'Отменить тест'} cancelText="Не убирать" confirmLoading={busy}
    okButtonProps={{ danger: true }} onCancel={() => !busy && onClose()}
    onOk={() => onSave(mode, { ids: row.ids, ...(mode === 'delete' ? { confirmed: true } : {}) })}>
    <Radio.Group className="hw hw-dialog hw-choice" value={mode} onChange={event => setMode(event.target.value)}>
      <Radio value="pack_cancel"><b>Отменить</b><small>Долга ни у кого не будет. Сданные ответы и отметки в журнале останутся.</small></Radio>
      <Radio value="delete"><b>Удалить совсем</b><small>{row.submitted ? `Вместе с ответами и результатами ${studentsOf(row.submitted)} и колонкой журнала. Вернуть нельзя.`
        : row.started ? 'Вместе с начатыми ответами и колонкой журнала. Вернуть нельзя.' : 'Никто ещё не сдавал. Вернуть нельзя.'}</small></Radio>
    </Radio.Group>
  </Modal>;
}
