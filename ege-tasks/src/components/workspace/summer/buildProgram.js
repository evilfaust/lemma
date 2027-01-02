import { api } from '../../../shared/services/pocketbase';
import { summerWeeks } from '../../../shared/utils/summerWeeks';
import { canPractice, isWeak, practiceTopics, byDifficulty } from './practicePick';
import { createPicker, loadTakenTaskIds } from './practiceSource';
import { workFolderFields } from '../../../utils/workFolders';
import { personalWorkTitle } from './personalWork';
import { titleForStudent } from '../../../shared/utils/personalTitle';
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

const BLOCK_TITLE = { algebra: 'Алгебра', geometry: 'Геометрия' };

/**
 * Работа из готовых задач + личная выдача. about — о чём работа, для названия
 * у учителя; ученик видит studentTitle, без своей фамилии. folder — путь папки.
 * Созданная работа сразу попадает в created — чтобы убрать её, если сборка сорвётся.
 */
async function createPersonalWork({ student, tasks, about, studentTitle, folder, gradeNum, created = [] }) {
  const taskIds = tasks.map((t) => t.id);
  const work = await api.createWork({ title: personalWorkTitle(student, about), class: gradeNum, ...workFolderFields(folder) });
  created.push(work.id);
  await api.createVariant({
    work: work.id, number: 1, tasks: taskIds,
    order: taskIds.map((id, i) => ({ taskId: id, position: i })),
  });
  const session = await api.createSession({ work: work.id, is_open: true, student_title: studentTitle });
  return { workId: work.id, sessionId: session.id, taskIds };
}

/**
 * Что собирать: по работе на тему или одна на этап.
 * → [{ week, blockType, topicId, title, about, picks }]
 */
function planWorks({ entries, slots, perWeekNames, single }) {
  const perSlot = Math.max(1, Math.ceil(entries.length / slots.length));
  const placed = entries.map((e, i) => ({ ...e, week: slots[Math.min(slots.length - 1, Math.floor(i / perSlot))] }));
  if (!single) {
    return placed.map((e) => ({
      week: e.week, blockType: e.block, topicId: e.topicId, title: e.label, about: `${BLOCK_TITLE[e.block]} · ${e.label}`, picks: e.picks,
    }));
  }
  return [...new Set(placed.map((e) => e.week))].map((week) => {
    return {
      week, blockType: 'custom', topicId: null, title: 'Личная работа',
      about: perWeekNames?.get(week) || '',
      picks: byDifficulty(placed.filter((e) => e.week === week).flatMap((e) => e.picks)),
    };
  });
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
 * history — что ученик решал (practicePick.answerHistory); commonBlocks — общие
 * задания класса: их задачи второй раз не даём; pools — кэш задач тем на класс.
 * folder — папка «Моих работ» (personalWork.loadPersonalFolder).
 * config.single — одна работа на этап вместо отдельной на каждую тему.
 *
 * → { program, items, kept, similarFailed }
 *   items — новые пункты; kept: null | 'has-items' | 'nothing-to-build' —
 *   почему программа с пунктами осталась как была.
 * Ошибка чтения или создания пробрасывается, созданное до неё убирается.
 */
export async function assembleSummerProgram({
  student, profile, config, group, year, examType = 'ege_base', topicsById = new Map(), campaignId = null, onlyIfEmpty = false,
  weekNumbers = null, history = { seen: new Set(), mistakes: new Map() }, commonBlocks = [], pools, periodNames, folder = [],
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
  let similarFailed = false;
  try {
    const exclude = await loadTakenTaskIds({ blocks: commonBlocks, items: old.filter((it) => !isAutoItem(it)) });
    const picker = createPicker({ history, exclude, pools });
    const weak = practiceTopics({ profile, history, topicsById }).filter(isWeak);
    const entries = [];
    for (const block of ['algebra', 'geometry']) {
      const cfg = blocks[block];
      if (!cfg?.enabled) continue;
      for (const row of weak.filter((w) => w.block === block).slice(0, cfg.maxTopics || undefined)) {
        const picks = await picker.pick(row.topicId, cfg.perTopic || 4, entries.flatMap((e) => e.picks.map((p) => p.task)));
        if (picks.length) entries.push({ block, topicId: row.topicId, label: row.label, picks });
      }
    }
    similarFailed = picker.similarFailed;

    if (old.length && !entries.length) return { program, items: [], kept: 'nothing-to-build', similarFailed };

    const works = [];
    for (const plan of planWorks({ entries, slots, perWeekNames: periodNames, single: !!config?.single })) {
      works.push({ plan, res: await createPersonalWork({
        student, tasks: plan.picks.map((p) => p.task), about: plan.about, studentTitle: plan.title, folder, gradeNum, created,
      }) });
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

    // После оставшихся пунктов.
    let order = old.reduce((m, it) => Math.max(m, it.order ?? 0), -1) + 1;
    for (const { plan, res } of works) {
      items.push(await api.createProgramItem({
        program: program.id, order: order++,
        block_type: plan.blockType, topic: plan.topicId, title: plan.title,
        session: res.sessionId,
        params: { week: plan.week, perTopic: res.taskIds.length, workId: res.workId, ownWork: true, attachments: [] },
        status: 'issued',
      }));
    }
  } catch (error) {
    for (const it of items) await api.deleteProgramItem(it.id).catch(() => {});
    for (const id of created) await api.deleteWork(id).catch(() => {});
    throw error;
  }

  // 3. Новое готово — убираем то, что оно заменило.
  for (const it of replaced) await api.deleteProgramItem(it.id);
  await runRemoval(api, removal);

  return { program, items, kept: null, similarFailed };
}

// Следующий order для нового элемента (вызовы add* идут из редактора).
async function nextOrder(programId) {
  const items = await api.getProgramItems(programId, { strict: true });
  return items.reduce((m, it) => Math.max(m, it.order ?? 0), -1) + 1;
}

// Добавить в неделю СУЩЕСТВУЮЩУЮ работу: своя адресная сессия + элемент программы.
export async function addExistingWorkItem({ programId, week, work, blockType = 'custom' }) {
  const title = titleForStudent(work.title) || 'Работа';
  const session = await api.createSession({ work: work.id, is_open: true, student_title: title });
  return api.createProgramItem({
    program: programId, order: await nextOrder(programId),
    block_type: blockType, topic: work.topic || null, title,
    session: session.id,
    params: { week, workId: work.id, ownWork: false, attachments: [] },
    status: 'issued',
  });
}

/** Работа из подобранных задач → личная выдача и пункт программы. Сбой убирает созданное. */
export async function addPickedWorkItem({ programId, week, student, gradeNum, tasks, title, folder, description = '', topicId = null, blockType = 'custom' }) {
  const order = await nextOrder(programId);
  const created = [];
  try {
    const res = await createPersonalWork({ student, tasks, about: title, studentTitle: title, folder, gradeNum, created });
    return await api.createProgramItem({
      program: programId, order, block_type: blockType, topic: topicId, title, session: res.sessionId,
      params: { week, workId: res.workId, ownWork: true, attachments: [], ...(description ? { description } : {}) },
      status: 'issued',
    });
  } catch (error) {
    for (const id of created) await api.deleteWork(id).catch(() => {});
    throw error;
  }
}

// Добавить в неделю работу из БАНКА по фильтрам (без создания новых задач).
// filters: { exam_type?, topic?, subtopic?, difficulty? } — передаётся в getRandomTasks.
// avoid — Set id: решённые раньше и занятые другими работами программы.
export async function generateWorkItem({ filters = {}, count, avoid = new Set(), ...rest }) {
  const need = count || 8;
  const found = await api.getRandomTasks(Infinity, filters, { strict: true });
  const tasks = byDifficulty(found.filter((t) => canPractice(t) && !avoid.has(t.id)).slice(0, need).map((task) => ({ task }))).map((p) => p.task);
  if (!tasks.length) return null;
  return addPickedWorkItem({ ...rest, tasks, topicId: filters.topic || null });
}
