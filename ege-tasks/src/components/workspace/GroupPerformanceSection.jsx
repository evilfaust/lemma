import { Suspense, lazy, useMemo, useState } from 'react';
import { Button, Spin, Typography } from 'antd';
import { HeatMapOutlined } from '@ant-design/icons';
import { SectionCard } from './ui';
import { groupWorks } from '../../utils/groupPerformance';
import { currentAcademicYear } from '../../utils/academicYear';

const ErrorHeatmap = lazy(() => import('../ErrorHeatmap'));

const { Text } = Typography;

// Сколько последних работ класса выбрать для тепловой карты заранее.
const HEATMAP_WORKS = 6;

/**
 * Тепловая карта ошибок по работам класса и итог по классу (v3.9.582).
 * Результаты по ученикам с v3.9.617 — в таблице состава (GroupRosterTable).
 */
export default function GroupPerformanceSection({ group, students = [], attempts = [], summary }) {
  const [open, setOpen] = useState(false);
  const studentIds = useMemo(() => students.map((s) => s.id), [students]);
  const works = useMemo(() => groupWorks(attempts), [attempts]);
  const workIds = useMemo(() => works.slice(0, HEATMAP_WORKS).map((w) => w.id), [works]);

  if (!summary.finishedTotal) return null;
  const meta = [
    `${group?.year || currentAcademicYear()} учебный год`,
    summary.classAvg !== null ? `средний ${summary.classAvg}%` : null,
    `сдано работ: ${summary.finishedTotal}`,
    summary.withoutAttempts ? `без сданных работ: ${summary.withoutAttempts}` : null,
  ].filter(Boolean).join(' · ');

  return (
    <SectionCard
      icon={<HeatMapOutlined />}
      iconColor="var(--ink-3)"
      title="Ошибки по темам"
      meta={meta}
      extra={works.length > 0 && (
        <Button size="small" style={{ marginLeft: 'auto' }} icon={<HeatMapOutlined />} onClick={() => setOpen((v) => !v)}>
          {open ? 'Скрыть тепловую карту' : 'Тепловая карта ошибок'}
        </Button>
      )}
    >
      {open ? (
        <>
          <Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>
            Ошибки учеников этого класса по темам. Заранее выбраны последние работы класса — список можно поменять.
          </Text>
          <Suspense fallback={<div style={{ textAlign: 'center', padding: 24 }}><Spin /></div>}>
            <ErrorHeatmap embedded autoBuild initialWorkIds={workIds} studentIds={studentIds} />
          </Suspense>
        </>
      ) : (
        <div className="ws-card__empty">
          {works.length ? 'Карта покажет, какие темы западают у класса.' : 'У сданных тестов тем нет — карта строится по работам из банка.'}
        </div>
      )}
    </SectionCard>
  );
}
