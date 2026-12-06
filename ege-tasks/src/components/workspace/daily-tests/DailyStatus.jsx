import { Tag } from 'antd';
import { DAILY_LABELS, dailyStatus } from '../../../utils/dailyTests';

const colorFor = state => ({ submitted: 'green', submitted_late: 'gold', overdue: 'red', started: 'blue', available: 'cyan', awaiting_review: 'purple' }[state]);

/** Состояние теста (без назначения) или конкретного назначения ученика. */
export default function DailyStatus({ test, assignment, now }) {
  const state = dailyStatus(test, assignment, now);
  const label = !assignment ? ({ available: 'Приём открыт', overdue: 'Приём открыт · срок прошёл', closed: 'Приём закрыт' }[state] || DAILY_LABELS[state]) : DAILY_LABELS[state];
  return <Tag color={colorFor(state)}>{label}</Tag>;
}
