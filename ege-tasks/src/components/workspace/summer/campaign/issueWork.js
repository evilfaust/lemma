// Выдать одну работу или тест сразу нескольким ученикам кампании (v3.9.632).
//
// Каждому — своя выдача и свой пункт программы, как у «Добавить работу» в
// программе ученика: результаты личные, срок — у этапа. Общая для всего класса
// работа — это блок общего задания, не сюда.

import { campaignRange } from '../../../../shared/utils/vacationProgram';

/** pick = { kind: 'work' | 'test', id, title } */
const sameSource = (item, pick) => (pick.kind === 'test'
  ? item.params?.mcTestId === pick.id
  : item.params?.workId === pick.id);

/** У кого эта работа в программе уже есть → Set id учеников. */
export function alreadyIssued({ programs = {}, items = [], pick }) {
  if (!pick) return new Set();
  const programsWith = new Set(items.filter((it) => sameSource(it, pick)).map((it) => it.program));
  return new Set(Object.entries(programs).filter(([, p]) => programsWith.has(p.id)).map(([studentId]) => studentId));
}

/**
 * Программа ученика в кампании; нет — создаёт. Без программы ученик не видит
 * и общего задания. strict — сбой чтения не «программы нет», иначе у ученика
 * стало бы две.
 */
export async function ensureProgram(api, { student, campaign }) {
  const existing = await api.getStudyProgramForCampaign(student.id, campaign.id, { strict: true });
  if (existing) return { program: existing, created: false };
  const { startDate, endDate } = campaignRange(campaign);
  const program = await api.createStudyProgram({
    student: student.id, group: campaign.group || null, campaign: campaign.id,
    title: `Каникулярное задание · ${student.name}`,
    year: Number(String(startDate).slice(0, 4)), season: 'summer', exam_type: 'ege_base',
    config: { startDate, endDate }, status: 'issued',
  });
  return { program, created: true };
}

async function issueToOne(api, { student, campaign, week, pick, title, note }) {
  // Состояние на экране могло устареть: программу и пункты читаем заново.
  const { program, created } = await ensureProgram(api, { student, campaign });
  const items = created ? [] : await api.getProgramItems(program.id, { strict: true });
  if (items.some((it) => sameSource(it, pick))) return 'skipped';
  const extra = { is_open: true, student_title: title };
  const session = pick.kind === 'test'
    ? await api.createMCTestSession(pick.id, extra)
    : await api.createSession({ work: pick.id, ...extra });
  try {
    await api.createProgramItem({
      program: program.id, order: items.reduce((m, it) => Math.max(m, it.order ?? 0), -1) + 1,
      block_type: 'custom', title, session: session.id, status: 'issued',
      params: {
        week,
        ...(pick.kind === 'test' ? { mcTestId: pick.id } : { workId: pick.id }),
        // Работу выбрал учитель — удаление пункта её не тронет (programRemoval.js).
        ownWork: false,
        ...(note ? { description: note } : {}),
        attachments: [],
      },
    });
  } catch (error) {
    // Выдача без пункта ученику не видна — не оставляем её висеть.
    await api.deleteSession(session.id).catch(() => {});
    throw error;
  }
  return 'issued';
}

/**
 * По одному: параллельно два запроса могли бы завести ученику две программы.
 * Ошибка одного не останавливает остальных.
 */
async function forEachStudent(students, run, onProgress) {
  const res = { issued: [], skipped: [], failed: [] };
  let done = 0;
  for (const student of students) {
    try {
      res[await run(student)].push(student);
    } catch {
      res.failed.push(student);
    }
    done += 1;
    onProgress?.(done, students.length);
  }
  return res;
}

/** → { issued: student[], skipped: student[], failed: student[] } */
export function issueToStudents(api, { students = [], onProgress, ...rest }) {
  return forEachStudent(students, (student) => issueToOne(api, { student, ...rest }), onProgress);
}

/** Пустые программы тем, у кого их нет: без программы не видно и общего задания. */
export function openForStudents(api, { students = [], campaign }) {
  return forEachStudent(students, async (student) => (
    (await ensureProgram(api, { student, campaign })).created ? 'issued' : 'skipped'
  ));
}
