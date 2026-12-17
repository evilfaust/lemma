import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Drawer, Empty, Segmented, Spin, Switch, Table, Tag, Tooltip } from 'antd';
import { ExperimentOutlined, ReloadOutlined } from '@ant-design/icons';
import { api } from '../../../shared/services/pocketbase';
import { useAuth } from '../../../contexts/AuthContext';
import { WorkspacePageHeader } from '../../workspace/ui';
import { LEVELS, LEVEL_COUNT, STEP_KEYS, LADDER_LABELS, TASKS_PER_LEVEL } from '../../../utils/lab/intervalTrainer';
import { applyTaskResult, emptyProgress, restartLevel, ratingOf, starsOf, levelsDone } from '../../../utils/lab/intervalGame';
import IntervalTrainer from './IntervalTrainer';
import { Tex } from './Tex';
import './intervalLab.css';

const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

/** Полоска уровней: звёзды пройденных, «…» начатого. */
export function LevelStrip({ progress }) {
  return (
    <div className="li-strip" aria-label="Уровни">
      {LEVELS.map((L, i) => {
        const n = i + 1, best = progress?.best?.[n], run = progress?.run?.[n];
        const title = `${n}. ${L.name}: ${best ? `★ ${best.stars}, рекорд ${best.score}` : 'не пройден'}${run ? `; идёт задание ${run.taskNo + 1} из ${TASKS_PER_LEVEL}` : ''}`;
        return (
          <Tooltip key={n} title={title}>
            <span className={`li-strip-cell${best ? ` is-s${best.stars}` : ''}${run ? ' is-run' : ''}`}>{best ? best.stars : run ? '…' : ''}</span>
          </Tooltip>
        );
      })}
    </div>
  );
}

/** Сводка по шагам решения: где ошибаются. */
function stepRows(progresses) {
  return STEP_KEYS.map(key => {
    const acc = { key, tasks: 0, errors: 0, shown: 0 };
    for (const p of progresses) {
      const st = p?.steps?.[key];
      if (!st) continue;
      acc.tasks += st.tasks; acc.errors += st.errors; acc.shown += st.shown;
    }
    return { ...acc, rate: acc.tasks ? acc.errors / acc.tasks : 0 };
  }).filter(r => r.tasks > 0);
}

function StepTable({ rows }) {
  if (!rows.length) return <p className="li-muted">Пока нет решённых заданий.</p>;
  const max = Math.max(...rows.map(r => r.rate), 0.01);
  return (
    <div className="li-table-scroll">
      <table className="li-report">
        <thead><tr><th>Шаг</th><th>Заданий</th><th>Ошибок</th><th>На задание</th><th>Показан ответ</th></tr></thead>
        <tbody>
          {[...rows].sort((a, b) => b.rate - a.rate).map(r => (
            <tr key={r.key}>
              <td>{LADDER_LABELS[r.key]}</td>
              <td>{r.tasks}</td>
              <td>{r.errors}</td>
              <td><span className="li-bar"><i style={{ width: `${(r.rate / max) * 100}%` }} /></span>{r.rate.toFixed(2).replace('.', ',')}</td>
              <td>{r.shown}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StudentDetails({ student }) {
  const p = student.progress;
  return <>
    <div className="li-kpis">
      <div><span>Рейтинг</span><b>{ratingOf(p)}</b></div>
      <div><span>Звёзды</span><b>{starsOf(p)} <small>из {3 * LEVEL_COUNT}</small></b></div>
      <div><span>Заданий</span><b>{p.tasks}</b></div>
      <div><span>Без ошибок</span><b>{pct(p.clean, p.tasks)}%</b></div>
    </div>
    <h3>Уровни</h3>
    <div className="li-table-scroll">
      <table className="li-report">
        <thead><tr><th>Уровень</th><th>Звёзды</th><th>Рекорд</th><th>Пройден раз</th><th>Сейчас</th></tr></thead>
        <tbody>
          {LEVELS.map((L, i) => {
            const n = i + 1, best = p.best?.[n], run = p.run?.[n];
            if (!best && !run) return null;
            return (
              <tr key={n}>
                <td>{n}. {L.name}</td>
                <td className="li-gold">{best ? '★'.repeat(best.stars) : '—'}</td>
                <td>{best?.score ?? '—'}</td>
                <td>{best?.passes ?? 0}</td>
                <td>{run ? `задание ${run.taskNo + 1} из ${TASKS_PER_LEVEL}, ошибок ${run.lvErr}` : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    <h3>Где ошибается</h3>
    <StepTable rows={stepRows([p])} />
    <h3>Последние задания</h3>
    {p.log?.length ? (
      <ol className="li-log">
        {p.log.map((e, i) => (
          <li key={i} className={e.failed ? 'is-failed' : e.errors ? 'is-errors' : 'is-clean'}>
            <div className="li-log-head">
              <span>Уровень {e.level} · задание {e.taskNo + 1}</span>
              <span>{fmtDate(e.at)}</span>
            </div>
            <div className="li-log-tex"><Tex tex={e.tex} /></div>
            <div className="li-log-meta">
              {e.failed ? <Tag color="red">жизни кончились</Tag> : e.errors ? <Tag color="gold">ошибок: {e.errors}</Tag> : <Tag color="green">без ошибок</Tag>}
              {Object.entries(e.byStep || {}).map(([k, n]) => <Tag key={k}>{LADDER_LABELS[k]}: {n}</Tag>)}
              {e.shown?.length > 0 && <Tag color="purple">показан шаг: {e.shown.map(k => LADDER_LABELS[k]).join(', ')}</Tag>}
              <span className="li-muted">+{e.points} очк.</span>
            </div>
          </li>
        ))}
      </ol>
    ) : <p className="li-muted">Нет заданий.</p>}
  </>;
}

function ProgressPanel({ group }) {
  const [rows, setRows] = useState(null), [error, setError] = useState(''), [open, setOpen] = useState(null);
  const load = useCallback(async () => {
    setError(''); setRows(null);
    try {
      const [roster, res] = await Promise.all([api.getStudentsByGroup(group.id), api.getLabIntervalProgress(group.id)]);
      const byId = new Map(res.students.map(s => [s.id, s.progress]));
      setRows(roster.filter(s => !s.external).map(s => ({ id: s.id, name: s.name || s.username, progress: byId.get(s.id) || null })));
    } catch (e) { setError(e.message || 'Не удалось загрузить прогресс'); }
  }, [group.id]);
  useEffect(() => { load(); }, [load]);

  const started = rows?.filter(r => r.progress?.tasks) || [];
  const steps = useMemo(() => stepRows(started.map(r => r.progress)), [started]);
  const selected = rows?.find(r => r.id === open);
  if (error) return <Alert type="error" showIcon message={error} action={<Button onClick={load}>Повторить</Button>} />;
  if (!rows) return <Spin />;
  const tasks = started.reduce((s, r) => s + r.progress.tasks, 0);
  const clean = started.reduce((s, r) => s + r.progress.clean, 0);
  return <>
    <div className="li-header">
      <div className="li-kpis">
        <div><span>Начали</span><b>{started.length} <small>из {rows.length}</small></b></div>
        <div><span>Решено заданий</span><b>{tasks}</b></div>
        <div><span>Без ошибок</span><b>{pct(clean, tasks)}%</b></div>
      </div>
      <Button icon={<ReloadOutlined aria-hidden />} onClick={load}>Обновить</Button>
    </div>
    <Table size="small" rowKey="id" pagination={false} scroll={{ x: true }} dataSource={rows}
      locale={{ emptyText: 'В классе нет учеников с аккаунтом' }}
      columns={[
        { title: 'Ученик', dataIndex: 'name', sorter: (a, b) => a.name.localeCompare(b.name, 'ru') },
        { title: 'Уровни 1–10', render: (_, r) => <LevelStrip progress={r.progress} /> },
        { title: 'Рейтинг', render: (_, r) => (r.progress ? ratingOf(r.progress) : '—'), sorter: (a, b) => ratingOf(a.progress) - ratingOf(b.progress), defaultSortOrder: 'descend' },
        { title: 'Пройдено', render: (_, r) => (r.progress ? `${levelsDone(r.progress)} · ★${starsOf(r.progress)}` : '—') },
        { title: 'Заданий', render: (_, r) => (r.progress?.tasks ? `${r.progress.tasks} · ${pct(r.progress.clean, r.progress.tasks)}% чисто` : '—') },
        { title: 'Был', render: (_, r) => fmtDate(r.progress?.updatedAt) },
        { title: '', render: (_, r) => r.progress?.tasks ? <Button size="small" onClick={() => setOpen(r.id)}>Подробнее</Button> : <span className="li-muted">не начинал</span> },
      ]} />
    <h2 style={{ marginTop: 24 }}>Где ошибается класс</h2>
    <p className="li-muted">Ошибки на шаге в расчёте на одно задание с этим шагом — сверху самые трудные шаги.</p>
    <StepTable rows={steps} />
    <Drawer title={selected?.name} open={!!selected} width={720} onClose={() => setOpen(null)} destroyOnHidden>
      {selected?.progress && <StudentDetails student={selected} />}
    </Drawer>
  </>;
}

function ClassesPanel() {
  const { canEdit } = useAuth();
  const [groups, setGroups] = useState(null), [enabled, setEnabled] = useState([]);
  const [error, setError] = useState(''), [busy, setBusy] = useState(''), [selected, setSelected] = useState(null);
  const load = useCallback(async () => {
    setError('');
    try {
      const [gs, res] = await Promise.all([api.getTeachingGroups(), api.getLabIntervalClasses()]);
      setGroups(gs.filter(g => g.kind !== 'course'));
      setEnabled(res.classes);
    } catch (e) {
      setError(e.status === 404 ? 'Тренажёр ещё не подключён на сервере: нужна миграция и хук lab_interval (см. LAB_INTERVAL_EXPERIMENT.md).' : e.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const enabledIds = new Set(enabled.map(c => c.group));
  const toggle = async (group, on) => {
    setBusy(group.id);
    try {
      await api.setLabIntervalClass(group.id, on);
      setEnabled(list => (on ? [...list.filter(c => c.group !== group.id), { group: group.id, name: group.name, year: group.year }] : list.filter(c => c.group !== group.id)));
    } catch (e) { setError(e.message); }
    finally { setBusy(''); }
  };

  if (error && !groups) return <Alert type="error" showIcon message={error} action={<Button onClick={load}>Повторить</Button>} />;
  if (!groups) return <Spin />;
  // Включённые классы прошлых лет: доступ у перешедших учеников остаётся.
  const extra = enabled.filter(c => !groups.some(g => g.id === c.group)).map(c => ({ id: c.group, name: c.name, year: c.year, past: true }));
  const rows = [...groups, ...extra];
  const current = rows.find(g => g.id === selected);
  return <>
    {error && <Alert style={{ marginBottom: 16 }} type="error" showIcon message={error} closable onClose={() => setError('')} />}
    <p>Включите тренажёр классу — у его учеников на главной появится карточка «Метод интервалов». Прогресс хранится на сервере: видно, кто какие уровни прошёл и на каком шаге ошибается.</p>
    {rows.length === 0 ? <Empty description="Классов текущего учебного года нет" /> : (
      <Table size="small" rowKey="id" pagination={false} dataSource={rows} rowClassName={r => (r.id === selected ? 'li-row-selected' : '')}
        columns={[
          { title: 'Класс', render: (_, g) => <>{g.name}{g.past && <Tag style={{ marginLeft: 8 }}>{g.year || 'прошлый год'}</Tag>}</> },
          {
            title: 'Тренажёр ученикам', render: (_, g) => (
              <Switch checked={enabledIds.has(g.id)} loading={busy === g.id} disabled={!canEdit || (!!busy && busy !== g.id)}
                checkedChildren="включён" unCheckedChildren="выключен" onChange={on => toggle(g, on)} aria-label={`Тренажёр для ${g.name}`} />
            ),
          },
          { title: '', render: (_, g) => <Button size="small" type={g.id === selected ? 'primary' : 'default'} onClick={() => setSelected(g.id)}>Прогресс</Button> },
        ]} />
    )}
    {current && (
      <section className="li-panel" style={{ marginTop: 20 }}>
        <h2>{current.name}: прогресс</h2>
        {!enabledIds.has(current.id) && <Alert style={{ marginBottom: 12 }} type="info" showIcon message="Тренажёр этому классу выключен: ученики его не видят. Прежний прогресс сохраняется." />}
        <ProgressPanel key={current.id} group={current} />
      </section>
    )}
  </>;
}

/** Учитель пробует тренажёр сам (или показывает на проекторе): прогресс не сохраняется. */
function DemoTrainer() {
  const [progress, setProgress] = useState(emptyProgress);
  const ref = useRef(progress);
  ref.current = progress;
  const onTaskDone = useCallback(async (payload) => applyTaskResult(ref.current, payload), []);
  const onRestart = useCallback(async (level) => restartLevel(ref.current, level), []);
  return (
    <div className="sh">
      <IntervalTrainer progress={progress} onProgress={setProgress} onTaskDone={onTaskDone} onRestart={onRestart}
        intro={<Alert style={{ marginTop: 12 }} type="info" showIcon message="Пробный режим: так тренажёр видит ученик. Прогресс здесь не сохраняется." />} />
    </div>
  );
}

export default function IntervalLab() {
  const [tab, setTab] = useState('classes');
  return (
    <main className="li-page">
      <WorkspacePageHeader icon={<ExperimentOutlined />} accent="violet" title="Метод интервалов"
        subtitle="Тренажёр лаборатории: 10 уровней по 5 заданий, шаги решения добавляются постепенно"
        extra={<Segmented value={tab} onChange={setTab} options={[{ label: 'Классы и прогресс', value: 'classes' }, { label: 'Попробовать тренажёр', value: 'try' }]} />} />
      {tab === 'classes' ? <ClassesPanel /> : <DemoTrainer />}
    </main>
  );
}
