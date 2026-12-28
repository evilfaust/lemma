import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  App, Button, Form, Input, Modal, Popconfirm, Select, Space, Typography,
} from 'antd';
import { FileTextOutlined, VideoCameraOutlined, RetweetOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import AttendanceRoster from '../AttendanceRoster';
import LessonJournalBlock from './LessonJournalBlock';
import LessonMaterialsEditor from './LessonMaterialsEditor';
import { groupOptions, resolveGroup } from './calendarUtils';
import LessonAccessBar from './LessonAccessBar';
import DateTimeField from './DateTimeField';
import {
  LessonColorField, LessonStatusField, LessonSlotPicker, useLessonSlot,
} from './LessonFormFields';
import { legacySessionIds, readLessonItems, saveLesson } from './lessonActions';
import useIsMobile from '../../../hooks/useIsMobile';
import useLeaveGuard from '../../../hooks/useLeaveGuard';
import { api } from '../../../shared/services/pocketbase';
import { useAuth } from '../../../contexts/AuthContext';
import {
  withMode, materialVisible, isNextDue, nextLessonFor, incomingFor, studentFacing as groupFacesStudents,
} from '../../../utils/homework';
import { normalizeLessonItems } from '../../../utils/lessonItems';
import { isLessonDirty, lessonFields } from '../../../utils/lessonDraft';

/**
 * Полная форма урока (создание/правка) + посещаемость + журнал + материалы + заметка.
 * Вынесена из TeacherCalendar без изменения поведения (редизайн календаря v3.9.108).
 * Материалы с v3.9.358 — один список `LessonMaterialsEditor` (раньше работа
 * добавлялась в «Материалы урока» для учителя и отдельно в «Задания-ссылки»).
 *
 * Сохраняет окно само (v3.9.635, `saveLesson`): только изменённые поля поверх
 * свежей записи. `base` — что было при открытии; отличается от того, что в
 * окне, — закрытие и любой уход спрашивают, сохранить ли. `onSaved()` —
 * родителю закрыть окно и перечитать уроки.
 */
export default function LessonModal({
  open, initial, groups, works, worksFailed, onReloadWorks, onSaved, onDelete, onCancel, onOpenNote, onOpenMaterial,
  onRepeat, canEdit,
}) {
  const { message, modal } = App.useApp();
  const [form] = Form.useForm();
  const [base, setBase] = useState(null);
  const [saving, setSaving] = useState(false);
  const [textDraft, setTextDraft] = useState({ text: '', mode: 'hw' });
  const [leaving, setLeaving] = useState(null); // куда собирались, пока спрашиваем
  const [neighboursFailed, setNeighboursFailed] = useState(false);
  const isMobile = useIsMobile();
  const watchedGroup = Form.useWatch('group', form);
  const selectedGroup = useMemo(
    // Группа прошлого года в списки пикеров не попадает — берём из самой записи.
    () => resolveGroup(groups, watchedGroup, initial?.expand?.group),
    [groups, watchedGroup, initial],
  );
  const isCourse = selectedGroup?.kind === 'course';
  // Урок видят ученики: курс — пока не завершён, класс — если учитель открыл
  // ему расписание (teaching_groups.student_schedule, v3.9.291).
  const studentFacing = groupFacesStudents(selectedGroup);
  const courseDone = isCourse && !!selectedGroup?.completed;
  const { teacher } = useAuth();
  const watchedDate = Form.useWatch('date_plan', form);
  const watchedStatus = Form.useWatch('status', form);
  const [items, setItems] = useState([]);           // материалы урока (utils/lessonItems.js)
  const [itemsLoading, setItemsLoading] = useState(false);
  const [visibleToStudents, setVisibleToStudents] = useState(true);
  const [neighbours, setNeighbours] = useState([]); // уроки класса вокруг — для ДЗ «к след.»
  const slot = useLessonSlot(form, 'date_plan');
  const loadSlot = slot.load;

  useEffect(() => {
    setLeaving(null);
    setTextDraft({ text: '', mode: 'hw' });
    if (!open) { setBase(null); return; }
    const was = lessonFields(initial);
    form.setFieldsValue({
      title: was.title,
      group: was.group || undefined,
      color: initial?.color || '',
      date_plan: dayjs(was.date_plan),
      status: was.status,
      conference_url: was.conference_url,
    });
    loadSlot({ timeSlot: was.time_slot });
    setVisibleToStudents(!was.hidden_from_students);
    setBase(was);
  }, [open, initial, form, loadSlot]);

  // Материалы: старые записи приводятся к единому списку (utils/lessonItems.js).
  // Выдача старого вида (`session`) узнаёт свою работу по записи выдачи —
  // тогда учительская строка этой же работы не задваивается.
  useEffect(() => {
    let cancelled = false;
    if (!open) return undefined;
    // Прочитанное — это ещё не правка: материалы встают и в окно, и в `base`.
    const show = (list) => {
      setItems(list);
      setBase((b) => (b ? { ...b, materials: list } : b));
      setItemsLoading(false);
    };
    const all = Array.isArray(initial?.materials) ? initial.materials : [];
    if (!legacySessionIds(all).length) { show(normalizeLessonItems(all)); return undefined; }
    setItems([]);
    setItemsLoading(true);
    readLessonItems(all).catch(() => normalizeLessonItems(all)).then((list) => { if (!cancelled) show(list); });
    return () => { cancelled = true; };
  }, [open, initial]);

  // Уроки того же класса вокруг этого: куда уйдёт ДЗ «к следующему» и что
  // задали к этому уроку раньше. Окно — от даты урока при открытии.
  const groupId = selectedGroup?.id;
  useEffect(() => {
    let cancelled = false;
    setNeighboursFailed(false);
    if (!open || !groupId || !studentFacing) { setNeighbours([]); return undefined; }
    const around = initial?.date_plan ? dayjs(initial.date_plan) : dayjs();
    api.getLessons({
      groupId,
      from: around.subtract(60, 'day').toISOString(),
      to: around.add(120, 'day').toISOString(),
      strict: true,
    })
      .then((list) => { if (!cancelled) setNeighbours(list); })
      .catch(() => { if (!cancelled) { setNeighbours([]); setNeighboursFailed(true); } });
    return () => { cancelled = true; };
  }, [open, groupId, studentFacing, initial?.date_plan]);

  // Что в окне сейчас — в том же виде, что и `base`. Набранный, но не
  // добавленный кнопкой «+» текст ученикам тоже считается: его не теряем.
  Form.useWatch([], form); // перерисовка на каждую правку полей
  const current = () => {
    const v = form.getFieldsValue(true);
    return {
      title: v.title || '',
      group: v.group || '',
      color: v.group ? '' : (v.color || ''),
      date_plan: v.date_plan ? dayjs(v.date_plan).toISOString() : '',
      time_slot: slot.code,
      status: v.status || 'planned',
      conference_url: (v.conference_url || '').trim(),
      hidden_from_students: !visibleToStudents,
      materials: textDraft.text && studentFacing
        ? [...items, withMode({ type: 'text', text: textDraft.text, visible: true }, textDraft.mode)] : items,
    };
  };
  const dirty = !!(open && canEdit && base && !itemsLoading && isLessonDirty(base, current()));
  const guard = useLeaveGuard(dirty); // меню, ссылки, «Назад», закрытие вкладки

  // Правку поля, которое успел изменить кто-то ещё, подтверждает учитель.
  const askConflict = (fields) => new Promise((resolve) => {
    modal.confirm({
      title: 'Урок успели изменить в другом месте',
      content: `Там поменяли: ${fields.join(', ')}. Записать ваши значения вместо тех?`,
      okText: 'Записать мои',
      cancelText: 'Вернуться к уроку',
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    });
  });

  const busyRef = useRef(false);
  const save = async () => {
    if (busyRef.current) return false;
    if (itemsLoading || !base) { message.info('Материалы урока ещё загружаются'); return false; }
    try { await form.validateFields(); } catch { return false; }
    if (slot.invalid) { message.warning('Конец интенсива должен быть позже начала'); return false; }
    busyRef.current = true;
    setSaving(true);
    try {
      const done = await saveLesson({ id: initial?.id, base, mine: current(), onConflict: askConflict });
      if (!done) return false;
      if (done.opened.length) {
        message.success(`Урок сохранён, приём открыт: ${done.opened.join(', ')}.${studentFacing ? '' : ' Ссылка и QR-код — в самой работе, «Выдача»'}`);
      }
      done.warnings.forEach((w) => message.warning(w, 8));
      onSaved?.();
      return { ...initial, ...done.lesson, expand: initial?.expand };
    } catch (e) {
      console.error('Error saving lesson:', e);
      message.error(e?.shown ? e.message : 'Не удалось сохранить урок. Правки остались в окне — попробуйте ещё раз');
      return false;
    } finally {
      busyRef.current = false;
      setSaving(false);
    }
  };

  // Уход из окна: чисто — сразу, с правками — сначала вопрос. Действие получает
  // урок, каким он стал (серия и заметка берут из него тему и время).
  const leave = (go) => { if (dirty) setLeaving({ go }); else go(initial); };
  const asking = !!leaving || guard.pending;
  const stay = () => { setLeaving(null); guard.stay(); };
  const proceed = (lesson = initial) => {
    setLeaving(null);
    guard.allow();
    if (leaving) leaving.go(lesson); else guard.leave();
  };
  const saveAndProceed = async () => {
    const saved = await save();
    if (saved) proceed(saved); else stay();
  };

  const onTextDraft = useCallback((d) => setTextDraft((p) => (p.text === d.text && p.mode === d.mode ? p : d)), []);

  // ДЗ «к следующему уроку»: куда уйдёт и что пришло к этому уроку.
  const owner = initial?.owner || teacher?.id || '';
  const draft = watchedDate && groupId
    ? { id: initial?.id, group: groupId, owner, date_plan: dayjs(watchedDate).toISOString(), status: watchedStatus }
    : null;
  const hasNextHw = items.some((m) => isNextDue(m) && materialVisible(m, isCourse));
  const nextLesson = studentFacing && draft && hasNextHw ? nextLessonFor(draft, neighbours) : null;
  const incoming = studentFacing && draft
    // Скрытый от учеников урок своих ДЗ ученикам не показывает — и здесь их нет.
    ? incomingFor(draft, neighbours, (l) => (l.hidden_from_students ? [] : (l.materials || []).filter((m) => materialVisible(m, isCourse))))
    : [];

  const editingExisting = initial?.id;

  return (
    <>
    <Modal
      open={open}
      title={editingExisting ? 'Урок' : 'Новый урок'}
      onCancel={() => { if (!saving) leave(() => onCancel()); }}
      onOk={save}
      confirmLoading={saving}
      okText="Сохранить"
      cancelText="Отмена"
      okButtonProps={{ disabled: !canEdit }}
      width={studentFacing ? 760 : 600}
      destroyOnHidden
      style={isMobile ? { top: 12 } : undefined}
      footer={(_, { OkBtn, CancelBtn }) => (
        <Space style={{ width: '100%', justifyContent: 'space-between' }} wrap>
          <Space>
            {editingExisting && canEdit && (
              <Popconfirm title="Удалить урок?" okText="Удалить" cancelText="Отмена" okButtonProps={{ danger: true }} onConfirm={onDelete}>
                <Button danger>Удалить</Button>
              </Popconfirm>
            )}
            {editingExisting && canEdit && onRepeat && (
              <Button icon={<RetweetOutlined />} onClick={() => leave(onRepeat)} title="Запланировать серию занятий по расписанию">
                Повторить серию
              </Button>
            )}
          </Space>
          <Space><CancelBtn /><OkBtn /></Space>
        </Space>
      )}
    >
      <LessonAccessBar lesson={initial} canEdit={canEdit} onShared={() => {}} />

      <Form form={form} layout="vertical" onFinish={save} style={{ marginTop: 8 }} disabled={!canEdit}>
        <Form.Item name="title" label="Тема урока" rules={[{ required: true, message: 'Введите тему' }]}>
          {/* Открыли существующий урок — клавиатура на телефоне не нужна */}
          <Input placeholder="Тема урока" maxLength={500} autoFocus={!initial?.id} />
        </Form.Item>
        <div className="lsf-row">
          <Form.Item name="group" label="Группа">
            <Select allowClear placeholder="Группа" options={groupOptions(groups, initial?.expand?.group)} />
          </Form.Item>
          <Form.Item name="status" label="Статус">
            <LessonStatusField disabled={!canEdit} />
          </Form.Item>
        </div>
        <LessonColorField form={form} />
        <Form.Item name="date_plan" label="Дата и время" rules={[{ required: true }]}>
          <DateTimeField onChange={slot.guess} />
        </Form.Item>
        <Form.Item label="Время по расписанию" style={{ marginBottom: 16 }}>
          <LessonSlotPicker slot={slot} disabled={!canEdit} />
        </Form.Item>
        {isCourse && (
          <Form.Item
            name="conference_url"
            label="Ссылка на конференцию (этого занятия)"
            tooltip="Пусто → используется постоянная комната курса. Видна ученикам курса."
          >
            <Input
              prefix={<VideoCameraOutlined />}
              allowClear
              placeholder={selectedGroup?.conference_url ? `по умолчанию: ${selectedGroup.conference_url}` : 'https://telemost.yandex.ru/j/...'}
              maxLength={1000}
            />
          </Form.Item>
        )}
      </Form>

      <LessonMaterialsEditor
        items={items}
        setItems={setItems}
        loading={itemsLoading}
        lessonId={initial?.id}
        works={works}
        worksFailed={worksFailed}
        onReloadWorks={onReloadWorks}
        canEdit={canEdit}
        onOpenMaterial={(id, type) => leave(() => onOpenMaterial?.(id, type))}
        onTextDraft={onTextDraft}
        studentFacing={studentFacing}
        isCourse={isCourse}
        courseDone={courseDone}
        group={selectedGroup}
        visibleToStudents={visibleToStudents}
        onVisibleChange={setVisibleToStudents}
        incoming={incoming}
        nextLesson={nextLesson}
        hasNextHw={hasNextHw}
        neighboursFailed={neighboursFailed}
      />

      <div style={{ margin: '4px 0 12px', paddingTop: 12, borderTop: '1px solid #f0f0f0' }}>
        {editingExisting ? (
          <AttendanceRoster lessonId={initial.id} groupId={watchedGroup} canEdit={canEdit} isCourse={isCourse} />
        ) : (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Сохраните урок, чтобы отметить посещаемость.
          </Typography.Text>
        )}
      </div>

      {editingExisting && initial.group && (
        <div style={{ margin: '0 0 12px', paddingTop: 12, borderTop: '1px solid #f0f0f0' }}>
          {/* Сохранённый класс урока, а не значение формы: журнал ведётся по нему. */}
          <LessonJournalBlock lessonId={initial.id} groupId={initial.group} canEdit={canEdit} />
        </div>
      )}

      <div style={{ marginTop: 8 }}>
        {editingExisting ? (
          <Button icon={<FileTextOutlined />} onClick={() => leave(onOpenNote)} block>
            Открыть заметку урока (формулы, блоки)
          </Button>
        ) : (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Сохраните урок, чтобы добавить заметку с формулами.
          </Typography.Text>
        )}
      </div>

    </Modal>
    <Modal
      open={asking}
      title="Сохранить правки в уроке?"
      onCancel={stay}
      width={460}
      footer={[
        <Button key="stay" onClick={stay} disabled={saving}>Вернуться</Button>,
        <Button key="drop" danger onClick={() => proceed()} disabled={saving}>Не сохранять</Button>,
        <Button key="save" type="primary" onClick={saveAndProceed} loading={saving}>Сохранить</Button>,
      ]}
    >
      Без сохранения они пропадут. Посещаемость уже записана.
    </Modal>
    </>
  );
}
