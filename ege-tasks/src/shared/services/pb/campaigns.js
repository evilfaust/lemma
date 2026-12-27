import { pb, _logAudit, andOwner } from './client.js';
import { escapeFilter } from '../../utils/escapeFilter';
import { getFullListByOr } from './chunked.js';

// Кампании каникулярных заданий (vacation_campaigns).
export const campaignsApi = {
  // strict — ошибку чтения бросить: иначе сбой связи выглядит как «заданий нет».
  async getCampaigns({ group, year, status, strict = false } = {}) {
    try {
      const parts = [];
      if (group)  parts.push(`group = "${escapeFilter(group)}"`);
      if (year)   parts.push(`year = ${Number(year)}`);
      if (status) parts.push(`status = "${escapeFilter(status)}"`);
      return await pb.collection('vacation_campaigns').getFullList({
        filter: andOwner(parts.join(' && ')) || '',
        sort: '-year,-created',
        expand: 'group',
      });
    } catch (err) {
      console.error('getCampaigns:', err);
      if (strict) throw err;
      return [];
    }
  },

  async getCampaign(id) {
    return pb.collection('vacation_campaigns').getOne(id, { expand: 'group' });
  },

  async createCampaign(data) {
    const owner = pb.authStore.model?.id;
    const rec = await pb.collection('vacation_campaigns').create({
      owner,
      status: 'draft',
      mode: 'individual',
      year: new Date().getFullYear(),
      ...data,
    });
    _logAudit('create', 'vacation_campaigns', rec.id, rec.title || rec.id);
    return rec;
  },

  async updateCampaign(id, data) {
    return pb.collection('vacation_campaigns').update(id, data);
  },

  async deleteCampaign(id) {
    let summary = id;
    try { const r = await pb.collection('vacation_campaigns').getOne(id); summary = r.title || id; } catch { /* noop */ }
    await pb.collection('vacation_campaigns').delete(id);
    _logAudit('delete', 'vacation_campaigns', id, summary);
    return true;
  },

  // Программы, привязанные к кампании (indexed по student id).
  // strict — ошибку чтения бросить: «не прочиталось» нельзя принимать за
  // «программ нет» перед сборкой и удалением. all — списком, со всеми
  // программами одного ученика.
  async getCampaignPrograms(campaignId, { strict = false, all = false } = {}) {
    try {
      const list = await pb.collection('study_programs').getFullList({
        filter: `campaign = "${escapeFilter(campaignId)}"`,
        sort: '-created',
        expand: 'student',
      });
      return all ? list : Object.fromEntries(list.map((p) => [p.student, p]));
    } catch (err) {
      console.error('getCampaignPrograms:', err);
      if (strict) throw err;
      return all ? [] : {};
    }
  },

  // Элементы планов кампании (по списку программ) — для расчёта прогресса.
  // Фильтруем по program, а не по program.campaign: список программ уже на руках,
  // лишней зависимости от точечной нотации PB не заводим.
  async getCampaignProgramItems(programIds = [], { strict = false } = {}) {
    try {
      if (!programIds.length) return [];
      const CHUNK_SIZE = 40;
      const chunks = [];
      for (let i = 0; i < programIds.length; i += CHUNK_SIZE) {
        chunks.push(programIds.slice(i, i + CHUNK_SIZE));
      }
      const results = await Promise.all(
        chunks.map((chunk) => pb.collection('study_program_items').getFullList({
          filter: chunk.map((id) => `program = "${escapeFilter(id)}"`).join(' || '),
          fields: 'id,program,session,title,block_type,status,params',
          sort: 'order',
        })),
      );
      return results.flat();
    } catch (err) {
      console.error('getCampaignProgramItems:', err);
      if (strict) throw err;
      return [];
    }
  },

  // Каникулы в журнале класса (v3.9.551): кампании ЭТОГО класса (журнал
  // привязан к классу конкретного года — летняя кампания прошлогоднего класса
  // осталась в его журнале), их программы и пункты. Без кампаний — один запрос.
  async getGroupVacationJournal(groupId) {
    const campaigns = await pb.collection('vacation_campaigns').getFullList({
      filter: `group = "${escapeFilter(groupId)}"`,
      sort: 'created',
      fields: 'id,title,group,deadline,status,template_config,created',
    });
    if (!campaigns.length) return { campaigns: [], programs: [], items: [] };
    const programs = await getFullListByOr('study_programs', 'campaign', campaigns.map((c) => c.id), {
      fields: 'id,student,campaign,config,status',
    });
    const items = await this.getCampaignProgramItems(programs.map((p) => p.id));
    return { campaigns, programs, items };
  },

  // Пометить программу «проверена».
  async markReviewed(programId, reviewed) {
    return pb.collection('study_programs').update(programId, {
      reviewed_at: reviewed ? new Date().toISOString() : null,
    });
  },
};
