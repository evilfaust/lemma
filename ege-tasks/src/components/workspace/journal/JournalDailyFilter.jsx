import { useCallback, useEffect, useMemo, useState } from 'react';
import { Segmented } from 'antd';
import {
  DAILY_FILTERS, isDailyJournalColumn, keepForDailyFilter, readDailyFilter, writeDailyFilter,
} from '../../../utils/journalDailyFilter';

/**
 * Состояние фильтра домашних тестов для класса: выбор читается из браузера
 * при смене класса. В классе без колонок ЕДТ фильтр не действует и не показывается.
 */
export function useJournalDailyFilter(groupId, columns) {
  const [stored, setStored] = useState(() => readDailyFilter(groupId));
  useEffect(() => { setStored(readDailyFilter(groupId)); }, [groupId]);
  const hasDaily = useMemo(() => (columns || []).some(isDailyJournalColumn), [columns]);
  const mode = hasDaily ? stored : 'all';
  const setMode = useCallback((value) => { setStored(value); writeDailyFilter(groupId, value); }, [groupId]);
  const keep = useCallback((column) => keepForDailyFilter(column, mode), [mode]);
  return { mode, setMode, hasDaily, keep };
}

export default function JournalDailyFilter({ mode, setMode, hasDaily }) {
  if (!hasDaily) return null;
  return <Segmented value={mode} onChange={setMode} options={DAILY_FILTERS}
    aria-label="Домашние тесты в журнале"
    title="Колонки домашних тестов: показать все, скрыть или оставить только их. Средний — по видимым колонкам; контрольные тесты видны и без домашних" />;
}
