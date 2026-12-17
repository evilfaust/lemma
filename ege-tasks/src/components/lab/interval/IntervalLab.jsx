import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Drawer, Progress, Segmented, Spin, Switch, Table, Tooltip, Typography } from 'antd';
import { BarChartOutlined, ExperimentOutlined, ReloadOutlined, WarningOutlined } from '@ant-design/icons';
import { api } from '../../../shared/services/pocketbase';
import { useAuth } from '../../../contexts/AuthContext';
import { WorkspacePageHeader, EmptyState, SectionCard, Chip, groupHex } from '../../workspace/ui';
import { LEVELS, LEVEL_COUNT, STEP_KEYS, LADDER_LABELS, TASKS_PER_LEVEL } from '../../../utils/lab/intervalTrainer';
import { applyTaskResult, emptyProgress, restartLevel, ratingOf, starsOf, levelsDone } from '../../../utils/lab/intervalGame';
import IntervalTrainer from './IntervalTrainer';
import { Tex } from './Tex';
import './intervalLab.css';

const { Text } = Typography;
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

/** Показатели в строку — метрики раздела (.ws-stat). */
function Stats({ items }) {
  return (
    <div className="li-stats">
      {items.map(([label, value, of]) => (
        <div key={label}>
          <div className="ws-stat__label">{label}</div>
          <div className="ws-stat__value">{value}{of != null && <small> из {of}</small>}</div>
        </div>
      ))}
    </div>
  );
}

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
  }).filter(r => r.tasks > 0).sort((a, b) => b.rate - a.rate);
}

function StepTable({ rows }) {
  if (!rows.length) return <div className="ws-card__empty">Пока нет решённых заданий.</div>;
  const max = Math.max(...rows.map(r => r.rate), 0.01);
  return (
    <Table size="small" rowKey="key" pagination={false} scroll={{ x: true }} dataSource={rows}
      columns={[
        { title: 'Шаг', render: (_, r) => LADDER_LABELS[r.key] },
        { title: 'Заданий', dataIndex: 'tasks', align: 'right' },
        { title: 'Ошибок', dataIndex: 'errors', align: 'right' },
        {
          title: 'На задание', render: (_, r) => (
            <span className="li-rate">
              <Progress percent={(r.rate / max) * 100} showInfo={false} size="small" strokeColor="var(--c-rose)" />
              {r.rate.toFixed(2).replace('.', ',')}
            </span>
          ),
        },
        { title: 'Показан ответ', dataIndex: 'shown', align: 'right' },
      ]} />
  );
}

function StudentDetails({ student }) {
  const p = student.progress;
  const levels = LEVELS.map((L, i) => ({ n: i + 1, L, best: p.best?.[i + 1], run: p.run?.[i + 1] })).filter(r => r.best || r.run);
  return <>
    <Stats items={[['Рейтинг', ratingOf(p)], ['Звёзды', starsOf(p), 3 * LEVEL_COUNT], ['Заданий', p.tasks], ['Без ошибок', `${pct(p.clean, p.tasks)}%`]]} />
    <div className="li-stack">
      <SectionCard title="Уровни" bodyClass="li-card-body">
        <Table size="small" rowKey="n" pagination={false} scroll={{ x: true }} dataSource={levels}
          columns={[
            { title: 'Уровень', render: (_, r) => `${r.n}. ${r.L.name}` },
            { title: 'Звёзды', render: (_, r) => (r.best ? <span className="li-stars">{'★'.repeat(r.best.stars)}</span> : '—') },
            { title: 'Рекорд', render: (_, r) => r.best?.score ?? '—', align: 'right' },
            { title: 'Пройден раз', render: (_, r) => r.best?.passes ?? 0, align: 'right' },
            { title: 'Сейчас', render: (_, r) => (r.run ? `задание ${r.run.taskNo + 1} из ${TASKS_PER_LEVEL}, ошибок ${r.run.lvErr}` : '—') },
          ]} />
      </SectionCard>
      <SectionCard icon={<WarningOutlined />} iconColor="var(--c-rose)" title="Где ошибается" bodyClass="li-card-body">
        <StepTable rows={stepRows([p])} />
      </SectionCard>
      <SectionCard title="Последние задания" meta={p.log?.length ? `${p.log.length}` : null}>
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
                  {e.failed ? <Chip tone="rose">жизни кончились</Chip> : e.errors ? <Chip tone="amber">ошибок: {e.errors}</Chip> : <Chip tone="teal">без ошибок</Chip>}
                  {Object.entries(e.byStep || {}).map(([k, n]) => <Chip key={k} dot={false}>{LADDER_LABELS[k]}: {n}</Chip>)}
                  {e.shown?.length > 0 && <Chip tone="violet" dot={false}>показан шаг: {e.shown.map(k => LADDER_LABELS[k]).join(', ')}</Chip>}
                  <Text type="secondary">+{e.points} очк.</Text>
                </div>
              </li>
            ))}
          </ol>
        ) : <div className="ws-card__empty">Нет заданий.</div>}
      </SectionCard>
    </div>
  </>;
}

function ProgressPanel({ group, enabled }) {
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
  const tasks = started.reduce((s, r) => s + r.progress.tasks, 0);
  const clean = started.reduce((s, r) => s + r.progress.clean, 0);

  let body;
  if (error) body = <Alert type="error" showIcon message={error} action={<Button onClick={load}>Повторить</Button>} />;
  else if (!rows) body = <div className="li-wait"><Spin /></div>;
  else body = <>
    {!enabled && <Alert className="li-note" type="info" showIcon message="Тренажёр этому классу выключен: ученики его не видят. Прежний прогресс сохраняется." />}
    <Stats items={[['Начали', started.length, rows.length], ['Решено заданий', tasks], ['Без ошибок', `${pct(clean, tasks)}%`]]} />
    <Table size="small" rowKey="id" pagination={false} scroll={{ x: true }} dataSource={rows}
      locale={{ emptyText: <EmptyState title="В классе нет учеников с аккаунтом" description="Тренажёр доступен только ученикам, которые входят в Lemma." /> }}
      columns={[
        { title: 'Ученик', dataIndex: 'name', sorter: (a, b) => a.name.localeCompare(b.name, 'ru') },
        { title: 'Уровни 1–10', render: (_, r) => <LevelStrip progress={r.progress} /> },
        { title: 'Рейтинг', align: 'right', render: (_, r) => (r.progress ? ratingOf(r.progress) : '—'), sorter: (a, b) => ratingOf(a.progress) - ratingOf(b.progress), defaultSortOrder: 'descend' },
        { title: 'Пройдено', render: (_, r) => (r.progress ? `${levelsDone(r.progress)} · ★${starsOf(r.progress)}` : '—') },
        { title: 'Заданий', render: (_, r) => (r.progress?.tasks ? `${r.progress.tasks} · ${pct(r.progress.clean, r.progress.tasks)}% чисто` : '—') },
        { title: 'Был', render: (_, r) => fmtDate(r.progress?.updatedAt) },
        { title: '', align: 'right', render: (_, r) => (r.progress?.tasks ? <Button size="small" type="link" onClick={() => setOpen(r.id)}>Подробнее</Button> : <Text type="secondary">не начинал</Text>) },
      ]} />
  </>;

  return <>
    <SectionCard icon={<BarChartOutlined />} iconColor="var(--c-blue)" title={`${group.name} — прогресс`}
      meta={group.past ? group.year || 'прошлый год' : null}
      extra={<Button size="small" type="text" icon={<ReloadOutlined aria-hidden />} onClick={load} style={{ marginLeft: 'auto' }}>Обновить</Button>}
      bodyClass="li-card-body">
      {body}
    </SectionCard>
    {rows && !error && (
      <SectionCard icon={<WarningOutlined />} iconColor="var(--c-rose)" title="Где ошибается класс"
        meta="ошибок на шаге в расчёте на одно задание — сверху самые трудные" bodyClass="li-card-body">
        <StepTable rows={steps} />
      </SectionCard>
    )}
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
  if (!groups) return <div className="li-wait"><Spin /></div>;
  // Включённые классы прошлых лет: доступ у перешедших учеников остаётся.
  const extra = enabled.filter(c => !groups.some(g => g.id === c.group)).map(c => ({ id: c.group, name: c.name, year: c.year, past: true }));
  const rows = [...groups, ...extra];
  const current = rows.find(g => g.id === selected);
  const stop = (e) => e.stopPropagation();

  return <>
    {error && <Alert className="li-note" type="error" showIcon message={error} closable onClose={() => setError('')} />}
    <Text type="secondary" className="li-lead">
      Включите тренажёр классу — у его учеников на главной появится карточка «Метод интервалов». Нажмите на класс, чтобы увидеть, кто какие уровни прошёл и на каком шаге ошибается.
    </Text>
    {rows.length === 0 ? (
      <EmptyState title="Классов текущего учебного года нет" description="Создайте класс в разделе «Классы и группы»." />
    ) : (
      <div className="ws-grid">
        {rows.map(g => {
          const hex = groupHex(g);
          const on = enabledIds.has(g.id);
          const initials = (g.name || '?').replace(/[«»"]/g, '').trim().slice(0, 2).toUpperCase();
          return (
            <div key={g.id} className={`ws-tile li-tile${g.id === selected ? ' is-selected' : ''}`} onClick={() => setSelected(g.id)}>
              <div className="ws-tile__top">
                <span className="ws-tile__badge" style={{ color: hex.base, background: hex.soft }}>{initials}</span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="ws-tile__name">{g.name}</div>
                  <div className="ws-tile__sub">{g.past ? g.year || 'прошлый год' : on ? 'ученики видят тренажёр' : 'тренажёр выключен'}</div>
                </div>
              </div>
              <div className="ws-tile__foot">
                <span onClick={stop}>
                  <Switch size="small" checked={on} loading={busy === g.id} disabled={!canEdit || (!!busy && busy !== g.id)}
                    onChange={v => toggle(g, v)} aria-label={`Тренажёр для ${g.name}`} />
                </span>
                <Text type="secondary" className="li-switch-label">{on ? 'включён' : 'выключен'}</Text>
                <Button size="small" type={g.id === selected ? 'primary' : 'text'} icon={<BarChartOutlined />} style={{ marginLeft: 'auto' }}
                  onClick={(e) => { stop(e); setSelected(g.id); }}>Прогресс</Button>
              </div>
            </div>
          );
        })}
      </div>
    )}
    {current && <div className="li-stack li-progress"><ProgressPanel key={current.id} group={current} enabled={enabledIds.has(current.id)} /></div>}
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
    <div style={{ maxWidth: 1100 }}>
      <WorkspacePageHeader icon={<ExperimentOutlined />} accent="violet" title="Метод интервалов"
        subtitle="Тренажёр лаборатории: 10 уровней по 5 заданий, шаги решения добавляются постепенно"
        extra={<Segmented value={tab} onChange={setTab} options={[{ label: 'Классы и прогресс', value: 'classes' }, { label: 'Попробовать тренажёр', value: 'try' }]} />} />
      {tab === 'classes' ? <ClassesPanel /> : <DemoTrainer />}
    </div>
  );
}
