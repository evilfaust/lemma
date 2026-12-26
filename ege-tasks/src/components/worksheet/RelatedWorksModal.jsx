import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Card, Empty, Modal, Space, Spin, Typography, Select } from 'antd';
import { api } from '../../services/pocketbase';
import { getWorkClass, linkWorkClass, matchesWorkClass, workClassKey, workClassMarker } from '../../utils/workClass';
import { topicOptionLabel } from '../shared/topicSelect';
import { variantTaskIds } from '../../utils/workShowLink';
import TaskBasketButton from '../task-basket/TaskBasketButton';

export default function RelatedWorksModal({ work, groups = [], canEdit, onClose, onOpenWork }) {
  const [library, setLibrary] = useState(null);
  const [scope, setScope] = useState({ archive: 'active', sameClass: false, sameTopic: false, minimum: 25, variant: null });
  const [baseVariants, setBaseVariants] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const request = useRef(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.getWorks({ includeArchived: true, strict: true }),
      api.getVariantsByWorks([work.id], { fields: 'work,number,tasks,order', strict: true }),
    ]).then(([works, variants]) => {
      if (!active) return;
      setLibrary(works.filter((candidate) => candidate.id !== work.id));
      setBaseVariants(variants.map((variant) => ({ number: variant.number, tasks: variantTaskIds(variant) }))
        .filter((variant) => variant.tasks.length));
    }).catch((e) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [work.id]);

  const workClass = linkWorkClass(getWorkClass(work), groups);
  const grade = workClassKey(workClass);
  const marker = workClassMarker(workClass);
  const candidates = (library || []).filter((candidate) => (
    (scope.archive === 'all' || (scope.archive === 'archived' ? candidate.archived : !candidate.archived))
    && (!scope.sameClass || matchesWorkClass(grade, linkWorkClass(getWorkClass(candidate), groups)))
    && (!scope.sameTopic || candidate.topic === work.topic)
  ));
  const change = (key, value) => {
    setScope((prev) => ({ ...prev, [key]: value }));
    setItems(null);
    setSummary(null);
    setError('');
  };

  useEffect(() => () => request.current?.abort(), []);
  const compare = async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const stale = () => controller.signal.aborted;
    setLoading(true);
    setItems(null);
    setSummary(null);
    setError('');
    try {
      const base = baseVariants.filter((variant) => scope.variant == null || variant.number === scope.variant);
      const titles = new Map(candidates.map((candidate) => [candidate.id, candidate]));
      const variants = await api.getVariantsByWorks(candidates.map(({ id }) => id), {
        fields: 'work,number,tasks,order', strict: true,
      });
      if (stale()) return;
      const byWork = new Map();
      for (const variant of variants) {
        const tasks = variantTaskIds(variant);
        if (!tasks.length) continue;
        if (!byWork.has(variant.work)) byWork.set(variant.work, []);
        byWork.get(variant.work).push({ number: variant.number, tasks });
      }
      const compared = candidates.filter(({ id }) => byWork.has(id));
      const ranked = [];
      for (let i = 0; i < compared.length; i += 100) {
        const batch = compared.slice(i, i + 100).map(({ id }) => ({ id, variants: byWork.get(id) }));
        ranked.push(...await api.findRelatedWorks(base, batch, controller.signal));
        if (stale()) return;
      }
      setSummary({ checked: compared.length, selected: candidates.length });
      setItems(ranked.filter((item) => item.score * 100 >= scope.minimum)
        .sort((a, b) => b.score - a.score || b.pairs.length - a.pairs.length).slice(0, 10)
        .map((item) => ({ ...item, work: titles.get(item.work_id) })));
    } catch (e) {
      if (!stale()) setError(e.message || 'Не удалось сравнить работы.');
    } finally {
      if (!stale()) setLoading(false);
    }
  };

  return (
    <Modal open title={`Похожие работы · ${work.title || 'Работа'}`} width={780} footer={null} onCancel={onClose}>
      <Space direction="vertical" style={{ width: '100%' }}>
        <Typography.Text type="secondary">
          Для каждой работы показана самая близкая пара вариантов. Учитываются общие задачи и задачи из одного семейства.
        </Typography.Text>
        {library && (
          <Space wrap>
            <Select aria-label="Вариант для сравнения" value={scope.variant ?? ''} disabled={loading}
              onChange={(value) => change('variant', value === '' ? null : value)}
              options={[{ value: '', label: 'Все варианты' }, ...baseVariants.map((v) => ({ value: v.number, label: `Вариант ${v.number}` }))]} />
            <Select aria-label="Архив" value={scope.archive} disabled={loading} onChange={(value) => change('archive', value)}
              options={[{ value: 'active', label: 'Текущие работы' }, { value: 'all', label: 'Включая архив' }, { value: 'archived', label: 'Только архив' }]} />
            <Select aria-label="Минимум совпадений" value={scope.minimum} disabled={loading} onChange={(value) => change('minimum', value)}
              options={[0, 25, 50, 75].map((n) => ({ value: n, label: n ? `Совпадение от ${n}%` : 'Любое совпадение' }))} />
            <Select aria-label="Класс работ" value={scope.sameClass ? 'same' : 'all'} disabled={loading || !grade} onChange={(value) => change('sameClass', value === 'same')}
              options={[{ value: 'all', label: 'Все классы' }, { value: 'same', label: marker?.label ? `Класс · ${marker.label}` : 'Тот же класс' }]} />
            <Select aria-label="Тема работ" value={scope.sameTopic ? 'same' : 'all'} disabled={loading || !work.topic} onChange={(value) => change('sameTopic', value === 'same')}
              options={[{ value: 'all', label: 'Все темы' }, { value: 'same', label: 'Тема исходной работы' }]} />
            <Button type="primary" loading={loading} disabled={!baseVariants.length || !candidates.length} onClick={compare}>
              Сравнить · {candidates.length}
            </Button>
          </Space>
        )}
        {library && !baseVariants.length && <Alert type="info" message="В исходной работе нет задач для сравнения." />}
        {library && baseVariants.length > 0 && !candidates.length && <Alert type="info" message="Под выбранные фильтры не попало ни одной работы." />}
        {summary && <Typography.Text>Проверено работ с вариантами · {summary.checked} из {summary.selected}. Показано до 10 совпадений.</Typography.Text>}
        {error && <Alert type="warning" showIcon message={error} />}
        {!error && !library && <Spin />}
        {items?.length === 0 && <Empty description="Совпадений при выбранных фильтрах не найдено" />}
        {items?.map((item) => (
          <Card size="small" key={item.work_id} title={item.work?.title || item.work_id} extra={
            onOpenWork && <Button type="link" onClick={() => onOpenWork(item.work_id)}>Открыть работу</Button>
          }>
            {(item.work?.expand?.topic || item.work?.archived) && (
              <div><Typography.Text type="secondary">
                {topicOptionLabel(item.work.expand?.topic)}{item.work.archived && ' · Архив'}
              </Typography.Text></div>
            )}
            <Typography.Text strong>
              {item.pairs.length} совпало ({Math.round(item.score * 100)}%) · вариант {item.base_variant} и вариант {item.variant}
            </Typography.Text>
            <ul>
              {item.pairs.map((pair) => (
                <li key={pair.base_position}>
                  №{pair.base_position} {pair.base_code || pair.base_id} → №{pair.candidate_position} {pair.candidate_code || pair.candidate_id}
                  {' · '}{pair.kind === 'exact' ? 'та же задача' : 'похожее условие'}
                  {canEdit && pair.kind === 'family' && (
                    <TaskBasketButton size="small" label={pair.candidate_code}
                      task={{ id: pair.candidate_id, code: pair.candidate_code }} />
                  )}
                </li>
              ))}
            </ul>
            {item.unmatched_base.length > 0 && <div>Только в исходном варианте · {item.unmatched_base.join(', ')}</div>}
            {item.unmatched_candidate.length > 0 && <div>Только в найденном варианте · {item.unmatched_candidate.join(', ')}</div>}
          </Card>
        ))}
      </Space>
    </Modal>
  );
}
