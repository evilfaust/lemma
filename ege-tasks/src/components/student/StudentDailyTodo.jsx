import { useEffect, useMemo, useState } from 'react';
import { Button } from 'antd';
import { CalendarOutlined, EditOutlined } from '@ant-design/icons';
import { api } from '../../shared/services/pocketbase';
import { dailyHomeRows } from '../../utils/dailyRemediation';

/**
 * Домашние тесты в «Сделать» на главной ученика (этап 3 DAILY_TESTS_REDESIGN.md):
 * открытый и просроченный несданный тест — карточкой, рядом — предложение РНО.
 * Строки строит `dailyHomeRows` из сводки `/api/lemma/daily-tests/my?summary=1`;
 * одновременный запрос кнопки «Домашние тесты» делит с нами один ответ
 * (`getMyDailyTestSummary`). Сбой сети прежние карточки не стирает.
 */
export function useDailyHome(studentId) {
  const [summary, setSummary] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let cancelled = false;
    setSummary(null);
    const refresh = () => api.getMyDailyTestSummary()
      .then(result => { if (!cancelled) { setSummary(result); setNow(Date.now()); } })
      .catch(() => {});
    refresh();
    const timer = setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    return () => { cancelled = true; clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [studentId]);
  const rows = useMemo(() => dailyHomeRows(summary, now), [summary, now]);
  return { rows };
}

/** Открыть конкретное назначение в разделе «Домашние тесты». */
export function openDailyAssignment(go, id) {
  go('daily-tests');
  const url = new URL(window.location.href);
  url.searchParams.set('v', 'daily-tests');
  url.searchParams.set('assignment', id);
  window.history.replaceState(null, '', url.pathname + url.search);
}

export default function StudentDailyTodo({ rows, go }) {
  if (!rows?.length) return null;
  return <>
    {rows.map(row => <div key={row.key} className="sh-todo sh-daily-todo">
      <span className="sh-todo-icon">{row.kind === 'remediation' ? <EditOutlined /> : <CalendarOutlined />}</span>
      <div className="sh-todo-main">
        <div className="sh-todo-title">{row.title}</div>
        <div className="sh-todo-due">{row.sub}</div>
        <div className={`sh-todo-due${row.overdue ? ' sh-assigned-overdue' : ''}`}>{row.due}</div>
      </div>
      <Button size="small" type={row.kind === 'test' ? 'primary' : 'default'} className="sh-btn"
        onClick={() => openDailyAssignment(go, row.id)}>{row.action}</Button>
    </div>)}
  </>;
}
