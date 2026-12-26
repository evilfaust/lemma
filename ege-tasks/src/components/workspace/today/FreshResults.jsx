import { lazy, Suspense, useState } from 'react';
import { Modal, Spin } from 'antd';
import { LineChartOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { groupHex, SectionCard } from '../ui';
import { FRESH_DAYS_BACK, plural } from '../../../utils/todayDesk';

const ResultWorkspace = lazy(() => import('../../results/ResultWorkspace'));

function when(value, now) {
  const d = dayjs(value.replace(' ', 'T'));
  if (d.isSame(now, 'day')) return `сегодня в ${d.format('HH:mm')}`;
  if (d.isSame(dayjs(now).subtract(1, 'day'), 'day')) return 'вчера';
  return d.format('D MMM');
}

/** «Новое у учеников» — свежие сдачи по работам, клик открывает результаты всех её выдач. */
export default function FreshResults({ rows, loading, error, onRetry, now }) {
  const [open, setOpen] = useState(null);
  return (
    <SectionCard icon={<LineChartOutlined />} iconColor="var(--c-teal)" title="Новое у учеников"
      meta={`сдачи за ${FRESH_DAYS_BACK} дней`}>
      {rows.map((r) => (
        <button type="button" key={r.key} className="td-fresh" onClick={() => setOpen(r)}>
          <span className="td-fresh__main">
            <span className="td-desk__top">
              <span className="td-desk__title" title={r.title}>{r.title}</span>
              {r.groups.map((g) => {
                const hex = groupHex(g);
                return <span key={g.id} className="lemma-chip" style={{ color: hex.base, background: hex.soft }}>{g.name}</span>;
              })}
            </span>
            <span className="td-desk__sub">
              {r.students} {plural(r.students, 'сдал', 'сдали', 'сдали')} · {when(r.last, now)}
              {r.hardest && <> · <b>трудное {r.hardest.label}</b>: верно {r.hardest.correct} из {r.hardest.total}</>}
            </span>
          </span>
          {r.avg !== null && <span className="td-fresh__avg" title="Средний результат">{r.avg}%</span>}
        </button>
      ))}
      {loading && <div className="ws-card__empty"><Spin size="small" /></div>}
      {!loading && error && (
        <div className="td-failed" role="alert">Не удалось загрузить сдачи.
          <button type="button" onClick={onRetry}>Повторить</button></div>
      )}
      {!loading && !error && !rows.length && <div className="ws-card__empty">Новых сдач нет.</div>}
      <Modal open={!!open} title={open?.title} width="95%" style={{ top: 24 }} footer={null}
        onCancel={() => setOpen(null)} destroyOnHidden>
        {open && (
          <Suspense fallback={<Spin />}>
            <ResultWorkspace sessionId={open.sessionIds.length === 1 ? open.sessionIds[0] : open.sessionIds} />
          </Suspense>
        )}
      </Modal>
    </SectionCard>
  );
}
