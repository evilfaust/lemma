import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Button, Empty, Spin, Tag } from 'antd';
import {
  CalendarOutlined, CheckCircleFilled, ClockCircleOutlined, FileTextOutlined,
  LinkOutlined, PlayCircleOutlined, RedoOutlined, StarOutlined, TrophyOutlined,
} from '@ant-design/icons';
import { api } from '../../shared/services/pocketbase';
import dayjs from 'dayjs';
import { blocksByPeriod, dueRule, programPeriods, vacationTodos } from '../../shared/utils/vacationProgram';
import { withoutOwnName } from '../../shared/utils/personalTitle';
import { periodNumber, periodPhase, splitByPeriods } from '../../shared/utils/vacationStages';
import { sessionFacts } from '../workspace/summer/campaignProgress';
import MathRenderer from '../MathRenderer';
import { attemptResultsHidden } from '../../utils/resultsVisibility';
import { retakeLabel, retakeOf } from '../../utils/attemptRetake';
import { draftProgress } from '../../utils/attemptDraft';
import { plural } from '../../utils/plural';

const BLOCK_LABEL = { algebra: 'Алгебра', geometry: 'Геометрия', custom: 'Работа', oral: 'Устный счёт', extra: 'Тригонометрия' };

const dayMonth = (d) => dayjs(d).locale('ru').format('D MMMM');

// Что знаем о выдачах сверх «сдано / начато»: число задач, ответы, пересдача.
// failed — сданное не прочиталось: «ещё не начато» было бы неправдой.
const Info = createContext({ tasks: new Map(), mine: () => [], failed: false, name: '' });

// Каникулярное задание в кабинете ученика: по этапам кампании (v3.9.632) или, если
// учитель их не задавал, по неделям + «каждую неделю».
// Чтение своей программы открыто правилами (миграция 1779000021).
export default function StudentSummerProgram({ student }) {
  const [items, setItems] = useState([]);
  const [program, setProgram] = useState(null);
  const [campaign, setCampaign] = useState(null);
  const [loading, setLoading] = useState(true);
  const [attempts, setAttempts] = useState([]);
  const [factKey, setFactKey] = useState(''); // по каким выдачам сданное уже прочитано
  const [factFailed, setFactFailed] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [taskCounts, setTaskCounts] = useState(new Map()); // работа → сколько в ней задач

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setFailed(false);
      try {
        // Текущая программа — по датам и сроку кампании, не по сезону/году
        // (то же правило решает, видна ли кнопка на главной).
        const cur = await api.getCurrentStudyProgram(student.id, { strict: true });
        if (cancelled) return;
        const list = cur?.program ? await api.getProgramItems(cur.program.id, { strict: true }) : [];
        if (cancelled) return;
        setItems(list);
        setProgram(cur?.program || null);
        // Общее задание класса, инструкция и срок — из кампании программы.
        setCampaign(cur?.campaign || null);
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [student.id, attempt]);

  const campaignBlocks = useMemo(() => campaign?.template_config?.blocks || [], [campaign]);

  // Сколько задач в каждой работе. Не узнали — просто не пишем.
  const workKey = useMemo(() => [...new Set([
    ...items.filter((i) => i.session).map((i) => i.params?.workId), ...campaignBlocks.filter((b) => b.session_id).map((b) => b.work_id),
  ].filter(Boolean))].sort().join(','), [items, campaignBlocks]);
  useEffect(() => {
    if (!workKey) { setTaskCounts(new Map()); return undefined; }
    let cancelled = false;
    (async () => {
      const variants = await api.getVariantsByWorks(workKey.split(','));
      const counts = new Map();
      for (const v of variants) if (!counts.has(v.work)) counts.set(v.work, (v.tasks || []).length);
      if (!cancelled) setTaskCounts(counts);
    })().catch(() => {});
    return () => { cancelled = true; };
  }, [workKey]);

  // Что уже сделано: попытки по выдачам плана. Берём ПО СЕССИЯМ (как у учителя) —
  // иначе теряются работы, решённые по ссылке без входа в аккаунт.
  const sessionKey = useMemo(() => {
    const ids = [
      ...items.map((i) => i.session),
      ...campaignBlocks.map((b) => b.session_id),
    ].filter(Boolean);
    return [...new Set(ids)].sort().join(',');
  }, [items, campaignBlocks]);

  // Ключ, а не флаг: иначе до первого запроса всё мелькнёт как «ещё не начато».
  const factLoading = factKey !== sessionKey;

  useEffect(() => {
    if (!sessionKey) { setAttempts([]); return undefined; }
    let cancelled = false;
    setFactKey('');
    setFactFailed(false);
    api.getAttemptsBySessions(sessionKey.split(','), {
      fields: 'id,session,status,score,total,draft,submitted_at,created,student,expand.session.results_hidden,'
        + 'expand.session.max_attempts,expand.session.is_open,expand.session.deadline,expand.session.strict_deadline',
      expand: 'session', strict: true,
    })
      .then((atts) => { if (!cancelled) setAttempts(atts || []); })
      .catch(() => { if (!cancelled) { setAttempts([]); setFactFailed(true); } })
      .finally(() => { if (!cancelled) setFactKey(sessionKey); });
    return () => { cancelled = true; };
  }, [sessionKey, attempt]);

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

  // Есть и общие, и личные — у каждой написано, чья она.
  const mixed = campaignBlocks.some((b) => b.session_id);
  const weekFiles = program?.config?.weekFiles || {};
  const extra = program?.config?.extra || null;
  const hasExtra = extra && (extra.text?.trim() || (extra.files || []).length || (extra.links || []).length);
  const due = dueRule(campaign);
  const info = useMemo(() => {
    const tasks = new Map();
    for (const it of items) if (it.session && taskCounts.has(it.params?.workId)) tasks.set(it.session, taskCounts.get(it.params.workId));
    for (const b of campaignBlocks) if (b.session_id && taskCounts.has(b.work_id)) tasks.set(b.session_id, taskCounts.get(b.work_id));
    const shared = new Set(campaignBlocks.map((b) => b.session_id));
    return {
      tasks, failed: factFailed, name: student.name,
      // Общая выдача — одна на класс, чужие попытки не в счёт.
      mine: (sid) => attempts.filter((a) => a.session === sid && (!shared.has(sid) || a.student === student.id)),
    };
  }, [items, campaignBlocks, taskCounts, factFailed, attempts, student.id, student.name]);

  // С чего начать: начатая работа, иначе та, что раньше кончается.
  const next = useMemo(() => {
    const { rows } = vacationTodos({ program, campaign, items, attempts, studentId: student.id, studentName: student.name });
    const row = rows.find((r) => info.mine(r.item.session_id).some((a) => a.status === 'started')) || rows[0];
    return row ? { session: row.item.session_id, title: row.title, period: periods.find((p) => p.week === row.weekNo) || null } : null;
  }, [program, campaign, items, attempts, student.id, student.name, info, periods]);
  const instructions = campaign?.instructions?.trim() || '';

  if (loading) return <div style={{ textAlign: 'center', padding: 48 }}><Spin /></div>;
  if (failed) {
    return (
      <div style={{ padding: 24 }}>
        <Empty description="Задание не загрузилось — нет связи. Оно никуда не делось.">
          <Button type="primary" onClick={() => setAttempt((n) => n + 1)}>Повторить</Button>
        </Empty>
      </div>
    );
  }
  if (!program || (!items.length && !hasExtra && !campaignBlocks.length && !instructions)) {
    return (
      <div style={{ padding: 24 }}>
        <Empty description="Каникулярного задания пока нет. Загляни позже — учитель его соберёт." />
      </div>
    );
  }

  return (
    <Info.Provider value={info}>
    <div className="student-summer">
      <h2 className="student-summer-title"><CalendarOutlined /> Каникулярное задание</h2>

      {due && <div className="student-summer-deadline"><ClockCircleOutlined /> <span>{due}</span></div>}
      {!staged && <p className="student-summer-hint">Выполняй по неделям: не всё сразу, а порцию каждую неделю.</p>}

      {factFailed ? (
        <div className="student-summer-now" role="alert">
          <div><b>Не удалось узнать, что уже сдано</b><span>Сданные работы сохранены, проверь связь.</span></div>
          <Button onClick={() => setAttempt((n) => n + 1)}>Повторить</Button>
        </div>
      ) : totals.total > 0 && !factLoading && (
        <NowCard next={next} fact={next && (factBySession.get(next.session) || null)} totals={totals} periods={periods} />
      )}

      {instructions && (
        <div className="student-summer-group student-summer-group--campaign">
          <div className="student-summer-group-head">Что нужно сделать</div>
          <div className="student-summer-item student-summer-extra-text">
            <MathRenderer text={instructions} inline={false} />
          </div>
        </div>
      )}

      {totals.total > 0 && !factFailed && (
        <div className="student-summer-progress">
          <div className="student-summer-progress-head">
            <span>Сдано работ</span>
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

      {totals.total > totals.done && (
        <p className="student-summer-hint student-summer-howto">
          Ответы сохраняются сами: работу можно закрыть и продолжить позже. Решил всё — нажми «Отправить ответы».
          После этого ответы уже не изменить.
        </p>
      )}

      {blockGroups.top.map((b) => (
        <CampaignBlock key={b.id} block={b} fact={blockFacts.get(b.session_id)} loading={factLoading} />
      ))}

      {anytime.length > 0 && (
        <div className="student-summer-group">
          <div className="student-summer-group-head">На все каникулы</div>
          {anytime.map((it) => (
            <ProgramItem key={it.id} item={it} mixed={mixed} fact={factBySession.get(it.session)} loading={factLoading} />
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
        const later = !!w.stage && periodPhase(w) === 'before';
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
                  {weekDone === weekWorks.length ? '✓ всё сдано' : `сдано ${weekDone} из ${weekWorks.length}`}
                </span>
              )}
            </div>
            {weekBlocks.map((b) => (
              <CampaignBlock key={b.id} block={b} inWeek later={later} fact={blockFacts.get(b.session_id)} loading={factLoading} />
            ))}
            {examItems.map((it) => (
              <ProgramItem key={it.id} item={it} mixed={mixed} later={later} fact={factBySession.get(it.session)} loading={factLoading} />
            ))}
            {weekly.map((it) => (
              <ProgramItem key={`${w.week}-${it.id}`} item={it} weekly mixed={mixed} later={later} fact={factBySession.get(it.session)} loading={factLoading} />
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
            <ProgramItem key={it.id} item={it} mixed={mixed} fact={factBySession.get(it.session)} loading={factLoading} />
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
    </Info.Provider>
  );
}

// Где этап относительно сегодня. Сданный целиком этап в пометке не нуждается.
function PhaseMark({ period, done }) {
  if (done) return null;
  const phase = periodPhase(period);
  if (phase === 'now') return <span className="student-summer-phase student-summer-phase--now">сейчас</span>;
  if (phase === 'after') return <span className="student-summer-phase student-summer-phase--late">срок прошёл — догони</span>;
  return <span className="student-summer-phase">по плану с {dayMonth(period.from)}</span>;
}

// Одна работа, за которую браться сейчас, — чтобы не выбирать из списка.
function NowCard({ next, fact, totals, periods }) {
  const { mine } = useContext(Info);
  if (!next) {
    if (totals.done >= totals.total) {
      return (
        <div className="student-summer-now student-summer-now--done">
          <div><b><CheckCircleFilled /> Всё сдано</b><span>Каникулярное задание выполнено.</span></div>
        </div>
      );
    }
    const ahead = periods.find((p) => periodPhase(p) === 'before');
    if (!ahead) return null;
    return (
      <div className="student-summer-now">
        <div>
          <b>{totals.done ? 'Пока всё сдано' : `Начинаем ${dayMonth(ahead.from)}`}</b>
          <span>{totals.done ? `Дальше «${ahead.name}» — с ${dayMonth(ahead.from)}.` : `Первым будет «${ahead.name}», ${ahead.label}.`}</span>
        </div>
      </div>
    );
  }
  const late = next.period && periodPhase(next.period) === 'after';
  const when = !next.period ? '' : late ? `Срок был ${dayMonth(next.period.to)} — сдай как можно скорее` : `Сдать до ${dayMonth(next.period.to)} включительно`;
  const started = mine(next.session).some((a) => a.status === 'started');
  return (
    <div className={`student-summer-now${late ? ' student-summer-now--late' : ''}`}>
      <div>
        <small>{started ? 'Начатая работа' : 'Сейчас сделай'}</small>
        <b>{next.title}</b>
        {when && <span>{when}</span>}
      </div>
      <SolveButton sessionId={next.session} fact={started ? { done: false } : fact?.done ? null : fact} />
    </div>
  );
}

function hideScores(facts, hidden) {
  if (!hidden.size) return facts;
  const out = new Map();
  for (const [sid, f] of facts) out.set(sid, hidden.has(sid) ? { ...f, score: null, total: null } : f);
  return out;
}

// Метка «сдано / начато / ещё не начато» и сколько в работе задач. Балл ученик и
// так видит сразу после сдачи — решения и верных ответов здесь по-прежнему нет.
function StatusChip({ sessionId, fact, loading }) {
  const { tasks, mine, failed } = useContext(Info);
  const count = tasks.get(sessionId);
  const size = count ? <span className="student-summer-size">{count} {plural(count, 'задача', 'задачи', 'задач')}</span> : null;
  if (failed) return size;
  if (loading && !fact) return <span className="student-summer-status student-summer-status--wait">…</span>;
  if (!fact) return <>{size}<span className="student-summer-status student-summer-status--none">ещё не начато</span></>;
  if (!fact.done) {
    const draft = mine(sessionId).map(draftProgress).find(Boolean);
    const total = draft?.total || count;
    return (
      <span className="student-summer-status student-summer-status--progress">
        <ClockCircleOutlined /> {draft && total ? `начато, ответов ${draft.filled} из ${total}` : 'начато'} · не отправлено
      </span>
    );
  }
  return (
    <span className="student-summer-status student-summer-status--done">
      <CheckCircleFilled /> {fact.total ? `сдано · верно ${fact.score} из ${fact.total}` : 'сдано'}
    </span>
  );
}

// Кнопка входа в работу: подпись говорит, что за ней. «Ещё раз» — только когда
// попытка действительно есть: у обычной работы она одна.
function SolveButton({ sessionId, fact, later = false }) {
  const { mine } = useContext(Info);
  if (fact?.done) {
    const retake = retakeOf(sessionId, mine(sessionId));
    if (retake) {
      return <Button icon={<RedoOutlined />} title={retakeLabel(retake)} href={`/student/${sessionId}`}>Решить ещё раз</Button>;
    }
    return <Button icon={<TrophyOutlined />} href={`/student/${sessionId}`}>Результат</Button>;
  }
  return (
    <Button type={later ? 'default' : 'primary'} icon={<PlayCircleOutlined />} href={`/student/${sessionId}`}>
      {fact ? 'Продолжить' : 'Решать'}
    </Button>
  );
}

// Строка с выдачей (общее задание класса): статус + кнопка.
// Блок общего задания класса. Сверху — отдельной карточкой; внутри недели —
// строками этой недели с пометкой «для всех».
function CampaignBlock({ block: b, inWeek = false, later, fact, loading }) {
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
          later={later}
          tag={<Tag color="geekblue">Общая для класса</Tag>}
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

function SessionItem({ sessionId, fact, loading, later, tag, title }) {
  return (
    <div className={`student-summer-item${fact?.done ? ' student-summer-item--done' : ''}`}>
      <div className="student-summer-item-main">
        {tag}
        <span className="student-summer-item-title">{title}</span>
        <StatusChip sessionId={sessionId} fact={fact} loading={loading} />
      </div>
      <div className="student-summer-item-actions">
        <SolveButton sessionId={sessionId} fact={fact} later={later} />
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

function ProgramItem({ item, weekly, later, mixed, fact, loading }) {
  const { name } = useContext(Info);
  const atts = item.params?.attachments || [];
  return (
    <div className={`student-summer-item${item.session && fact?.done ? ' student-summer-item--done' : ''}`}>
      <div className="student-summer-item-main">
        <Tag color={weekly ? 'purple' : undefined}>{mixed && item.session ? 'Твоя личная' : BLOCK_LABEL[item.block_type] || item.block_type}</Tag>
        <span className="student-summer-item-title">{withoutOwnName(item.title, name)}</span>
        {weekly && <Tag color="purple" style={{ marginLeft: 4 }}>каждую неделю</Tag>}
        {item.session && <StatusChip sessionId={item.session} fact={fact} loading={loading} />}
        {item.params?.description?.trim() && (
          <div className="student-summer-item-note"><MathRenderer text={item.params.description} inline={false} /></div>
        )}
      </div>
      <div className="student-summer-item-actions">
        {item.session && <SolveButton sessionId={item.session} fact={fact} later={later} />}
        {atts.map((a) => (
          <Button key={a.id} icon={<FileTextOutlined />} href={a.url} target="_blank">
            {a.title || 'файл'}
          </Button>
        ))}
      </div>
    </div>
  );
}
