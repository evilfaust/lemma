import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { App, Button, Modal, Select, Spin } from 'antd';
import { api } from '../services/pocketbase';
import { useAuth } from '../contexts/AuthContext';
import { useTaskEditing } from '../hooks';
import useClassSolved, { useClassRoster } from '../hooks/useClassSolved';
import useIsMobile from '../hooks/useIsMobile';
import useStatementImages from '../hooks/useStatementImages';
import useTaskPairs from '../hooks/useTaskPairs';
import useWorkClassGroups from '../hooks/useWorkClassGroups';
import { ensureOpenSession } from '../utils/openSession';
import { similarVariant } from '../utils/similarService';
import { plural } from '../utils/todayDesk';
import { linkWorkClass, workClassFields } from '../utils/workClass';
import {
  addVariant, classSolved, hasTask, insertTask, listText, mismatchNote, moveRow, moveTask, removeTask, removeVariant,
  replaceTask, sendTask, setTaskOption, shuffleVariant, subtopicName, taskLabels, twinGroups, twinsOf, variantChecks, workMarkdown,
} from '../utils/workEditor';
import { TOPIC_SELECT, topicOptionLabel } from './shared/topicSelect';
import { WorkClassEditor } from './worksheet/WorkClassField';
import AddPanel from './work-editor/AddPanel';
import EditorHeader, { SaveButton } from './work-editor/EditorHeader';
import EditorMenu from './work-editor/EditorMenu';
import OrderPanel from './work-editor/OrderPanel';
import ReplacePanel from './work-editor/ReplacePanel';
import SideBySide from './work-editor/SideBySide';
import TaskCard from './work-editor/TaskCard';
import TaskRail from './work-editor/TaskRail';
import VariantBar from './work-editor/VariantBar';
import './work-editor/workEditor.css';

const FillSimilarModal = lazy(() => import('./worksheet/oral-generator/FillSimilarModal'));
const SendToMarathonModal = lazy(() => import('./worksheet/SendToMarathonModal'));
const SessionPanel = lazy(() => import('./worksheet/SessionPanel'));
const TaskEditModal = lazy(() => import('./TaskEditModal'));
const TaskReplaceModal = lazy(() => import('./TaskReplaceModal'));
const WorkPrintPreview = lazy(() => import('./worksheet/WorkPrintPreview'));
const WorkShowPanel = lazy(() => import('./worksheet/WorkShowPanel'));
const WorksheetGridPrint = lazy(() => import('./worksheet/WorksheetGridPrint'));

const NO_VARIANT = { number: 1, tasks: [] };
const NO_FILTERS = { search: '', exam: '', topic: '', subtopic: '', difficulty: '', tags: [] };
const byId = list => new Map(list.map(item => [item.id, item]));

function Toast({ text, onUndo, onHide }) {
  useEffect(() => {
    const timer = setTimeout(onHide, 7000);
    return () => clearTimeout(timer);
  }, [onHide]);
  return (
    <div className="we-toast" role="status">
      <span>{text}</span>
      <button type="button" onClick={onUndo}>Вернуть</button>
    </div>
  );
}

function TopicChoice({ initial, options, onChange }) {
  const [value, setValue] = useState(initial);
  return (
    <Select aria-label="Основная тема" value={value || undefined} placeholder="Без темы" allowClear options={options} optionFilterProp="label"
      style={{ width: '100%' }} {...TOPIC_SELECT} onChange={(next) => { setValue(next); onChange(next || null); }} />
  );
}

/**
 * Редактор работы (v3.9.625). Состав и параметры держит страница
 * (WorkEditorPage), здесь — экран: шапка, варианты, задачи, панель справа.
 * 🚨 Состав меняем только через `edit` (utils/workEditor): на прежних снимках
 * держится «Отменить».
 */
export default function WorkEditor({
  work, backTo = '/app/works', meta, onMeta, variants, setVariants, patchTasks, canUndo, onUndo, lost = [],
  hasAttempts, attemptCount = 0, compositionDirty = false, dirty = false, saving = false, onSave, onCopy,
  onWorkChange, sessions = [], onSessionsChange,
  topics = [], tags = [], subtopics = [], years = [], sources = [],
}) {
  const { message, modal } = App.useApp();
  const { canEdit } = useAuth();
  const navigate = useNavigate();
  const narrow = useIsMobile();
  const root = useRef(null);
  // «Распечатать» в «Моих работах» открывает сразу печатный лист (?print=1).
  const [searchParams] = useSearchParams();
  const printOnly = searchParams.get('print') === '1';
  const [screen, setScreen] = useState(printOnly ? 'print' : 'edit'); // edit | print | grid
  const [chosen, setChosen] = useState(0);
  const [sideOn, setSideOn] = useState(false);
  const [answers, setAnswers] = useState(false);
  // { kind: 'add', after, was } — вставлять после задачи after (нет её — на место was; null — в конец);
  // { kind: 'replace', id, origin, back } — заменяем задачу id; { kind: 'order' }
  const [panel, setPanel] = useState(null);
  const [filters, setFilters] = useState(null);
  const [only, setOnly] = useState(null);
  const [toast, setToast] = useState(null);
  const [dialog, setDialog] = useState(null); // session | show | marathon | fill | { usage, number }
  const [jump, setJump] = useState(null);
  const [pick, setPick] = useState(0);
  const [lessons, setLessons] = useState({ count: 0, group: null });
  const [sessionsVersion, setSessionsVersion] = useState(0);
  const [done, setDone] = useState(0);
  const [usage, setUsage] = useState(() => new Map());

  const classGroups = useWorkClassGroups(Boolean(work));
  const groupsById = useMemo(() => byId(classGroups), [classGroups]);
  const topicById = useMemo(() => byId(topics), [topics]);
  const subtopicById = useMemo(() => byId(subtopics), [subtopics]);
  const workClass = linkWorkClass(meta.workClass, classGroups);

  const index = Math.max(0, Math.min(chosen, variants.length - 1));
  const variant = variants[index] || NO_VARIANT;
  const { tasks } = variant;
  const side = sideOn && !narrow && !panel && variants.length > 1;
  const requiresCopy = hasAttempts && compositionDirty;
  const total = variants.reduce((sum, v) => sum + v.tasks.length, 0);

  // Что проверить в варианте
  const { pairs, status: pairsStatus } = useTaskPairs(tasks);
  const roster = useClassRoster(workClass?.groupId || lessons.group);
  const solved = useClassSolved(useMemo(() => tasks.map(t => t.id), [tasks]), roster, work.id);
  const twins = useMemo(() => twinGroups(tasks, pairs), [tasks, pairs]);
  const checks = useMemo(() => variantChecks(tasks, { pairs, solved, roster: roster.length }), [tasks, pairs, solved, roster]);
  const marked = useMemo(() => new Set(checks.flatMap(c => c.ids)), [checks]);
  const filter = checks.find(c => c.key === only);
  const note = side ? mismatchNote(variants) : null;

  const allTasks = useMemo(() => variants.flatMap(v => v.tasks), [variants]);
  const images = useStatementImages(side ? allTasks : tasks, screen === 'edit');
  const labels = useMemo(() => taskLabels(tasks, { topics: topicById, subtopics: subtopicById }), [tasks, topicById, subtopicById]);
  const editing = useTaskEditing(variants, setVariants, patchTasks);

  // Сколько учеников сдали — как в «Моих работах»; без сводки покажем попытки.
  useEffect(() => {
    if (!attemptCount) return undefined;
    let alive = true;
    api.getWorkStats([work.id]).then((stats) => { if (alive) setDone(stats?.[work.id]?.fate?.done || 0); }).catch(() => {});
    return () => { alive = false; };
  }, [work.id, attemptCount]);

  /* ── Место на экране ── */

  // Панель сужает колонку, и текст над глазами перетекает: держим на месте
  // верхнюю видимую карточку (или карточку id).
  const held = useRef(null);
  const hold = (id) => {
    const cards = [...(root.current?.querySelectorAll('.we-task') || [])];
    const card = id ? cards.find(c => c.dataset.task === id) : cards.find(c => c.getBoundingClientRect().bottom > 80);
    held.current = card || id ? { id: id || card.dataset.task, top: card?.getBoundingClientRect().top ?? null } : null;
  };
  useLayoutEffect(() => {
    const place = held.current;
    if (!place) return;
    held.current = null;
    const card = root.current?.querySelector(`[data-task="${place.id}"]`);
    if (!card) return;
    const shift = place.top == null ? 0 : card.getBoundingClientRect().top - place.top;
    if (place.top == null) card.scrollIntoView?.({ block: 'center' });
    else if (shift) window.scrollBy({ top: shift, behavior: 'instant' });
  }, [panel, side]);

  useLayoutEffect(() => {
    if (!jump) return;
    const card = root.current?.querySelector(jump.row != null ? `[data-row="${jump.row}"]` : `[data-task="${jump.id}"]`);
    card?.scrollIntoView?.({ block: jump.row != null ? 'center' : 'start' });
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      card?.animate?.([{ backgroundColor: 'var(--accent-soft)' }, { backgroundColor: 'transparent' }], { duration: 1600, easing: 'ease-out' });
    }
  }, [jump]);

  const go = (at) => { setOnly(null); setJump({ id: tasks[at]?.id }); };

  /* ── Правки состава ── */

  const hideToast = useCallback(() => setToast(null), []);
  const edit = (fn, text) => {
    setVariants(fn);
    setToast(text ? { text, key: Date.now() } : null);
  };
  const undo = useCallback(() => { onUndo(); setToast(null); }, [onUndo]);

  const move = (from, to) => edit(v => moveTask(v, index, from, to), `Задача ${from + 1} теперь № ${to + 1}`);
  const remove = (at) => {
    const task = tasks[at];
    edit(v => removeTask(v, index, at), `Задача ${at + 1} убрана`);
    if (panel?.after === task.id) setPanel({ ...panel, after: tasks[at - 1]?.id ?? null, was: at });
    if (panel?.id === task.id) setPanel(null);
  };
  const send = (at, target) => edit(v => sendTask(v, index, at, target), `Задача ${at + 1} перенесена в вариант ${variants[target].number}`);

  /* ── Панель ── */

  const openPanel = (next, id) => { hold(id); setPanel(next); };
  const closePanel = useCallback(() => {
    hold();
    setPanel(null);
  }, []);

  const addAt = panel?.kind === 'add' && panel.was != null ? (() => {
    const found = tasks.findIndex(t => t.id === panel.after);
    return found >= 0 ? found + 1 : Math.min(panel.was, tasks.length);
  })() : null;
  const replaceAt = panel?.kind === 'replace' ? [panel.id, panel.origin.id].reduce((at, id) => (at >= 0 ? at : tasks.findIndex(t => t.id === id)), -1) : -1;

  // at = null — в конец. Отбор запоминаем; но «Вставить сюда» с закрытой
  // панели начинает с темы соседней задачи.
  const openAdd = (at = null) => {
    const near = tasks[at == null ? tasks.length - 1 : at - 1];
    if (!filters || (at != null && panel?.kind !== 'add')) {
      setFilters({ ...NO_FILTERS, exam: topicById.get(near?.topic)?.exam_type || '', topic: near?.topic || '' });
    }
    openPanel(at == null ? { kind: 'add' } : { kind: 'add', after: near?.id, was: at });
    setOnly(null);
  };
  const add = (task) => {
    edit(v => insertTask(v.length ? v : addVariant(v), index, addAt, task));
    if (addAt != null) setPanel({ kind: 'add', after: task.id, was: addAt });
  };
  const openReplace = (variantIndex, at) => {
    const task = variants[variantIndex].tasks[at];
    setChosen(variantIndex);
    setOnly(null);
    openPanel({ kind: 'replace', id: task.id, origin: task }, task.id);
  };
  const put = (task) => {
    edit(v => replaceTask(v, index, replaceAt, task), task.id === panel.origin.id ? null : `Задача ${replaceAt + 1} заменена`);
    setPanel({ ...panel, id: task.id });
  };
  const chooseVariant = (next) => {
    setChosen(next);
    setOnly(null);
    if (panel) setPanel(panel.kind === 'replace' ? null : { kind: panel.kind });
  };

  /* ── Варианты ── */

  const openNew = (next, text) => {
    edit(next, text);
    setChosen(variants.length);
    setOnly(null);
  };
  const addSimilar = async () => {
    const hide = message.loading(`Подбираю похожие на вариант ${variant.number}…`, 0);
    try {
      const { tasks: found, repeated } = await similarVariant(tasks, [...new Set(allTasks.map(t => t.id))]);
      if (repeated.length === tasks.length) {
        message.info('Похожих задач не нашлось, вариант не добавлен');
        return;
      }
      openNew(v => addVariant(v, found), 'Собран похожий вариант');
      if (repeated.length) {
        modal.info({
          title: 'Похожие нашлись не для всех задач',
          content: `№ ${listText(repeated)} — те же задачи, что в варианте ${variant.number}. Замените их сами или оставьте.`,
        });
      }
    } catch (error) {
      console.error('Error building similar variant:', error);
      message.error('Не удалось подобрать похожие — сервис не отвечает');
    } finally {
      hide();
    }
  };
  const newItems = [
    tasks.length > 0 && { label: `Похожий на вариант ${variant.number}`, hint: 'те же типы задач, другие числа', run: addSimilar },
    tasks.length > 0 && { label: `Копия варианта ${variant.number}`, run: () => openNew(v => addVariant(v, tasks), `Вариант ${variant.number} скопирован`) },
    { label: 'Пустой', run: () => openNew(v => addVariant(v), 'Добавлен пустой вариант') },
  ];
  const variantItems = k => [
    { label: 'Дополнить похожими…', hint: 'ещё по одной задаче каждого типа', disabled: !variants[k].tasks.length, run: () => { setChosen(k); setDialog('fill'); } },
    { label: 'Перемешать задачи', disabled: variants[k].tasks.length < 2, run: () => edit(v => shuffleVariant(v, k), `Задачи варианта ${variants[k].number} перемешаны`) },
    'line',
    {
      label: `Удалить вариант ${variants[k].number}`, danger: true, disabled: variants.length < 2,
      run: () => { edit(v => removeVariant(v, k), `Вариант ${variants[k].number} удалён`); setChosen(0); setPanel(null); setOnly(null); },
    },
  ];

  /* ── Где ещё стоит задача ── */

  const loadUsage = async (id) => {
    if (Array.isArray(usage.get(id))) return;
    let found = 'failed';
    try {
      const records = await api.getVariantsContainingTasks([id], work.id, { strict: true });
      found = [...byId(records.map(r => r.expand?.work).filter(Boolean)).values()];
    } catch { /* пункт меню скажет, что не проверилось */ }
    setUsage(prev => new Map(prev).set(id, found));
  };
  const usageItem = (task, at) => {
    const works = usage.get(task.id);
    if (!works) return { label: 'Ищу в других работах…', disabled: true };
    if (works === 'failed') return { label: 'Где ещё стоит — не узнать, нет связи', disabled: true };
    if (!works.length) return { label: 'В других работах её нет', disabled: true };
    return {
      label: `Есть ещё в ${works.length} ${plural(works.length, 'работе', 'работах', 'работах')}…`,
      run: () => setDialog({ usage: works, number: at + 1 }),
    };
  };
  const taskItems = (task, at) => [
    { label: 'Выше', disabled: at === 0, run: () => { hold(task.id); move(at, at - 1); } },
    { label: 'Ниже', disabled: at === tasks.length - 1, run: () => { hold(task.id); move(at, at + 1); } },
    { label: 'Вставить после неё…', run: () => openAdd(at + 1) },
    usageItem(task, at),
    variants.length > 1 && 'line',
    ...variants.map((v, k) => k !== index && {
      label: `Перенести в вариант ${v.number}`, disabled: hasTask(v, task.id), hint: hasTask(v, task.id) ? 'там она уже есть' : '', run: () => send(at, k),
    }),
  ];

  /* ── Работа целиком ── */

  const changeClass = () => {
    let value = meta.workClass;
    modal.confirm({
      title: 'Класс или группа работы',
      icon: null,
      content: <WorkClassEditor initialValue={value} groups={classGroups} onChange={(next) => { value = next; }} />,
      okText: 'Готово',
      cancelText: 'Отмена',
      onOk: () => {
        if (value && typeof value === 'object' && !value.label.trim()) {
          message.warning('Введите название метки');
          return Promise.reject(new Error('Пустая метка работы'));
        }
        onMeta({ workClass: value });
        return undefined;
      },
    });
  };
  const changeTopic = () => {
    let value = meta.topic;
    modal.confirm({
      title: 'Основная тема работы',
      icon: null,
      content: <TopicChoice initial={value} options={topics.map(t => ({ value: t.id, label: topicOptionLabel(t) }))} onChange={(next) => { value = next; }} />,
      okText: 'Готово',
      cancelText: 'Отмена',
      onOk: () => onMeta({ topic: value }),
    });
  };
  const exportMarkdown = () => {
    const url = URL.createObjectURL(new Blob([workMarkdown(meta.title, variants)], { type: 'text/markdown;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${meta.title}.md`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const refreshSessions = () => { setSessionsVersion(v => v + 1); onSessionsChange?.(); };
  // Ученики получают сохранённую работу, а не то, что сейчас на экране.
  const give = (action) => {
    if (!dirty) { action(); return; }
    modal.confirm({
      title: 'Сначала сохранить правки?',
      content: requiresCopy
        ? 'Работу уже сдавали, поэтому новый состав сохранится новой работой — выдавайте потом её.'
        : 'Ученики получат работу такой, какой она сохранена.',
      okText: requiresCopy ? 'Сохранить как новую' : 'Сохранить и выдать',
      cancelText: 'Отмена',
      onOk: async () => { if (await onSave()) action(); },
    });
  };
  const giveByLink = async () => {
    try {
      const { created } = await ensureOpenSession({ type: 'work', id: work.id, title: meta.title });
      if (created) refreshSessions();
      setDialog('session');
    } catch (error) {
      console.error('Error opening session:', error);
      message.error('Не удалось открыть приём');
    }
  };
  const isOpen = sessions.some(s => s.is_open);
  const giveItems = [
    { label: 'К уроку…', hint: 'работа появится у учеников в уроке', run: () => give(() => setPick(Date.now())) },
    { label: 'Ссылкой ученикам', hint: isOpen ? 'приём открыт — ссылка и QR-код' : 'открыть приём и получить ссылку', run: () => give(giveByLink) },
    { label: 'Только условия', hint: 'решают в тетради, без ответов', run: () => give(() => setDialog('show')) },
  ];
  const moreItems = [
    { label: 'Сделать копию', hint: 'встанет в ту же папку', run: onCopy },
    { label: 'Основная тема…', hint: meta.topic ? topicOptionLabel(topicById.get(meta.topic)) : 'не указана', run: changeTopic },
    { label: 'Собрать марафон', disabled: !total, run: () => setDialog('marathon') },
    { label: 'Скачать Markdown', hint: 'для Obsidian', disabled: !total, run: exportMarkdown },
  ];

  // Ctrl+Z — отменить правку состава, Esc — закрыть панель. По e.code: на
  // русской раскладке e.key — «я».
  useEffect(() => {
    if (screen !== 'edit') return undefined;
    const onKey = (event) => {
      if (event.target.closest?.('input, textarea, [contenteditable], .ant-modal, .ant-drawer, .ant-select')) return;
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.code === 'KeyZ') {
        event.preventDefault();
        undo();
      } else if (event.key === 'Escape' && panel) closePanel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, panel, undo, closePanel]);

  const shownWork = useMemo(
    () => ({ ...work, ...workClassFields(meta.workClass), title: meta.title, topic: meta.topic, time_limit: meta.timeLimit }),
    [work, meta],
  );

  // Раскладка двустороннего листа пишется сразу: состав работы она не меняет.
  const saveLayout = async (print_layout) => {
    const rec = await api.updateWork(work.id, { print_layout });
    if (!rec?.print_layout) throw new Error('В базе нет поля works.print_layout');
    onWorkChange?.({ print_layout });
  };

  // Окна правки и замены — общие для редактора и печатного листа.
  const taskModals = (
    <Suspense fallback={null}>
      {editing.replaceModalVisible && (
        <TaskReplaceModal
          visible
          taskToReplace={editing.taskToReplace}
          onConfirm={editing.handleConfirmReplace}
          onCancel={editing.handleCancelReplace}
          topics={topics}
          subtopics={subtopics}
          tags={tags}
          currentVariantTasks={variants[editing.taskToReplace?.variantIndex]?.tasks || []}
        />
      )}
      {editing.editModalVisible && (
        <TaskEditModal
          visible
          task={editing.taskToEdit}
          onClose={editing.handleCancelEdit}
          onSave={editing.handleSaveEdit}
          onCopied={editing.handleCopied}
          nav={editing.editNav()}
          onDelete={hasAttempts ? undefined : editing.handleDeleteEdit}
          editDescription={hasAttempts ? 'Баллы в сохранённых попытках автоматически не пересчитываются.' : undefined}
          allTags={tags}
          allSources={sources}
          allYears={years}
          allSubtopics={subtopics}
          allTopics={topics}
        />
      )}
    </Suspense>
  );
  const wait = <div className="we-state"><Spin /></div>;

  // Печатные листы — отдельной страницей: печатный канон не уживается ни с
  // оверлеем, ни с редактором рядом в дереве.
  if (screen === 'print') {
    return (
      <Suspense fallback={wait}>
        <WorkPrintPreview
          work={shownWork}
          variants={variants}
          onClose={() => { if (printOnly && !dirty) navigate('/app/works'); else setScreen('edit'); }}
          onOpenWorksheet={() => setScreen('grid')}
          onEditTask={canEdit ? editing.handleEditTask : undefined}
          onReplaceTask={editing.handleReplaceTask}
          onSetTaskOption={(vi, ti, key, value) => setVariants(v => setTaskOption(v, vi, ti, key, value))}
          onSaveLayout={canEdit && work?.id ? saveLayout : undefined}
        />
        {taskModals}
      </Suspense>
    );
  }
  if (screen === 'grid') {
    return (
      <Suspense fallback={wait}>
        <WorksheetGridPrint
          pages={variants.map(v => ({ title: meta.title, label: `Вариант ${v.number}`, tasks: v.tasks }))}
          onBack={() => setScreen('edit')}
        />
      </Suspense>
    );
  }

  const saveButton = <SaveButton className="we-save" dirty={dirty} requiresCopy={requiresCopy} saving={saving} onSave={onSave} />;
  const checkLine = side ? (
    note && (note.rows.length
      ? <button type="button" onClick={() => setJump({ row: note.rows[0] })}>{note.text}</button>
      : <span>{note.text}</span>)
  ) : (
    <>
      {checks.map(c => (
        <button key={c.key} type="button" aria-pressed={only === c.key} onClick={() => setOnly(only === c.key ? null : c.key)}>{c.text}</button>
      ))}
      {tasks.length > 0 && !checks.length && pairsStatus === 'ok' && <span>Повторов нет, ответы есть у всех задач</span>}
      {tasks.length > 0 && !checks.length && pairsStatus === 'loading' && <span>Проверяю повторы…</span>}
      {pairsStatus === 'failed' && <span>Почти одинаковые задачи сейчас не проверить: сервис не отвечает</span>}
    </>
  );

  const list = (
    <section className="we-list" aria-label={`Вариант ${variant.number}`}>
      {filter && (
        <p className="we-only">Показаны {filter.ids.length} из {tasks.length}. <button type="button" className="we-link" onClick={() => setOnly(null)}>Показать все</button></p>
      )}
      {tasks.map((task, at) => {
        if (filter && !filter.ids.includes(task.id)) return null;
        const here = addAt === at + 1;
        return (
          <div key={task.id}>
            <TaskCard task={task} at={at} subtopic={subtopicName(task, subtopicById)} twins={twinsOf(task.id, tasks, twins)}
              solved={solved.get(task.id)} solvedMany={classSolved(solved.get(task.id), roster.length)}
              images={images.get(task.id)} answers={answers} onGo={go}
              onEdit={() => editing.handleEditTask(task)} onReplace={() => openReplace(index, at)} onRemove={() => remove(at)}
              menu={taskItems(task, at)} onMenu={() => loadUsage(task.id)} />
            {!filter && at < tasks.length - 1 && (
              <button type="button" className={`we-ins${here ? ' is-on' : ''}`} aria-label={`Вставить после задачи ${at + 1}`} onClick={() => openAdd(at + 1)}>
                <span>{here ? 'Новые задачи встанут сюда' : 'Вставить сюда'}</span>
              </button>
            )}
          </div>
        );
      })}
      {!tasks.length && <p className="we-only">В варианте пока нет задач.</p>}
      {!filter && <div className="we-end"><Button className="we-add" onClick={() => openAdd()}>Добавить задачи</Button></div>}
    </section>
  );

  const aside = panel?.kind === 'add' ? (
    <AddPanel variant={variant} at={addAt} filters={filters} onFilters={setFilters} topics={topics} subtopics={subtopics} subtopicById={subtopicById}
      tags={tags} roster={roster} workId={work.id} onAdd={add} onRemove={remove} onToEnd={() => setPanel({ kind: 'add' })} onClose={closePanel} />
  ) : panel?.kind === 'replace' && replaceAt >= 0 ? (
    <ReplacePanel key={panel.origin.id} variants={variants} index={index} at={replaceAt} origin={panel.origin} subtopicById={subtopicById} imagesByTask={images}
      roster={roster} workId={work.id} onPut={put} onClose={closePanel} />
  ) : panel?.kind === 'order' ? (
    <OrderPanel variant={variant} labels={labels} onMove={(from, to) => edit(v => moveTask(v, index, from, to))} onClose={closePanel} />
  ) : null;

  return (
    <div className="we" ref={root}>
      <EditorHeader
        work={work} meta={meta} onMeta={onMeta} variants={variants} workClass={workClass} classGroups={groupsById} onClass={changeClass}
        done={done} attemptCount={attemptCount} sessions={sessions} lessonCount={lessons.count} pick={pick} onLinked={setLessons}
        onWorkChange={onWorkChange} onSessionOpened={refreshSessions}
        onBack={() => navigate(backTo)} onResults={() => navigate(`/app/works/${work.id}/results`)}
        actions={(
          <>
            {saveButton}
            {hasAttempts && <Button onClick={() => navigate(`/app/works/${work.id}/results`)}>Результаты</Button>}
            <Button disabled={!total} onClick={() => setScreen('print')}>Печать</Button>
            <EditorMenu className="we-btn" button="Выдать" items={giveItems} />
            <EditorMenu label="Ещё действия с работой" items={moreItems} />
          </>
        )}
      />
      {lost.length > 0 && (
        <p className="we-lock is-warn">
          {lost.map(({ number, count }) => `Вариант ${number}: ${count} ${plural(count, 'задачу удалили', 'задачи удалили', 'задач удалили')} из банка, здесь ${count === 1 ? 'её' : 'их'} нет.`).join(' ')}
        </p>
      )}
      <VariantBar
        variants={variants} index={index} onIndex={chooseVariant} side={side} canSide={variants.length > 1 && !narrow}
        onSide={(next) => { setSideOn(next); setPanel(null); setOnly(null); }} answers={answers} onAnswers={setAnswers}
        canUndo={canUndo} onUndo={undo} onAdd={() => openAdd()} onOrder={() => openPanel({ kind: 'order' })} newItems={newItems} variantItems={variantItems}
      />
      <div className="we-chk">{checkLine}</div>
      {side ? (
        <SideBySide variants={variants} marked={Boolean(note?.rows.length)} subtopics={subtopicById} imagesByTask={images} answers={answers}
          onReplace={openReplace} onMoveRow={(from, to) => edit(v => moveRow(v, from, to), 'Переставлено во всех вариантах')} variantItems={variantItems} />
      ) : (
        <div className={`we-cols${aside ? ' has-panel' : ''}`}>
          <TaskRail tasks={tasks} labels={labels} marked={marked} root={root} onGo={go} onMove={move} />
          {list}
          {aside}
        </div>
      )}
      <div className="we-bottom">
        <Button className="we-add" onClick={() => openAdd()}>Добавить задачи</Button>
        {saveButton}
      </div>

      {toast && <Toast key={toast.key} text={toast.text} onUndo={undo} onHide={hideToast} />}
      {taskModals}
      <Suspense fallback={null}>
        {dialog === 'fill' && <FillSimilarModal open initialIndex={index} variants={variants} setVariants={fn => edit(fn, 'Задачи добавлены')} onClose={() => setDialog(null)} />}
        {dialog === 'marathon' && <SendToMarathonModal open work={shownWork} variants={variants} onClose={() => setDialog(null)} />}
      </Suspense>
      <Modal open={dialog === 'session'} title="Ссылка ученикам" footer={null} width={760} onCancel={() => setDialog(null)} destroyOnHidden>
        <Suspense fallback={wait}><SessionPanel workId={work.id} defaultTitle={meta.title} version={sessionsVersion} onSessionChange={onSessionsChange} /></Suspense>
      </Modal>
      <Modal open={dialog === 'show'} title="Только условия" footer={null} width={640} onCancel={() => setDialog(null)} destroyOnHidden>
        <Suspense fallback={wait}><WorkShowPanel work={work} canEdit={canEdit} onChange={onWorkChange} /></Suspense>
      </Modal>
      <Modal open={Boolean(dialog?.usage)} title={`№ ${dialog?.number} есть в других работах`} footer={null} width={520} onCancel={() => setDialog(null)}>
        <ul className="we-usage">
          {dialog?.usage?.map(w => (
            <li key={w.id}><a href={`/app/works/${w.id}/edit`} target="_blank" rel="noreferrer">{w.title || 'Без названия'}</a>{w.archived && <small> в архиве</small>}</li>
          ))}
        </ul>
      </Modal>
    </div>
  );
}
