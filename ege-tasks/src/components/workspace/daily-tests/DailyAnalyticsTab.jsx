import { lazy, Suspense, useState } from 'react';
import { Segmented, Spin } from 'antd';
import { SectionCard } from '../ui';

const DailyTestsAnalytics = lazy(() => import('./DailyTestsAnalytics'));
const DailyCoverage = lazy(() => import('./DailyCoverage'));

/** Вкладка «Аналитика»: результаты серии и покрытие подтем (бывшая отдельная вкладка). */
export default function DailyAnalyticsTab({ seriesId, period, refreshKey, onOpenAssignment }) {
  const [view, setView] = useState('results');
  return <div className="edt-tab-stack">
    <Segmented aria-label="Раздел аналитики" value={view} onChange={setView}
      options={[{ value: 'results', label: 'Результаты' }, { value: 'coverage', label: 'Покрытие подтем' }]} />
    <Suspense fallback={<Spin />}>
      {view === 'results'
        ? <DailyTestsAnalytics key={seriesId} seriesId={seriesId} period={period} refreshKey={refreshKey} onOpenAssignment={onOpenAssignment} />
        : <SectionCard title="Покрытие подтем" meta="Какие подтемы базы уже были в тестах периода">
          <DailyCoverage seriesId={seriesId} period={period} refreshKey={refreshKey} />
        </SectionCard>}
    </Suspense>
  </div>;
}
