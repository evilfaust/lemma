import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Progress, Space, Spin, Table, Typography } from 'antd';
import { BarChartOutlined, HeatMapOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { api } from '../../shared/services/pocketbase';
import { SectionCard, Chip } from './ui';
import { groupWorks, performanceWindow, summarizeGroupPerformance } from '../../utils/groupPerformance';
import { currentAcademicYear } from '../../utils/academicYear';

const ErrorHeatmap = lazy(() => import('../ErrorHeatmap'));

const { Text } = Typography;

// Сколько последних работ класса выбрать для тепловой карты заранее.
const HEATMAP_WORKS = 6;

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('ru-RU');
};

/**
 * «Успеваемость» в карточке класса (v3.9.582): результаты учеников состава за
 * учебный год класса и тепловая карта ошибок по работам класса — то, что
 * раньше искали в «Ученики → Прогресс» и «Ученики → Тепловая карта».
 */
export default function GroupPerformanceSection({ group, students = [] }) {
  const navigate = useNavigate();
  const [attempts, setAttempts] = useState(null);
  const [error, setError] = useState(false);
  const [heatmapOpen, setHeatmapOpen] = useState(false);

  const studentIds = useMemo(() => students.map((s) => s.id), [students]);
  const idsKey = studentIds.join(',');
  const year = group?.year || currentAcademicYear();

  useEffect(() => {
    let cancelled = false;
    setAttempts(null);
    setError(false);
    const ids = idsKey ? idsKey.split(',') : [];
    if (!ids.length) { setAttempts([]); return undefined; }
    const range = performanceWindow(year) || {};
    api.getAttemptsByStudents(ids, range)
      .then((rows) => { if (!cancelled) setAttempts(rows); })
      .catch(() => { if (!cancelled) { setAttempts([]); setError(true); } });
    return () => { cancelled = true; };
  }, [idsKey, year]);

  const summary = useMemo(
    () => summarizeGroupPerformance(students, attempts || []),
    [students, attempts],
  );
  const works = useMemo(() => groupWorks(attempts || []), [attempts]);
  const heatmapWorkIds = useMemo(() => works.slice(0, HEATMAP_WORKS).map((w) => w.id), [works]);

  const columns = [
    {
      title: 'Ученик',
      key: 'name',
      render: (_, r) => (
        <Space size={6} wrap>
          <Button type="link" size="small" style={{ padding: 0 }} onClick={() => navigate(`/app/students/${r.id}`)}>
            {r.name}
          </Button>
          {r.external && <Chip tone="amber" dot={false}>без аккаунта</Chip>}
        </Space>
      ),
      sorter: (a, b) => a.name.localeCompare(b.name, 'ru'),
      defaultSortOrder: 'ascend',
    },
    {
      title: 'Сдано',
      dataIndex: 'finished',
      width: 80,
      sorter: (a, b) => a.finished - b.finished,
    },
    {
      title: 'Средний',
      key: 'avg',
      width: 160,
      render: (_, r) => (r.finished
        ? <Progress percent={r.avgPercent} size="small" format={(p) => `${p}%`} />
        : <Text type="secondary">—</Text>),
      sorter: (a, b) => a.avgPercent - b.avgPercent,
    },
    {
      title: 'Последняя работа',
      key: 'last',
      ellipsis: true,
      render: (_, r) => (r.lastTitle
        ? <Text ellipsis={{ tooltip: r.lastTitle }}>{r.lastTitle}</Text>
        : <Text type="secondary">—</Text>),
    },
    {
      title: 'Когда',
      key: 'lastAt',
      width: 110,
      render: (_, r) => formatDate(r.lastAt),
      sorter: (a, b) => new Date(a.lastAt || 0) - new Date(b.lastAt || 0),
    },
  ];

  const meta = attempts === null ? null : [
    summary.classAvg !== null ? `средний ${summary.classAvg}%` : null,
    `сдано работ: ${summary.finishedTotal}`,
    summary.withoutAttempts ? `без сданных работ: ${summary.withoutAttempts}` : null,
  ].filter(Boolean).join(' · ');

  return (
    <div style={{ margin: '16px 0' }}>
      <SectionCard
        icon={<BarChartOutlined />}
        iconColor="var(--ink-3)"
        title="Успеваемость"
        meta={`${year} учебный год${meta ? ` · ${meta}` : ''}`}
        extra={works.length > 0 && (
          <Button
            size="small"
            icon={<HeatMapOutlined />}
            type={heatmapOpen ? 'default' : 'primary'}
            onClick={() => setHeatmapOpen((v) => !v)}
          >
            {heatmapOpen ? 'Скрыть тепловую карту' : 'Тепловая карта ошибок'}
          </Button>
        )}
      >
        {error && <Alert type="warning" showIcon message="Не удалось загрузить результаты класса" style={{ marginBottom: 12 }} />}
        {attempts === null ? (
          <div style={{ textAlign: 'center', padding: 24 }}><Spin /></div>
        ) : students.length === 0 ? (
          <Text type="secondary">В классе пока нет учеников.</Text>
        ) : (
          <>
            {heatmapOpen && (
              <div style={{ marginBottom: 16 }}>
                <Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>
                  Ошибки учеников этого класса по темам. Заранее выбраны последние работы класса — список можно поменять.
                </Text>
                <Suspense fallback={<div style={{ textAlign: 'center', padding: 24 }}><Spin /></div>}>
                  <ErrorHeatmap embedded autoBuild initialWorkIds={heatmapWorkIds} studentIds={studentIds} />
                </Suspense>
              </div>
            )}
            <Table
              size="small"
              columns={columns}
              dataSource={summary.rows}
              pagination={summary.rows.length > 30 ? { pageSize: 30 } : false}
              scroll={{ x: 620 }}
            />
          </>
        )}
      </SectionCard>
    </div>
  );
}
