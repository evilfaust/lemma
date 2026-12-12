import { api } from '../../../shared/services/pocketbase';
import { campaignRange } from '../../../shared/utils/vacationProgram';
import { computeCampaignProgress } from './campaignProgress';

/**
 * Сводка одной кампании без её страницы (v3.9.551, блок «Каникулярные
 * задания» на «Сегодня»): состав класса, программы, пункты, попытки по личным
 * выдачам и выдачам общих блоков → `computeCampaignProgress`.
 */
export async function loadCampaignSummary(campaign, now = new Date()) {
  const [students, programs] = await Promise.all([
    campaign.group ? api.getStudentsByGroup(campaign.group) : Promise.resolve([]),
    api.getCampaignPrograms(campaign.id),
  ]);
  const items = await api.getCampaignProgramItems(Object.values(programs).map((p) => p.id));
  const blocks = campaign.template_config?.blocks || [];
  const sessions = [...new Set([
    ...items.map((i) => i.session),
    ...blocks.map((b) => b.session_id),
  ].filter(Boolean))];
  const attempts = sessions.length
    ? await api.getAttemptsBySessions(sessions, {
      fields: 'id,session,status,score,total,submitted_at,created,student',
    })
    : [];
  return computeCampaignProgress({
    // Ученики без аккаунта онлайн-работы не решают — их в сводке нет.
    students: (students || []).filter((s) => !s.external),
    programs,
    items,
    attempts: attempts || [],
    campaign,
    blocks,
    blockConfig: campaignRange(campaign),
    now,
  });
}
