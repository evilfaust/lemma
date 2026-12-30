import { useState } from 'react';
import { Segmented } from 'antd';
import { formatAvg, shortDay } from '../../../utils/classJournal';
import { plural } from '../../../utils/plural';
import './journal.css';

/**
 * Карточка ученика по журналу: средний, долги, отметки с комментариями.
 * report — `studentReport` (utils/journalStudent), scope — за какой период
 * числа, onShow(col) — показать клетку в журнале (на странице ученика его нет).
 */
export default function JournalStudentCard({ report, scope, onShow }) {
  const [filter, setFilter] = useState('all');
  const { avg, count, debts, entries, comments } = report;
  const onlyComments = filter === 'comments' && comments > 0;
  const shown = onlyComments ? entries.filter((e) => e.comment) : entries;

  const title = (item) => (onShow ? (
    <button type="button" className="cj-name__link" title="Показать в журнале" onClick={() => onShow(item.col)}>
      {item.title}
    </button>
  ) : item.title);

  return (
    <div className="cj-card">
      <div className="cj-card__sum">
        <div><b>{avg != null ? formatAvg(avg) : '—'}</b> <span>средний{count ? `, оценок: ${count}` : ''}</span></div>
        <div><b className={debts.length ? 'cj-card__reason' : undefined}>{debts.length}</b> <span>{plural(debts.length, 'долг', 'долга', 'долгов')}</span></div>
        <span>{scope}</span>
      </div>

      <section aria-label="Долги">
        <div className="cj-card__head"><h3>Долги</h3></div>
        {debts.length ? (
          <ul className="cj-card__list">
            {debts.map((debt) => (
              <li key={debt.key}>
                <span className="cj-card__day">{shortDay(debt.day) || '—'}</span>
                <span className="cj-card__title">
                  {title(debt)}
                  <small className="cj-card__reason">{debt.reason}</small>
                </span>
              </li>
            ))}
          </ul>
        ) : <p className="cj-card__empty">Долгов нет</p>}
      </section>

      <section aria-label="Отметки">
        <div className="cj-card__head">
          <h3>Отметки</h3>
          {comments > 0 && (
            <Segmented
              size="small"
              value={onlyComments ? 'comments' : 'all'}
              onChange={setFilter}
              options={[{ value: 'all', label: 'Все' }, { value: 'comments', label: `С комментарием: ${comments}` }]}
            />
          )}
        </div>
        {shown.length ? (
          <ul className="cj-card__list">
            {shown.map((entry) => (
              <li key={entry.key}>
                <span className="cj-card__day">{shortDay(entry.day) || '—'}</span>
                <span className="cj-card__title">
                  {title(entry)}
                  {(entry.place || entry.note) && <small>{[entry.place, entry.note].filter(Boolean).join(' · ')}</small>}
                </span>
                <span
                  className={['cj-card__mark', entry.tone && `cj-t-${entry.tone}`, entry.textTone && `cj-x-${entry.textTone}`]
                    .filter(Boolean).join(' ')}
                  title={entry.tip || undefined}
                >
                  {entry.text}
                </span>
                {entry.comment && <div className="cj-card__comment">{entry.comment}</div>}
              </li>
            ))}
          </ul>
        ) : <p className="cj-card__empty">Отметок пока нет</p>}
      </section>
    </div>
  );
}
