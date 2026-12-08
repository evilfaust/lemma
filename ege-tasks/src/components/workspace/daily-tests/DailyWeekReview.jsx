import { useEffect, useState } from 'react';
import { Alert, App, Button, Checkbox, Input, Modal, Popconfirm, Space, Spin, Tabs, Tag, Tooltip } from 'antd';
import { EditOutlined, FileSearchOutlined, SwapOutlined } from '@ant-design/icons';
import { api } from '../../../shared/services/pocketbase';
import { useReferenceData } from '../../../contexts/ReferenceDataContext';
import { useOptionalAuth } from '../../../contexts/AuthContext';
import MathRenderer from '../../MathRenderer';
import TaskSelectModal from '../../TaskSelectModal';
import { dailyDate, dailyError } from '../../../utils/dailyTests';
import { dailyFileUrl, dailyMediaMarkdown } from '../../../utils/dailyTestMedia';
import { generateOneTask } from './weekGeneration';
import './dailyWeekBuilder.css';

const tasksOf = preview => preview?.snapshot?.variants?.[0]?.tasks || [];

function TaskRow({ task, fileToken, planned, canEdit, busy, onAnother, onBank, onEdit }) {
  return <article className="dwr-task">
    <b className="dwr-task-no">{task.number}</b>
    <div className="dwr-task-body">
      <MathRenderer text={dailyMediaMarkdown(task.statement_md, fileToken)} />
      {task.show_image && task.image && <img className="dwr-task-image" src={dailyFileUrl(task.image, fileToken)} alt="Чертёж к задаче" />}
      <div className="dwr-task-meta">
        <span>Ответ: <strong>{task.answer || '—'}</strong></span>
        {task.generator && <Tag color="purple">генератор</Tag>}
        {task.edited && (task.bank_fixed ? <Tag color="green">исправлено в банке</Tag> : <Tag color="gold">изменено в тесте</Tag>)}
        {planned?.subtopics?.length > 0 && <Tag>подтемы: {planned.subtopics.length}</Tag>}
      </div>
    </div>
    {canEdit && <div className="dwr-task-actions">
      <Tooltip title={planned?.generator ? 'Новая задача того же генератора' : 'Другая задача номера (с теми же подтемами), без повторов'}>
        <Button size="small" icon={<SwapOutlined aria-hidden="true" />} loading={busy === 'another'} disabled={!!busy} onClick={onAnother}>Другая</Button>
      </Tooltip>
      <Button size="small" icon={<FileSearchOutlined aria-hidden="true" />} disabled={!!busy} onClick={onBank}>Из банка</Button>
      <Button size="small" icon={<EditOutlined aria-hidden="true" />} disabled={!!busy} onClick={onEdit}>Править</Button>
    </div>}
  </article>;
}

/**
 * Проверка собранной недели: по вкладке на тест, 21 задача с ответом,
 * быстрая замена задачи и публикация всей недели одним действием.
 */
export default function DailyWeekReview({ testIds, canEdit, onOpenEditor, onPublished, onClose }) {
  const { message } = App.useApp();
  const { topics = [], subtopics = [] } = useReferenceData();
  const [previews, setPreviews] = useState({});
  const [error, setError] = useState('');
  const [active, setActive] = useState(testIds[0]);
  const [busy, setBusy] = useState(null); // { id, number, mode } | 'publish'
  const [picker, setPicker] = useState(null); // { id, task }
  const [edit, setEdit] = useState(null); // { id, number, statement_md, answer, bank, fix_bank }
  // Править карточку банка может редактор; правка задачи банка по умолчанию — исправление (08.12.2026).
  const canFixBank = !!useOptionalAuth()?.canEdit;

  useEffect(() => {
    let cancelled = false;
    Promise.all(testIds.map(id => api.getDailyTestPreview(id)))
      .then(list => { if (!cancelled) setPreviews(Object.fromEntries(list.map(item => [item.test.id, item]))); })
      .catch(err => { if (!cancelled) setError(dailyError(err)); });
    return () => { cancelled = true; };
  }, [testIds]);

  const loaded = testIds.every(id => previews[id]);
  const drafts = testIds.filter(id => previews[id]?.test.state === 'draft');
  const empty = drafts.filter(id => !tasksOf(previews[id]).length);

  const replace = async (id, number, mode, extra = {}) => {
    const preview = previews[id];
    setBusy({ id, number, mode });
    try {
      const result = await api.manageDailyTests('replace_task', {
        id, number, mode, expected_revision: preview.snapshot.content_revision || 0, ...extra,
      });
      setPreviews(prev => {
        const current = prev[id];
        const variants = current.snapshot.variants.map((variant, index) => index ? variant
          : { ...variant, tasks: variant.tasks.map(task => task.number === number ? result.task : task) });
        return { ...prev, [id]: { ...current, test: result.test, snapshot: { ...current.snapshot, variants, content_revision: result.content_revision } } };
      });
      return true;
    } catch (err) { message.error(dailyError(err)); return false; }
    finally { setBusy(null); }
  };
  const another = async (id, task) => {
    const planned = previews[id].snapshot.generation?.request?.plan?.[task.number];
    if (!planned?.generator) return replace(id, task.number, 'another');
    setBusy({ id, number: task.number, mode: 'another' });
    let generated;
    try {
      const topic = topics.find(item => item.id === task.topic);
      generated = await generateOneTask({ topic, subtopics, generatorId: planned.generator, selectedSubtopics: planned.subtopics || [],
        avoid: tasksOf(previews[id]).map(item => item.statement_md) });
    } catch (err) { setBusy(null); message.error(dailyError(err)); return false; }
    return replace(id, task.number, 'generated', { task: generated });
  };
  const publish = async () => {
    setBusy('publish');
    try {
      await api.manageDailyTests('publish', { ids: drafts });
      message.success(`Опубликовано тестов: ${drafts.length}`);
      onPublished();
    } catch (err) { message.error(dailyError(err)); }
    finally { setBusy(null); }
  };

  return <Modal open centered width={1000} className="daily-week-review" title="Проверка недели" onCancel={() => busy !== 'publish' && onClose()}
    footer={<div className="dwb-footer">
      <span>{!drafts.length ? 'Тесты уже опубликованы.' : empty.length ? 'В некоторых тестах ещё нет заданий.'
        : 'Черновики сохранены — опубликовать можно и позже из расписания.'}</span>
      <Space><Button onClick={onClose} disabled={busy === 'publish'}>Закрыть</Button>
        {canEdit && drafts.length > 0 && <Popconfirm title={`Опубликовать неделю (${drafts.length})?`}
          description="Тесты получат выбранные ученики, каждый — с даты открытия. Задания будут закреплены." onConfirm={publish}>
          <Button type="primary" loading={busy === 'publish'} disabled={!loaded || !!empty.length || !!busy}>Опубликовать неделю</Button>
        </Popconfirm>}</Space>
    </div>}>
    {error ? <Alert type="error" showIcon message={error} /> : !loaded ? <Spin /> : <Tabs activeKey={active} onChange={setActive} items={testIds.map(id => {
      const { test, snapshot, file_token: fileToken } = previews[id];
      const plan = snapshot.generation?.request?.plan || {};
      return { key: id, label: <span>{test.title}<small className="dwr-tab-date">{dailyDate(test.opens_at)}</small></span>, children: <>
        <div className="dwr-test-head">
          <span>Открытие {dailyDate(test.opens_at)} · сдать до {dailyDate(test.deadline)} · {test.recipients == null ? 'весь класс' : `учеников: ${test.recipients.length}`}</span>
          {canEdit && test.state === 'draft' && <Button size="small" disabled={!!busy} onClick={() => onOpenEditor(id)}>Открыть в редакторе</Button>}
          {test.state !== 'draft' && <Tag color="green">Опубликован</Tag>}
        </div>
        {tasksOf(previews[id]).map(task => <TaskRow key={task.key} task={task} fileToken={fileToken} planned={plan[task.number]}
          canEdit={canEdit && test.state === 'draft'} busy={busy?.id === id && busy?.number === task.number ? busy.mode : busy ? 'other' : null}
          onAnother={() => another(id, task)} onBank={() => setPicker({ id, task })}
          onEdit={() => setEdit({ id, number: task.number, statement_md: task.statement_md, answer: task.answer,
            bank: !!task.source_task && canFixBank, fix_bank: !!task.source_task && canFixBank })} />)}
      </> };
    })} />}
    <TaskSelectModal visible={!!picker} onCancel={() => setPicker(null)}
      initialFilters={picker ? { exam_type: 'ege_base', topic: picker.task.topic } : null}
      excludeIds={picker ? tasksOf(previews[picker.id]).map(task => task.source_task).filter(Boolean) : []}
      onSelect={async chosen => { const target = picker; setPicker(null); await replace(target.id, target.task.number, 'task', { task_id: chosen.id }); }} />
    <Modal open={!!edit} title={edit ? `Править задание №${edit.number}` : ''} okText={edit?.bank && edit?.fix_bank ? 'Исправить' : 'Сохранить в тесте'} cancelText="Отмена" width={720}
      confirmLoading={busy?.mode === 'edit'} onCancel={() => setEdit(null)}
      okButtonProps={{ disabled: !edit?.statement_md?.trim() || !edit?.answer?.trim() }}
      onOk={async () => {
        const extra = { statement_md: edit.statement_md, answer: edit.answer, ...(edit.bank && edit.fix_bank ? { fix_bank: true } : {}) };
        if (await replace(edit.id, edit.number, 'edit', extra)) setEdit(null);
      }}>
      {edit && <div className="dwr-edit">
        {edit.bank
          ? <Checkbox checked={edit.fix_bank} onChange={e => setEdit(prev => ({ ...prev, fix_bank: e.target.checked }))}>
            Исправить и в банке задач — правка дойдёт до всех работ с этой задачей
          </Checkbox>
          : <p className="dwb-hint">Изменение касается только этого теста — задача в банке не меняется.</p>}
        {edit.bank && !edit.fix_bank && <p className="dwb-hint">Изменение останется только в этом тесте. При сохранении теста работой задание станет новой карточкой банка.</p>}
        <label>Условие<Input.TextArea aria-label="Условие задания" autoSize={{ minRows: 4, maxRows: 14 }} value={edit.statement_md}
          onChange={e => setEdit(prev => ({ ...prev, statement_md: e.target.value }))} /></label>
        <MathRenderer text={edit.statement_md} />
        <label>Ответ<Input aria-label="Ответ задания" maxLength={500} value={edit.answer}
          onChange={e => setEdit(prev => ({ ...prev, answer: e.target.value }))} /></label>
      </div>}
    </Modal>
  </Modal>;
}
