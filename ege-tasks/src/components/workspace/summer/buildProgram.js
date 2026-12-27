import { api } from '../../../shared/services/pocketbase';
import { WEAK_STATUS } from '../../../shared/utils/weaknessProfile';
import { summerWeeks } from '../../../shared/utils/summerWeeks';
import { loadRemovalPlan, runRemoval } from './programRemoval';

// Сборка индивидуальной летней программы из профиля слабостей.
//
// Модель — доска по периодам: у каждого элемента есть params.week — номер этапа
// кампании или недели (vacationStages.js).
// «Собрать программу» авто-распределяет слабые ЭКЗАМЕНАЦИОННЫЕ темы (алгебра/геометрия)
// по неделям — по отдельной работе+адресной сессии на тему. Устный счёт, тригонометрию
// и любые доп. работы учитель добавляет вручную (см. addExistingWorkItem/generateWorkItem):
// либо выбирает существующую работу, либо генерит из БАНКА по теме (без создания
// новых задач — переиспользуем имеющиеся). params.ownWork — чья работа в пункте:
// true — собрана программой, false — выбрана учителем (удалять её нельзя).

const WEAK = new Set([WEAK_STATUS.RED, WEAK_STATUS.AMBER]);

function weakTopicsBySection(profile, section, max) {
  const list = profile.filter((p) => p.section === section && p.topicId && WEAK.has(p.status));
  return max ? list.slice(0, max) : list;
}

function topicLabel(topic) {
  if (!topic) return 'тема';
  return topic.ege_number ? `№${topic.ege_number} — ${topic.title || ''}`.trim() : (topic.title || 'тема');
}

// Одна тема → работа + вариант + адресная сессия. null, если в банке нет задач.
// Созданная работа сразу попадает в created — чтобы убрать её, если сборка сорвётся.
async function buildTopicSession({ student, topicId, label, perTopic, gradeNum, blockTitle, created }) {
  const tasks = await api.getRandomTasks(perTopic, { topic: topicId }, { strict: true });
  if (!tasks.length) return null;
  const taskIds = tasks.map((t) => t.id);
  const work = await api.createWork({ title: `${blockTitle} · ${label} · ${student.name}`, class: gradeNum });
  created.push(work.id);
  await api.createVariant({
    work: work.id, number: 1, tasks: taskIds,
    order: taskIds.map((id, i) => ({ taskId: id, position: i })),
  });
  const session = await api.createSession({
    work: work.id, is_open: true, student_title: `${blockTitle} · ${label}`,
  });
  return { workId: work.id, sessionId: session.id, taskIds };
}

/** Пункт собран по слабой теме — его «Пересобрать» заменяет. Остальные добавил учитель. */
export function isAutoItem(item) {
  return item?.params?.perTopic != null;
}

/**
 * Собрать (или пересобрать) программу ученика по слабым темам.
 *
 * Порядок важен (v3.9.631): сначала целиком готовим новое, и только потом
 * убираем старое. Раньше старые работы с результатами удалялись первыми, и при
 * пустом профиле или обрыве связи ученик оставался с пустой программой.
 * Заменяются только пункты, собранные по слабым темам; работы, добавленные
 * учителем вручную, остаются. Собирать не из чего — старое не трогаем.
 *
 * onlyIfEmpty — для «Собрать всем»: у программы уже есть пункты → ничего не
 * делать (список на странице мог устареть).
 *
 * weekNumbers — в какие этапы (недели) раскладывать; нет — все недели по датам.
 *
 * → { program, items, kept }
 *   items — новые пункты; kept: null | 'has-items' | 'nothing-to-build' —
 *   почему программа с пунктами осталась как была.
 * Ошибка чтения или создания пробрасывается, созданное до неё убирается.
 */
export async function assembleSummerProgram({
  student, profile, config, group, year, examType = 'ege_base', topicsById = new Map(), campaignId = null, onlyIfEmpty = false,
  weekNumbers = null,
}) {
  const gradeNum = Number(group?.grade) || 10;
  const blocks = config?.blocks || {};
  const slots = weekNumbers?.length
    ? weekNumbers
    : Array.from({ length: Math.max(1, summerWeeks(config?.startDate, config?.endDate).length || 9) }, (_, i) => i + 1);

  // 1. Что есть сейчас: программа по кампании или текущая без кампании
  //    (по датам, а не по сезону/году — то же правило, что у редактора).
  //    strict: сбой чтения нельзя принять за «программы нет» — была бы вторая.
  let program = campaignId
    ? await api.getStudyProgramForCampaign(student.id, campaignId, { strict: true })
    : (await api.getCurrentStudyProgram(student.id, { individualOnly: true, strict: true }))?.program || null;
  const old = program ? await api.getProgramItems(program.id, { strict: true }) : [];
  if (onlyIfEmpty && old.length) return { program, items: [], kept: 'has-items' };

  const replaced = old.filter(isAutoItem);
  const removal = await loadRemovalPlan(api, replaced);

  // 2. Готовим новое. Старые пункты пока на месте.
  const created = [];     // работы
  const items = [];       // пункты
  try {
    const examEntries = [];
    const collectExam = async (section, cfg, blockType, blockTitle) => {
      if (!cfg?.enabled) return;
      const weak = weakTopicsBySection(profile, section, cfg.maxTopics);
      for (const w of weak) {
        const label = topicLabel(topicsById.get(w.topicId));
        const res = await buildTopicSession({
          student, topicId: w.topicId, label, perTopic: cfg.perTopic || 4, gradeNum, blockTitle, created,
        });
        examEntries.push({ blockType, topicId: w.topicId, label, res, perTopic: cfg.perTopic || 4 });
      }
    };
    await collectExam('Алгебра', blocks.algebra, 'algebra', 'Каникулы · Алгебра');
    await collectExam('Геометрия', blocks.geometry, 'geometry', 'Каникулы · Геометрия');

    if (old.length && !examEntries.some((e) => e.res)) {
      return { program, items: [], kept: 'nothing-to-build' };
    }

    const progData = {
      student: student.id,
      group: group?.id || null,
      title: `Каникулярное задание · ${student.name}`,
      year, season: 'summer', exam_type: examType,
      // Файлы недель и доп. задание живут в том же config — не терять их.
      config: { ...(program?.config || {}), ...config },
      profile_snapshot: profile, status: 'issued',
      ...(campaignId ? { campaign: campaignId } : {}),
    };
    if (program) {
      program = { ...program, ...(await api.updateStudyProgram(program.id, progData)) };
    } else {
      program = await api.createStudyProgram(progData);
    }

    // Раскладываем по этапам (неделям), после оставшихся пунктов.
    const perWeek = Math.max(1, Math.ceil(examEntries.length / slots.length));
    let order = old.reduce((m, it) => Math.max(m, it.order ?? 0), -1) + 1;
    for (let i = 0; i < examEntries.length; i++) {
      const e = examEntries[i];
      const week = slots[Math.min(slots.length - 1, Math.floor(i / perWeek))];
      const rec = await api.createProgramItem({
        program: program.id, order: order++,
        block_type: e.blockType, topic: e.topicId, title: e.label,
        session: e.res?.sessionId || null,
        params: { week, perTopic: e.perTopic, workId: e.res?.workId || null, ownWork: true, attachments: [] },
        status: e.res ? 'issued' : 'planned',
      });
      items.push(rec);
    }
  } catch (error) {
    for (const it of items) await api.deleteProgramItem(it.id).catch(() => {});
    for (const id of created) await api.deleteWork(id).catch(() => {});
    throw error;
  }

  // 3. Новое готово — убираем то, что оно заменило.
  for (const it of replaced) await api.deleteProgramItem(it.id);
  await runRemoval(api, removal);

  return { program, items, kept: null };
}

// Следующий order для нового элемента (вызовы add* идут из редактора).
async function nextOrder(programId) {
  const items = await api.getProgramItems(programId);
  return items.reduce((m, it) => Math.max(m, it.order ?? 0), -1) + 1;
}

// Добавить в неделю СУЩЕСТВУЮЩУЮ работу: своя адресная сессия + элемент программы.
export async function addExistingWorkItem({ programId, week, work, blockType = 'custom' }) {
  const session = await api.createSession({
    work: work.id, is_open: true, student_title: work.title || 'Работа',
  });
  return api.createProgramItem({
    program: programId, order: await nextOrder(programId),
    block_type: blockType, topic: work.topic || null, title: work.title || 'Работа',
    session: session.id,
    params: { week, workId: work.id, ownWork: false, attachments: [] },
    status: 'issued',
  });
}

// Добавить в неделю работу, СГЕНЕРИРОВАННУЮ из БАНКА по фильтрам (без создания новых задач).
// filters: { exam_type?, topic?, subtopic?, difficulty? } — передаётся в getRandomTasks.
export async function generateWorkItem({ programId, week, student, gradeNum, filters = {}, count, title, blockType = 'custom' }) {
  const tasks = await api.getRandomTasks(count || 8, filters);
  if (!tasks.length) return null;
  const taskIds = tasks.map((t) => t.id);
  const work = await api.createWork({ title: `${title} · ${student.name}`, class: gradeNum });
  await api.createVariant({
    work: work.id, number: 1, tasks: taskIds,
    order: taskIds.map((id, i) => ({ taskId: id, position: i })),
  });
  const session = await api.createSession({
    work: work.id, is_open: true, student_title: title,
  });
  return api.createProgramItem({
    program: programId, order: await nextOrder(programId),
    block_type: blockType, topic: filters.topic || null, title,
    session: session.id,
    params: { week, workId: work.id, ownWork: true, attachments: [] },
    status: 'issued',
  });
}
