import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Empty, Select, Space, Spin, Table, Tag, Tooltip } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { api } from '../../../shared/services/pocketbase';
import { SectionCard } from '../ui';
import { dailyDate, dailyError } from '../../../utils/dailyTests';

const percent = value => value === null || value === undefined ? '—' : `${value}%`;
const delta = value => value === null || value === undefined ? '—' : `${value > 0 ? '+' : ''}${value} п.п.`;

export function DailyTrendChart({ points }) {
  const graded = points.map((point, index) => ({ ...point, index })).filter(point => Number.isFinite(point.average_percent));
  if (!graded.length) return <Empty description="Нет проверенных результатов в этом периоде" />;
  const width = 680, height = 210, left = 42, right = 20, top = 20, bottom = 36;
  const x = index => left + (points.length <= 1 ? (width - left - right) / 2 : index / (points.length - 1) * (width - left - right));
  const y = value => top + (100 - value) / 100 * (height - top - bottom);
  let previous = -2;
  const path = graded.map(point => {
    const command = point.index === previous + 1 ? 'L' : 'M'; previous = point.index;
    return `${command}${x(point.index)},${y(point.average_percent)}`;
  }).join(' ');
  return <svg className="edt-analytics-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Динамика результата по датам домашних тестов">
    <title>Результаты по датам тестов. Пропущенные и непроверенные работы не заменяются нулём.</title>
    {[0, 25, 50, 75, 100].map(value => <g key={value}><line x1={left} x2={width - right} y1={y(value)} y2={y(value)} stroke="currentColor" opacity=".12" />
      <text x={left - 9} y={y(value) + 4} textAnchor="end" fill="currentColor" opacity=".65" fontSize="11">{value}%</text></g>)}
    <path d={path} fill="none" stroke="#5574dd" strokeWidth="2.5" />
    {graded.map(point => <circle key={point.test} cx={x(point.index)} cy={y(point.average_percent)} r="4.5" fill="#5574dd">
      <title>{point.title}: {point.average_percent}%, проверено {point.graded}</title>
    </circle>)}
    {points.filter((point, index) => index % Math.max(1, Math.ceil(points.length / 6)) === 0 || index === points.length - 1).map(point =>
      <text key={point.test} x={x(points.indexOf(point))} y={height - 10} textAnchor="middle" fill="currentColor" opacity=".65" fontSize="11">{dailyDate(point.opens_at).slice(0, 5)}</text>)}
  </svg>;
}

export default function DailyTestsAnalytics({ seriesId, period, refreshKey, onOpenAssignment }) {
  const [student, setStudent] = useState(''), [data, setData] = useState(null);
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [reload, setReload] = useState(0);
  const requestId = useRef(0);
  const from = period?.[0]?.format('YYYY-MM-DD') || '', to = period?.[1]?.format('YYYY-MM-DD') || '';
  useEffect(() => {
    const id = ++requestId.current;
    setLoading(true); setError('');
    api.getDailyTestAnalytics(seriesId, { from, to, student })
      .then(result => { if (id === requestId.current) setData(result); })
      .catch(err => { if (id === requestId.current) setError(dailyError(err)); })
      .finally(() => { if (id === requestId.current) setLoading(false); });
    return () => { requestId.current++; };
  }, [seriesId, from, to, student, refreshKey, reload]);

  const summary = data?.summary;
  const selectedName = data?.students.find(row => row.id === student)?.name;
  const scoreColumns = [
    { title: '№', dataIndex: 'number', key: 'number', width: 55 },
    { title: 'Тема', dataIndex: 'title', key: 'title' },
    { title: 'Проверено ответов', dataIndex: 'checked', key: 'checked' },
    { title: 'Полностью верно', key: 'correct', render: (_, row) => `${row.correct}/${row.checked}` },
    { title: 'Баллы', key: 'score', render: (_, row) => `${row.score}/${row.max_score}` },
    { title: 'Успешность', dataIndex: 'percent', key: 'percent', render: percent },
  ];
  return <div className="edt-analytics">
    <Space wrap>
      <Select aria-label="Ученик для аналитики" showSearch allowClear optionFilterProp="label" placeholder="Весь класс" value={student || undefined}
        onChange={value => setStudent(value || '')} style={{ minWidth: 260 }}
        options={(data?.students || []).map(row => ({ value: row.id, label: row.name }))} />
      <Button icon={<ReloadOutlined />} onClick={() => setReload(value => value + 1)}>Обновить аналитику</Button>
    </Space>
    {loading ? <Spin /> : error ? <Alert type="error" showIcon message="Не удалось загрузить аналитику" description={error} /> : data && <>
      <p className="edt-muted">{student ? selectedName : 'Весь класс'} · {from || to ? `${from || 'начало серии'} — ${to || 'сегодня'}` : 'Вся серия'}. Период определяется датой открытия теста, время — МСК.</p>
      <p className="edt-muted">Результаты берутся из проверенных сдач ЕДТ; ручные отметки журнала учитываются в самом журнале.</p>
      <div className="edt-metrics">
        <span><b>{summary.submitted}/{summary.required}</b> сдано из открытых назначений</span>
        <span><b>{summary.graded}</b> проверено · ожидают проверки: {summary.awaiting_review}</span>
        <span><b>{percent(summary.average_percent)}</b> средний результат · выборка: {summary.unique_executions ?? summary.graded} самостоятельных выполнений</span>
        <span><b>{summary.overdue}</b> просрочено и не сдано</span>
      </div>
      <p className="edt-muted">Вовремя среди назначений с истёкшим сроком: {summary.on_time_due}/{summary.due}. Предстоящих: {summary.scheduled}; освобождений: {summary.exempt}; отменённых: {summary.cancelled}.</p>
      {summary.score_only_results > 0 && <Alert type="info" message={`Назначений только с общим баллом: ${summary.score_only_results}. В разборе по заданиям они не участвуют. Повторные зачёты одного выполнения не увеличивают выборку среднего и затруднений.`} />}
      {(summary.incomplete_results > 0 || summary.invalid_result_rows > 0 || summary.invalid_scores > 0) && <Alert showIcon type="warning"
        message="Часть данных требует проверки" description={`Работ с неполной разбивкой по заданиям: ${summary.incomplete_results}. Некорректных записей по заданиям: ${summary.invalid_result_rows}; итоговых баллов: ${summary.invalid_scores}. Они не подменяются нулями.`} />}
      <SectionCard title="Динамика результатов" meta="По датам тестов">
        <DailyTrendChart points={data.timeline} />
        <p className="edt-muted">{data.comparison.delta_pp === null
          ? `Для сравнения нужны ${data.comparison.required_tests} проверенных тестов; сейчас ${data.comparison.available_tests}.`
          : `Последние 3 теста: ${data.comparison.recent}%; предыдущие 3: ${data.comparison.previous}%. Изменение: ${delta(data.comparison.delta_pp)}.`}</p>
        <p className="edt-muted">Варианты могут различаться по сложности. Непроверенные и несданные работы не считаются нулевыми результатами; разрывы линии обозначают отсутствие результата.</p>
        <Table rowKey="test" size="small" dataSource={data.timeline} pagination={{ pageSize: 8 }} scroll={{ x: 650 }} columns={[
          { title: 'Тест', dataIndex: 'title', key: 'title', render: (title, row) => row.assignment && onOpenAssignment
            ? <Button type="link" onClick={() => onOpenAssignment(row.assignment)}>{title}</Button> : title },
          { title: 'Открытие', dataIndex: 'opens_at', key: 'date', render: dailyDate },
          { title: 'Сдано / открытых', key: 'submitted', render: (_, row) => `${row.submitted}/${row.required}` },
          { title: 'Проверено', dataIndex: 'graded', key: 'graded' },
          { title: 'Средний результат', dataIndex: 'average_percent', key: 'average', render: percent },
        ]} />
      </SectionCard>
      <SectionCard title="Результаты учеников" meta="Нажмите имя для подробностей">
        <Table rowKey="id" size="small" dataSource={data.students} pagination={{ pageSize: 15 }} scroll={{ x: 700 }} columns={[
          { title: 'Ученик', dataIndex: 'name', key: 'name', render: (name, row) => <Button type="link" onClick={() => setStudent(row.id)}>{name}</Button> },
          { title: 'Сдано / открытых', key: 'submitted', render: (_, row) => <>{row.submitted}/{row.required}{row.scheduled > 0 && <small className="edt-muted">ещё {row.scheduled} предстоящих</small>}</> },
          { title: 'Средний результат', dataIndex: 'average_percent', key: 'average', render: percent },
          { title: 'Просрочено', dataIndex: 'overdue', key: 'overdue' },
          { title: 'Изменение, п.п.', key: 'trend', render: (_, row) => row.comparison.delta_pp === null ? 'мало данных' : delta(row.comparison.delta_pp) },
        ]} />
      </SectionCard>
      {!!data.followups?.length && <SectionCard title="Пересдачи и персональное повторение" meta="Первые результаты остаются в исходной динамике">
        <Table rowKey="test" dataSource={data.followups} columns={[{ title: 'Работа', dataIndex: 'title' }, { title: 'Результаты', render: (_, row) => row.assignments.map(a => <p key={a.id}><Button type="link" onClick={() => onOpenAssignment?.(a.id)}>{a.student_name}: {a.state === 'submitted' && a.grading_state === 'graded' ? `${a.score}/${a.max_score}` : a.state === 'submitted' ? 'ожидает проверки' : 'не сдано'}</Button></p>) }]} />
      </SectionCard>}
      <SectionCard title="По номерам ЕГЭ" meta="Только проверенные ответы">
        <Table rowKey="number" size="small" dataSource={data.questions} columns={scoreColumns} pagination={false} scroll={{ x: 650 }} />
      </SectionCard>
      <SectionCard title="По подтемам" meta="Одна задача может относиться к нескольким подтемам">
        <Table rowKey="id" size="small" dataSource={data.subtopics} columns={scoreColumns} pagination={{ pageSize: 12 }} scroll={{ x: 650 }} />
      </SectionCard>
      <SectionCard title="Повторяющиеся затруднения" meta="Потери баллов минимум в 2 из 3 последних проверенных тестов">
        <Table rowKey={row => `${row.student}:${row.kind}:${row.number}:${row.subtopic}`} size="small" dataSource={data.repeated} pagination={{ pageSize: 12 }} scroll={{ x: 750 }} columns={[
          { title: 'Ученик', dataIndex: 'name', key: 'name', render: (name, row) => <Button type="link" onClick={() => setStudent(row.student)}>{name}</Button> },
          { title: 'Где теряет баллы', key: 'topic', render: (_, row) => <>№{row.number} · {row.title}<small className="edt-muted">{row.kind === 'number' ? 'Номер ЕГЭ' : 'Подтема'}</small></> },
          { title: 'Недавние ошибки', key: 'errors', render: (_, row) => <Tooltip title={row.evidence.map(point => `${point.title}: ${point.score}/${point.max_score}`).join(' · ')}>{row.recent_errors}/{row.recent_checked}</Tooltip> },
          { title: 'Проверено тестов', dataIndex: 'checked_tests', key: 'checked' },
          { title: 'Последний ответ', key: 'last', render: (_, row) => <Tag color={row.latest_correct ? 'green' : 'gold'}>{row.latest_correct ? 'Верно' : 'Есть потеря баллов'}</Tag> },
          ...(onOpenAssignment ? [{ title: 'Посмотреть', key: 'open', render: (_, row) => {
            const latest = row.evidence[row.evidence.length - 1];
            return latest?.assignment ? <Button type="link" onClick={() => onOpenAssignment(latest.assignment)}>Последняя работа</Button> : '—';
          } }] : []),
        ]} locale={{ emptyText: 'Недостаточно повторяющихся ошибок для вывода' }} />
      </SectionCard>
    </>}
  </div>;
}
