import { pb, _logAudit, withOwner, andOwner, currentTeacher } from './client.js';
import { getFullListByOr } from './chunked.js';
import { PB_BASE_URL } from '../pocketbaseUrl';
import { shuffleArray } from '../../utils/shuffle';
import { escapeFilter } from '../../utils/escapeFilter';
import { mapLimit } from '../../utils/mapLimit.js';
import { assignmentProgress, assignmentReviewed } from '../../../utils/assignmentAttention';

const assignmentProjection = {
  expand: 'work,mc_test,trig_mc_test,groups',
  fields: 'id,owner,deadline,reviewed_deadline,is_open,strict_deadline,student_title,groups,'
    + 'expand.work.title,expand.mc_test.title,expand.trig_mc_test.title,'
    + 'expand.groups.id,expand.groups.name,expand.groups.kind',
};

export const sessionsApi = {
  async getDeadlineAssignments() {
    return pb.collection('work_sessions').getFullList({
      ...assignmentProjection, filter: andOwner('deadline != ""'), sort: 'deadline',
    });
  },

  async getAssignment(id) {
    return pb.collection('work_sessions').getFirstListItem(
      andOwner(`id = "${escapeFilter(id)}"`), assignmentProjection,
    );
  },

  async getAssignmentProgress(sessions) {
    const groups = new Map(sessions.flatMap((s) => (s.expand?.groups || []).map((g) => [g.id, g])));
    const groupIds = [...new Set(sessions.flatMap((s) => s.groups || []))];
    const [attempts, { results }] = await Promise.all([
      getFullListByOr('attempts', 'session', sessions.map((s) => s.id), {
        fields: 'id,session,student,student_name,status',
      }),
      mapLimit(groupIds, 4, (id) => {
        const group = groups.get(id);
        if (!group) throw new Error('Группа недоступна');
        return group.kind === 'course'
          ? this.getCourseStudents(id, { strict: true })
          : this.getStudentsByGroup(id, { strict: true });
      }),
    ]);
    const rosters = new Map(groupIds.map((id, i) => [id, results[i]]));
    const bySession = new Map(sessions.map((s) => [s.id, []]));
    for (const attempt of attempts) bySession.get(attempt.session)?.push(attempt);
    return new Map(sessions.map((s) => {
      const assigned = (s.groups || []).map((id) => rosters.get(id));
      const progress = assigned.includes(undefined) ? null : assignmentProgress(assigned.flat(), bySession.get(s.id));
      return [s.id, progress];
    }));
  },

  async setAssignmentReviewed(session, reviewed) {
    const value = reviewed ? session.deadline : '';
    const updated = await this.updateSession(session.id, { reviewed_deadline: value });
    if (typeof updated.reviewed_deadline !== 'string'
      || (value ? !assignmentReviewed({ ...updated, deadline: value }) : updated.reviewed_deadline !== '')) {
      throw new Error('Отметка недоступна. Требуется обновление базы.');
    }
    _logAudit('update', 'work_sessions', session.id, reviewed ? 'Итоги разобраны' : 'Возврат в очередь внимания');
    return updated;
  },

  // Для назначения нужны только сведения о выдаче и названия. Содержимое
  // тестов (и правильные ответы из mc_tests.variants) здесь не запрашиваем.
  async getAssignableSessions() {
    return pb.collection('work_sessions').getFullList({
      filter: andOwner('work != "" || mc_test != ""'),
      sort: '-created', expand: 'work,mc_test',
      fields: 'id,owner,groups,is_open,deadline,student_title,created,work,mc_test,'
        + 'expand.work.title,expand.mc_test.title',
    });
  },

  async getGroupTestSessions(groupIds, { since = null } = {}) {
    return getFullListByOr('work_sessions', 'groups.id', groupIds, {
      sort: '-created', expand: 'work,mc_test',
      fields: 'id,owner,groups,is_open,deadline,student_title,created,work,mc_test,'
        + 'expand.work.title,expand.mc_test.title',
    }, {
      op: '?=',
      extraFilter: andOwner(since ? `created >= "${escapeFilter(since)}" && work != ""` : ''),
    });
  },

  // Ошибку чтения нельзя превращать в []: это ошибочно пометит весь класс
  // как «не приступали» и попадёт в сообщение учителя.
  async getGroupTestAttempts(sessionId) {
    return pb.collection('attempts').getFullList({
      filter: `session = "${escapeFilter(sessionId)}"`,
      fields: 'id,student,student_name,status', requestKey: null,
    });
  },

  async setSessionGroups(sessionId, groups) {
    const session = await pb.collection('work_sessions').getOne(sessionId);
    const teacher = currentTeacher();
    if (!teacher || teacher.role === 'viewer' || (session.owner && session.owner !== teacher.id && teacher.role !== 'superadmin')) {
      throw new Error('Назначать тест может его автор');
    }
    const ids = [...new Set(groups.filter(Boolean))];
    const updated = await pb.collection('work_sessions').update(sessionId, { groups: ids });
    if (!Array.isArray(updated.groups) || updated.groups.length !== ids.length || ids.some((id) => !updated.groups.includes(id))) {
      throw new Error('Не удалось сохранить группы: требуется миграция 1789600000');
    }
    _logAudit('update', 'work_sessions', sessionId, `Группы теста: ${ids.join(', ') || 'назначение снято'}`);
    return updated;
  },

  // Операторы PB сохраняют назначения другим классам при параллельной работе.
  async assignSessionToGroup(sessionId, groupId, assigned = true) {
    const session = await pb.collection('work_sessions').getOne(sessionId);
    const teacher = currentTeacher();
    if (!teacher || teacher.role === 'viewer' || (session.owner && session.owner !== teacher.id && teacher.role !== 'superadmin')) {
      throw new Error('Назначать тест может его автор');
    }
    const updated = await pb.collection('work_sessions').update(sessionId, { [assigned ? 'groups+' : 'groups-']: [groupId] });
    if (!Array.isArray(updated.groups) || updated.groups.includes(groupId) !== assigned) {
      throw new Error('Не удалось сохранить назначение: требуется миграция 1789600000');
    }
    _logAudit('update', 'work_sessions', sessionId, `${assigned ? 'Назначен группе' : 'Снято назначение группе'} ${groupId}`);
    return updated;
  },

  // ============ СЕССИИ ВЫДАЧИ (WORK SESSIONS) ============

  async createSession(data) {
    try {
      const fields = data.work ? { achievements_enabled: true, ...data } : data;
      return await pb.collection('work_sessions').create(withOwner(fields));
    } catch (error) {
      console.error('Error creating session:', error);
      throw error;
    }
  },

  // strict — ошибку бросает: «нет связи» нельзя показывать ученику как «работа не найдена».
  async getSession(id, { strict = false } = {}) {
    try {
      return await pb.collection('work_sessions').getOne(id, {
        expand: 'work',
      });
    } catch (error) {
      console.error('Error fetching session:', error);
      if (strict) throw error;
      return null;
    }
  },

  // Главная выдача работы: где больше попыток, затем самая новая; null — работу
  // не выдавали. 🚨 Ошибку чтения бросает: «не прочиталось» нельзя принимать за
  // «выдачи нет» — вызывающий создал бы вторую.
  async getSessionByWork(workId) {
    const records = await this.getSessionsByWork(workId, { strict: true });
    if (records.length < 2) return records[0] || null;
    const attempts = await this.getAttemptsBySessions(records.map(r => r.id));
    const count = {};
    for (const attempt of attempts) count[attempt.session] = (count[attempt.session] || 0) + 1;
    return [...records].sort((x, y) => (count[y.id] || 0) - (count[x.id] || 0)
      || new Date(y.created) - new Date(x.created))[0];
  },

  async getSessionsByWork(workId, { strict = false } = {}) {
    try {
      return await pb.collection('work_sessions').getFullList({
        filter: `work = "${escapeFilter(workId)}"`,
        sort: '-created',
      });
    } catch (error) {
      console.error('Error fetching sessions by work:', error);
      if (strict) throw error;
      return [];
    }
  },

  // Список работ у учителя доходит до сотен — одним OR-фильтром такой запрос
  // не проходит (400 от PB / 414 от nginx, в браузере видно как ошибку CORS),
  // поэтому идём кусками через getFullListByOr.
  async getSessionsByWorks(workIds = [], { strict = false } = {}) {
    try {
      const records = await getFullListByOr('work_sessions', 'work', workIds, {
        fields: 'id,work,created,is_open,results_hidden,max_attempts',
      });
      return records.sort((a, b) => new Date(b.created) - new Date(a.created));
    } catch (error) {
      console.error('Error fetching sessions by works:', error);
      if (strict) throw error;
      return [];
    }
  },

  async getAttemptsForHeatmap(sessionIds) {
    return getFullListByOr('attempts', 'session', sessionIds, {
      fields: 'id,session,student,student_name,status,score,total,submitted_at,created',
    }, { extraFilter: '(status = "submitted" || status = "corrected")' });
  },

  async updateSession(id, data) {
    try {
      const updated = await pb.collection('work_sessions').update(id, data);
      if ('strict_deadline' in data && updated.strict_deadline !== data.strict_deadline) {
        throw new Error('Не удалось сохранить строгий срок: требуется миграция 1789800000');
      }
      if ('allow_remediation' in data && updated.allow_remediation !== data.allow_remediation) {
        throw new Error('Не удалось сохранить РНО: требуется обновление сервера');
      }
      const changes = [];
      if ('allow_remediation' in data) changes.push(data.allow_remediation ? 'РНО разрешена' : 'РНО отключена');
      if ('deadline' in data) changes.push(updated.deadline ? `Срок сдачи: ${updated.deadline}` : 'Срок сдачи снят');
      if ('is_open' in data) changes.push(updated.is_open ? 'Приём открыт' : 'Приём закрыт');
      if (changes.length) _logAudit('update', 'work_sessions', id, changes.join(' · '));
      return updated;
    } catch (error) {
      console.error('Error updating session:', error);
      throw error;
    }
  },

  // Удалить одну выдачу: попытки уходят каскадом, работа и другие выдачи остаются.
  async deleteSession(id) {
    await pb.collection('work_sessions').delete(id);
    _logAudit('delete', 'work_sessions', id, 'Выдача с результатами');
    return true;
  },

  // Выдачи по списку id — с работой/тестом (название для выгрузки) и
  // флагом results_hidden (v3.9.321).
  async getSessionsByIds(ids = [], { strict = false } = {}) {
    try {
      return await getFullListByOr('work_sessions', 'id', [...new Set(ids.filter(Boolean))], {
        expand: 'work,mc_test',
      });
    } catch (error) {
      console.error('Error fetching sessions by ids:', error);
      if (strict) throw error;
      return [];
    }
  },

  // Закрыть/открыть результаты выдач ученикам (v3.9.321). Без миграции
  // 1788500000 PocketBase молча пропускает неизвестное поле — это ловим по
  // ответу и сообщаем учителю, а не делаем вид, что результаты скрыты.
  async setSessionsResultsHidden(ids = [], hidden) {
    const updated = await Promise.all(
      [...new Set(ids.filter(Boolean))].map((id) => pb.collection('work_sessions').update(id, { results_hidden: !!hidden })),
    );
    if (updated.some((s) => !Object.prototype.hasOwnProperty.call(s, 'results_hidden'))) {
      const err = new Error('Поле results_hidden ещё не создано в базе (нужна миграция 1788500000)');
      err.code = 'NO_FIELD';
      throw err;
    }
    return updated;
  },

  // «Несколько попыток» сразу на все выдачи (v3.9.380): из «Результатов»
  // работы с несколькими выдачами и из строки урока. 0 — одна попытка.
  async setSessionsMaxAttempts(ids = [], maxAttempts = 0) {
    return Promise.all(
      [...new Set(ids.filter(Boolean))].map((id) => pb.collection('work_sessions').update(id, { max_attempts: maxAttempts })),
    );
  },

  // ============ ПОПЫТКИ УЧЕНИКОВ (ATTEMPTS) ============

  async createAttempt(data) {
    try {
      return await pb.collection('attempts').create(data);
    } catch (error) {
      console.error('Error creating attempt:', error);
      throw error;
    }
  },

  async getAttemptByDevice(sessionId, deviceId) {
    try {
      const records = await pb.collection('attempts').getFullList({
        filter: `session = "${escapeFilter(sessionId)}" && device_id = "${escapeFilter(deviceId)}"`,
        sort: '-created',
        expand: 'variant,achievement,unlocked_achievements',
      });
      return records.length > 0 ? records[0] : null;
    } catch (error) {
      console.error('Error fetching attempt by device:', error);
      return null;
    }
  },

  // strict — ошибку бросает: сбой чтения, принятый за «попыток нет», даёт ученику вторую.
  async getAttemptsByDevice(sessionId, deviceId, { strict = false } = {}) {
    try {
      return await pb.collection('attempts').getFullList({
        filter: `session = "${escapeFilter(sessionId)}" && device_id = "${escapeFilter(deviceId)}"`,
        expand: 'achievement,unlocked_achievements',
        sort: '-created',
      });
    } catch (error) {
      console.error('Error fetching attempts by device:', error);
      if (strict) throw error;
      return [];
    }
  },

  // Раскладка вариантов по выдаче для раздачи по кругу (ученик): только
  // `variant`/`mc_variant` каждой попытки — хук pb_hooks/attempts_load.pb.js.
  // Чужие попытки ученику не видны (аудит 25.10.2026, шаг 2); нет хука — читаем
  // попытки выдачи как раньше (видно столько, сколько разрешат правила).
  async getSessionVariantLoad(sessionId) {
    try {
      const data = await pb.send('/api/attempts/variant-load', {
        method: 'GET',
        query: { session: sessionId },
      });
      if (Array.isArray(data?.items)) return data.items;
    } catch (error) {
      console.warn('Раскладка вариантов недоступна, читаем попытки выдачи:', error?.status || error?.message);
    }
    const attempts = await this.getAttemptsBySession(sessionId);
    return attempts.map((a) => ({ variant: a.variant, mc_variant: a.mc_variant }));
  },

  // strict — ошибку чтения бросает: экран результатов не должен показывать сбой
  // связи как «никто не сдал».
  async getAttemptsBySession(sessionId, { strict = false } = {}) {
    try {
      return await pb.collection('attempts').getFullList({
        filter: `session = "${escapeFilter(sessionId)}"`,
        sort: 'student_name,-created',
        expand: 'variant',
      });
    } catch (error) {
      console.error('Error fetching attempts:', error);
      if (strict) throw error;
      return [];
    }
  },

  // Фото бумажного бланка, по которому внесли попытку; null — фото нет.
  getBlankPhotoUrl(attempt) {
    if (!attempt?.blank_photo) return null;
    return `${PB_BASE_URL}/api/files/attempts/${attempt.id}/${encodeURIComponent(attempt.blank_photo)}`;
  },

  // Полные попытки сразу по нескольким выдачам — для режима «все выдачи» в
  // результатах работы. Одна работа легко имеет десяток выдач: летняя программа
  // создаёт персональную сессию каждому ученику, поэтому результаты по работе
  // размазаны по сессиям и в разрезе одной выдачи почти всегда пусто.
  async getAttemptsBySessionsFull(sessionIds = [], { strict = false } = {}) {
    try {
      const records = await getFullListByOr('attempts', 'session', sessionIds, {
        sort: 'student_name,-created',
        expand: 'variant',
      });
      // Куски OR-запроса сортируются каждый сам по себе — досортировываем целое.
      return records.sort((a, b) => {
        const byName = (a.student_name || '').localeCompare(b.student_name || '', 'ru');
        if (byName !== 0) return byName;
        return new Date(b.created) - new Date(a.created);
      });
    } catch (error) {
      console.error('Error fetching full attempts by sessions:', error);
      if (strict) throw error;
      return [];
    }
  },

  // Кому персонально адресована выдача: session → { studentId, studentName }.
  // Связь живёт в study_program_items (летняя/каникулярная программа), поэтому
  // подписи выдач («Выдача 4 — Дрибинская Ксения») собираются оттуда.
  async getSessionStudentMap(sessionIds = []) {
    try {
      const items = await getFullListByOr('study_program_items', 'session', sessionIds, {
        expand: 'program.student',
      });
      const map = {};
      for (const item of items) {
        const student = item.expand?.program?.expand?.student;
        if (!item.session || !student) continue;
        map[item.session] = { id: student.id, name: student.name || '' };
      }
      return map;
    } catch (error) {
      console.error('Error fetching session→student map:', error);
      return {};
    }
  },

  // fields по умолчанию — минимум для агрегатов; вызывающий может запросить больше
  // (например статус и время сдачи для прогресса кампании).
  async getAttemptsBySessions(sessionIds = [], { fields = 'id,session,score,total', expand, strict = false } = {}) {
    try {
      return await getFullListByOr('attempts', 'session', sessionIds, expand ? { fields, expand } : { fields });
    } catch (error) {
      console.error('Error fetching attempts by sessions:', error);
      if (strict) throw error;
      return [];
    }
  },

  // Попытки по сессиям с именем ученика (для тепловой карты)
  async getAttemptsBySessionsWithStudent(sessionIds = []) {
    try {
      return await getFullListByOr('attempts', 'session', sessionIds, {
        fields: 'id,session,student,student_name,status',
      });
    } catch (error) {
      console.error('Error fetching attempts by sessions (with student):', error);
      return [];
    }
  },

  async getAttemptsCountByWork(workId) {
    const sessions = await this.getSessionsByWork(workId, { strict: true });
    if (sessions.length === 0) return 0;

    const attempts = await getFullListByOr(
      'attempts',
      'session',
      sessions.map(s => s.id),
      { fields: 'id' },
    );
    return attempts.length;
  },

  // Попытка как она есть сейчас. Ошибка — исключение: по этой записи решают, сдавать ли работу.
  async getAttempt(id) {
    return pb.collection('attempts').getOne(id, { requestKey: null });
  },

  async updateAttempt(id, data, options) {
    try {
      return await pb.collection('attempts').update(id, data, options);
    } catch (error) {
      console.error('Error updating attempt:', error);
      throw error;
    }
  },

  async deleteAttempt(id) {
    try {
      return await pb.collection('attempts').delete(id);
    } catch (error) {
      console.error('Error deleting attempt:', error);
      throw error;
    }
  },

};
