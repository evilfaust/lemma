import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Spin } from 'antd';
import {
  AlertOutlined, CheckSquareOutlined, ClockCircleOutlined, HistoryOutlined, PaperClipOutlined, PlusOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import FreshResults from '../today/FreshResults';
import { Chip, SectionCard } from '../ui';
import { lessonStartEnd } from '../lessonTime';
import {
  classItems, homeworkFrom, homeworkTo, itemTitle, splitLessons, studentsToWatch,
} from '../../../utils/groupDesk';

const WATCH_SHOWN = 6;
const REASON_TONE = { absent: 'rose', low: 'amber', wait: 'violet' };

function whenText(lesson, now) {
  const { start, end } = lessonStartEnd(lesson);
  const d = dayjs(start);
  const days = d.startOf('day').diff(dayjs(now).startOf('day'), 'day');
  const day = { 0: 'сегодня', 1: 'завтра', '-1': 'вчера' }[days] || d.format('dd, D MMMM');
  return `${day}, ${d.format('HH:mm')}–${dayjs(end).format('HH:mm')}`;
}

function Items({ label, icon, items }) {
  if (!items.length) return null;
  return (
    <div className="gd-items">
      <div className="gd-items__label">{icon}{label}</div>
      <ul>{items.map((m, i) => <li key={i}>{itemTitle(m)}</li>)}</ul>
    </div>
  );
}

/** Вкладка «Сейчас»: следующий и прошлый урок, на кого посмотреть, свежие сдачи. */
export default function GroupNow({ desk, students, now, canEdit, myTeacherId, onOpen, onClose, onCreate }) {
  const navigate = useNavigate();
  const [allWatch, setAllWatch] = useState(false);
  const { next, last } = splitLessons(desk.lessons, now);
  const lessonsFailed = desk.failed.includes('уроки');
  const names = new Map(students.map((s) => [s.id, s.name]));
  const live = next && lessonStartEnd(next).start <= now;
  const lastMarks = last && desk.attendance.byLesson.get(last.id);
  const missing = (lastMarks?.missing || []).map((id) => names.get(id)).filter(Boolean);
  const mine = last && (!last.owner || !myTeacherId || last.owner === myTeacherId);
  const watch = studentsToWatch(students, {
    attendance: desk.attendance.byStudent, performance: desk.performance, waits: desk.waits,
  });
  const shown = allWatch ? watch : watch.slice(0, WATCH_SHOWN);
  // Чего мы не знаем: «всё спокойно» при упавшей загрузке было бы неправдой.
  const unknown = desk.failed.filter((x) => x !== 'уроки');

  if (desk.loading) return <div className="gd-loading"><Spin /></div>;

  return (
    <div className="gd-cols">
      <div className="gd-col">
        <SectionCard icon={<ClockCircleOutlined />} iconColor="var(--accent)" title={live ? 'Идёт урок' : 'Следующий урок'}
          extra={canEdit && <Button size="small" className="gd-head-btn" icon={<PlusOutlined />} onClick={onCreate}>Урок</Button>}>
          {next ? (
            <div className="gd-lesson">
              <div className="gd-lesson__title">{next.title || 'Урок'}</div>
              <div className="gd-lesson__when">{whenText(next, now)}</div>
              <Items label="Задано к уроку" icon={<CheckSquareOutlined />} items={homeworkTo(next, desk.lessons)} />
              <Items label="Материалы" icon={<PaperClipOutlined />} items={classItems(next)} />
              <Button size="small" onClick={() => onOpen(next)}>Открыть урок</Button>
            </div>
          ) : (
            <div className="ws-card__empty">
              {lessonsFailed ? 'Не удалось загрузить уроки класса.' : 'Ближайших уроков в календаре нет.'}
            </div>
          )}
        </SectionCard>

        {last && (
          <SectionCard icon={<HistoryOutlined />} iconColor="var(--ink-3)" title="Прошлый урок">
            <div className="gd-lesson">
              <div className="gd-lesson__title">{last.title || 'Урок'}</div>
              <div className="gd-lesson__when">{whenText(last, now)}</div>
              {lastMarks && (
                <div className="gd-lesson__line">
                  {missing.length
                    ? <>Не было: <b>{missing.join(', ')}</b></>
                    : `Были все отмеченные (${lastMarks.marked})`}
                </div>
              )}
              <Items label="Задано к следующему" icon={<CheckSquareOutlined />} items={homeworkFrom(last)} />
              <Items label="Материалы" icon={<PaperClipOutlined />} items={classItems(last)} />
              <div className="gd-lesson__actions">
                {canEdit && mine && last.status !== 'done' && (
                  <Button size="small" type="primary" onClick={() => onClose(last)}>Закрыть урок</Button>
                )}
                <Button size="small" onClick={() => onOpen(last)}>Открыть урок</Button>
              </div>
            </div>
          </SectionCard>
        )}
      </div>

      <div className="gd-col">
        <SectionCard icon={<AlertOutlined />} iconColor="var(--c-rose)" title="Обратить внимание"
          meta={watch.length ? String(watch.length) : undefined}>
          {shown.map(({ student, reasons }) => (
            <button key={student.id} type="button" className="gd-watch" onClick={() => navigate(`/app/students/${student.id}`)}>
              <span className="gd-watch__name">{student.name || '—'}</span>
              <span className="gd-watch__why">
                {reasons.map((r) => <Chip key={r.kind} tone={REASON_TONE[r.kind]} dot={false}>{r.text}</Chip>)}
              </span>
            </button>
          ))}
          {watch.length > WATCH_SHOWN && (
            <button type="button" className="td-more" onClick={() => setAllWatch((v) => !v)}>
              {allWatch ? 'Свернуть' : `Показать всех (${watch.length})`}
            </button>
          )}
          {!watch.length && !unknown.length && (
            <div className="ws-card__empty">
              {students.length ? 'Частых пропусков, низких результатов и долгов в журнале нет.' : 'В группе пока нет учеников — добавьте их на вкладке «Ученики».'}
            </div>
          )}
          {unknown.length > 0 && (
            <div className="td-failed" role="alert">Не удалось проверить: {unknown.join(', ')}.
              <button type="button" onClick={desk.reload}>Повторить</button></div>
          )}
        </SectionCard>

        <FreshResults rows={desk.fresh} loading={false} error={desk.failed.includes('сдачи')} onRetry={desk.reload} now={now} />
      </div>
    </div>
  );
}
