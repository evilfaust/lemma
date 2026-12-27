import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, App, Button, Checkbox, Input, Modal, Spin } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import { useReferenceData } from '../../../contexts/ReferenceDataContext';
import { useOptionalAuth } from '../../../contexts/AuthContext';
import MathRenderer from '../../MathRenderer';
import TaskSelectModal from '../../TaskSelectModal';
import EditorMenu from '../../work-editor/EditorMenu';
import { StatementText } from '../../work-editor/Statement';
import { dailyError } from '../../../utils/dailyTests';
import { dailyFileUrl, dailyMediaMarkdown } from '../../../utils/dailyTestMedia';
import { ANY, audience, dayText, momentText, publishBlock, publishLabel, students, timeText, plural } from '../../../utils/dailyDesk';
import { ClassChips } from './DeskList';
import { rowMenu } from './deskMenu';
import { generatorsOf, useBaseNumbers } from './baseNumbers';
import { generateOneTask } from './weekGeneration';
import StudentLook from './StudentLook';

const NO_IMAGES = [];
const typeOf = task => String(task.generator || '').split('·').at(-1).trim();
/** Ответ задачи так, как его пишет ученик: «0,5», варианты записи — через «или». */
const answerText = answer => String(answer || '').split('|').map(part => part.trim().replace(/(\d)\.(\d)/g, '$1,$2')).filter(Boolean).join(' или ');

function whenLine(row, now) {
  const opens = `${dayText(row.opens_at)} в ${timeText(row.opens_at)}`, due = `сдать до ${momentText(row.deadline)}`;
  if (row.phase === 'cancelled') return 'отменён';
  if (row.phase === 'late') return `должен был открыться ${opens}, ${due}`;
  if (Date.parse(row.opens_at) > now) return `откроется ${opens}, ${due}`;
  return row.state === 'draft' ? `откроется сразу после публикации, ${due}` : `${row.phase === 'past' ? 'был открыт' : 'открыт'} с ${opens}, ${due}`;
}

function TaskCard({ task, fileToken, editable, busy, menu }) {
  const source = task.generator ? 'генератор' : task.source_task ? 'банк' : 'своя';
  return <article className={`hw-task${busy ? ' is-busy' : ''}`} id={`hw-task-${task.number}`} tabIndex={-1} aria-busy={busy} aria-label={`Задание ${task.number}`}>
    <b className="hw-task-no">{task.number}</b>
    <div className="we-stm"><StatementText md={dailyMediaMarkdown(task.statement_md, fileToken)} images={NO_IMAGES}
      picture={task.show_image && task.image ? dailyFileUrl(task.image, fileToken) : ''} /></div>
    <div className="hw-answer"><span>Ответ</span><strong className={task.answer ? '' : 'hw-bad'}>{answerText(task.answer) || (task.response_type === 'written' ? 'проверяете вы' : 'не задан')}</strong>
      <small>{source}{task.edited ? (task.bank_fixed ? ', исправлено и в банке' : ', изменено') : ''}</small>
      {editable && <EditorMenu className="hw-swap" button={busy ? 'Меняем…' : 'Заменить'} label={`Заменить задание ${task.number}`} items={busy ? [] : menu} />}
    </div>
  </article>;
}

function EditTask({ value, canFixBank, busy, onSave, onClose }) {
  const [form, setForm] = useState({ statement_md: value.statement_md, answer: value.answer || '', fix_bank: canFixBank && !!value.source_task });
  const bank = canFixBank && !!value.source_task;
  return <Modal open width={760} title={`Задание ${value.number}: условие и ответ`} okText={form.fix_bank ? 'Исправить везде' : 'Сохранить в тесте'} cancelText="Отмена" confirmLoading={busy}
    okButtonProps={{ disabled: !form.statement_md.trim() || !form.answer.trim() }} onCancel={() => !busy && onClose()}
    onOk={() => onSave({ statement_md: form.statement_md, answer: form.answer, ...(form.fix_bank ? { fix_bank: true } : {}) })}>
    <div className="hw hw-dialog hw-stack">
      <label className="hw-title">Условие<Input.TextArea autoSize={{ minRows: 4, maxRows: 14 }} value={form.statement_md} onChange={event => setForm({ ...form, statement_md: event.target.value })} /></label>
      <div className="hw-preview"><MathRenderer text={form.statement_md} /></div>
      <label className="hw-title">Ответ<Input maxLength={500} value={form.answer} onChange={event => setForm({ ...form, answer: event.target.value })} /></label>
      {bank ? <Checkbox checked={form.fix_bank} onChange={event => setForm({ ...form, fix_bank: event.target.checked })}>Исправить и в банке задач: правка дойдёт до всех работ с этой задачей</Checkbox>
        : <p className="hw-note">Изменится только этот тест, задача в банке останется прежней.</p>}
    </div>
  </Modal>;
}

/**
 * Проверка собранных тестов: задачи с ответами, замена на месте, вид ученика, публикация.
 * rows — строки списка (по одной на дату), look — открыт вид ученика.
 */
export default function TestReview({ rows, look, onLook, now, canEdit, busy: pageBusy, act, onPublish, onBack }) {
  const { message } = App.useApp();
  const { subtopics = [] } = useReferenceData();
  const canFixBank = !!useOptionalAuth()?.canEdit;
  const numbers = useBaseNumbers();
  const [active, setActive] = useState(rows[0].ids[0]);
  const row = rows.find(item => item.ids.includes(active)) || rows[0];
  const testId = row.ids[0];
  const [previews, setPreviews] = useState({}), [errors, setErrors] = useState({});
  const [variantNumber, setVariantNumber] = useState(1);
  const [changing, setChanging] = useState(null), [picker, setPicker] = useState(null), [edit, setEdit] = useState(null);

  const loadOne = useCallback(async id => {
    setErrors(prev => ({ ...prev, [id]: '' }));
    try { const result = await api.getDailyTestPreview(id); setPreviews(prev => ({ ...prev, [id]: result })); } catch (err) { setErrors(prev => ({ ...prev, [id]: dailyError(err) })); }
  }, []);
  const known = previews[testId];
  useEffect(() => { if (!known) loadOne(testId); }, [testId, known, loadOne]);

  const variants = known?.snapshot?.variants || [];
  const variant = variants.find(item => item.number === variantNumber) || variants[0];
  const tasks = useMemo(() => variant?.tasks || [], [variant]);
  const title = number => numbers.find(item => item.number === number)?.title || '';
  const editable = canEdit && row.state === 'draft';
  const drafts = rows.filter(item => item.state === 'draft');
  const block = publishBlock(drafts, now);

  const replace = async (task, mode, extra = {}) => {
    setChanging(task.number);
    try {
      const result = await api.manageDailyTests('replace_task', { id: testId, number: task.number, variant: variant.number, mode, expected_revision: known.snapshot.content_revision || 0, ...extra });
      setPreviews(prev => {
        const current = prev[testId], undo = { ...current.snapshot.undo }, key = `${variant.number}:${task.number}`;
        if (result.can_undo) undo[key] = task; else delete undo[key];
        return { ...prev, [testId]: { ...current, test: result.test, snapshot: { ...current.snapshot, undo, content_revision: result.content_revision,
          variants: current.snapshot.variants.map(item => (item.number !== variant.number ? item : { ...item, tasks: item.tasks.map(other => (other.number === task.number ? result.task : other)) })) } } };
      });
      return true;
    } catch (err) {
      message.error(dailyError(err));
      // Тест могли поменять в другом окне: показать то, что лежит на сервере.
      if (err?.status === 409 || /обнов|измен/i.test(dailyError(err))) loadOne(testId);
      return false;
    } finally { setChanging(null); }
  };
  const generate = async (task, generatorId) => {
    const numberRow = numbers.find(item => item.number === task.number);
    const wanted = known.snapshot.generation?.request?.plan?.[task.number]?.subtopics || [];
    setChanging(task.number);
    let made;
    try {
      made = await generateOneTask({ topic: numberRow.topic, subtopics, generatorId, currentId: typeOf(task), selectedSubtopics: generatorsOf(numberRow, wanted).length ? wanted : [],
        avoid: variants.flatMap(item => item.tasks.map(other => other.statement_md)) });
    } catch (err) { setChanging(null); message.error(dailyError(err)); return; }
    await replace(task, 'generated', { task: made });
  };
  const menuOf = task => {
    const makers = generatorsOf(numbers.find(item => item.number === task.number));
    const same = task.generator && makers.some(item => item.id === typeOf(task));
    return [
      known.snapshot.undo?.[`${variant.number}:${task.number}`] && { label: 'Вернуть прежнюю', run: () => replace(task, 'undo') },
      same && { label: 'Такая же с другими числами', run: () => generate(task, typeOf(task)) },
      makers.length > 0 && { label: task.generator ? 'Другой тип из генератора' : 'Задача из генератора', run: () => generate(task, ANY) },
      { label: 'Другая из банка', hint: 'Без повторов прошлых тестов', run: () => replace(task, 'another') },
      { label: 'Выбрать в банке…', run: () => setPicker(task) },
      'line',
      { label: 'Исправить условие или ответ…', run: () => setEdit(task) },
    ];
  };
  const go = number => {
    const card = document.getElementById(`hw-task-${number}`);
    card?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    card?.focus({ preventScroll: true });
  };
  const switchTest = id => { setActive(id); setVariantNumber(1); window.scrollTo({ top: 0 }); };
  const who = audience(row);
  const emptyRow = drafts.find(item => item.empty), lateRow = drafts.find(item => item.phase === 'late');

  return <div className="hw-narrow">
    <button type="button" className="hw-back" onClick={onBack}>‹ Домашние тесты</button>
    <header className="hw-head"><div><h1 className="hw-h1">{row.title}</h1>
      <div className="hw-line"><ClassChips row={row} /><span className="hw-own">{whenLine(row, now)}</span></div></div>
      <div className="hw-head-side">{!!tasks.length && <div className="hw-seg" role="group" aria-label="Вид">
        <button type="button" aria-pressed={!look} onClick={() => onLook(false)}>Задачи и ответы</button>
        <button type="button" aria-pressed={look} onClick={() => onLook(true)}>Как видит ученик</button></div>}
        <EditorMenu label="Ещё о тесте" items={rowMenu(row, { act, canEdit, inside: true })} /></div>
    </header>
    {(rows.length > 1 || variants.length > 1) && <div className="hw-filter">
      {rows.length > 1 && rows.map(item => <button type="button" key={item.key} aria-pressed={item === row} onClick={() => switchTest(item.ids[0])}>{dayText(item.opens_at)}</button>)}
      {rows.length > 1 && variants.length > 1 && <i aria-hidden="true" />}
      {variants.length > 1 && variants.map(item => <button type="button" key={item.number} aria-pressed={item === variant} onClick={() => setVariantNumber(item.number)}>Вариант {item.number}</button>)}
    </div>}
    {errors[testId] ? <Alert type="error" showIcon message="Не удалось открыть тест" description={errors[testId]} action={<Button onClick={() => loadOne(testId)}>Повторить</Button>} />
      : !known ? <div className="hw-wait"><Spin /></div>
        : !tasks.length ? <div className="hw-empty is-row"><b>В этом тесте ещё нет задач</b>{editable && <Button className="hw-accent" onClick={() => act('editor', row)}>Собрать задачи</Button>}</div>
          : look ? <StudentLook key={`${testId}-${variant.number}`} title={row.title} tasks={tasks} fileToken={known.file_token} />
            : <div className="hw-review"><nav className="hw-rail" aria-label="Номера заданий">{tasks.map(task => <button type="button" key={task.key} onClick={() => go(task.number)}><b>{task.number}</b><span>{title(task.number)}</span></button>)}</nav>
              <div>{tasks.map(task => <TaskCard key={task.key} task={task} fileToken={known.file_token} editable={editable} busy={changing === task.number} menu={editable ? menuOf(task) : []} />)}</div></div>}
    {canEdit && drafts.length > 0 && <div className="hw-foot">
      <span>{block === 'empty' ? `${dayText(emptyRow.opens_at)}: в тесте ещё нет задач. ` : block === 'date' ? `${dayText(lateRow.opens_at)}: дата открытия прошла. ` : ''}
        {plural(who.total, 'Увидит', 'Увидят', 'Увидят')} {students(who.total)}: {who.text}{drafts.length > 1 && <>. {drafts.length === 2 ? 'Оба теста' : `Все ${drafts.length} ${plural(drafts.length, 'тест', 'теста', 'тестов')}`} — {drafts.map(item => dayText(item.opens_at)).join(', ')}</>}</span>
      {block === 'date' ? <Button type="primary" onClick={() => act('dates', lateRow)}>Выбрать новую дату</Button>
        : <Button type="primary" loading={pageBusy} disabled={block === 'empty' || changing !== null || !who.total} onClick={() => onPublish(drafts)}>{publishLabel(drafts.length)}</Button>}
    </div>}
    <TaskSelectModal visible={!!picker} onCancel={() => setPicker(null)} initialFilters={picker ? { exam_type: 'ege_base', topic: picker.topic } : null}
      excludeIds={tasks.map(task => task.source_task).filter(Boolean)}
      onSelect={async found => { const task = picker; setPicker(null); await replace(task, 'task', { task_id: found.id }); }} />
    {edit && <EditTask key={edit.key} value={edit} canFixBank={canFixBank} busy={changing !== null} onClose={() => setEdit(null)}
      onSave={async body => { if (await replace(edit, 'edit', body)) setEdit(null); }} />}
  </div>;
}
