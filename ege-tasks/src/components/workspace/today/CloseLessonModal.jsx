import { useEffect, useRef, useState } from 'react';
import { App, Button, Input, Modal, Popconfirm } from 'antd';
import dayjs from 'dayjs';
import AttendanceRoster from '../AttendanceRoster';
import { lessonStartEnd } from '../lessonTime';
import { studentFacing } from '../../../utils/homework';
import { api } from '../../../shared/services/pocketbase';

/**
 * «Закрыть урок» (v3.9.616): кого не было, что задано, проведён — одним окном
 * вместо похода по карточке. Посещаемость пишется сразу по клику (как везде),
 * задание и статус — одним запросом по кнопке.
 */
export default function CloseLessonModal({ lesson, onClose, onSaved, onOpenCard }) {
  const { message } = App.useApp();
  const [homework, setHomework] = useState('');
  const [busy, setBusy] = useState(false);
  // Держим урок на время анимации закрытия, чтобы окно не пустело.
  const last = useRef(lesson);
  if (lesson) last.current = lesson;
  const l = lesson || last.current;

  useEffect(() => { setHomework(''); }, [lesson?.id]);

  if (!l) return null;
  const { start, end } = lessonStartEnd(l);
  const group = l.expand?.group;
  const given = (Array.isArray(l.materials) ? l.materials : []).filter((m) => m?.role === 'homework');

  const save = async (status) => {
    const text = status === 'done' ? homework.trim() : '';
    setBusy(true);
    try {
      const patch = { status };
      if (text) {
        // Материалы перечитываем: их могли поменять в другой вкладке.
        const fresh = await api.getLesson(l.id);
        patch.materials = [
          ...(Array.isArray(fresh.materials) ? fresh.materials : []),
          { type: 'text', text, visible: true, role: 'homework', due: 'next' },
        ];
      }
      await api.updateLesson(l.id, patch);
      onSaved?.({ ...l, ...patch });
      message.success(status === 'done' ? 'Урок закрыт' : 'Урок отмечен отменённым');
      onClose();
    } catch {
      message.error('Не удалось сохранить урок');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={!!lesson}
      title="Закрыть урок"
      onCancel={busy ? undefined : onClose}
      width={600}
      style={{ top: 32 }}
      destroyOnHidden
      footer={(
        <div className="td-close__foot">
          <Popconfirm title="Отметить урок отменённым?" okText="Урока не было" cancelText="Нет" onConfirm={() => save('cancelled')}>
            <Button type="link" danger disabled={busy}>Урока не было</Button>
          </Popconfirm>
          <Button type="primary" loading={busy} onClick={() => save('done')}>Урок проведён</Button>
        </div>
      )}
    >
      <div className="td-close__head">
        <b>{l.title || 'Урок'}</b>
        <span>{group?.name ? `${group.name} · ` : ''}{dayjs(start).format('D MMMM')}, {dayjs(start).format('HH:mm')}–{dayjs(end).format('HH:mm')}</span>
      </div>

      <section className="td-close__section td-close__roster">
        <AttendanceRoster lessonId={l.id} groupId={l.group} canEdit isCourse={group?.kind === 'course'} />
      </section>

      <section className="td-close__section">
        <label className="td-close__label" htmlFor="td-close-hw">Задано к следующему уроку</label>
        {given.length > 0 && (
          <ul className="td-close__given">
            {given.map((m, i) => <li key={i}>{m.title || m.text || 'Задание'}</li>)}
          </ul>
        )}
        <Input.TextArea id="td-close-hw" value={homework} maxLength={2000} autoSize={{ minRows: 2, maxRows: 6 }}
          placeholder={given.length ? 'Добавить ещё текстом' : 'Например: §12, № 4–8. Можно оставить пустым'}
          onChange={(e) => setHomework(e.target.value)} />
        <div className="td-close__hint">
          {group && studentFacing(group) && !l.hidden_from_students
            ? 'Ученики увидят это в своём кабинете.'
            : 'Останется в уроке: ученикам этот урок не показывается.'}
          {onOpenCard && <button type="button" onClick={() => onOpenCard(l)}>Материалы, журнал и заметка — в карточке урока</button>}
        </div>
      </section>
    </Modal>
  );
}
