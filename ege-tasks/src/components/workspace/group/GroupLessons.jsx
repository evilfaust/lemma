import { useMemo, useState } from 'react';
import { Alert, Button, Input, Spin } from 'antd';
import { CalendarOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { Chip, SectionCard } from '../ui';
import { lessonStart, slotLabel } from '../lessonTime';
import { classItems, homeworkFrom, itemTitle, searchLessons, splitLessons } from '../../../utils/groupDesk';

const PAGE = 30;
const ITEMS_SHOWN = 3;

function LessonRow({ lesson, missing, past, onOpen }) {
  const start = dayjs(lessonStart(lesson));
  const materials = classItems(lesson);
  const homework = homeworkFrom(lesson);
  const cancelled = lesson.status === 'cancelled';
  return (
    <button type="button" className={`gd-row${cancelled ? ' is-off' : ''}`} onClick={() => onOpen(lesson)}>
      <span className="gd-row__date">
        <b>{start.format('D MMM')}</b>
        <small title={slotLabel(lesson.time_slot)}>{start.format('dd, HH:mm')}</small>
      </span>
      <span className="gd-row__main">
        <span className="gd-row__title">{lesson.title || 'Урок'}</span>
        <span className="gd-row__chips">
          {cancelled && <Chip tone="neutral">отменён</Chip>}
          {past && !cancelled && lesson.status !== 'done' && <Chip tone="amber">не закрыт</Chip>}
          {missing > 0 && <Chip tone="rose" dot={false}>не было: {missing}</Chip>}
          {homework.length > 0 && <Chip tone="violet" dot={false} title={homework.map(itemTitle).join('\n')}>ДЗ</Chip>}
          {materials.slice(0, ITEMS_SHOWN).map((m, i) => (
            <Chip key={i} tone="neutral" dot={false} title={itemTitle(m)}><span className="gd-row__mat">{itemTitle(m)}</span></Chip>
          ))}
          {materials.length > ITEMS_SHOWN && <Chip tone="neutral" dot={false}>ещё {materials.length - ITEMS_SHOWN}</Chip>}
        </span>
      </span>
    </button>
  );
}

/** Вкладка «Уроки»: лента занятий класса за учебный год. */
export default function GroupLessons({ desk, now, canEdit, onOpen, onCreate }) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const { upcoming, past } = useMemo(() => {
    const s = splitLessons(desk.lessons, now);
    return { upcoming: searchLessons(s.upcoming, query), past: searchLessons(s.past, query) };
  }, [desk.lessons, now, query]);

  if (desk.loading) return <div className="gd-loading"><Spin /></div>;
  if (desk.failed.includes('уроки')) {
    return <Alert type="warning" showIcon message="Не удалось загрузить уроки класса"
      action={<Button size="small" onClick={desk.reload}>Повторить</Button>} />;
  }
  const row = (l, isPast) => (
    <LessonRow key={l.id} lesson={l} past={isPast} onOpen={onOpen}
      missing={desk.attendance.byLesson.get(l.id)?.missing.length || 0} />
  );

  return (
    <div className="gd-col">
      <div className="gd-bar">
        <Input allowClear prefix={<SearchOutlined />} placeholder="Тема или материал" value={query}
          onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }} />
        {canEdit && <Button type="primary" icon={<PlusOutlined />} onClick={onCreate}>Урок</Button>}
      </div>
      {upcoming.length > 0 && (
        <SectionCard icon={<CalendarOutlined />} iconColor="var(--accent)" title="Впереди" meta={String(upcoming.length)}>
          {upcoming.map((l) => row(l, false))}
        </SectionCard>
      )}
      <SectionCard icon={<CalendarOutlined />} iconColor="var(--ink-3)" title="Прошли" meta={past.length ? String(past.length) : undefined}>
        {past.slice(0, limit).map((l) => row(l, true))}
        {past.length > limit && (
          <button type="button" className="td-more" onClick={() => setLimit((n) => n + PAGE)}>
            Показать ещё ({past.length - limit})
          </button>
        )}
        {!past.length && (
          <div className="ws-card__empty">{query ? 'Ничего не нашлось.' : 'Прошедших уроков в этом учебном году нет.'}</div>
        )}
      </SectionCard>
    </div>
  );
}
