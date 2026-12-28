import { useCallback, useEffect, useMemo, useState } from 'react';
import { App, Button, Segmented, Space, Spin, Typography } from 'antd';
import { TeamOutlined, CloseOutlined } from '@ant-design/icons';
import { api } from '../../shared/services/pocketbase';
import useIsMobile from '../../hooks/useIsMobile';
import './AttendanceRoster.css';

const { Text } = Typography;

// Статусы посещаемости. Порядок = порядок в Segmented.
export const ATT_STATUSES = [
  { value: 'present', label: 'Был', color: '#16a34a' },
  { value: 'late', label: 'Опоздал', color: '#d97706' },
  { value: 'excused', label: 'Уваж.', color: '#2563eb' },
  { value: 'absent', label: 'Нет', color: '#dc2626' },
];
const SEG_OPTIONS = ATT_STATUSES.map((s) => ({ value: s.value, label: s.label }));

// Ростер посещаемости урока. Ученики берутся из группы урока, состояние хранится
// в lesson_attendance по (урок, ученик). Создаётся лениво — только при отметке.
export default function AttendanceRoster({ lessonId, groupId, canEdit, isCourse = false }) {
  const { message } = App.useApp();
  // На телефоне имя не делит строку с четырьмя кнопками: оно встаёт сверху,
  // кнопки — на всю ширину под ним (палец не промахивается мимо «Нет»).
  const stacked = useIsMobile();
  const [students, setStudents] = useState([]);
  const [marks, setMarks] = useState({}); // studentId -> status
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [savingIds, setSavingIds] = useState(() => new Set());

  useEffect(() => {
    let cancelled = false;
    if (!lessonId || !groupId) { setStudents([]); setMarks({}); return undefined; }
    setLoading(true);
    setFailed(false);
    // strict: «отметок нет» и «отметки не прочитались» — разные вещи.
    const strict = { strict: true };
    const loadStudents = isCourse ? api.getCourseStudents(groupId, strict) : api.getStudentsByGroup(groupId, strict);
    Promise.all([loadStudents, api.getLessonAttendance(lessonId, strict)])
      .then(([st, att]) => {
        if (cancelled) return;
        setStudents(st);
        const m = {};
        att.forEach((r) => { if (r.student && r.status) m[r.student] = r.status; });
        setMarks(m);
      })
      .catch(() => { if (!cancelled) setFailed(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [lessonId, groupId, isCourse, attempt]);

  const setOne = useCallback(async (studentId, status) => {
    const prev = marks[studentId];
    setMarks((m) => ({ ...m, [studentId]: status || undefined }));
    setSavingIds((s) => new Set(s).add(studentId));
    try {
      await api.setAttendance(lessonId, studentId, status || '');
    } catch {
      setMarks((m) => ({ ...m, [studentId]: prev })); // откат
      message.error('Не удалось сохранить отметку');
    } finally {
      setSavingIds((s) => { const n = new Set(s); n.delete(studentId); return n; });
    }
  }, [lessonId, marks, message]);

  const markAllPresent = useCallback(async () => {
    const targets = students.filter((s) => marks[s.id] !== 'present');
    if (!targets.length) return;
    setMarks((m) => { const n = { ...m }; targets.forEach((s) => { n[s.id] = 'present'; }); return n; });
    try {
      await Promise.all(targets.map((s) => api.setAttendance(lessonId, s.id, 'present')));
    } catch {
      message.error('Часть отметок не сохранилась');
    }
  }, [students, marks, lessonId, message]);

  const summary = useMemo(() => {
    let present = 0; let late = 0; let absent = 0; let excused = 0; let marked = 0;
    students.forEach((s) => {
      const st = marks[s.id];
      if (!st) return;
      marked += 1;
      if (st === 'present') present += 1;
      else if (st === 'late') late += 1;
      else if (st === 'absent') absent += 1;
      else if (st === 'excused') excused += 1;
    });
    return { present, late, absent, excused, marked, total: students.length };
  }, [students, marks]);

  if (!groupId) {
    return (
      <Text type="secondary" style={{ fontSize: 12 }}>
        Укажите группу урока, чтобы отметить посещаемость.
      </Text>
    );
  }

  return (
    <div>
      <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 6 }}>
        <Text strong style={{ fontSize: 13 }}>
          <TeamOutlined /> Посещаемость
          {summary.total > 0 && (
            <Text type="secondary" style={{ fontSize: 12, fontWeight: 400, marginLeft: 8 }}>
              был {summary.present + summary.late} из {summary.total}
              {summary.absent > 0 && ` · нет ${summary.absent}`}
            </Text>
          )}
        </Text>
        {canEdit && !failed && students.length > 0 && (
          <Button size={stacked ? 'middle' : 'small'} type={stacked ? 'default' : 'text'} onClick={markAllPresent}>
            Все были
          </Button>
        )}
      </Space>

      {loading ? (
        <div style={{ padding: '8px 0' }}><Spin size="small" /></div>
      ) : failed ? (
        <Text type="secondary" style={{ fontSize: 12 }}>
          Посещаемость не загрузилась. <Button size="small" type="link" onClick={() => setAttempt((n) => n + 1)}>Повторить</Button>
        </Text>
      ) : students.length === 0 ? (
        <Text type="secondary" style={{ fontSize: 12 }}>В группе нет учеников.</Text>
      ) : (
        <div className={`att-list${stacked ? ' att-list--stacked' : ''}`}>
          {students.map((s) => {
            const st = marks[s.id];
            const busy = savingIds.has(s.id);
            const clear = canEdit && st && (
              <Button
                size="small" type="text" icon={<CloseOutlined />}
                disabled={busy}
                onClick={() => setOne(s.id, '')}
                title="Снять отметку"
              />
            );
            return (
              <div key={s.id} className={`att-row${st ? ` att-row--${st}` : ''}`}>
                <div className="att-row__name">
                  <Text ellipsis>{s.name || s.username}</Text>
                  {stacked && clear}
                </div>
                <div className="att-row__controls">
                  <Segmented
                    size={stacked ? 'middle' : 'small'}
                    block={stacked}
                    disabled={!canEdit || busy}
                    value={st || ''}
                    options={SEG_OPTIONS}
                    onChange={(v) => setOne(s.id, v)}
                  />
                  {!stacked && clear}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
