import { pb, _logAudit, andOwner } from './client.js';
import { escapeFilter } from '../../utils/escapeFilter';
import { getFullListByOr } from './chunked.js';
import { pickCurrentProgram } from '../../utils/vacationProgram';

// Индивидуальные летние программы (study_programs + study_program_items).
// owner ставится из токена учителя; мутации значимых записей логируются в audit_log.
export const programsApi = {
  // ── study_programs ──
  async getStudyPrograms({ group, student, year, season } = {}) {
    try {
      const parts = [];
      if (group) parts.push(`group = "${escapeFilter(group)}"`);
      if (student) parts.push(`student = "${escapeFilter(student)}"`);
      if (year) parts.push(`year = ${Number(year)}`);
      if (season) parts.push(`season = "${escapeFilter(season)}"`);
      return await pb.collection('study_programs').getFullList({
        filter: andOwner(parts.join(' && ')),
        sort: '-created',
        expand: 'student,group',
      });
    } catch (error) {
      console.error('Error fetching study programs:', error);
      return [];
    }
  },

  async getStudyProgram(id) {
    return pb.collection('study_programs').getOne(id, { expand: 'student,group' });
  },

  // Текущая каникулярная программа ученика — по датам программы и сроку
  // кампании, без сезона и года (правило — shared/utils/vacationProgram.js).
  // Её же читает кабинет ученика: кнопка на главной и экран «Каникулы».
  // individualOnly — только программы без кампании (редактор «Индивидуальные»);
  // это экран учителя, поэтому и с черновиками. Ученику черновик не виден.
  // strict — ошибку чтения бросить, а не выдать за «программы нет».
  // → { program, campaign } | null
  async getCurrentStudyProgram(studentId, { individualOnly = false, strict = false, now = new Date() } = {}) {
    if (!studentId) return null;
    try {
      const parts = [`student = "${escapeFilter(studentId)}"`];
      if (individualOnly) parts.push('campaign = ""');
      const programs = await pb.collection('study_programs').getFullList({
        filter: parts.join(' && '),
        sort: '-created',
        requestKey: null,
      });
      const campaignIds = [...new Set(programs.map((p) => p.campaign).filter(Boolean))];
      const campaigns = campaignIds.length
        ? await getFullListByOr('vacation_campaigns', 'id', campaignIds, { requestKey: null })
        : [];
      return pickCurrentProgram(programs, new Map(campaigns.map((c) => [c.id, c])), now, { drafts: individualOnly });
    } catch (error) {
      console.error('Error fetching current study program:', error);
      if (strict) throw error;
      return null;
    }
  },

  // Текущие индивидуальные программы (без кампании) по списку учеников —
  // для списка «Индивидуальные программы». Правило «текущая» то же, что у
  // редактора (getCurrentStudyProgram individualOnly): иначе в списке была бы
  // одна программа, а по клику открывалась другая.
  //
  // 🚨 Ищем по ученику, а не по `study_programs.group`: перевод на новый учебный
  // год создаёт НОВУЮ группу, а программа остаётся привязанной к прошлогодней.
  // Фильтр по группе после перевода находил пустоту — каникулярное задание
  // выглядело потерянным. Возвращаем { studentId → программа }.
  async getCurrentIndividualPrograms(studentIds = [], { now = new Date() } = {}) {
    const ids = [...new Set(studentIds.filter(Boolean))];
    if (!ids.length) return {};
    try {
      const rows = await getFullListByOr(
        'study_programs', 'student', ids,
        { sort: '-created' },
        { extraFilter: 'campaign = ""' },
      );
      const byStudent = new Map();
      for (const p of rows) {
        if (!byStudent.has(p.student)) byStudent.set(p.student, []);
        byStudent.get(p.student).push(p);
      }
      const out = {};
      for (const [sid, list] of byStudent) {
        const cur = pickCurrentProgram(list, new Map(), now, { drafts: true });
        if (cur) out[sid] = cur.program;
      }
      return out;
    } catch (error) {
      console.error('Error fetching current individual programs:', error);
      return {};
    }
  },

  // Программа конкретного ученика в рамках кампании. null если нет.
  async getStudyProgramForCampaign(studentId, campaignId, { strict = false } = {}) {
    try {
      const list = await pb.collection('study_programs').getList(1, 1, {
        filter: `student = "${escapeFilter(studentId)}" && campaign = "${escapeFilter(campaignId)}"`,
        sort: '-created',
      });
      return list.items[0] || null;
    } catch (error) {
      console.error('Error fetching campaign program for student:', error);
      if (strict) throw error;
      return null;
    }
  },

  async createStudyProgram(data) {
    const owner = pb.authStore.model?.id;
    const rec = await pb.collection('study_programs').create({ owner, season: 'summer', ...data });
    _logAudit('create', 'study_programs', rec.id, rec.title || rec.id);
    return rec;
  },

  async updateStudyProgram(id, data) {
    return pb.collection('study_programs').update(id, data);
  },

  async deleteStudyProgram(id) {
    let summary = id;
    try { const rec = await pb.collection('study_programs').getOne(id); summary = rec.title || id; } catch { /* noop */ }
    await pb.collection('study_programs').delete(id); // items уходят каскадом
    _logAudit('delete', 'study_programs', id, summary);
    return true;
  },

  // ── study_program_items ──
  async getProgramItems(programId, { strict = false } = {}) {
    try {
      return await pb.collection('study_program_items').getFullList({
        filter: `program = "${escapeFilter(programId)}"`,
        sort: 'order',
        expand: 'topic,session',
      });
    } catch (error) {
      console.error('Error fetching program items:', error);
      if (strict) throw error;
      return [];
    }
  },

  // Перед удалением пунктов (summer/programRemoval.js): все выдачи их работ и
  // все пункты программ, которые ссылаются на их выдачи. 🚨 Ошибку бросает.
  async getProgramRemovalContext({ workIds = [], sessionIds = [] } = {}) {
    const opts = { fields: 'id,work,groups', requestKey: null };
    const [byWork, byId, linked] = await Promise.all([
      getFullListByOr('work_sessions', 'work', workIds, opts),
      getFullListByOr('work_sessions', 'id', sessionIds, opts),
      getFullListByOr('study_program_items', 'session', sessionIds, { fields: 'id,session', requestKey: null }),
    ]);
    const sessions = [...new Map([...byWork, ...byId].map((s) => [s.id, s])).values()];
    return { sessions, linked };
  },

  // Работы, созданные каникулярными программами (по одной на ученика и тему):
  // в выборе работы для урока они уходят в свой раздел. По названию их не
  // узнать («Каникулы · …», «Лето · …») — признак берётся из пунктов программ.
  async getProgramWorkIds() {
    try {
      const items = await pb.collection('study_program_items').getFullList({
        fields: 'params', batch: 500, requestKey: null,
      });
      return new Set(items.map((it) => it.params?.workId).filter(Boolean));
    } catch (error) {
      console.error('Error fetching program work ids:', error);
      return new Set();
    }
  },

  async createProgramItem(data) {
    return pb.collection('study_program_items').create(data);
  },

  async updateProgramItem(id, data) {
    return pb.collection('study_program_items').update(id, data);
  },

  async deleteProgramItem(id) {
    return pb.collection('study_program_items').delete(id);
  },
};
