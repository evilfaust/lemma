import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { App, Button, Drawer, Input, Modal, Spin } from 'antd';
import { useNavigate } from 'react-router-dom';
import { useOptionalAuth } from '../../../contexts/AuthContext';
import { useReferenceData } from '../../../contexts/ReferenceDataContext';
import { useTaskEditing } from '../../../hooks/useTaskEditing';
import useLeaveGuard from '../../../hooks/useLeaveGuard';
import useStatementImages from '../../../hooks/useStatementImages';
import useTaskPairs from '../../../hooks/useTaskPairs';
import useVariantHistory from '../../../hooks/useVariantHistory';
import { api } from '../../../shared/services/pocketbase';
import { plural } from '../../../utils/todayDesk';
import { composition, insertTask, moveTask, removeTask, replaceTask, subtopicName, twinGroups, twinsOf } from '../../../utils/workEditor';
import AddPanel from '../../work-editor/AddPanel';
import ReplacePanel from '../../work-editor/ReplacePanel';
import TaskCard from '../../work-editor/TaskCard';
import '../../work-editor/workEditor.css';
import './practice.css';
import { loadWorkTasks, saveComposition, saveItemTexts, workIdOf } from './workTasks';

const TaskEditModal = lazy(() => import('../../TaskEditModal'));
const EMPTY = { number: 1, tasks: [] };
const NO_FILTERS = { search: '', exam: '', topic: '', subtopic: '', difficulty: '', tags: [] };
const NO_ROSTER = [];

const MODE_TEXT = {
  item: {
    locked: 'Ученик уже начал эту работу, поэтому задачи в ней не поменять. Название и пояснение — можно.',
    copy: 'Эта работа выдана не только этому ученику или взята из «Моих работ». Новый состав сохранится в его личной копии, у остальных ничего не изменится.',
  },
  block: {
    locked: 'Работу уже начали решать, поэтому задачи в ней не поменять. Название и пояснение — можно.',
    copy: 'Эта работа выдана не только в этом задании. Новый состав сохранится в копии для этого класса, в других местах ничего не изменится.',
  },
};

/**
 * Работа каникулярного задания без ухода со страницы (v3.9.660): название и
 * пояснение ученику, порядок, правка, замена и добавление задач. Куда
 * записывается состав — workTasks.editMode.
 *
 * target — { item } или { block }, null — закрыто; onBlock(block) — сохранить общий блок.
 */
export default function WorkTasksDrawer({ target, student, campaign, back, onBlock, onClose, onChanged }) {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const teacherId = useOptionalAuth()?.teacher?.id;
  const { topics = [], subtopics = [], tags = [], years = [], sources = [] } = useReferenceData();
  const [status, setStatus] = useState('loading'); // loading | ready | missing | failed
  const [data, setData] = useState(null);           // { work, lost, mode }
  const [saved, setSaved] = useState([]);
  const [texts, setTexts] = useState({ title: '', description: '' });
  const [chosen, setChosen] = useState(0);
  const [answers, setAnswers] = useState(false);
  const [panel, setPanel] = useState(null);         // { kind: 'add' } | { kind: 'replace', id, origin }
  const [filters, setFilters] = useState(NO_FILTERS);
  const [saving, setSaving] = useState(false);
  const [asking, setAsking] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { variants, canUndo, change, undo, patch, reset } = useVariantHistory();

  const open = !!target;
  const source = target?.block || target?.item;
  const was = useMemo(() => ({
    title: target?.block ? target.block.title || target.block.work_title || '' : target?.item?.title || '',
    description: (target?.block ? target.block.description : target?.item?.params?.description) || '',
  }), [target]);
  const workId = target ? workIdOf(target) : null;

  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    setTexts(was);
    setPanel(null); setChosen(0); setAsking(false); setData(null);
    reset([]); setSaved([]);
    // Тест из генератора: задач банка в нём нет, здесь — только тексты.
    if (!workId) { setStatus('ready'); return undefined; }
    setStatus('loading');
    loadWorkTasks(target).then((found) => {
      if (!alive) return;
      if (!found) { setStatus('missing'); return; }
      setData(found);
      reset(found.variants);
      setSaved(found.variants);
      setStatus('ready');
    }).catch((error) => {
      console.error('Work tasks load:', error);
      if (alive) setStatus('failed');
    });
    return () => { alive = false; };
    // Список позади мог перечитаться — начатые правки не сбрасываем.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, source?.id, attempt]);

  const index = Math.min(chosen, Math.max(0, variants.length - 1));
  const variant = variants[index] || EMPTY;
  const { tasks } = variant;
  const locked = data?.mode === 'locked';
  const tasksDirty = useMemo(() => composition(variants) !== composition(saved), [variants, saved]);
  const textsDirty = texts.title.trim() !== was.title.trim() || texts.description.trim() !== was.description.trim();
  const dirty = open && status === 'ready' && (tasksDirty || textsDirty);
  const empty = tasksDirty && variants.some((v) => !v.tasks.length);
  const guard = useLeaveGuard(dirty);

  const subtopicById = useMemo(() => new Map(subtopics.map((s) => [s.id, s])), [subtopics]);
  const images = useStatementImages(tasks, open);
  const { pairs } = useTaskPairs(tasks);
  const twins = useMemo(() => twinGroups(tasks, pairs), [tasks, pairs]);
  // Правка самой задачи в банке — не правка состава.
  const patchTasks = useCallback((fn) => { patch(fn); setSaved(fn); }, [patch]);
  const editing = useTaskEditing(variants, change, patchTasks);

  const replaceAt = panel?.kind === 'replace'
    ? [panel.id, panel.origin.id].reduce((at, id) => (at >= 0 ? at : tasks.findIndex((t) => t.id === id)), -1) : -1;
  const remove = (at) => {
    if (panel?.id === tasks[at].id) setPanel(null);
    change((v) => removeTask(v, index, at));
  };
  const openAdd = () => {
    const near = tasks.at(-1);
    const topic = topics.find((t) => t.id === near?.topic);
    if (filters === NO_FILTERS && topic) setFilters({ ...NO_FILTERS, exam: topic.exam_type || '', topic: topic.id });
    setPanel({ kind: 'add' });
  };

  const save = async () => {
    const title = texts.title.trim();
    if (!title) { message.warning('Введите название работы'); return false; }
    setSaving(true);
    // После неудачной записи названия состав уже мог лежать в копии.
    let at = data?.work.id ?? workId;
    try {
      if (tasksDirty) {
        at = await saveComposition(target, { work: data.work, variants, title, student, campaign, teacherId });
        if (at === 'locked') {
          setData((d) => ({ ...d, mode: 'locked' }));
          message.warning('Пока вы правили, работу начали решать. Новый состав не сохранён');
          return false;
        }
        setSaved(variants);
        setData((d) => ({ ...d, work: { ...d.work, id: at } }));
      }
      const description = texts.description.trim();
      if (target.item) {
        if (textsDirty) await saveItemTexts(target.item, { title, description, workId: at });
      } else if (textsDirty || at !== workId) {
        await onBlock({ ...target.block, title, description, work_id: at });
        if (textsDirty && target.block.session_id) await api.updateSession(target.block.session_id, { student_title: title });
      }
      message.success(at !== workId && target.item ? 'Сохранено в личной копии ученика' : 'Сохранено');
      return true;
    } catch (error) {
      console.error('Work tasks save:', error);
      message.error('Не удалось сохранить. Правки остались на экране — попробуйте ещё раз');
      // Состав мог уже уйти в копию — страница позади должна это знать.
      if (at !== workId) onChanged();
      return false;
    } finally {
      setSaving(false);
    }
  };
  const finish = () => { onChanged(); onClose(); };
  const close = () => { if (dirty) setAsking(true); else onClose(); };
  const stay = () => { setAsking(false); guard.stay(); };
  const drop = () => { if (guard.pending) guard.leave(); setAsking(false); onClose(); };
  const saveAndLeave = async () => {
    if (!await save()) { stay(); return; }
    setAsking(false);
    if (guard.pending) guard.leave();
    finish();
  };

  const note = MODE_TEXT[target?.block ? 'block' : 'item'][data?.mode];

  return (
    <Drawer
      open={open} onClose={close} width="min(1180px, 100vw)" destroyOnHidden keyboard={!editing.editModalVisible && !asking}
      title={target?.block ? 'Общая работа класса' : `Работа · ${student?.name || ''}`}
      footer={(
        <div className="pr-foot">
          <span>{empty ? 'В работе не осталось задач — добавьте хотя бы одну' : ''}</span>
          <Button onClick={close}>{dirty ? 'Отмена' : 'Закрыть'}</Button>
          <Button type="primary" disabled={!dirty || empty} loading={saving}
            onClick={async () => { if (await save()) finish(); }}>Сохранить</Button>
        </div>
      )}
    >
      {status === 'loading' && <div className="pr-state"><Spin /></div>}
      {status === 'missing' && <div className="pr-state"><p>Этой работы больше нет в «Моих работах».</p></div>}
      {status === 'failed' && (
        <div className="pr-state"><p>Работа не загрузилась — нет связи.</p><Button onClick={() => setAttempt((n) => n + 1)}>Повторить</Button></div>
      )}
      {status === 'ready' && open && (
        <div className="we wt">
          <div className="wt-fields">
            <label>Название для ученика<Input value={texts.title} maxLength={300} onChange={(e) => setTexts({ ...texts, title: e.target.value })} /></label>
            <label>Пояснение ученику
              <Input.TextArea autoSize={{ minRows: 1, maxRows: 5 }} maxLength={1000} value={texts.description}
                onChange={(e) => setTexts({ ...texts, description: e.target.value })} />
            </label>
          </div>
          {note && <p className={`wt-note${locked ? ' is-lock' : ''}`}>{note}</p>}
          {data?.lost.length > 0 && <p className="we-lock is-warn">Часть задач удалили из банка, здесь их нет.</p>}
          {data && (
            <>
              <div className="wt-head">
                {variants.length > 1 && variants.map((v, k) => (
                  <Button key={v.number} size="small" type={k === index ? 'primary' : 'default'} onClick={() => { setChosen(k); setPanel(null); }}>Вариант {v.number}</Button>
                ))}
                <b>{tasks.length} {plural(tasks.length, 'задача', 'задачи', 'задач')}</b>
                <Button size="small" aria-pressed={answers} onClick={() => setAnswers(!answers)}>{answers ? 'Скрыть ответы' : 'Показать ответы'}</Button>
                {!locked && <Button size="small" disabled={!canUndo} onClick={undo}>Отменить правку</Button>}
                {!locked && <Button size="small" type="primary" ghost onClick={openAdd}>Добавить задачи</Button>}
                <Button size="small" type="link" className="is-right"
                  onClick={() => navigate(`/app/works/${workId}/edit${back ? `?back=${encodeURIComponent(back)}` : ''}`)}>Полный редактор и печать</Button>
              </div>
              <div className={`wt-cols${panel ? ' has-panel' : ''}`}>
                <section className={`we-list${locked ? ' is-locked' : ''}`} aria-label="Задачи работы">
                  {tasks.map((task, at) => (
                    <TaskCard key={task.id} task={task} at={at} subtopic={subtopicName(task, subtopicById)} twins={twinsOf(task.id, tasks, twins)}
                      images={images.get(task.id)} answers={answers}
                      onGo={(to) => document.querySelector(`.wt [data-at="${to}"]`)?.scrollIntoView({ block: 'center' })}
                      onEdit={() => editing.handleEditTask(task)}
                      onReplace={locked ? undefined : () => setPanel({ kind: 'replace', id: task.id, origin: task })}
                      onRemove={locked ? undefined : () => remove(at)}
                      menu={[
                        { label: 'Выше', disabled: at === 0, run: () => change((v) => moveTask(v, index, at, at - 1)) },
                        { label: 'Ниже', disabled: at === tasks.length - 1, run: () => change((v) => moveTask(v, index, at, at + 1)) },
                      ]} />
                  ))}
                </section>
                {panel?.kind === 'add' && (
                  <AddPanel variant={variant} at={null} filters={filters} onFilters={setFilters} topics={topics} subtopics={subtopics}
                    subtopicById={subtopicById} tags={tags} roster={NO_ROSTER} workId={workId}
                    onAdd={(task) => change((v) => insertTask(v, index, null, task))} onRemove={remove} onClose={() => setPanel(null)} />
                )}
                {panel?.kind === 'replace' && replaceAt >= 0 && (
                  <ReplacePanel key={panel.origin.id} variants={variants} index={index} at={replaceAt} origin={panel.origin} subtopicById={subtopicById}
                    imagesByTask={images} roster={NO_ROSTER} workId={workId} onClose={() => setPanel(null)}
                    onPut={(task) => { change((v) => replaceTask(v, index, replaceAt, task)); setPanel({ ...panel, id: task.id }); }} />
                )}
              </div>
            </>
          )}
        </div>
      )}
      {editing.editModalVisible && (
        <Suspense fallback={null}>
          <TaskEditModal visible task={editing.taskToEdit} onClose={editing.handleCancelEdit} onSave={editing.handleSaveEdit}
            onCopied={locked ? undefined : editing.handleCopied} nav={editing.editNav()}
            editDescription="Правка изменит саму задачу в банке — во всех работах, где она стоит."
            allTags={tags} allSources={sources} allYears={years} allSubtopics={subtopics} allTopics={topics} />
        </Suspense>
      )}
      <Modal open={asking || guard.pending} title="Сохранить правки?" width={420} onCancel={stay}
        footer={[
          <Button key="stay" onClick={stay} disabled={saving}>Остаться</Button>,
          <Button key="drop" danger onClick={drop} disabled={saving}>Не сохранять</Button>,
          <Button key="save" type="primary" onClick={saveAndLeave} loading={saving} disabled={empty}>Сохранить</Button>,
        ]}>
        Без сохранения они пропадут.
      </Modal>
    </Drawer>
  );
}
