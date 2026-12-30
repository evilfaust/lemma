import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Select, Spin } from 'antd';
import { useNavigate } from 'react-router-dom';
import { api } from '../../../shared/services/pocketbase';
import { currentAcademicYear } from '../../../utils/academicYear';
import { journalGroupYear } from '../../../utils/classJournal';
import { journalStudentReport, studentJournalGroups } from '../../../utils/journalStudent';
import { EmptyState } from '../ui';
import JournalStudentCard from './JournalStudentCard';
import loadJournal from './loadJournal';

/**
 * Вкладка «Журнал» на странице ученика: та же карточка, что в журнале класса,
 * по каждому классу и учебному году. Журнал класса читается целиком — только
 * так средний и долги совпадают с его строкой (срок онлайн-работы, например,
 * виден лишь по всему классу), поэтому грузим один класс — выбранный.
 */
export default function StudentJournalTab({ student }) {
  const navigate = useNavigate();
  const [classes, setClasses] = useState(null); // [{ group, year }]
  const [classId, setClassId] = useState(null);
  const [journals, setJournals] = useState({}); // id класса → данные | 'failed'
  const [failed, setFailed] = useState(false);
  const [hidden, setHidden] = useState(0); // классы, чьи журналы ведут другие
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const loadClasses = useCallback(async () => {
    setFailed(false);
    try {
      const [groups, ids] = await Promise.all([
        api.getTeachingGroups({ allYears: true, includeArchived: true }),
        api.getStudentJournalGroupIds(student.id),
      ]);
      if (!alive.current) return;
      const all = [...new Set([...ids, student.teaching_group].filter(Boolean))];
      const list = studentJournalGroups(groups, all, (g) => journalGroupYear(g, currentAcademicYear()));
      setClasses(list);
      setHidden(all.length - list.length);
      setClassId(list[0]?.group.id || null);
    } catch (e) {
      console.error('student journal classes failed', e);
      if (alive.current) setFailed(true);
    }
  }, [student.id, student.teaching_group]);
  useEffect(() => { loadClasses(); }, [loadClasses]);

  const group = classes?.find((c) => c.group.id === classId)?.group || null;
  const journal = group ? journals[group.id] : null;
  const loadOne = useCallback(async (g) => {
    setJournals((prev) => ({ ...prev, [g.id]: undefined }));
    let data = 'failed';
    try {
      data = await loadJournal(g);
    } catch (e) {
      console.error('student journal failed', e);
    }
    if (alive.current) setJournals((prev) => ({ ...prev, [g.id]: data }));
  }, []);
  // Каждый класс читаем один раз; повтор после сбоя — кнопкой.
  const asked = useRef(new Set());
  useEffect(() => {
    if (!group || asked.current.has(group.id)) return;
    asked.current.add(group.id);
    loadOne(group);
  }, [group, loadOne]);

  const report = useMemo(
    () => (journal && journal !== 'failed' ? journalStudentReport(journal, student) : null),
    [journal, student],
  );

  if (failed) {
    return <EmptyState title="Классы ученика не загрузились" description="Проверьте интернет и повторите." cta="Повторить" onCta={loadClasses} />;
  }
  if (!classes) return <Spin />;
  if (!classes.length) {
    return (
      <EmptyState
        title="Журнала нет"
        description={hidden ? 'Журналы классов ученика ведут другие учителя' : 'Ученик не состоит ни в одном классе'}
      />
    );
  }

  return (
    <div className="cj-card-tab">
      <div className="cj-card-tab__bar">
        <Select
          value={classId}
          onChange={setClassId}
          options={classes.map(({ group: g, year }) => ({ value: g.id, label: [year, g.name].filter(Boolean).join(' · ') }))}
          popupMatchSelectWidth={false}
          style={{ minWidth: 220 }}
          aria-label="Класс и учебный год"
        />
        <Button onClick={() => navigate(`/app/journal?group=${classId}`)}>Открыть журнал класса</Button>
        {hidden > 0 && <span className="cj-card__empty">Ещё классов у других учителей: {hidden}</span>}
      </div>
      {journal === 'failed' && (
        <EmptyState
          title="Журнал не загрузился"
          description="Отметки на сервере целы. Проверьте интернет и повторите."
          cta="Повторить"
          onCta={() => loadOne(group)}
        />
      )}
      {!journal && <Spin />}
      {report && journal.problems.length > 0 && (
        <Alert
          type="warning"
          showIcon
          message={`Загрузилось не всё: ${journal.problems.join(', ')}`}
          description="Без этого «н», долги и средний могут быть неполными."
          action={<Button size="small" onClick={() => loadOne(group)}>Повторить</Button>}
        />
      )}
      {report && <JournalStudentCard report={report} scope="За весь год" />}
    </div>
  );
}
