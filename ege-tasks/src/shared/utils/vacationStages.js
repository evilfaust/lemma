import dayjs from 'dayjs';
import 'dayjs/locale/ru';
import { summerWeeks } from './summerWeeks';

// Этапы каникулярного задания (v3.9.632): «Общая часть, 3–7 января»,
// «Личная работа, 8–12 января». Учитель задаёт их один раз в кампании, и по ним
// живут все: программы учеников, лента «Сделать», прогресс, печать.
//
// До этого каникулы резались на семидневные недели от даты начала, причём у
// программы ученика и у кампании даты были свои: работа «8–12 января» стояла в
// неделе «10–12 января».
//
// Этап хранится в `template_config.stages` = [{ n, title, startDate, endDate }].
// 🚨 `n` — постоянный номер этапа, а не место в списке: на него ссылаются
// `params.week` пунктов, `week` общих блоков и ключи `weekFiles`. Порядок показа
// решают даты. Нет этапов — работают прежние недели, их номера те же самые
// `week`, поэтому собранные программы при переходе на этапы никуда не переносятся.
//
// Общий вид «периода» для обоих случаев:
//   { week, name, label, from, to, stage }  — from/to: Date, день включительно.

const DAY = 24 * 60 * 60 * 1000;

const day = (value) => {
  if (!value) return null;
  const d = dayjs(value);
  return d.isValid() ? d.startOf('day') : null;
};

/** «3–7 января» / «29 декабря – 4 января» / «12 января». */
export function periodLabel(from, to) {
  const a = dayjs(from).locale('ru');
  const b = dayjs(to).locale('ru');
  if (a.isSame(b, 'day')) return a.format('D MMMM');
  return a.isSame(b, 'month') ? `${a.date()}–${b.format('D MMMM')}` : `${a.format('D MMMM')} – ${b.format('D MMMM')}`;
}

/** Этапы кампании по порядку дат; битые записи пропускаются. Нет этапов → []. */
export function campaignStages(campaign) {
  const list = campaign?.template_config?.stages;
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const s of list) {
    const n = Number(s?.n);
    const from = day(s?.startDate);
    const to = day(s?.endDate);
    if (!Number.isInteger(n) || n < 1 || seen.has(n) || !from || !to || to.isBefore(from)) continue;
    seen.add(n);
    out.push({
      week: n, name: String(s.title || '').trim() || `Этап ${n}`,
      label: periodLabel(from, to), from: from.toDate(), to: to.toDate(), stage: true,
    });
  }
  return out.sort((a, b) => a.from - b.from || a.to - b.to || a.week - b.week);
}

/** Недели по датам в том же виде, что этапы. */
export function weekPeriods(startDate, endDate) {
  return summerWeeks(startDate, endDate).map((w) => ({ ...w, name: `Неделя ${w.week}`, stage: false }));
}

/** 'before' — ещё не начался, 'now' — идёт (последний день включительно), 'after' — кончился. */
export function periodPhase(period, now = new Date()) {
  const t = now.getTime();
  if (t < period.from.getTime()) return 'before';
  return t < period.to.getTime() + DAY ? 'now' : 'after';
}

/**
 * Пора ли работе периода быть сданной. Этап назначен до своей последней даты,
 * поэтому «отстаёт» — только когда он кончился. Неделя — порция: ждём её с
 * начала недели, как раньше.
 */
export function periodDue(period, now = new Date()) {
  const phase = periodPhase(period, now);
  return period.stage ? phase === 'after' : phase !== 'before';
}

/** Номер периода у пункта или блока; null — на всё время. */
export function periodNumber(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : null;
}

/**
 * Разложить записи по периодам. rest — без номера (на всё время), lost — номер
 * есть, а периода нет (этап убрали, даты сократили). Пропадать им нельзя.
 */
export function splitByPeriods(list = [], periods = [], numberOf = (x) => x?.params?.week) {
  const known = new Set(periods.map((p) => p.week));
  const byWeek = new Map();
  const rest = [];
  const lost = [];
  for (const x of list || []) {
    const n = periodNumber(numberOf(x));
    if (n == null) rest.push(x);
    else if (!known.has(n)) lost.push(x);
    else {
      if (!byWeek.has(n)) byWeek.set(n, []);
      byWeek.get(n).push(x);
    }
  }
  return { byWeek, rest, lost };
}

// ─── Настройка этапов учителем ───────────────────────────────────────────────

/** Свободный номер: больше всех занятых — и этапами, и работами. */
export function nextStageNumber(stages = [], usedNumbers = []) {
  return Math.max(0, ...stages.map((s) => Number(s.n) || 0), ...usedNumbers.map((n) => Number(n) || 0)) + 1;
}

/**
 * С чего начать, когда этапов ещё нет. Работы уже разложены по неделям —
 * каждая занятая неделя становится этапом с тем же номером; пусто — два этапа
 * поровну: общая часть и личная работа.
 * shared/personal — номера недель общих блоков и личных работ.
 */
export function suggestStages({ startDate, endDate, shared = [], personal = [] }) {
  const weeks = weekPeriods(startDate, endDate);
  const iso = (d) => dayjs(d).format('YYYY-MM-DD');
  const sharedSet = new Set(shared.map(periodNumber).filter(Boolean));
  const personalSet = new Set(personal.map(periodNumber).filter(Boolean));
  const used = [...new Set([...sharedSet, ...personalSet])].sort((a, b) => a - b);
  if (used.length) {
    return used.map((n) => {
      const w = weeks.find((x) => x.week === n);
      const only = sharedSet.has(n) !== personalSet.has(n);
      return {
        n,
        title: !only ? `Неделя ${n}` : sharedSet.has(n) ? 'Общая часть' : 'Личная работа',
        startDate: w ? iso(w.from) : endDate,
        endDate: w ? iso(w.to) : endDate,
      };
    });
  }
  const from = day(startDate);
  const to = day(endDate);
  if (!from || !to || to.isBefore(from)) return [];
  const total = to.diff(from, 'day') + 1;
  if (total < 2) return [{ n: 1, title: 'Общая часть', startDate, endDate }];
  const middle = from.add(Math.ceil(total / 2) - 1, 'day');
  return [
    { n: 1, title: 'Общая часть', startDate: iso(from), endDate: iso(middle) },
    { n: 2, title: 'Личная работа', startDate: iso(middle.add(1, 'day')), endDate: iso(to) },
  ];
}

/** Почему этапы нельзя сохранить; null — можно. */
export function stagesError(stages = []) {
  for (const s of stages) {
    if (!String(s.title || '').trim()) return 'Укажите название каждого этапа';
    const from = day(s.startDate);
    const to = day(s.endDate);
    if (!from || !to) return `Укажите даты этапа «${s.title}»`;
    if (to.isBefore(from)) return `У этапа «${s.title}» конец раньше начала`;
  }
  return null;
}

/**
 * Куда класть личные работы, собранные по слабым темам: в этапы без общего
 * задания, если такие есть, иначе во все. Без этапов — во все недели.
 */
export function personalPeriods(periods = [], blocks = []) {
  if (!periods.some((p) => p.stage)) return periods;
  const shared = new Set((blocks || []).filter((b) => b?.session_id).map((b) => periodNumber(b.week)));
  const free = periods.filter((p) => !shared.has(p.week));
  return free.length ? free : periods;
}
