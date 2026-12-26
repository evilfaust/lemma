import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircleOutlined, InboxOutlined } from '@ant-design/icons';
import { Spin } from 'antd';
import dayjs from 'dayjs';
import { groupHex, lessonHex, SectionCard } from '../ui';
import { lessonStart } from '../lessonTime';
import { journalLink } from '../calendar/LessonJournalBlock';
import { assignmentDeadlineTime, assignmentPath } from '../../../utils/assignmentAttention';
import { collapseQueue, gapText, plural } from '../../../utils/todayDesk';
import { studentWorkTitle } from '../../../utils/studentWorkTitle';

const dayText = (d) => dayjs(d).format('D MMM, dd');

/** Строка очереди: что случилось, подпись и ОДНО действие, которое это решает. */
function describe(item, ctx) {
  const { now, progress, groups, canEdit, navigate } = ctx;
  switch (item.kind) {
    case 'lesson': {
      const l = item.lesson;
      return {
        color: 'var(--accent)', title: l.title || 'Урок', group: l.expand?.group, hex: lessonHex(l),
        sub: `урок не закрыт · ${dayText(lessonStart(l))}`,
        action: canEdit ? 'Закрыть' : 'Открыть',
        run: () => (canEdit ? ctx.onCloseLesson(l) : ctx.onOpenLesson(l)),
      };
    }
    case 'todo': {
      const t = item.todo;
      const overdue = dayjs(t.due_date).isBefore(now, 'day');
      return {
        color: overdue ? 'var(--c-rose)' : 'var(--c-teal)', title: t.title, group: t.expand?.group,
        sub: overdue ? `дело · срок был ${dayText(t.due_date)}` : 'дело на сегодня',
        action: canEdit ? 'Сделано' : 'Открыть',
        run: () => (canEdit ? ctx.onCompleteTodo(t) : navigate('/app/todos')),
      };
    }
    case 'stories':
      return {
        color: 'var(--c-violet)', title: 'Ответы на сторис',
        sub: `${item.count} ${plural(item.count, 'ответ ждёт', 'ответа ждут', 'ответов ждут')} проверки`,
        action: 'Проверить', run: () => navigate('/app/stories?tab=replies'),
      };
    case 'session': {
      const s = item.session;
      const p = progress?.get(s.id);
      const why = !p ? 'сводка пока недоступна'
        : p.expected ? `не сдали ${p.missing} из ${p.expected}` : `сдано попыток: ${p.submittedAttempts}`;
      return {
        color: 'var(--c-rose)', title: studentWorkTitle(s, 'Работа'),
        group: s.expand?.groups?.length === 1 ? s.expand.groups[0] : null,
        sub: `срок вышел ${dayjs(assignmentDeadlineTime(s.deadline)).format('D MMM HH:mm')} · ${why}`,
        action: 'Разобрать', run: () => navigate(assignmentPath(s.id)),
      };
    }
    default: {
      const { gap } = item;
      const { title, who } = gapText(gap);
      const ids = gap.columns.map((c) => c.id);
      return {
        color: 'var(--c-amber)', group: groups.get(gap.group), title, sub: `${who} · ${dayText(gap.day)}`,
        // Журнал подсветит эти клетки; у одной колонки сразу откроется «Ввод списком».
        action: canEdit ? 'Внести' : 'Показать',
        run: () => navigate(journalLink(gap.group, {
          gaps: ids.join(','), ...(canEdit && ids.length === 1 ? { entry: ids[0] } : {}),
        })),
      };
    }
  }
}

/**
 * «За мной» — один список вместо плиток и четырёх карточек (v3.9.616).
 * failed — источники, которые не прочитались: «Всё закрыто» тогда не пишем.
 */
export default function DeskQueue({
  items, loading, failed = [], onRetry, now, progress, groups = new Map(), canEdit,
  onCloseLesson, onOpenLesson, onCompleteTodo,
}) {
  const navigate = useNavigate();
  const [all, setAll] = useState(false);
  const ctx = { now, progress, groups, canEdit, navigate, onCloseLesson, onOpenLesson, onCompleteTodo };
  const short = collapseQueue(items);
  const shown = all ? items : short;

  return (
    <SectionCard icon={<InboxOutlined />} iconColor="var(--accent)" title="За мной"
      meta={items.length ? String(items.length) : null}>
      {shown.map((item) => {
        const row = describe(item, ctx);
        const hex = row.group ? row.hex || groupHex(row.group) : null;
        return (
          <div key={item.key} className="td-desk">
            <span className="td-desk__bar" style={{ background: row.color }} />
            <div className="td-desk__main">
              <div className="td-desk__top">
                <span className="td-desk__title" title={row.title}>{row.title}</span>
                {row.group?.name && (
                  <span className="lemma-chip" style={{ color: hex.base, background: hex.soft }}>{row.group.name}</span>
                )}
              </div>
              <div className="td-desk__sub">{row.sub}</div>
            </div>
            <button type="button" className="td-desk__btn" onClick={row.run}
              aria-label={`${row.action}: ${row.title}`}>{row.action}</button>
          </div>
        );
      })}
      {items.length > short.length && (
        <button type="button" className="td-more" onClick={() => setAll((v) => !v)}>
          {all ? 'Свернуть' : `Показать ещё ${items.length - short.length}`}
        </button>
      )}
      {loading && <div className="ws-card__empty"><Spin size="small" /></div>}
      {!loading && !items.length && !failed.length && (
        <div className="td-allclear"><CheckCircleOutlined /> Всё закрыто</div>
      )}
      {!loading && failed.length > 0 && (
        <div className="td-failed" role="alert">
          Не удалось проверить: {failed.join(', ')}.
          <button type="button" onClick={onRetry}>Повторить</button>
        </div>
      )}
    </SectionCard>
  );
}
