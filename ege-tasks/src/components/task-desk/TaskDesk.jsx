import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { App, Button, Checkbox, Input, Select, Spin } from 'antd';
import { BulbOutlined, PlusOutlined } from '@ant-design/icons';
import TaskEditModal from '../TaskEditModal';
import TaskSearchModal from '../bank/TaskSearchModal';
import TaskBasketWorkModal from '../task-basket/TaskBasketWorkModal';
import AddToWorkModal from './AddToWorkModal';
import BulkEditModal from './BulkEditModal';
import DeskFilters from './DeskFilters';
import DeskPanel from './DeskPanel';
import DeskTask from './DeskTask';
import DeskTopics from './DeskTopics';
import { api } from '../../services/pocketbase';
import { useAuth } from '../../contexts/AuthContext';
import { useReferenceData } from '../../contexts/ReferenceDataContext';
import useBulkDelete from '../../hooks/useBulkDelete';
import useDeleteTask from '../../hooks/useDeleteTask';
import useIsMobile from '../../hooks/useIsMobile';
import useStatementImages from '../../hooks/useStatementImages';
import useTaskBasket from '../../hooks/useTaskBasket';
import { useClassScores, useDeskSearch, useTaskBankIndex, useTaskRecords, useWordHighlight } from '../../hooks/useTaskDesk';
import { EXAM_TYPE_OPTIONS } from '../../utils/examTypes';
import { plural } from '../../utils/plural';
import { groupBasketTasks } from '../../utils/taskBasketWork';
import {
  SORTS, activeFilters, clearFilters, orderTopics, paramsToView, searchBody, searchWords, selectTasks, viewToParams,
} from '../../utils/taskDesk';
import { taskNav } from '../../utils/taskEditor';
import { shortTopicTitle } from '../../utils/topicLabel';
import '../work-editor/workEditor.css';
import './taskDesk.css';

const PAGE = 20;
const NONE = [];
const NO_TASKS = new Map();
const number = (n) => n.toLocaleString('ru-RU');
const tasksText = (n) => `${number(n)} ${plural(n, 'задача', 'задачи', 'задач')}`;

const stored = (key, fallback) => { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } };
const store = (key, value) => { try { localStorage.setItem(key, value); } catch { /* не запомнится */ } };

/**
 * Новая страница задач (v3.9.659), рядом с прежней «Все задачи». Отбор живёт в
 * адресе, считается на месте по лёгкому списку банка; условия дочитываются для
 * показанных задач. Отмеченные — общая «Подборка» учителя.
 */
export default function TaskDesk({ onOpenWork }) {
  const { message } = App.useApp();
  const { canEdit, canDelete, aiEnabled } = useAuth();
  const { topics: allTopics, subtopics, tags, sources, years } = useReferenceData();
  const compact = useIsMobile();
  const basket = useTaskBasket();
  const deleteTask = useDeleteTask();

  /* ── Вид: адрес страницы ── */
  const [params, setParams] = useSearchParams();
  const topics = useMemo(() => orderTopics(allTopics || NONE), [allTopics]);
  const topicById = useMemo(() => new Map(topics.map((topic) => [topic.id, topic])), [topics]);
  const subById = useMemo(() => new Map((subtopics || NONE).map((sub) => [sub.id, sub])), [subtopics]);
  const view = useMemo(() => {
    const parsed = paramsToView(params);
    return { ...parsed, exam: topicById.get(parsed.topic)?.exam || parsed.exam || stored('taskDesk.exam', 'ege_base') };
  }, [params, topicById]);
  const [cards, setCards] = useState(() => stored('taskDesk.view', 'list') === 'cards');
  const [limit, setLimit] = useState(PAGE);
  const [onlyMarked, setOnlyMarked] = useState(false);
  const change = useCallback((next) => {
    store('taskDesk.exam', next.exam);
    setLimit(PAGE);
    setOnlyMarked(false);
    setParams(viewToParams(next), { replace: true });
  }, [setParams]);
  const openTask = useCallback((id) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (id) next.set('task', id); else next.delete('task');
      return next;
    }, { replace: true });
  }, [setParams]);

  // Поле поиска живёт отдельно: запрос уходит, когда перестали печатать.
  const [text, setText] = useState(view.q);
  const typed = useRef(view.q);
  useEffect(() => { if (view.q !== typed.current) { typed.current = view.q; setText(view.q); } }, [view.q]);
  const viewRef = useRef(view);
  viewRef.current = view;
  const applySearch = useCallback((value) => {
    const q = value.trim();
    if (q === viewRef.current.q) return;
    typed.current = q;
    change({ ...viewRef.current, q, inSolution: false, topic: '', sub: '' });
  }, [change]);
  useEffect(() => {
    const timer = setTimeout(() => applySearch(text), 400);
    return () => clearTimeout(timer);
  }, [text, applySearch]);

  /* ── Данные ── */
  const bank = useTaskBankIndex();
  const searching = Boolean(searchBody(view.q));
  const search = useDeskSearch(searching ? view.q : '');
  const [groups, setGroups] = useState(NONE);
  useEffect(() => { api.getTeachingGroups().then(setGroups, () => message.warning('Не удалось прочитать классы')); }, [message]);
  const group = groups.find(({ id }) => id === view.group);
  const classScores = useClassScores(view.group);
  const scores = classScores.data?.scores || null;

  const entries = bank.entries || NONE;
  const found = useMemo(() => selectTasks(entries, view, { topics, found: searching ? search.data || NO_TASKS : null, scores }),
    [entries, view, topics, searching, search.data, scores]);
  const markedIds = useMemo(() => new Set(basket.items.map(({ id }) => id)), [basket.items]);
  const list = useMemo(() => {
    if (!onlyMarked) return found.list;
    const byId = new Map(entries.map((entry) => [entry.id, entry]));
    return basket.items.map(({ id }) => byId.get(id)).filter(Boolean);
  }, [onlyMarked, found.list, entries, basket.items]);

  const waiting = !bank.entries || (!onlyMarked && ((searching && !search.data) || (view.group && view.mode && !scores)));
  const failure = (!bank.entries && bank.failed && ['Не удалось прочитать список задач.', bank.reload])
    || (!onlyMarked && searching && search.failed && ['Поиск не сработал.', search.retry])
    || (!onlyMarked && view.group && view.mode && classScores.failed && ['Не узнали, что решал класс.', classScores.retry]);

  const shown = useMemo(() => (waiting ? NONE : list.slice(0, limit)), [waiting, list, limit]);
  const needed = useMemo(() => [...new Set([...shown.map(({ id }) => id), ...(view.task ? [view.task] : [])])], [shown, view.task]);
  const { records, failed: recordsFailed, put, retry: retryRecords } = useTaskRecords(needed);
  const shownTasks = useMemo(() => needed.map((id) => records.get(id)).filter(Boolean), [needed, records]);
  const images = useStatementImages(shownTasks);

  const listRef = useRef(null);
  const words = useMemo(() => (searching ? searchWords(view.q) : NONE), [searching, view.q]);
  useWordHighlight(listRef, words);

  const subtitleOf = (entry) => {
    const topic = topicById.get(entry?.topic);
    const sub = entry?.subtopic.map((id) => subById.get(id)).find(Boolean);
    const topicName = topic ? shortTopicTitle(topic.title) : 'без темы';
    const subName = sub && (sub.name || sub.title);
    return view.topic ? subName || topicName : [topicName, subName].filter(Boolean).join(' · ');
  };

  /* ── Открытая задача ── */
  const at = view.task ? list.findIndex(({ id }) => id === view.task) : -1;
  const step = (by) => {
    const next = list[at + by];
    if (at < 0 || !next) return;
    if (at + by >= limit) setLimit(limit + PAGE);
    openTask(next.id);
  };
  useEffect(() => {
    if (view.task) listRef.current?.querySelector(`[data-task="${CSS.escape(view.task)}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [view.task]);

  /* ── Правка ── */
  const [editor, setEditor] = useState(null); // { task, ids } — task null: новая
  const put1 = (task) => { bank.put([task]); put([task]); };
  const readTask = async (id) => {
    const known = records.get(id);
    if (known && !known.gone) return known;
    const [task] = await api.getTasksByIds([id], { strict: true });
    if (!task) throw new Error('Задачи больше нет');
    put([task]);
    return task;
  };
  const edit = async (id, ids) => {
    try {
      const task = await readTask(id);
      // Список соседей — как был при открытии: правка может убрать задачу из отбора.
      setEditor({ task, ids });
    } catch {
      message.error('Не удалось открыть задачу. Проверьте связь и попробуйте ещё раз');
    }
  };
  const editFromList = (id) => edit(id, list.some((entry) => entry.id === id) ? list.map((entry) => entry.id) : [id]);
  const save = async (id, data) => {
    put1(id === null ? await api.createTask(data) : await api.updateTask(id, data));
    message.success(id === null ? 'Задача создана' : 'Задача сохранена');
  };
  const forget = (ids) => {
    bank.drop(ids);
    basket.remove?.(ids);
    if (ids.includes(view.task)) openTask('');
  };
  const removeOne = async (id) => {
    if (!await deleteTask(id)) return false;
    forget([id]);
    return true;
  };
  const [copying, setCopying] = useState(false);
  const copy = async (task) => {
    setCopying(true);
    try {
      const { task: made, lost } = await api.copyTask(task);
      put1(made);
      if (lost) message.warning(`Копия ${made.code} создана, но рисунков не сохранилось: ${lost}`, 6);
      else message.success(`Копия создана: ${made.code}`);
      setEditor({ task: made, ids: [made.id] });
    } catch {
      message.error('Не удалось сделать копию. Проверьте связь и попробуйте ещё раз');
    } finally {
      setCopying(false);
    }
  };

  /* ── Отмеченные ── */
  const mark = (entry, on) => (on ? basket.add([{ id: entry.id, code: entry.code }]) : basket.remove([entry.id]));
  const [dialog, setDialog] = useState(null); // 'meaning' | { work } | { add, clear } | { bulk }
  const bulkDelete = useBulkDelete(forget);
  const markedShown = shown.filter(({ id }) => markedIds.has(id)).length;
  useEffect(() => { if (!basket.items.length) setOnlyMarked(false); }, [basket.items.length]);

  /* ── Клавиши ── */
  const keys = useRef(null);
  keys.current = (event) => {
    if (!view.task || editor || dialog || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.target.closest?.('input, textarea, select, [contenteditable], .ant-select, .ant-select-dropdown, .ant-popover, .ant-modal-root')) return;
    if (event.key === 'Escape') openTask('');
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      step(event.key === 'ArrowDown' ? 1 : -1);
    }
  };
  useEffect(() => {
    const listen = (event) => keys.current(event);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  // Ссылки на действия постоянные: иначе каждое нажатие заново рисовало бы условия всего списка.
  const actions = useRef({});
  actions.current = { open: openTask, mark, edit: editFromList };
  const onOpen = useCallback((id) => actions.current.open(id), []);
  const onMark = useCallback((entry, on) => actions.current.mark(entry, on), []);
  const onEdit = useCallback((id) => actions.current.edit(id), []);

  const wide = searching || view.noTopic;
  const topic = topicById.get(view.topic);
  const sub = subById.get(view.sub);
  const title = (onlyMarked && 'Отмеченные') || (sub && (sub.name || sub.title))
    || (topic && [topic.prefix, shortTopicTitle(topic.title)].filter(Boolean).join(' · '))
    || (wide || view.exam === 'all' ? 'Весь банк' : EXAM_TYPE_OPTIONS.find(({ value }) => value === view.exam)?.label);
  const openRecord = view.task ? records.get(view.task) : null;
  const openEntry = view.task ? entries.find(({ id }) => id === view.task) : null;

  return (
    <div className="td">
      <div className="td-find">
        <Input size="large" allowClear value={text} aria-label="Поиск задач"
          placeholder={compact ? 'Слова из условия или код' : 'Слова из условия в любом порядке, код или номер с «Решу»'}
          onChange={(event) => setText(event.target.value)} onPressEnter={() => applySearch(text)} />
        {aiEnabled && <Button size="large" icon={<BulbOutlined />} onClick={() => setDialog('meaning')} aria-label="Поиск по смыслу">{compact ? '' : 'По смыслу'}</Button>}
        {canEdit && <Button size="large" type="primary" icon={<PlusOutlined />} aria-label="Новая задача" onClick={() => setEditor({ task: null, ids: NONE })}>{compact ? '' : 'Новая задача'}</Button>}
      </div>
      <DeskFilters view={view} onChange={change} groups={groups} entries={entries} tags={tags || NONE} />
      {view.group && classScores.failed && !view.mode && (
        <p className="td-muted">Не узнали, что решал класс. <Button type="link" size="small" onClick={classScores.retry}>Повторить</Button></p>
      )}

      <div className={`td-cols${view.task ? ' has-panel' : ''}`}>
        <DeskTopics view={view} onChange={change} topics={topics} subtopics={subtopics || NONE} found={found} wide={wide} compact={compact} />
        <section ref={listRef}>
          <div className="td-head">
            {canEdit && (
              <Checkbox aria-label="Отметить показанные" disabled={!shown.length} checked={shown.length > 0 && markedShown === shown.length}
                indeterminate={markedShown > 0 && markedShown < shown.length}
                onChange={(event) => (event.target.checked ? basket.add(shown) : basket.remove(shown.map(({ id }) => id)))} />
            )}
            <h2>{title}</h2>
            {!waiting && <span className="td-muted" role="status">{tasksText(list.length)}</span>}
            {onlyMarked && <Button type="link" size="small" onClick={() => setOnlyMarked(false)}>Вернуться к списку</Button>}
            <span className="td-gap" />
            {!onlyMarked && <Select aria-label="Порядок" value={view.sort} options={SORTS} popupMatchSelectWidth={false} onChange={(sort) => change({ ...view, sort })} />}
            <div className="td-seg" role="group" aria-label="Вид">
              {[[false, 'Список'], [true, 'Карточки']].map(([value, label]) => (
                <button key={label} type="button" aria-pressed={cards === value} onClick={() => { setCards(value); store('taskDesk.view', value ? 'cards' : 'list'); }}>{label}</button>
              ))}
            </div>
          </div>

          {failure && <div className="td-empty">{failure[0]} <Button type="link" onClick={failure[1]}>Повторить</Button></div>}
          {waiting && !failure && <div className="td-empty"><Spin /></div>}
          {!waiting && !list.length && (
            <div className="td-empty">
              {found.elsewhere > 0 && view.topic ? `В этой теме ничего не нашлось, в других темах — ${tasksText(found.elsewhere)}.` : 'Ничего не нашлось.'}
              {found.elsewhere > 0 && view.topic && <Button type="link" onClick={() => change({ ...view, topic: '', sub: '', exam: 'all' })}>Показать все</Button>}
              {activeFilters(view) > 0 && <Button type="link" onClick={() => change(clearFilters(view))}>Сбросить фильтры</Button>}
            </div>
          )}
          <div className={cards ? 'td-cards' : 'td-list'} hidden={!shown.length}>
            {shown.map((entry) => (
              <DeskTask key={entry.id} entry={entry} task={records.get(entry.id)} images={images.get(entry.id)} subtitle={subtitleOf(entry)} cards={cards}
                current={entry.id === view.task} marked={markedIds.has(entry.id)} score={scores?.get(entry.id)} group={scores ? group?.name : ''}
                onOpen={onOpen} onMark={canEdit ? onMark : null} onEdit={canEdit ? onEdit : null} />
            ))}
          </div>
          {recordsFailed && <div className="td-more">Не удалось прочитать условия. <Button type="link" onClick={retryRecords}>Повторить</Button></div>}
          {!waiting && list.length > limit && <div className="td-more"><Button onClick={() => setLimit(limit + PAGE)}>Показать ещё {Math.min(PAGE, list.length - limit)}</Button></div>}
          {!waiting && !onlyMarked && found.solutionOnly > 0 && (
            <div className="td-more">
              Ещё в {number(found.solutionOnly)} {plural(found.solutionOnly, 'задаче', 'задачах', 'задачах')} эти слова есть только вместе с решением.
              <Button type="link" onClick={() => change({ ...view, inSolution: true })}>Показать и их</Button>
            </div>
          )}
        </section>
        {view.task && (
          <DeskPanel key="panel" task={openRecord} failed={recordsFailed} onRetry={retryRecords} subtitle={openEntry ? subtitleOf(openEntry) : ''}
            place={at >= 0 ? `${number(at + 1)} из ${number(list.length)}` : ''} group={group?.name} students={classScores.data?.students}
            marked={markedIds.has(view.task)} copying={copying}
            onPrev={at > 0 ? () => step(-1) : null} onNext={at >= 0 && at < list.length - 1 ? () => step(1) : null} onClose={() => openTask('')}
            onEdit={canEdit ? () => editFromList(view.task) : null} onMark={() => mark(openRecord, !markedIds.has(view.task))}
            onAddToWork={() => setDialog({ add: [openRecord] })} onCopy={() => copy(openRecord)} onOpenTask={openTask} />
        )}
      </div>

      {canEdit && basket.items.length > 0 && (
        <div className="td-bar" role="region" aria-label="Отмеченные задачи">
          <b title="Это же «Подборка» на других страницах">Отмечено {basket.items.length}</b>
          <Button type="link" onClick={() => setOnlyMarked(!onlyMarked)}>{onlyMarked ? 'к списку' : 'показать'}</Button>
          <Button type="primary" onClick={() => setDialog({ work: groupBasketTasks(basket.items) })}>Новая работа</Button>
          <Button onClick={() => setDialog({ add: basket.items, clear: true })}>В готовую работу…</Button>
          <Button onClick={() => setDialog({ bulk: basket.items })}>Изменить…</Button>
          {canDelete && <Button loading={bulkDelete.busy} onClick={() => bulkDelete.ask(basket.items)}>Удалить</Button>}
          <Button type="link" onClick={basket.clear}>Снять</Button>
        </div>
      )}

      {dialog === 'meaning' && (
        <TaskSearchModal onClose={() => setDialog(null)} allowBasket={canEdit}
          onEditTask={canEdit ? (task) => { setDialog(null); edit(task.id, [task.id]); } : null} />
      )}
      {dialog?.work && (
        <TaskBasketWorkModal groups={dialog.work} topics={allTopics || NONE} onClose={() => setDialog(null)}
          onCreated={(workId, usedIds) => { basket.remove(usedIds); setDialog(null); onOpenWork?.(workId); }} />
      )}
      {dialog?.add && (
        <AddToWorkModal tasks={dialog.add} onClose={() => setDialog(null)} onAdded={() => {
          if (dialog.clear) basket.clear();
          setDialog(null);
          bank.reload(); // «в N работах» изменилось
        }} />
      )}
      {dialog?.bulk && (
        <BulkEditModal tasks={dialog.bulk} topics={allTopics || NONE} subtopics={subtopics || NONE} tags={tags || NONE} sources={sources || NONE}
          onClose={() => setDialog(null)} onChanged={(tasks) => { bank.put(tasks); put(tasks); }}
          onMoved={({ deleted = NONE }) => { // приходят коды
            const gone = dialog.bulk.filter(({ id, code }) => deleted.includes(code) || deleted.includes(id));
            if (gone.length) forget(gone.map(({ id }) => id));
          }} />
      )}
      <TaskEditModal task={editor?.task || null} visible={Boolean(editor)} onClose={() => setEditor(null)} onSave={save}
        onDelete={removeOne} onCopied={put1}
        nav={editor?.task ? taskNav(editor.ids.map((id) => ({ id })), editor.task.id, ({ id }) => edit(id, editor.ids)) : undefined}
        allTags={tags || NONE} allSources={sources || NONE} allYears={years || NONE} allSubtopics={subtopics || NONE} allTopics={allTopics || NONE} />
    </div>
  );
}
