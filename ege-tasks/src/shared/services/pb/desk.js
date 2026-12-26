import { pb, currentTeacher } from './client.js';
import { getFullListByOr } from './chunked.js';
import { mapLimit } from '../../utils/mapLimit.js';

// «Сегодня» учителя (v3.9.616). Ошибки здесь НЕ превращаются в []: пустой
// ответ страница читает как «всё закрыто», а это неправда.
export const deskApi = {
  /**
   * Ручные колонки журнала моих классов с даты `from` (YYYY-MM-DD) + всё, что
   * нужно, чтобы найти в них пустые клетки (utils/todayDesk.journalGaps).
   * Фильтр по классу явный: superadmin'у правила отдали бы журналы всей школы.
   * Скрытый «Итог» тоже нужен: он закрывает части своего экзамена.
   */
  async getDeskJournal(from) {
    const t = currentTeacher();
    if (!t) return { columns: [], marks: [], attendance: [], rosters: new Map(), groups: new Map() };
    const all = await pb.collection('journal_columns').getFullList({
      filter: `(source = "manual" || source = "") && (hidden = false || role = "total") && date >= "${from}" && `
        + `(group.owner = "${t.id}" || group.co_teachers.id ?= "${t.id}")`,
      sort: '-date',
      expand: 'group,block',
      fields: 'id,title,date,group,lesson,hidden,ref,block,role,expand.block.id,expand.block.title,expand.block.kind,'
        + 'expand.group.id,expand.group.name,expand.group.color,expand.group.kind',
      requestKey: null,
    });
    // Колонка домашнего теста заполняется сама — пробелов в ней не бывает.
    const columns = all.filter((c) => c.ref?.type !== 'daily_test');
    const groups = new Map(columns.map((c) => [c.group, c.expand?.group]).filter(([, g]) => g));
    const lessonIds = [...new Set(columns.map((c) => c.lesson).filter(Boolean))];
    const ids = [...groups.keys()];
    const [marks, attendance, { results, errors }] = await Promise.all([
      getFullListByOr('journal_marks', 'col', columns.map((c) => c.id), { fields: 'id,col,student,value', requestKey: null }),
      getFullListByOr('lesson_attendance', 'lesson', lessonIds, { fields: 'id,lesson,student,status', requestKey: null }),
      mapLimit(ids, 4, (id) => (groups.get(id).kind === 'course'
        ? this.getCourseStudents(id, { strict: true })
        : this.getStudentsByGroup(id, { strict: true }))),
    ]);
    if (errors.length) throw errors[0].error;
    return { columns, marks, attendance, groups, rosters: new Map(ids.map((id, i) => [id, results[i]])) };
  },

  /** Сданные с `since` (ISO) попытки по МОИМ выдачам — и у superadmin'а только его. */
  async getFreshAttempts(since) {
    const t = currentTeacher();
    if (!t) return [];
    return pb.collection('attempts').getFullList({
      filter: `submitted_at >= "${since.replace('T', ' ')}" && session.owner = "${t.id}" `
        + '&& (status = "submitted" || status = "corrected")',
      sort: '-submitted_at',
      expand: 'session.work,session.mc_test,session.trig_mc_test,student.teaching_group',
      fields: 'id,session,student,student_name,status,score,total,submitted_at,drill_answers,remediation,'
        + 'expand.session.id,expand.session.work,expand.session.mc_test,expand.session.student_title,'
        + 'expand.session.expand.work.title,expand.session.expand.mc_test.title,expand.session.expand.trig_mc_test.title,'
        + 'expand.student.id,expand.student.expand.teaching_group.id,expand.student.expand.teaching_group.name,'
        + 'expand.student.expand.teaching_group.color',
      requestKey: null,
    });
  },

  /** Верно/неверно по заданиям этих попыток. */
  async getFreshAnswers(attemptIds) {
    return getFullListByOr('attempt_answers', 'attempt', attemptIds, {
      expand: 'task', fields: 'id,attempt,task,is_correct,expand.task.code', requestKey: null,
    });
  },
};
