import { api } from '../../../shared/services/pocketbase';
import { campaignRange } from '../../../shared/utils/vacationProgram';
import { buildBoard } from './campaign/boardModel';
import { computeCampaignProgress } from './campaignProgress';

/**
 * Сводка одной кампании без её страницы («Сегодня» и главная раздела): состав
 * класса, программы, пункты, попытки по личным выдачам и выдачам общих блоков →
 * `computeCampaignProgress` + сами ученики, программы и этапы с числом сдавших.
 *
 * 🚨 Любой сбой чтения бросается: «не прочиталось» выглядело бы как «ни у кого
 * нет программы» или «никто ничего не сдал».
 */
export async function loadCampaignSummary(campaign, now = new Date()) {
  const [roster, programs] = await Promise.all([
    campaign.group ? api.getStudentsByGroup(campaign.group, { strict: true }) : Promise.resolve([]),
    api.getCampaignPrograms(campaign.id, { strict: true }),
  ]);
  const programIds = Object.values(programs).map((p) => p.id);
  const items = programIds.length ? await api.getCampaignProgramItems(programIds, { strict: true }) : [];
  const blocks = campaign.template_config?.blocks || [];
  const sessions = [...new Set([
    ...items.map((i) => i.session),
    ...blocks.map((b) => b.session_id),
  ].filter(Boolean))];
  const attempts = sessions.length
    ? await api.getAttemptsBySessions(sessions, {
      fields: 'id,session,status,score,total,submitted_at,created,student', strict: true,
    })
    : [];
  // Ученики без аккаунта онлайн-работы не решают — их в сводке нет. Ушедшие из
  // класса, но с программой остаются, как и на странице кампании.
  const byId = new Map((roster || []).filter((s) => !s.external).map((s) => [s.id, s]));
  for (const p of Object.values(programs)) {
    const s = p.expand?.student;
    if (s && !s.external && !byId.has(s.id)) byId.set(s.id, s);
  }
  const students = [...byId.values()].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ru'));
  const { columns } = buildBoard({ students, programs, items, attempts, blocks, campaign, now });
  return {
    ...computeCampaignProgress({
      students, programs, items, attempts, campaign, blocks, blockConfig: campaignRange(campaign), now,
    }),
    students,
    programs,
    itemsCount: items.length,
    blocksCount: blocks.length,
    stages: columns.filter((c) => c.stage),
  };
}
