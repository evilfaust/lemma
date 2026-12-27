import { useEffect, useMemo, useState } from 'react';
import { Button, Empty, Spin, Tag } from 'antd';
import {
  CalendarOutlined, CheckCircleFilled, ClockCircleOutlined, FileTextOutlined,
  LinkOutlined, PlayCircleOutlined, RedoOutlined, StarOutlined,
} from '@ant-design/icons';
import { api } from '../../shared/services/pocketbase';
import { blocksByPeriod, deadlineLabel, programPeriods } from '../../shared/utils/vacationProgram';
import { periodNumber, periodPhase, splitByPeriods } from '../../shared/utils/vacationStages';
import { sessionFacts } from '../workspace/summer/campaignProgress';
import MathRenderer from '../MathRenderer';
import { attemptResultsHidden } from '../../utils/resultsVisibility';

const BLOCK_LABEL = { algebra: 'Алгебра', geometry: 'Геометрия', custom: 'Работа', oral: 'Устный счёт', extra: 'Тригонометрия' };

// Каникулярное задание в кабинете ученика: по этапам кампании (v3.9.632) или, если
// учитель их не задавал, по неделям + «каждую неделю».
// Чтение своей программы открыто правилами (миграция 1779000021).
export default function StudentSummerProgram({ student }) {
  const [items, setItems] = useState([]);
  const [program, setProgram] = useState(null);
  const [campaign, setCampaign] = useState(null);
  const [loading, setLoading] = useState(true);
  const [attempts, setAttempts] = useState([]);
  const [factLoading, setFactLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        // Текущая программа — по датам и сроку кампании, не по сезону/году
        // (то же правило решает, видна ли кнопка на главной).
        const cur = await api.getCurrentStudyProgram(student.id);
        if (cancelled) return;
        setProgram(cur?.program || null);
        // Общее задание класса, инструкция и срок — из кампании программы.
        setCampaign(cur?.campaign || null);
        if (cur?.program) {
          const list = await api.getProgramItems(cur.program.id);
          if (!cancelled) setItems(list);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [student.id]);

  const campaignBlocks = useMemo(() => campaign?.template_config?.blocks || [], [campaign]);

  // Что уже сделано: попытки по выдачам плана. Берём ПО СЕССИЯМ (как у учителя) —
  // иначе теряются работы, решённые по ссылке без входа в аккаунт.
  const sessionKey = useMemo(() => {
    const ids = [
      ...items.map((i) => i.session),
      ...campaignBlocks.map((b) => b.session_id),
    ].filter(Boolean);
    return [...new Set(ids)].sort().join(',');
  }, [items, campaignBlocks]);

  useEffect(() => {
    if (!sessionKey) { setAttempts([]); return undefined; }
    let cancelled = false;
    setFactLoading(true);
    api.getAttemptsBySessions(sessionKey.split(','), {
      fields: 'id,session,status,score,total,submitted_at,created,student,expand.session.results_hidden',
      expand: 'session',
    })
      .then((atts) => { if (!cancelled) setAttempts(atts || []); })
      .catch(() => { if (!cancelled) setAttempts([]); })
      .finally(() => { if (!cancelled) setFactLoading(false); });
    return () => { cancelled = true; };
  }, [sessionKey]);

  // Персональные выдачи: сессия принадлежит только этому ученику.
  // Выдачи, результаты которых учитель закрыл (v3.9.321): «сделано» без балла.
  const hiddenSessions = useMemo(
    () => new Set(attempts.filter(attemptResultsHidden).map((a) => a.session)),
    [attempts],
  );
  const factBySession = useMemo(
    () => hideScores(sessionFacts(attempts), hiddenSessions),
    [attempts, hiddenSessions],
  );
  // Общее задание класса: сессия одна на всех, поэтому берём только свои попытки.
  const blockFacts = useMemo(
    () => hideScores(sessionFacts(attempts.filter((a) => a.student === student.id)), hiddenSessions),
    [attempts, student.id, hiddenSessions],
  );

  // Этапы кампании или недели. Пункт без периода при неделях — «каждую неделю»
  // (делать дозированно), при этапах — одной группой «На все каникулы».
  const { periods, byWeek, weekly, anytime, lost } = useMemo(() => {
    const list = programPeriods(program, campaign);
    const staged = list.some((p) => p.stage);
    // Дат нет — соберём недели из самих пунктов.
    const all = list.length ? list : [...new Set(items.map((it) => periodNumber(it.params?.week)).filter(Boolean))]
      .sort((a, b) => a - b).map((w) => ({ week: w, name: `Неделя ${w}`, label: null }));
    const split = splitByPeriods(items, all);
    return {
      periods: all, byWeek: split.byWeek, lost: split.lost,
      weekly: staged ? [] : split.rest,
      anytime: staged ? split.rest : [],
    };
  }, [items, program, campaign]);
  const staged = periods.some((p) => p.stage);

  // Общее задание класса: без периода — сверху, с периодом — внутри него.
  const blockGroups = useMemo(() => blocksByPeriod(campaignBlocks, periods), [campaignBlocks, periods]);

  // Сводка «сдано N из M»: считаем только то, что оставляет факт — выдачи.
  // Задания «каждую неделю» — одна выдача, в знаменателе один раз.
  const totals = useMemo(() => {
    const own = items.filter((it) => it.session);
    const shared = campaignBlocks.filter((b) => b.session_id);
    const done = own.filter((it) => factBySession.get(it.session)?.done).length
      + shared.filter((b) => blockFacts.get(b.session_id)?.done).length;
    return { total: own.length + shared.length, done };
  }, [items, campaignBlocks, factBySession, blockFacts]);

  const weekFiles = program?.config?.weekFiles || {};
  const extra = program?.config?.extra || null;
  const hasExtra = extra && (extra.text?.trim() || (extra.files || []).length || (extra.links || []).length);
  const deadline = deadlineLabel(campaign?.deadline);
  const instructions = campaign?.instructions?.trim() || '';

  if (loading) return <div style={{ textAlign: 'center', padding: 48 }}><Spin /></div>;
  if (!program || (!items.length && !hasExtra && !campaignBlocks.length && !instructions)) {
    return (
      <div style={{ padding: 24 }}>
        <Empty description="Каникулярного задания пока нет. Загляни позже — учитель его соберёт." />
      </div>
    );
  }

  return (
    <div className="student-summer">
      <h2 className="student-summer-title"><CalendarOutlined /> Каникулярное задание</h2>
      <p className="student-summer-hint">
        {staged
          ? 'Здесь весь план на каникулы. У каждого этапа свои даты — сдай его работы до последнего дня.'
          : 'Здесь весь план на каникулы. Выполняй по неделям — не сразу всё, а порцию каждую неделю.'}
      </p>

      {deadline && (
        <div className="student-summer-deadline">
          <ClockCircleOutlined /> Сдать всё до <b>{deadline}</b>
        </div>
      )}

      {instructions && (
        <div className="student-summer-group student-summer-group--campaign">
          <div className="student-summer-group-head">Что нужно сделать</div>
          <div className="student-summer-item student-summer-extra-text">
            <MathRenderer text={instructions} inline={false} />
          </div>
        </div>
      )}

      {totals.total > 0 && (
        <div className="student-summer-progress">
          <div className="student-summer-progress-head">
            <span>Сделано работ</span>
            <b>{totals.done} из {totals.total}</b>
          </div>
          <div className="student-summer-progress-bar">
            <div
              className="student-summer-progress-fill"
              style={{ width: `${Math.round((totals.done / totals.total) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {blockGroups.top.map((b) => (
        <CampaignBlock key={b.id} block={b} fact={blockFacts.get(b.session_id)} loading={factLoading} />
      ))}

      {anytime.length > 0 && (
        <div className="student-summer-group">
          <div className="student-summer-group-head">На все каникулы</div>
          {anytime.map((it) => (
            <ProgramItem key={it.id} item={it} fact={factBySession.get(it.session)} loading={factLoading} />
          ))}
        </div>
      )}

      {periods.map((w) => {
        const examItems = byWeek.get(w.week) || [];
        const files = weekFiles[w.week] || [];
        const weekBlocks = blockGroups.byWeek.get(w.week) || [];
        const ownWorks = [...examItems, ...weekly].filter((it) => it.session);
        const sharedWorks = weekBlocks.filter((b) => b.session_id);
        const weekWorks = [...ownWorks, ...sharedWorks];
        const weekDone = ownWorks.filter((it) => factBySession.get(it.session)?.done).length
          + sharedWorks.filter((b) => blockFacts.get(b.session_id)?.done).length;
        return (
          <div key={w.week} className="student-summer-group">
            <div className="student-summer-group-head">
              <span>
                {w.name}{w.label ? <span className="student-summer-week-dates"> · {w.label}</span> : ''}
                {w.stage && <PhaseMark period={w} done={weekWorks.length > 0 && weekDone === weekWorks.length} />}
              </span>
              {weekWorks.length > 0 && (
                <span className={`student-summer-week-count${weekDone === weekWorks.length ? ' student-summer-week-count--done' : ''}`}>
                  {weekDone === weekWorks.length ? '✓ всё сделано' : `${weekDone} из ${weekWorks.length}`}
                </span>
              )}
            </div>
            {weekBlocks.map((b) => (
              <CampaignBlock key={b.id} block={b} inWeek fact={blockFacts.get(b.session_id)} loading={factLoading} />
            ))}
            {examItems.map((it) => (
              <ProgramItem key={it.id} item={it} fact={factBySession.get(it.session)} loading={factLoading} />
            ))}
            {weekly.map((it) => (
              <ProgramItem key={`${w.week}-${it.id}`} item={it} weekly fact={factBySession.get(it.session)} loading={factLoading} />
            ))}
            {files.map((f) => <FileItem key={f.id} file={f} />)}
            {!examItems.length && !weekly.length && !files.length && !weekBlocks.length && (
              <div className="student-summer-item"><span style={{ color: '#999' }}>{w.stage ? 'В этом этапе заданий нет' : 'На эту неделю заданий нет'}</span></div>
            )}
          </div>
        );
      })}

      {lost.length > 0 && (
        <div className="student-summer-group">
          <div className="student-summer-group-head">Ещё работы</div>
          {lost.map((it) => (
            <ProgramItem key={it.id} item={it} fact={factBySession.get(it.session)} loading={factLoading} />
          ))}
        </div>
      )}

      {hasExtra && (
        <div className="student-summer-group student-summer-group--extra">
          <div className="student-summer-group-head"><StarOutlined /> Дополнительное задание</div>
          {extra.text?.trim() && (
            <div className="student-summer-item student-summer-extra-text">
              <MathRenderer text={extra.text} inline={false} />
            </div>
          )}
          {(extra.files || []).map((f) => <FileItem key={f.id} file={f} />)}
          {(extra.links || []).map((l, i) => (
            <div key={i} className="student-summer-item">
              <div className="student-summer-item-main">
                <span className="student-summer-item-title">{l.label || l.url}</span>
              </div>
              <div className="student-summer-item-actions">
                <Button icon={<LinkOutlined />} href={l.url} target="_blank">Открыть</Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Где этап относительно сегодня. Сданный целиком этап в пометке не нуждается.
function PhaseMark({ period, done }) {
  if (done) return null;
  const phase = periodPhase(period);
  if (phase === 'now') return <span className="student-summer-phase student-summer-phase--now">сейчас</span>;
  if (phase === 'after') return <span className="student-summer-phase student-summer-phase--late">срок прошёл — догони</span>;
  return null;
}

function hideScores(facts, hidden) {
  if (!hidden.size) return facts;
  const out = new Map();
  for (const [sid, f] of facts) out.set(sid, hidden.has(sid) ? { ...f, score: null, total: null } : f);
  return out;
}

// Метка «сделано / начато / ещё не начато» у работы. Балл ученик и так видит
// сразу после сдачи — решения и верных ответов здесь по-прежнему нет.
function StatusChip({ fact, loading }) {
  if (loading && !fact) return <span className="student-summer-status student-summer-status--wait">…</span>;
  if (!fact) {
    return <span className="student-summer-status student-summer-status--none">ещё не начато</span>;
  }
  if (!fact.done) {
    return (
      <span className="student-summer-status student-summer-status--progress">
        <ClockCircleOutlined /> начато
      </span>
    );
  }
  return (
    <span className="student-summer-status student-summer-status--done">
      <CheckCircleFilled /> сделано{fact.total ? ` · ${fact.score}/${fact.total}` : ''}
    </span>
  );
}

// Кнопка входа в работу: подпись зависит от того, что уже сделано.
function SolveButton({ sessionId, fact }) {
  if (fact?.done) {
    return <Button icon={<RedoOutlined />} href={`/student/${sessionId}`}>Ещё раз</Button>;
  }
  return (
    <Button type="primary" icon={<PlayCircleOutlined />} href={`/student/${sessionId}`}>
      {fact ? 'Продолжить' : 'Решать'}
    </Button>
  );
}

// Строка с выдачей (общее задание класса): статус + кнопка.
// Блок общего задания класса. Сверху — отдельной карточкой; внутри недели —
// строками этой недели с пометкой «для всех».
function CampaignBlock({ block: b, inWeek = false, fact, loading }) {
  const rows = (
    <>
      {b.description?.trim() && (
        <div className="student-summer-item student-summer-extra-text">
          <MathRenderer text={b.description} inline={false} />
        </div>
      )}
      {b.session_id && (
        <SessionItem
          sessionId={b.session_id}
          fact={fact}
          loading={loading}
          tag={<Tag color="geekblue">{b.mc_test_id ? 'Тест' : 'Работа'}</Tag>}
          title={inWeek ? b.title || b.work_title || 'Работа' : b.work_title || 'Работа'}
        />
      )}
      {b.url && (
        <div className="student-summer-item">
          <div className="student-summer-item-main">
            <span className="student-summer-item-title">{b.url_label || b.url}</span>
          </div>
          <div className="student-summer-item-actions">
            <Button icon={<LinkOutlined />} href={b.url} target="_blank">Открыть</Button>
          </div>
        </div>
      )}
      {(b.files || []).map((f) => <FileItem key={f.id} file={f} />)}
    </>
  );
  if (inWeek) {
    return (
      <div className="student-summer-week-shared">
        {!b.session_id && <div className="student-summer-week-shared-title">📋 {b.title || 'Задание для всех'}</div>}
        {rows}
      </div>
    );
  }
  return (
    <div className="student-summer-group student-summer-group--campaign">
      <div className="student-summer-group-head">📋 {b.title || 'Общее задание класса'}</div>
      {rows}
    </div>
  );
}

function SessionItem({ sessionId, fact, loading, tag, title }) {
  return (
    <div className={`student-summer-item${fact?.done ? ' student-summer-item--done' : ''}`}>
      <div className="student-summer-item-main">
        {tag}
        <span className="student-summer-item-title">{title}</span>
        <StatusChip fact={fact} loading={loading} />
      </div>
      <div className="student-summer-item-actions">
        <SolveButton sessionId={sessionId} fact={fact} />
      </div>
    </div>
  );
}

// Прикреплённый файл (к неделе или доп. заданию) с опциональным пояснением.
function FileItem({ file }) {
  return (
    <div className="student-summer-item">
      <div className="student-summer-item-main">
        <Tag color="blue"><FileTextOutlined /> файл</Tag>
        <span className="student-summer-item-title">
          {file.title || 'файл'}
          {file.note && <span className="student-summer-file-note"> — {file.note}</span>}
        </span>
      </div>
      <div className="student-summer-item-actions">
        <Button icon={<FileTextOutlined />} href={file.url} target="_blank">Открыть</Button>
      </div>
    </div>
  );
}

function ProgramItem({ item, weekly, fact, loading }) {
  const atts = item.params?.attachments || [];
  return (
    <div className={`student-summer-item${item.session && fact?.done ? ' student-summer-item--done' : ''}`}>
      <div className="student-summer-item-main">
        <Tag color={weekly ? 'purple' : undefined}>{BLOCK_LABEL[item.block_type] || item.block_type}</Tag>
        <span className="student-summer-item-title">{item.title}</span>
        {weekly && <Tag color="purple" style={{ marginLeft: 4 }}>каждую неделю</Tag>}
        {item.session && <StatusChip fact={fact} loading={loading} />}
        {item.params?.description?.trim() && (
          <div className="student-summer-item-note"><MathRenderer text={item.params.description} inline={false} /></div>
        )}
      </div>
      <div className="student-summer-item-actions">
        {item.session && <SolveButton sessionId={item.session} fact={fact} />}
        {atts.map((a) => (
          <Button key={a.id} icon={<FileTextOutlined />} href={a.url} target="_blank">
            {a.title || 'файл'}
          </Button>
        ))}
      </div>
    </div>
  );
}
