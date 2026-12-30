import { Alert, Button, Space } from 'antd';
import { SKIP } from '../../../utils/classJournal';

const SHOWN = 5;

/**
 * Отметки, которые не записались на сервер: какие, «Повторить» и отказ от них.
 * entries — { colId | col, studentId, value, comment, gid }; data — открытый
 * журнал (имена и названия колонок), отметки других классов называем классом.
 */
export default function JournalUnsavedBar({ entries, data, groups = [], busy, onRetry, onDiscard }) {
  const label = (e) => {
    if (e.gid !== data?.groupId) return `класс «${groups.find((g) => g.id === e.gid)?.name || '…'}»`;
    const student = data.students.find((s) => s.id === e.studentId)?.name || 'ученик';
    const column = e.col?.title || data.columns.find((c) => c.id === e.colId)?.title || 'колонка';
    return `${student}, «${column}»: ${e.value || (e.comment ? 'комментарий' : `${SKIP} (очистка)`)}`;
  };
  const names = [...new Set(entries.map(label))];
  const rest = names.length - SHOWN;
  return (
    <Alert
      type="error"
      showIcon
      style={{ marginBottom: 12 }}
      message={`Не сохранилось на сервере, отметок: ${entries.length}`}
      description={`${names.slice(0, SHOWN).join(' · ')}${rest > 0 ? ` · и ещё ${rest}` : ''}. Они есть только на этой странице — не закрывайте её. Когда связь вернётся, журнал допишет их сам.`}
      action={(
        <Space direction="vertical">
          <Button size="small" type="primary" loading={busy} onClick={onRetry}>Повторить</Button>
          <Button size="small" disabled={busy} onClick={onDiscard}>Вернуть как на сервере</Button>
        </Space>
      )}
    />
  );
}
