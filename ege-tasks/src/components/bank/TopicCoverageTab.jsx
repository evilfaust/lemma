import { useEffect, useRef, useState } from 'react';
import { Alert, App, Button, Card, Empty, Image, Modal, Progress, Select, Space, Table, Tag, Typography } from 'antd';
import { api } from '../../services/pocketbase';
import { topicContextOptions } from '../../utils/taskBank';
import { variantTaskIds } from '../../utils/workShowLink';
import { groupLineageIds } from '../../utils/yearRollover';
import { topicOptionLabel } from '../shared/topicSelect';
import TaskStatementRenderer from '../TaskStatementRenderer';
import TaskBasketButton from '../task-basket/TaskBasketButton';

const PERIODS = [14, 28, 56].map((days) => ({ value: days, label: `Последние ${days} дней` }));

export default function TopicCoverageTab({ topics, canEdit }) {
  const { message } = App.useApp();
  const [groups, setGroups] = useState(null);
  const [groupError, setGroupError] = useState(false);
  const [groupId, setGroupId] = useState(null);
  const [context, setContext] = useState(null);
  const [topicId, setTopicId] = useState(null);
  const [days, setDays] = useState(28);
  const [includePrevious, setIncludePrevious] = useState(true);
  const [coverageFilter, setCoverageFilter] = useState('all');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [openingId, setOpeningId] = useState(null);
  const [preview, setPreview] = useState(null);
  const request = useRef(null);

  useEffect(() => {
    let active = true;
    api.getTeachingGroups({ allYears: true, includeArchived: true })
      .then((list) => { if (active) setGroups(list); })
      .catch(() => { if (active) setGroupError(true); });
    return () => {
      active = false;
      request.current?.abort();
    };
  }, []);

  const activeTopics = topics.filter((topic) => !topic.archived);
  const visibleTopics = activeTopics.filter((topic) => (topic.exam_type || '') === context);
  const canBuild = Boolean(groupId && visibleTopics.some((topic) => topic.id === topicId));

  const buildMap = async () => {
    if (!canBuild || loading) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const since = new Date(Date.now() - days * 86400000).toISOString().replace('T', ' ');
      const groupIds = includePrevious ? groupLineageIds(groups, groupId) : [groupId];
      const sessions = await api.getGroupTestSessions(groupIds, { since });
      if (controller.signal.aborted) return;
      const workIds = [...new Set(sessions.map((session) => session.work).filter(Boolean))];
      const variants = workIds.length
        ? await api.getVariantsByWorks(workIds, { fields: 'id,work,tasks', strict: true })
        : [];
      if (controller.signal.aborted) return;
      if (new Set(variants.map((variant) => variant.work)).size !== workIds.length) {
        throw new Error('Не удалось получить варианты всех назначенных работ.');
      }
      const assigned = [...new Set(variants.flatMap(variantTaskIds))];
      const data = await api.getTopicCoverage(topicId, assigned, { signal: controller.signal });
      if (!controller.signal.aborted) setResult({ ...data, workCount: workIds.length, variantCount: variants.length });
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message || 'Не удалось построить карту покрытия.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  const openTask = async (id) => {
    setOpeningId(id);
    try {
      const [task, images] = await Promise.all([api.getTask(id), api.getTaskImages(id)]);
      if (task) setPreview({ task, images });
      else message.warning('Задача недоступна');
    } catch {
      message.error('Не удалось открыть задачу');
    } finally {
      setOpeningId(null);
    }
  };

  const previewImage = preview ? api.getTaskImageUrl(preview.task) : null;
  const visibleFamilies = (result?.groups || []).filter((family) => (
    coverageFilter === 'all' || (coverageFilter === 'covered' ? family.assigned > 0 : family.assigned === 0)
  ));

  const columns = [
    {
      title: 'Покрытие',
      key: 'coverage',
      render: (_, family) => family.assigned
        ? <Tag color="green">Встречалось</Tag>
        : <Tag color="gold">Не встречалось</Tag>,
    },
    {
      title: 'Задачи в назначенных работах',
      key: 'assigned',
      render: (_, family) => (
        <Space direction="vertical" size={0}>
          <Typography.Text>{family.assigned} из {family.total}</Typography.Text>
          {family.assigned_examples.length > 0
            && <Typography.Text type="secondary">{family.assigned_examples.join(', ')}</Typography.Text>}
        </Space>
      ),
    },
    {
      title: 'Пример задачи',
      key: 'example',
      render: (_, family) => (
        <Space direction="vertical" size={0}>
          {family.example_preview && (
            <Typography.Text>
              {family.example_preview.replace(/\s+/g, ' ').trim()}{family.example_preview.length >= 140 && '…'}
            </Typography.Text>
          )}
          <Button type="link" size="small" loading={openingId === family.example_id} disabled={openingId !== null}
            onClick={() => openTask(family.example_id)}>
            {family.example_code || 'Открыть задачу'}
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Card size="small">
        <Space wrap>
          <Select
            aria-label="Группа" placeholder="Выберите группу" style={{ width: 250, maxWidth: '100%' }}
            options={(groups || []).filter((group) => !group.archived).map((group) => ({
              value: group.id, label: group.year ? `${group.name} · ${group.year}` : group.name,
            }))}
            value={groupId} showSearch optionFilterProp="label" disabled={loading}
            loading={!groups && !groupError}
            onChange={(id) => { setGroupId(id); setResult(null); setError(''); }}
          />
          <Select
            aria-label="Контекст" placeholder="Выберите контекст" style={{ width: 215, maxWidth: '100%' }}
            options={topicContextOptions(activeTopics)}
            value={context ?? undefined} showSearch optionFilterProp="label" disabled={loading}
            onChange={(value) => { setContext(value); setTopicId(null); setResult(null); setError(''); }}
          />
          <Select
            aria-label="Тема" placeholder={context === null ? 'Сначала выберите контекст' : 'Выберите тему'}
            style={{ width: 285, maxWidth: '100%' }}
            options={visibleTopics.map((topic) => ({ value: topic.id, label: topicOptionLabel(topic) }))}
            value={topicId ?? undefined} showSearch optionFilterProp="label" disabled={context === null || loading}
            onChange={(id) => { setTopicId(id); setResult(null); setError(''); }}
          />
          <Select aria-label="Период" value={days} options={PERIODS} disabled={loading}
            onChange={(value) => { setDays(value); setResult(null); setError(''); }} />
          <Select aria-label="История группы" value={includePrevious ? 'linked' : 'selected'} disabled={loading}
            options={[{ value: 'linked', label: 'С группами других лет' }, { value: 'selected', label: 'Только выбранная группа' }]}
            onChange={(value) => { setIncludePrevious(value === 'linked'); setResult(null); setError(''); }} />
          <Button type="primary" onClick={buildMap} loading={loading} disabled={!canBuild}>
            Построить карту
          </Button>
        </Space>
      </Card>
      <Typography.Text type="secondary">
        Период отсчитывается по дате создания выдачи. Карта учитывает все варианты, включая те, которые ученики ещё не решили.
      </Typography.Text>
      {groupError && <Alert type="error" showIcon message="Не удалось загрузить группы." />}
      {error && <Alert type="error" showIcon message={error} />}
      {result && (
        <>
          <Card size="small" title={`Встречалось семейств · ${result.covered_families} из ${result.groups.length}`}>
            {result.groups.length > 0 && (
              <Progress percent={Math.round(100 * result.covered_families / result.groups.length)} showInfo={false} />
            )}
            <Typography.Paragraph>
              Работ в выборке · {result.workCount} · Вариантов · {result.variantCount} · Задач темы в выдачах · {result.assigned_tasks}
            </Typography.Paragraph>
            <Typography.Text type="secondary">
              Индекс · {result.indexed_tasks} из {result.total_tasks} задач темы.
              Вне параметрических семейств · {result.ungrouped_tasks}.
              {result.assigned_without_vector > 0 && ` В выданных работах без вектора · ${result.assigned_without_vector}.`}
            </Typography.Text>
          </Card>
          {result.workCount === 0 && <Alert type="info" showIcon message="В выбранном периоде нет назначенных работ." />}
          {result.groups.length > 0 ? (
            <>
              <Typography.Text type="secondary">
                Семейства построены по похожести условий и обновляются при пересчёте дублей.
              </Typography.Text>
              <Space wrap>
                <Select aria-label="Покрытие семейства" value={coverageFilter} onChange={setCoverageFilter}
                  options={[
                    { value: 'all', label: 'Все семейства' }, { value: 'uncovered', label: 'Ещё не встречались' },
                    { value: 'covered', label: 'Уже встречались' },
                  ]} />
                <Typography.Text type="secondary">Показано · {visibleFamilies.length} из {result.groups.length}</Typography.Text>
              </Space>
              <Table rowKey="id" size="small" dataSource={visibleFamilies} columns={columns}
                pagination={{ pageSize: 15, showSizeChanger: false }} />
            </>
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="В этой теме пока нет параметрических семейств." />
          )}
        </>
      )}
      <Modal open={!!preview} title={preview?.task.code || 'Пример задачи'} onCancel={() => setPreview(null)}
        footer={canEdit && preview ? <TaskBasketButton task={preview.task} /> : null}>
        {preview && (
          <>
            <TaskStatementRenderer text={preview.task.statement_md} images={preview.images.condition} inline={false} />
            {previewImage && <Image src={previewImage} alt="Чертёж к задаче" />}
          </>
        )}
      </Modal>
    </Space>
  );
}
