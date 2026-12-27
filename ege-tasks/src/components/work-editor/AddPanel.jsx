import { useMemo, useState } from 'react';
import { Button, Input, Select } from 'antd';
import { TOPIC_SELECT, topicOptionLabel } from '../shared/topicSelect';
import { EXAM_TYPE_OPTIONS } from '../../utils/examTypes';
import { bankFilters, classSolved } from '../../utils/workEditor';
import useClassSolved from '../../hooks/useClassSolved';
import useStatementImages from '../../hooks/useStatementImages';
import useTaskPages from '../../hooks/useTaskPages';
import Panel, { ListState, PanelTask } from './Panel';

const byNumber = (a, b) => (a.ege_number || 999) - (b.ege_number || 999) || String(a.title).localeCompare(String(b.title), 'ru');
const DIFFICULTIES = [1, 2, 3, 4, 5].map(n => ({ value: String(n), label: `Сложность ${n}` }));

/**
 * «Добавить задачи»: не закрывается после каждой задачи, помнит отбор и место,
 * куда вставлять. filters = { search, exam, topic, subtopic, difficulty, tags }.
 */
export default function AddPanel({ variant, at, filters, onFilters, topics, subtopics, subtopicById, tags, roster, workId, onAdd, onRemove, onToEnd, onClose }) {
  const [more, setMore] = useState(Boolean(filters.difficulty || filters.tags?.length));
  const query = useMemo(() => bankFilters(filters), [filters]);
  const { items, total, status, more: loadMore, retry } = useTaskPages(query);
  const images = useStatementImages(items);
  const solved = useClassSolved(useMemo(() => items.map(t => t.id), [items]), roster, workId);

  const topicOptions = useMemo(() => topics
    .filter(t => !t.archived && (!filters.exam || t.exam_type === filters.exam)).sort(byNumber)
    .map(t => ({ value: t.id, label: topicOptionLabel(t) })), [topics, filters.exam]);
  const subtopicOptions = useMemo(() => subtopics
    .filter(s => s.topic === filters.topic).map(s => ({ value: s.id, label: s.name })), [subtopics, filters.topic]);
  const numberOf = new Map(variant.tasks.map((t, i) => [t.id, i + 1]));
  // Отбор, который поиск мог бы и не учитывать: предложим снять, если пусто.
  const narrowed = Boolean(query.search && (query.topic || query.exam_type || query.subtopic || query.difficulty || query.tags));

  const set = patch => onFilters({ ...filters, ...patch });
  const place = at == null ? `в конец варианта ${variant.number}` : `в вариант ${variant.number}, ${at ? `после № ${at}` : 'в начало'}`;

  return (
    <Panel title="Добавить задачи" onClose={onClose}
      subtitle={<>{place}{at != null && <> · <button type="button" className="we-link" onClick={onToEnd}>в конец</button></>}</>}
      top={(
        <div className="we-filters">
          <Input className="is-wide" allowClear type="search" value={filters.search} aria-label="Поиск задачи"
            placeholder="Код, текст задачи или номер с «Решу»" onChange={e => set({ search: e.target.value })} />
          <Select aria-label="Экзамен" value={filters.exam || undefined} placeholder="Все экзамены" allowClear options={EXAM_TYPE_OPTIONS}
            onChange={exam => set({ exam: exam || '', topic: '', subtopic: '' })} />
          <Select aria-label="Подтема" value={filters.subtopic || undefined} placeholder="Все подтемы" allowClear
            disabled={!subtopicOptions.length} options={subtopicOptions} optionFilterProp="label" {...TOPIC_SELECT}
            onChange={subtopic => set({ subtopic: subtopic || '' })} />
          <Select className="is-wide" aria-label="Тема" value={filters.topic || undefined} placeholder="Все темы" allowClear
            options={topicOptions} optionFilterProp="label" {...TOPIC_SELECT}
            onChange={topic => set({ topic: topic || '', subtopic: '' })} />
          {more && (
            <>
              <Select aria-label="Сложность" value={filters.difficulty || undefined} placeholder="Любая сложность" allowClear options={DIFFICULTIES}
                onChange={difficulty => set({ difficulty: difficulty || '' })} />
              <Select aria-label="Теги" mode="multiple" maxTagCount="responsive" value={filters.tags || []} placeholder="Теги" allowClear
                options={tags.map(t => ({ value: t.id, label: t.title }))} optionFilterProp="label" onChange={list => set({ tags: list })} />
            </>
          )}
          <span className="we-found is-wide">
            {status === 'ok' || status === 'more' ? `Нашлось: ${total}` : ' '}
            {!more && <button type="button" className="we-link" onClick={() => setMore(true)}>Ещё фильтры</button>}
          </span>
        </div>
      )}
    >
      {items.map((task) => {
        const number = numberOf.get(task.id);
        return (
          <PanelTask key={task.id} task={task} subtopics={subtopicById} images={images.get(task.id)} faded={Boolean(number)}
            solved={solved.get(task.id)} solvedMany={classSolved(solved.get(task.id), roster.length)}
            action={number
              ? <span className="we-done">✓ № {number}<button type="button" onClick={() => onRemove(number - 1)}>убрать</button></span>
              : <Button size="small" className="we-plus" onClick={() => onAdd(task)}>Добавить</Button>} />
        );
      })}
      <ListState status={status} count={items.length} total={total} onRetry={retry} onMore={loadMore}
        empty={<>Ничего не нашлось.{narrowed && <> <button type="button" className="we-link" onClick={() => onFilters({ search: filters.search, exam: '', topic: '', subtopic: '', difficulty: '', tags: [] })}>Искать во всём банке</button></>}</>} />
    </Panel>
  );
}
