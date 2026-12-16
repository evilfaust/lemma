import { useId, useState } from 'react';
import { DownOutlined, UpOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { groupLessonHomework, lessonPresentationRows, visibleLessonRows } from '../../utils/studentLessonPresentation';

/** Общий список с безопасным сокращением названий и раскрытием длинных подборок. */
export function StudentLessonItems({ entries, renderItem, defaultExpanded = false }) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const id = useId();
  const rows = lessonPresentationRows(entries);
  const visible = visibleLessonRows(rows, expanded);
  let previousContext = '';
  return <>
    <div id={id} className="sl-items">
      {visible.map(row => {
        const heading = row.context && row.context !== previousContext;
        previousContext = row.context;
        return <div key={`${row.entry.from?.id || ''}:${row.index}`} className="sl-item-entry">
          {heading && <div className="sl-context">{row.context}</div>}
          {renderItem(row.entry, row.title)}
        </div>;
      })}
    </div>
    {rows.length > 3 && <button type="button" className="sl-expand" aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(v => !v)}>
      {expanded ? 'Свернуть подборку' : `Ещё заданий: ${rows.length - visible.length}`}
      {expanded ? <UpOutlined aria-hidden="true" /> : <DownOutlined aria-hidden="true" />}
    </button>}
  </>;
}

/** «Сегодня» / «Завтра» у срока ДЗ — что горит, видно без чтения дат. */
function dueSoonLabel(date, now = dayjs()) {
  const d = dayjs(date);
  if (d.isSame(now, 'day')) return { text: 'Сегодня', tone: 'today' };
  if (d.isSame(now.add(1, 'day'), 'day')) return { text: 'Завтра', tone: 'soon' };
  return null;
}

function HomeworkGroup({ group, groupsById, renderItem }) {
  const { due, from } = group;
  const isPastSource = due?.id === from.id && !dayjs(from.date_plan).isAfter(dayjs());
  const date = due ? dayjs(due.date_plan).locale('ru').format('D MMMM, dd · HH:mm') : '';
  const heading = !due ? 'К следующему уроку · дата уточняется' : `${isPastSource ? 'Задано на уроке' : 'К уроку'} ${date}`;
  const name = groupsById.get(from.group)?.name;
  const soon = due && !isPastSource ? dueSoonLabel(due.date_plan) : '';
  return <section className="sl-homework-group" aria-label={heading}>
    <div className="sl-homework-group-head">
      <div className="sl-homework-group-top"><h3>{heading}</h3>{soon && <span className={`sl-due-chip is-${soon.tone}`}>{soon.text}</span>}</div>
      <span>{[name, due?.title].filter(Boolean).join(' · ')}</span>
    </div>
    <StudentLessonItems entries={group.entries} renderItem={renderItem} />
  </section>;
}

export default function StudentLessonHomework({ feed, groupsById, renderItem }) {
  const [collapsed, setCollapsed] = useState(false);
  const id = useId();
  if (!feed.length) return null;
  return <section className="sl-homework" aria-label="Домашнее задание">
    <div className="sl-section-heading"><h2 className="sl-section-title">Домашнее задание <span className="sl-count" aria-label={`Заданий: ${feed.length}`}>{feed.length}</span></h2>
      <button type="button" className="sl-fold-homework" aria-label={collapsed ? 'Развернуть домашнее задание' : 'Свернуть домашнее задание'}
        aria-expanded={!collapsed} aria-controls={id} onClick={() => setCollapsed(v => !v)}>{collapsed ? <DownOutlined aria-hidden="true" /> : <UpOutlined aria-hidden="true" />}</button>
    </div>
    <div id={id} hidden={collapsed}>{groupLessonHomework(feed).map(group => <HomeworkGroup key={group.key} {...{ group, groupsById, renderItem }} />)}</div>
  </section>;
}
