import { useMemo } from 'react';
import { Button, Table } from 'antd';
import { SectionCard } from '../ui';
import { dailyDate } from '../../../utils/dailyTests';
import DailyStatus from './DailyStatus';

export const awaitingReview = assignments => assignments.filter(a => a.state === 'submitted' && a.grading_state === 'awaiting_review');

/**
 * Вкладка «Выполнение»: очередь письменных решений на проверку (если есть)
 * и таблица «ученики × опубликованные тесты» за выбранный период.
 */
export default function DailyProgressTab({ tests, allTests, students, assignments, now, onReview }) {
  const queue = awaitingReview(assignments);
  const published = tests.filter(test => test.state !== 'draft');
  const roster = useMemo(() => {
    const byId = new Map(students.map(student => [student.id, { ...student, byTest: {} }]));
    const visible = new Set(tests.map(test => test.id));
    for (const assignment of assignments) {
      if (!visible.has(assignment.test)) continue;
      if (!byId.has(assignment.student)) byId.set(assignment.student, { id: assignment.student, name: assignment.student_name, byTest: {} });
      byId.get(assignment.student).byTest[assignment.test] = assignment;
    }
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }, [assignments, tests, students]);
  const columns = [
    { title: 'Ученик', dataIndex: 'name', key: 'name', width: 210, fixed: 'left' },
    { title: 'Назначено', key: 'count', width: 100, render: (_, student) => published.filter(test => test.state === 'published' && student.byTest[test.id] && !student.byTest[test.id].exempt).length },
    ...published.map(test => ({ title: <><span>{test.title}</span><small className="edt-muted">до {dailyDate(test.deadline)}</small></>, key: test.id, width: 190,
      render: (_, student) => {
        const assignment = student.byTest[test.id];
        return assignment ? <button className="edt-cell" onClick={() => onReview(assignment)}>
          <DailyStatus test={test} assignment={assignment} now={now} />
          {assignment.state === 'submitted' && <strong>{assignment.score}/{assignment.max_score}</strong>}
        </button> : <span className="edt-muted">Не назначен</span>;
      } })),
  ];
  return <div className="edt-tab-stack">
    {queue.length > 0 && <SectionCard title={`На проверку · ${queue.length}`} meta="Письменные решения ждут оценки">
      <Table rowKey="id" size="small" pagination={false} dataSource={queue} columns={[
        { title: 'Ученик', dataIndex: 'student_name' },
        { title: 'Тест', key: 'test', render: (_, a) => allTests.find(t => t.id === a.test)?.title },
        { title: 'Сдано', dataIndex: 'submitted_at', render: dailyDate },
        { title: 'Действия', key: 'actions', render: (_, a) => <Button onClick={() => onReview(a)}>Проверить</Button> },
      ]} />
    </SectionCard>}
    <SectionCard title="Ученики × тесты" meta="Нажмите на ячейку: ответы, срок и освобождение, попытки и зачёт">
      <Table rowKey="id" dataSource={roster} columns={columns} scroll={{ x: Math.max(850, published.length * 190 + 310) }} pagination={{ pageSize: 30 }} />
    </SectionCard>
  </div>;
}
