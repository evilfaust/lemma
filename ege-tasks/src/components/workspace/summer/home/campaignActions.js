// Действия главной «Каникулярных заданий»: статус и новое задание на основе
// прежнего. Без React: api приходит параметром.

import dayjs from 'dayjs';
import { classSessionPatches } from '../../../../shared/utils/vacationProgram';
import { moveStages, seasonOf } from './homeModel';

const uid = () => Math.random().toString(36).slice(2, 10);

/**
 * Сменить статус. Вместе с ним — назначение общих работ классу: в черновике их
 * у учеников быть не должно. Задание читаем заново: список мог быть открыт давно.
 * → { campaign, sessionsFailed }
 */
export async function changeCampaignStatus(api, id, status) {
  const fresh = await api.getCampaign(id);
  const updated = await api.updateCampaign(id, { status });
  const patches = classSessionPatches(fresh.template_config?.blocks, {
    from: fresh.status, to: status, groupId: fresh.group,
  });
  const res = await Promise.allSettled(patches.map(({ id: sid, groups }) => api.updateSession(sid, { groups })));
  return {
    campaign: { ...fresh, ...updated, expand: fresh.expand },
    sessionsFailed: res.some((r) => r.status === 'rejected'),
  };
}

/** Общие работы для другого класса: содержание то же, выдачи — свои. */
async function copyBlocks(api, blocks, created) {
  const out = [];
  for (const b of blocks || []) {
    let sessionId = null;
    if (b.work_id || b.mc_test_id) {
      // Без класса: задание — черновик, назначит выдача (classSessionPatches).
      const extra = { is_open: true, student_title: b.title || b.work_title || '', groups: [] };
      const session = b.mc_test_id
        ? await api.createMCTestSession(b.mc_test_id, extra)
        : await api.createSession({ work: b.work_id, ...extra });
      sessionId = session.id;
      created.push(sessionId);
    }
    out.push({ ...b, id: uid(), session_id: sessionId, class_session: !!sessionId });
  }
  return out;
}

/**
 * Создать задание-черновик. base — прежнее задание: берём этапы, общие работы и
 * ссылки. Личные работы учеников не копируются: они собраны под их темы.
 * Не вышло — созданные по дороге выдачи убираем.
 */
export async function createCampaignFrom(api, { title, group, startDate, endDate, deadline, instructions, base = null }) {
  const stages = base ? moveStages(base, { startDate, endDate }) : [];
  if (stages === null) throw new Error('stages-dont-fit');
  const sessions = [];
  try {
    const blocks = await copyBlocks(api, base?.template_config?.blocks, sessions);
    return await api.createCampaign({
      title,
      group,
      instructions: instructions || '',
      season: seasonOf(startDate, endDate),
      year: dayjs(startDate).year(),
      deadline: deadline ? dayjs(deadline).endOf('day').toISOString() : null,
      template_config: { startDate, endDate, blocks, ...(stages.length ? { stages } : {}) },
    });
  } catch (e) {
    await Promise.allSettled(sessions.map((id) => api.deleteSession(id)));
    throw e;
  }
}
