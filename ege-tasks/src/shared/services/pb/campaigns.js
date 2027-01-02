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

  // Каникулы в журнале класса (v3.9.551, блок — v3.9.663): кампании ЭТОГО класса (журнал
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
    // strict: без пунктов половина работ молча пропала бы из блока «Каникулы».
    const items = await this.getCampaignProgramItems(programs.map((p) => p.id), { strict: true });
    const shared = campaigns.flatMap((c) => (c.template_config?.blocks || []).map((b) => b?.session_id));
    const sizes = await this.getSessionSizes([...items.map((i) => i.session), ...shared])
      .catch((err) => { console.error('getSessionSizes:', err); return new Map(); });
    return { campaigns, programs, items, sizes };
  },

  // Сколько задач в выдаче (первый вариант работы или теста) → Map(выдача → число).
  // Нужно для несданных работ: у сданной число задач есть в самой попытке.
  async getSessionSizes(sessionIds = []) {
    const ids = [...new Set(sessionIds.filter(Boolean))];
    if (!ids.length) return new Map();
    const sessions = await getFullListByOr('work_sessions', 'id', ids, {
      expand: 'mc_test', fields: 'id,work,expand.mc_test.variants',
    });
    const works = [...new Set(sessions.map((s) => s.work).filter(Boolean))];
    const variants = works.length
      ? await getFullListByOr('variants', 'work', works, { fields: 'id,work,number,tasks', sort: 'number' }) : [];
    const ofWork = new Map();
    for (const v of variants) if (!ofWork.has(v.work)) ofWork.set(v.work, v.tasks?.length || 0);
    return new Map(sessions.map((s) => [s.id, s.work
      ? ofWork.get(s.work) || 0 : s.expand?.mc_test?.variants?.[0]?.tasks?.length || 0]));
  },

  // Пометить программу «проверена».
  async markReviewed(programId, reviewed) {
    return pb.collection('study_programs').update(programId, {
      reviewed_at: reviewed ? new Date().toISOString() : null,
    });
  },
};
