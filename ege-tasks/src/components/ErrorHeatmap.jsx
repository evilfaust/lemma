import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Empty, Select, Typography } from 'antd';
import { HeatMapOutlined } from '@ant-design/icons';
import { api } from '../services/pocketbase';
import { useReferenceData } from '../contexts/ReferenceDataContext';
import HeatmapReport from './heatmap/HeatmapReport';

// Тепловая карта ошибок по темам для выбранных работ.
// Страница «Мои работы → Тепловая карта ошибок» (/app/works/compare) и вкладка
// «Успеваемость» в карточке класса (embedded + studentIds — только ученики класса).
//   initialWorkIds — работы, выбранные заранее; autoBuild — построить сразу;
//   studentIds     — оставить попытки только этих учеников;
//   embedded       — без заголовка страницы.
export default function ErrorHeatmap({ initialWorkIds = [], autoBuild = false, studentIds = null, embedded = false }) {
  const { topics } = useReferenceData();
  const [works, setWorks] = useState([]);
  const [selected, setSelected] = useState(initialWorkIds);
  const [worksLoading, setWorksLoading] = useState(true);
  const [worksError, setWorksError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [data, setData] = useState(null);

  useEffect(() => {
    let active = true;
    api.getWorks({ strict: true }).then(list => {
      if (active) setWorks(list);
    }).catch(() => {
      if (active) setWorksError(true);
    }).finally(() => {
      if (active) setWorksLoading(false);
    });
    return () => { active = false; };
  }, []);

  const loadHeatmap = useCallback(async (ids = selected) => {
    if (!ids.length || loading) return;
    setLoading(true);
    setError(false);
    try {
      const sessions = await api.getSessionsByWorks(ids, { strict: true });
      const allAttempts = await api.getAttemptsForHeatmap(sessions.map(session => session.id));
      const only = studentIds ? new Set(studentIds) : null;
      const attempts = only ? allAttempts.filter(attempt => only.has(attempt.student)) : allAttempts;
      const answers = await api.getAnswersForHeatmap(attempts.map(attempt => attempt.id), { byTopic: true });
      const titles = new Map(works.map(work => [work.id, work.title]));
      setData({
        attempts,
        answers,
        workBySession: new Map(sessions.map(session => [session.id, session.work])),
        workTitleBySession: new Map(sessions.map(session => [session.id, titles.get(session.work)])),
      });
    } catch (err) {
      console.error('Error loading heatmap:', err);
      setData(null);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [selected, loading, studentIds, works]);

  // Работы выбраны заранее — строим, как только загрузился список работ
  // (названия столбцов берутся из него). Один раз.
  const autoBuilt = useRef(false);
  useEffect(() => {
    if (!autoBuild || autoBuilt.current || worksLoading || !initialWorkIds.length) return;
    autoBuilt.current = true;
    loadHeatmap(initialWorkIds);
  }, [autoBuild, worksLoading, initialWorkIds, loadHeatmap]);

  return (
    <section className="eh-page">
      {!embedded && <Typography.Title level={4} className="eh-page-title">Тепловая карта ошибок</Typography.Title>}
      <div className="eh-page-controls">
        <label className="eh-filter eh-work-picker">
          <span>Работы для анализа</span>
          <Select mode="multiple" aria-label="Работы для анализа" placeholder="Выберите одну или несколько работ"
            loading={worksLoading} disabled={loading || worksError} allowClear showSearch
            optionFilterProp="label" maxTagCount="responsive" value={selected}
            options={[
              ...works.map(work => ({ label: work.title || 'Работа без названия', value: work.id })),
              // Работу класса мог выдать коллега — в «Моих работах» её нет, но выбор держим.
              ...selected.filter(id => !works.some(work => work.id === id))
                .map(id => ({ label: 'Работа коллеги', value: id })),
            ]}
            onChange={ids => { setSelected(ids); setData(null); setError(false); }}
          />
        </label>
        <Button type="primary" icon={<HeatMapOutlined />} loading={loading} disabled={!selected.length} onClick={() => loadHeatmap()}>
          {data ? 'Обновить' : 'Построить карту'}
        </Button>
      </div>
      {worksError && <Alert type="error" showIcon message="Не удалось загрузить список работ" />}
      {error && <Alert type="error" showIcon message="Не удалось построить карту. Попробуйте ещё раз." />}
      {data && <HeatmapReport data={data} byTopic topics={topics} />}
      {!data && !loading && !error && !worksError && (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Выберите работы, чтобы сравнить результаты по темам" />
      )}
    </section>
  );
}
