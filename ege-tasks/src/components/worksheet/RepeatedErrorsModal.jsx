import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Card, Empty, Form, Modal, Select, Space, Typography } from 'antd';
import { api } from '../../services/pocketbase';
import { selectHeatmapAttempts } from '../../utils/errorHeatmap';
import { studentKey } from '../../utils/resultsExport';
import { topicOptionLabel } from '../shared/topicSelect';
import { aggregateTaskErrors } from '../../utils/repeatedErrors';
import TaskBasketButton from '../task-basket/TaskBasketButton';

export default function RepeatedErrorsModal({ works, topics, canEdit, onClose }) {
  const [selected, setSelected] = useState([]);
  const [scope, setScope] = useState({ days: 0, mode: 'latest', minWrong: 2 });
  const [teachingGroups, setTeachingGroups] = useState([]);
  const [groupError, setGroupError] = useState(false);
  const [summary, setSummary] = useState(null);
  const [groups, setGroups] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(null);

  useEffect(() => {
    let active = true;
    api.getTeachingGroups().then((list) => { if (active) setTeachingGroups(list); })
      .catch(() => { if (active) setGroupError(true); });
    return () => { active = false; request.current?.abort(); };
  }, []);
  const resetResult = () => { setGroups(null); setSummary(null); setError(''); };
  const change = (name, value) => {
    setScope((prev) => ({ ...prev, [name]: value }));
    resetResult();
  };
  const topicTitles = new Map(topics.map((topic) => [topic.id, topicOptionLabel(topic)]));
  const byId = new Map(works.map((work) => [work.id, work.title]));
  const analyze = async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const stale = () => controller.signal.aborted;
    setLoading(true);
    resetResult();
    try {
      const sessions = await api.getSessionsByWorks(selected, { strict: true });
      if (stale()) return;
      const workBySession = new Map(sessions.map((session) => [session.id, session.work]));
      const teachingGroup = teachingGroups.find((group) => group.id === scope.groupId);
      const rosterRequest = teachingGroup?.kind === 'course'
        ? api.getCourseStudents(scope.groupId, { strict: true })
        : scope.groupId ? api.getStudentsByGroup(scope.groupId, { strict: true }) : null;
      const [attempts, roster] = await Promise.all([
        api.getAttemptsForHeatmap([...workBySession.keys()]), rosterRequest,
      ]);
      if (stale()) return;
      const ids = roster && new Set(roster.map((student) => student.id));
      const since = scope.days ? Date.now() - scope.days * 86400000 : null;
      const inScope = attempts.filter((attempt) => {
        if (ids && !ids.has(attempt.student)) return false;
        const submitted = Date.parse((attempt.submitted_at || attempt.created || '').replace(' ', 'T'));
        return since == null || submitted >= since;
      });
      const included = selectHeatmapAttempts(inScope, scope.mode, workBySession);
      const represented = new Set(included.map((attempt) => workBySession.get(attempt.session)));
      if (represented.size < 2) {
        setError('Нужны завершённые попытки минимум по двум работам.');
        return;
      }
      const answers = await api.getAnswersForHeatmap(included.map((attempt) => attempt.id));
      if (stale()) return;
      const cells = aggregateTaskErrors(answers, included, workBySession, selected);
      const studentCount = new Set(included.map(studentKey)).size;
      setSummary({ works: represented.size, attempts: included.length, students: studentCount });
      if (!cells.length) {
        setError('В выбранных попытках нет сохранённых ответов по задачам.');
        return;
      }
      const result = await api.getRepeatedErrors(cells, {
        topicId: scope.topicId, minWrong: scope.minWrong, signal: controller.signal,
      });
      if (!stale()) setGroups(result);
    } catch (e) {
      if (!stale()) setError(e.message || 'Не удалось проанализировать результаты.');
    } finally {
      if (!stale()) setLoading(false);
    }
  };

  return (
    <Modal open title="Повторяющиеся ошибки" width={760} onCancel={onClose} footer={null}>
      <Space direction="vertical" style={{ width: '100%' }}>
        <Typography.Text type="secondary">
          Строка появляется, если ошибки есть в разных задачах одного семейства и встречаются минимум в двух работах.
        </Typography.Text>
        <Select
          mode="multiple" maxCount={20} aria-label="Работы для анализа"
          placeholder="Выберите от 2 до 20 работ" value={selected} disabled={loading}
          options={works.map((work) => ({ value: work.id, label: work.title || work.id }))}
          style={{ width: '100%' }} optionFilterProp="label"
          onChange={(ids) => { setSelected(ids); resetResult(); }}
        />
        <Form layout="vertical" disabled={loading}>
          <Space wrap align="start">
            <Form.Item label="Ученики">
              <Select aria-label="Ученики" value={scope.groupId ?? ''} style={{ minWidth: 190 }} showSearch optionFilterProp="label"
                options={[{ value: '', label: 'Все участники' }, ...teachingGroups.map((g) => ({ value: g.id, label: g.name }))]}
                onChange={(id) => change('groupId', id)} />
            </Form.Item>
            <Form.Item label="Дата сдачи">
              <Select aria-label="Дата сдачи" value={scope.days} style={{ minWidth: 160 }}
                onChange={(days) => change('days', days)}
                options={[{ value: 0, label: 'За всё время' }, ...[30, 90, 180].map((days) => ({
                  value: days, label: `Последние ${days} дней`,
                }))]} />
            </Form.Item>
            <Form.Item label="Какие попытки взять">
              <Select aria-label="Какие попытки взять" value={scope.mode} style={{ minWidth: 180 }}
                onChange={(mode) => change('mode', mode)}
                options={[{ value: 'latest', label: 'Последние по работе' }, { value: 'best', label: 'Лучшие по работе' }, { value: 'all', label: 'Все завершённые' }]} />
            </Form.Item>
            <Form.Item label="Тема задач">
              <Select aria-label="Тема задач" value={scope.topicId ?? ''} style={{ minWidth: 190 }} showSearch optionFilterProp="label"
                options={[{ value: '', label: 'Все темы' }, ...topics.map((t) => ({ value: t.id, label: topicOptionLabel(t) }))]}
                onChange={(id) => change('topicId', id)} />
            </Form.Item>
            <Form.Item label="Ответов с ошибкой">
              <Select aria-label="Ответов с ошибкой" value={scope.minWrong} style={{ minWidth: 150 }}
                options={[2, 3, 5, 10].map((n) => ({ value: n, label: `От ${n}` }))} onChange={(n) => change('minWrong', n)} />
            </Form.Item>
          </Space>
        </Form>
        {groupError && <Alert showIcon type="warning" message="Список групп недоступен. Доступен анализ по всем участникам." />}
        {scope.groupId && <Typography.Text type="secondary">Для группы учитываются попытки, привязанные к аккаунтам в её составе.</Typography.Text>}
        <Button type="primary" loading={loading} disabled={selected.length < 2} onClick={analyze}>Найти ошибки</Button>
        {error && <Alert showIcon type="warning" message={error} />}
        {summary && <Typography.Text>
          Работ с попытками · {summary.works} из {selected.length} · Участников · {summary.students} · Попыток · {summary.attempts}
        </Typography.Text>}
        {groups?.length === 0 && <Empty description="Повторяющихся ошибок в известных семействах не найдено" />}
        {groups?.map((group) => (
          <Card key={group.id} size="small" title={topicTitles.get(group.topic) || 'Семейство задач'}>
            <Typography.Text strong>
              {group.wrong} из {group.total} ответов с ошибкой ({Math.round(100 * group.wrong / group.total)}%) · Работ · {group.work_count}
            </Typography.Text>
            <ul>
              {group.errors.map((cell) => (
                <li key={cell.task_id}>
                  {cell.code || cell.task_id} · {cell.wrong} из {cell.total}
                  {' · '}{cell.work_indexes.map((index) => byId.get(selected[index]) || selected[index]).join(', ')}
                  {cell.preview && <div><Typography.Text type="secondary">{cell.preview}</Typography.Text></div>}
                </li>
              ))}
            </ul>
            {canEdit && group.practice.length > 0 && (
              <Space wrap>
                <Typography.Text>Для отработки</Typography.Text>
                {group.practice.map((task) => (
                  <Space key={task.id}>
                    <Typography.Text>{task.code || task.id}</Typography.Text>
                    <TaskBasketButton task={task} size="small" label={task.code} />
                  </Space>
                ))}
              </Space>
            )}
          </Card>
        ))}
      </Space>
    </Modal>
  );
}
