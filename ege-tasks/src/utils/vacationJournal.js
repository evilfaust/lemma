// Каникулы в журнале класса (v3.9.551).
//
// Личные работы каникулярной программы — по выдаче на ученика, у каждого своя
// работа. Журнал собирал их как обычные онлайн-работы: по колонке на работу, и
// после «Собрать всем» класс из 25 человек получал 25+ колонок с одной клеткой.
// Теперь они сворачиваются в одну колонку на кампанию: «сдано N из M» —
// столько же, сколько видит учитель на странице кампании. Колонка только для
// чтения и в средний не входит (в середине каникул доля сделанного — не оценка).

import { computeCampaignProgress } from '../components/workspace/summer/campaignProgress';
import { campaignRange, parseDate } from '../shared/utils/vacationProgram';

const pad = (n) => String(n).padStart(2, '0');
const ddmm = (d) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`;

/**
 * online — { columns, cells } от `collectOnline` (+ ЕДТ). vacation — данные
 * кампаний класса: { campaigns, programs, items }. students — ученики журнала.
 * → новый { columns, cells }: колонки личных работ программ убраны, на
 *   кампанию — колонка `v:<id>`, в клетке `{ vacation: строка прогресса }`.
 */
export function collectVacationJournal(online, {
  campaigns = [], programs = [], items = [], attempts = [], students = [], now = new Date(),
} = {}) {
  if (!campaigns.length) return online;
  const columns = new Map(online.columns);
  const cells = new Map(online.cells);

  // Выдачи личных пунктов программ кампаний этого класса.
  const programIds = new Set(programs.map((p) => p.id));
  const programSessions = new Set(items.filter((i) => programIds.has(i.program)).map((i) => i.session).filter(Boolean));
  for (const [key, info] of online.columns) {
    const ids = [...(info.sessions?.keys?.() || [])];
    if (ids.length && ids.every((id) => programSessions.has(id))) columns.delete(key);
  }

  const withAccount = students.filter((s) => !s.external);
  for (const campaign of campaigns) {
    const mine = programs.filter((p) => p.campaign === campaign.id);
    const blocks = campaign.template_config?.blocks || [];
    if (!mine.length && !blocks.some((b) => b?.session_id)) continue;
    const ids = new Set(mine.map((p) => p.id));
    const progress = computeCampaignProgress({
      students: withAccount,
      programs: Object.fromEntries(mine.map((p) => [p.student, p])),
      items: items.filter((i) => ids.has(i.program)),
      attempts,
      campaign,
      blocks,
      blockConfig: campaignRange(campaign),
      now,
    });
    const key = `v:${campaign.id}`;
    const { startDate } = campaignRange(campaign);
    columns.set(key, {
      key,
      source: 'vacation',
      vacationId: campaign.id,
      title: `Каникулы: ${campaign.title || 'задание'}`,
      day: startDate || null,
      deadline: campaign.deadline || '',
      classDeadline: '',
      workId: '',
      sessionId: '',
      sessions: new Map(),
    });
    for (const [studentId, row] of Object.entries(progress.byStudent)) {
      cells.set(`${studentId}|${key}`, { vacation: { ...row, campaign } });
    }
  }
  return { columns, cells };
}

/**
 * Статус клетки каникул → { kind, pct, score, total, label, textTone, tip }.
 * pct — доля сданного; label — «4/10» (так клетка и пишется, кроме вида
 * «Оценка»). Срок кампании прошёл, а сдано не всё — долг.
 */
export function vacationJournalStatus(row, now = new Date()) {
  if (!row || !row.works) return { kind: 'none', pct: null, tip: 'Каникулярной программы нет' };
  const { works, done, expected, inProgress, quality, campaign, lastActivity } = row;
  const pct = Math.round((done / works) * 100);
  const deadline = parseDate(campaign?.deadline);
  const overdue = !!deadline && now.getTime() > deadline.getTime() + 24 * 60 * 60 * 1000;
  const label = `${done}/${works}`;
  const tip = [
    `Каникулы: сдано ${done} из ${works}`,
    expected != null && done < works ? `к сегодня по плану — ${expected}` : null,
    inProgress ? `начато, не сдано — ${inProgress}` : null,
    quality != null ? `средний результат ${Math.round(quality * 100)}%` : null,
    lastActivity ? `последний раз ${ddmm(lastActivity)}` : null,
    deadline ? `срок ${ddmm(deadline)}` : null,
  ].filter(Boolean).join(' · ');
  const base = { pct, score: done, total: works, label, tip };
  if (done >= works) return { ...base, kind: 'passed' };
  if (overdue) return { ...base, kind: 'overdue', textTone: 'rose' };
  if (!done && !inProgress) return { ...base, kind: 'none', label: '' };
  const behind = expected != null && done < expected;
  return { ...base, kind: 'in_progress', textTone: behind ? 'rose' : 'blue' };
}
