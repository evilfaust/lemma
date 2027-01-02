import { pb, _logAudit, withOwner, andOwnerOrFree, andRelOwnerOrFree, authHeaders } from './client.js';
import { PB_BASE_URL } from '../pocketbaseUrl';
import { shuffleArray } from '../../utils/shuffle';
import { escapeFilter } from '../../utils/escapeFilter';
import { getFullListByOr } from './chunked.js';
import { loginCandidates, simplePassword } from '../../../utils/studentLogins';

export const studentsApi = {
  // ============ СТУДЕНТЫ (STUDENTS AUTH) ============

  // Самостоятельной регистрации нет: с миграции 1796400000 создавать учеников
  // может только учитель (не viewer). Метод остался для совместимости.
  async registerStudent(data) {
    try {
      return await pb.collection('students').create(data);
    } catch (error) {
      console.error('Error registering student:', error);
      throw error;
    }
  },

  async loginStudent(username, password) {
    try {
      return await pb.collection('students').authWithPassword(username, password);
    } catch (error) {
      console.error('Error logging in student:', error);
      throw error;
    }
  },

  async logoutStudent() {
    pb.authStore.clear();
  },

  getAuthStudent() {
    return pb.authStore.model;
  },

  isStudentAuthenticated() {
    return pb.authStore.isValid && pb.authStore.model?.collectionName === 'students';
  },

  /**
   * Продлить вход ученика (свежий токен + свежая запись). → запись; null —
   * вход больше не действует (сброшен); undefined — нет связи, оставляем как есть.
   */
  async refreshStudentAuth() {
    try {
      const { record } = await pb.collection('students').authRefresh({ requestKey: null });
      return record;
    } catch (error) {
      if ([401, 403, 404].includes(error?.status)) {
        pb.authStore.clear();
        return null;
      }
      return undefined;
    }
  },

  async updateOwnStudentAvatar(file) {
    if (!this.isStudentAuthenticated()) throw new Error('Нужен вход ученика');
    return pb.collection('students').update(pb.authStore.model.id, { avatar: file || '' });
  },

  getStudentImageToken() {
    return pb.files.getToken();
  },

  getStudentImageUrl(student, filename, token, thumb) {
    return pb.files.getUrl({ collectionName: 'students', ...student }, filename, thumb ? { token, thumb } : { token });
  },

  // ── Teachers (auth collection, только для superadmin) ─────────────────────
  async getTeachers() {
    try {
      return await pb.collection('teachers').getFullList({
        sort: 'role,username',
      });
    } catch (error) {
      console.error('Error fetching teachers:', error);
      throw error;
    }
  },

  async getTeacher(id) {
    try {
      return await pb.collection('teachers').getOne(id);
    } catch (error) {
      console.error('Error fetching teacher:', error);
      throw error;
    }
  },

  // data: { username, name, password, role, allowed_sections }
  async createTeacher(data) {
    try {
      const payload = {
        username: data.username,
        name: data.name,
        role: data.role,
        allowed_sections: data.allowed_sections || [],
        password: data.password,
        passwordConfirm: data.password,
      };
      const rec = await pb.collection('teachers').create(payload);
      _logAudit('create', 'teachers', rec.id, `${rec.username} (${rec.role})`);
      return rec;
    } catch (error) {
      console.error('Error creating teacher:', error);
      throw error;
    }
  },

  // data: { name, role, allowed_sections, password?, avatar? (File или null для удаления) }
  // Если есть avatar (File) — отправляем как FormData, PB SDK сделает это автоматически.
  async updateTeacher(id, data) {
    try {
      const hasFile = data.avatar instanceof File || data.avatar === null;

      let payload;
      if (hasFile) {
        // FormData для загрузки файла
        payload = new FormData();
        if (data.name !== undefined) payload.append('name', data.name);
        if (data.role !== undefined) payload.append('role', data.role);
        if (data.allowed_sections !== undefined) {
          payload.append('allowed_sections', JSON.stringify(data.allowed_sections));
        }
        if (data.password) {
          payload.append('password', data.password);
          payload.append('passwordConfirm', data.password);
        }
        if (data.avatar instanceof File) {
          payload.append('avatar', data.avatar);
        } else if (data.avatar === null) {
          // Удалить аватар
          payload.append('avatar', '');
        }
      } else {
        payload = {};
        if (data.name !== undefined) payload.name = data.name;
        if (data.role !== undefined) payload.role = data.role;
        if (data.allowed_sections !== undefined) payload.allowed_sections = data.allowed_sections;
        if (data.password) {
          payload.password = data.password;
          payload.passwordConfirm = data.password;
        }
      }

      const rec = await pb.collection('teachers').update(id, payload);
      const summary = `${rec.username} (${rec.role})${data.password ? ' [password changed]' : ''}${hasFile ? ' [avatar updated]' : ''}`;
      _logAudit('update', 'teachers', rec.id, summary);
      return rec;
    } catch (error) {
      console.error('Error updating teacher:', error);
      throw error;
    }
  },

  // Возвращает URL аватарки учителя (или null если нет).
  // size: 'small' (64x64) | 'medium' (120x120) | null (оригинал)
  getTeacherAvatarUrl(teacher, size = null) {
    if (!teacher || !teacher.avatar) return null;
    const base = pb.files.getUrl(teacher, teacher.avatar);
    if (size === 'small') return `${base}?thumb=64x64`;
    if (size === 'medium') return `${base}?thumb=120x120`;
    return base;
  },

  async deleteTeacher(id) {
    try {
      let summary = id;
      try {
        const t = await pb.collection('teachers').getOne(id, { fields: 'id,username,role' });
        summary = `${t.username} (${t.role})`;
      } catch (_) {}
      const res = await pb.collection('teachers').delete(id);
      _logAudit('delete', 'teachers', id, summary);
      return res;
    } catch (error) {
      console.error('Error deleting teacher:', error);
      throw error;
    }
  },

  async getAttemptsByStudent(sessionId, studentId, { strict = false } = {}) {
    try {
      return await pb.collection('attempts').getFullList({
        filter: `session = "${escapeFilter(sessionId)}" && student = "${escapeFilter(studentId)}"`,
        expand: 'achievement,unlocked_achievements',
        sort: '-created',
      });
    } catch (error) {
      console.error('Error fetching student attempts:', error);
      if (strict) throw error;
      return [];
    }
  },

  async getAttemptsByStudentAll(studentId, { strict = false } = {}) {
    try {
      return await pb.collection('attempts').getFullList({
        filter: `student = "${escapeFilter(studentId)}"`,
        expand: 'achievement,unlocked_achievements',
        sort: '-created',
      });
    } catch (error) {
      console.error('Error fetching all attempts by student:', error);
      if (strict) throw error;
      return [];
    }
  },

  // Версия с expand session.work.topic — для экрана прогресса студента
  async getAttemptsByStudentAllWithWorks(studentId) {
    try {
      return await pb.collection('attempts').getFullList({
        filter: `student = "${escapeFilter(studentId)}"`,
        expand: 'achievement,unlocked_achievements,session.work,session.work.topic,session.mc_test',
        sort: '-created',
      });
    } catch (error) {
      console.error('Error fetching all attempts with works by student:', error);
      return [];
    }
  },

  // Успеваемость класса (v3.9.582): попытки учеников состава с работой/тестом.
  // Состав бывает за сотню — идём кусками (getFullListByOr).
  async getAttemptsByStudents(studentIds = [], { since = '', until = '' } = {}) {
    const ids = [...new Set(studentIds.filter(Boolean))];
    if (!ids.length) return [];
    const parts = ['student != ""'];
    if (since) parts.push(`created >= "${escapeFilter(since)}"`);
    if (until) parts.push(`created < "${escapeFilter(until)}"`);
    return getFullListByOr('attempts', 'student', ids, {
      expand: 'session,session.work,session.mc_test',
      sort: '-created',
    }, { extraFilter: `(${parts.join(' && ')})` });
  },

  // Главная ученика (v3.9.316): последние попытки с названием выдачи —
  // недорешённые тесты, «сдано» у ДЗ и последние результаты. Без ачивок и тем.
  async getRecentStudentAttempts(studentId, limit = 40) {
    try {
      const res = await pb.collection('attempts').getList(1, limit, {
        filter: `student = "${escapeFilter(studentId)}"`,
        expand: 'session,session.work,session.mc_test',
        sort: '-created',
        requestKey: null,
      });
      return res.items;
    } catch (error) {
      console.error('Error fetching recent student attempts:', error);
      return [];
    }
  },

  // «Мои уроки» (v3.9.358): результат у пункта урока. Только поля, по
  // которым пункт находит свою попытку (выдача, её работа) и решает, можно
  // ли показать балл (results_hidden) — без заданий и ачивок.
  async getStudentLessonAttempts(studentId) {
    try {
      return await pb.collection('attempts').getFullList({
        filter: `student = "${escapeFilter(studentId)}"`,
        fields: 'id,session,status,score,total,created,submitted_at,'
          + 'expand.session.id,expand.session.work,expand.session.mc_test,expand.session.results_hidden,'
          + 'expand.session.max_attempts,expand.session.is_open',
        expand: 'session',
        sort: '-created',
        requestKey: null,
      });
    } catch (error) {
      console.error('Error fetching lesson attempts by student:', error);
      return [];
    }
  },

  async getAttemptsByDeviceAll(deviceId) {
    try {
      return await pb.collection('attempts').getFullList({
        filter: `device_id = "${escapeFilter(deviceId)}"`,
        expand: 'achievement,unlocked_achievements',
        sort: '-created',
      });
    } catch (error) {
      console.error('Error fetching all attempts by device:', error);
      return [];
    }
  },

  // Версия с expand session.work.topic — для экрана прогресса студента
  async getAttemptsByDeviceAllWithWorks(deviceId) {
    try {
      return await pb.collection('attempts').getFullList({
        filter: `device_id = "${escapeFilter(deviceId)}"`,
        expand: 'achievement,unlocked_achievements,session.work,session.work.topic,session.mc_test',
        sort: '-created',
      });
    } catch (error) {
      console.error('Error fetching all attempts with works by device:', error);
      return [];
    }
  },

  async getStudents() {
    try {
      return await pb.collection('students').getFullList({
        sort: '-created',
        fields: 'id,username,name,student_class,teaching_group,telegram_id,external,owner,status,grad_year,created,updated,avatar,avatar_badge,avatar_badge_image',
        // мои ученики + «ничьи» (саморегистрация до привязки)
        filter: andOwnerOrFree(),
      });
    } catch (error) {
      console.error('Error fetching students:', error);
      return [];
    }
  },

  // Ученик «без аккаунта» — вписанный вручную для разовых/внешних занятий.
  // Создаём обычную students-запись с external=true + авто-логином/паролем
  // (ими ученик не пользуется). Привязываем к группе. Создавать учеников
  // может учитель не viewer (createRule, миграция 1796400000).
  // 🚨 Группа = указатель И членство (как в setStudentGroup): без строки в
  // group_memberships ученик пропадал из состава класса, где у других
  // членства уже были (v3.9.238). groupYear — чтобы не читать группу на
  // каждого ученика при пакетном добавлении.
  async createManualStudent({ name, groupId, groupYear } = {}) {
    const nm = (name || '').trim();
    if (!nm) throw new Error('Имя обязательно');
    const password = `x${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
    let lastErr;
    for (let i = 0; i < 3; i += 1) {
      try {
        const rec = await pb.collection('students').create(withOwner({
          name: nm,
          username: `ext_${Math.random().toString(36).slice(2, 10)}`,
          password,
          passwordConfirm: password,
          external: true,
          ...(groupId ? { teaching_group: groupId } : {}),
        }));
        _logAudit('create', 'students', rec.id, `внешний: ${nm}`);
        if (groupId) await this.enrollStudent(rec.id, groupId, { year: groupYear });
        return rec;
      } catch (e) {
        lastErr = e;
        // повтор только при коллизии username, иначе сразу наружу
        if (!String(e?.message || '').toLowerCase().includes('username')) break;
      }
    }
    console.error('Error creating manual student:', lastErr);
    throw lastErr;
  },

  // Полноценный аккаунт ученика, созданный учителем (v3.9.120): логин и пароль
  // возвращаются наружу — показать учителю ОДИН раз (в БД хранится только
  // хэш). owner = создавший учитель. Группа — указатель И членство, как у
  // createManualStudent. С v3.9.294 логин человекочитаемый (ivanov.p, при
  // совпадении — следующий кандидат), пароль простой, при первом входе ученик
  // придумает свой (must_change_password). `username`/`password` можно задать.
  async createStudentAccount({ name, groupId = null, studentClass = '', groupYear, username: wanted = '', password: given = '' } = {}) {
    const nm = (name || '').trim();
    if (!nm) throw new Error('Имя обязательно');
    const password = given || simplePassword();
    const candidates = wanted ? [wanted, ...loginCandidates(nm).filter((c) => c !== wanted)] : loginCandidates(nm);
    let lastErr;
    for (const username of candidates.slice(0, 12)) {
      try {
        const rec = await pb.collection('students').create(withOwner({
          name: nm,
          username,
          password,
          passwordConfirm: password,
          must_change_password: true,
          ...(studentClass ? { student_class: studentClass } : {}),
          ...(groupId ? { teaching_group: groupId } : {}),
        }));
        _logAudit('create', 'students', rec.id, `аккаунт учителем: ${nm} (@${username})`);
        if (groupId) await this.enrollStudent(rec.id, groupId, { year: groupYear });
        return { record: rec, username, password };
      } catch (e) {
        lastErr = e;
        // повтор только при коллизии username
        if (!String(e?.message || '').toLowerCase().includes('username')) break;
      }
    }
    console.error('Error creating student account:', lastErr);
    throw lastErr;
  },

  // Передать ученика другому учителю (владелец или superadmin — правила PB).
  async transferStudent(studentId, teacherId) {
    const rec = await pb.collection('students').update(studentId, { owner: teacherId });
    _logAudit('update', 'students', studentId, `передан учителю ${teacherId}`);
    return rec;
  },

  // Полная запись одного ученика (включая telegram_id — нужен для матча профиля слабостей).
  // Через getFullList с фильтром по id: getOne у students блокируется viewRule
  // (self-only) → учитель получал бы 404. listRule же разрешает чтение.
  async getStudent(id) {
    try {
      const list = await pb.collection('students').getFullList({
        filter: `id = "${escapeFilter(id)}"`,
      });
      return list[0] || null;
    } catch (error) {
      console.error('Error fetching student:', error);
      return null;
    }
  },

  async updateStudent(id, data) {
    try {
      return await pb.collection('students').update(id, data);
    } catch (error) {
      console.error('Error updating student:', error);
      throw error;
    }
  },

  // Объединяет два аккаунта: переносит на toStudentId ВСЁ, что ссылается на
  // fromStudentId (попытки, учебные программы, курсы, посещаемость, дела), плюс
  // пустые поля профиля (группа, класс, telegram, владелец), затем удаляет
  // fromStudentId. Выполняется серверным hook'ом в одной транзакции.
  //
  // opts.keepCredentials — оставшийся аккаунт получает логин и пароль удаляемого
  // (ученик помнит именно их, когда сливаем новый аккаунт в старый).
  // opts.renameAttempts — переписать student_name в перенесённых попытках
  // именем целевого ученика (по умолчанию да).
  //
  // Возвращает { moved, movedByCollection, droppedByCollection, profileFields,
  //              deletedUsername, targetUsername, resultUsername }.
  async mergeStudents(fromStudentId, toStudentId, opts = {}) {
    const { keepCredentials = false, renameAttempts = true, dryRun = false, dailyTestChoices = {} } = opts;
    const response = await fetch(`${PB_BASE_URL}/api/students/merge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ fromStudentId, toStudentId, keepCredentials, renameAttempts, dryRun, dailyTestChoices }),
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || `HTTP ${response.status}`);
    }
    return data;
  },

  // Что именно переедет при слиянии — ничего не меняет, только считает.
  async previewMergeStudents(fromStudentId, toStudentId, opts = {}) {
    return this.mergeStudents(fromStudentId, toStudentId, { ...opts, dryRun: true });
  },

  // ── Модерация профиля ученика (v3.9.172) ─────────────────────────────────
  // Обычный update: имя, класс, группа, telegram, статус, логин, владелец.
  // Пустая строка = «очистить поле», поэтому шлём ровно то, что пришло.
  // 🚨 Смена группы — только через setStudentGroup: он пишет и указатель, и
  // журнал членства (закрывает старое, открывает новое). Голый update
  // указателя оставлял ученика без членства — и он пропадал из состава новой
  // группы, оставаясь в старой (v3.9.238).
  async updateStudentProfile(studentId, data = {}) {
    const ALLOWED = [
      'name', 'username', 'student_class', 'teaching_group',
      'telegram_id', 'status', 'grad_year', 'owner', 'external', 'short_name',
      'avatar', 'avatar_badge', 'avatar_badge_image',
    ];
    const payload = {};
    for (const key of ALLOWED) {
      if (data[key] !== undefined) payload[key] = data[key];
    }

    let nextGroup;
    if (payload.teaching_group !== undefined) {
      const want = payload.teaching_group || '';
      delete payload.teaching_group;
      const cur = await pb.collection('students')
        .getOne(studentId, { fields: 'id,teaching_group' })
        .catch(() => null);
      if (!cur || (cur.teaching_group || '') !== want) nextGroup = want;
    }

    const changed = [...Object.keys(payload), ...(nextGroup !== undefined ? ['teaching_group'] : [])];
    if (!changed.length) return null;

    let rec = null;
    if (Object.keys(payload).length) {
      rec = await pb.collection('students').update(studentId, payload);
    }
    if (nextGroup !== undefined) {
      rec = await this.setStudentGroup(studentId, nextGroup || null);
    }
    _logAudit('update', 'students', studentId, `профиль: ${changed.join(', ')}`);
    return rec;
  },

  // Сброс пароля ученика. Обычным update это невозможно: PocketBase требует
  // `oldPassword` для смены пароля auth-записи (или права суперюзера), поэтому
  // операция живёт в серверном хуке `pb_hooks/students_admin.pb.js`.
  // Новый пароль возвращается наружу ОДИН раз — в базе только хэш.
  // Пустой password → сервер сгенерирует читаемый (без 0/O, 1/l/I).
  async setStudentPassword(studentId, password = '') {
    // Пусто → простой пароль (v3.9.294): при входе ученик всё равно сменит.
    if (!password) password = simplePassword();
    const response = await fetch(`${PB_BASE_URL}/api/students/set-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ studentId, password }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
    return data; // { username, password }
  },

  // Выдать ученику человекочитаемый логин и простой пароль (v3.9.294) — хук
  // `issue-credentials`. Подходит и ученику «без аккаунта» (external): запись
  // та же, отметки журнала остаются. Занятый логин сервер дополнит цифрой.
  // → { username, password } — показать учителю ОДИН раз.
  async issueStudentCredentials(studentId, { username = '', password = '' } = {}) {
    const response = await fetch(`${PB_BASE_URL}/api/students/issue-credentials`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ studentId, username, password: password || simplePassword() }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
    return data; // { username, password } — аудит пишет сам хук
  },

  // Ученик сам меняет пароль (экран первого входа, v3.9.294). PocketBase
  // требует старый пароль; после смены токен недействителен — входим заново.
  async changeOwnStudentPassword(oldPassword, newPassword) {
    const me = pb.authStore.model;
    if (!me?.id) throw new Error('Нужен вход ученика');
    await pb.collection('students').update(me.id, {
      oldPassword,
      password: newPassword,
      passwordConfirm: newPassword,
      must_change_password: false,
    });
    const auth = await pb.collection('students').authWithPassword(me.username, newPassword);
    return auth.record;
  },

  // Удаление аккаунта ученика (только superadmin, только если нет ни одной
  // связи — попыток, программ, курсов, посещаемости, дел, членств).
  // `students.deleteRule` закрыт, операция идёт через тот же хук.
  async deleteStudentAccount(studentId, { dryRun = false } = {}) {
    const response = await fetch(`${PB_BASE_URL}/api/students/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ studentId, dryRun }),
    });
    const data = await response.json();
    if (!response.ok) {
      const err = new Error(data.error || `HTTP ${response.status}`);
      err.blocking = data.blocking || [];
      throw err;
    }
    return data;
  },

  // Что мешает удалить — ничего не меняет.
  async previewDeleteStudent(studentId) {
    return this.deleteStudentAccount(studentId, { dryRun: true });
  },

  async getAttemptsForRegisteredStudents() {
    try {
      return await pb.collection('attempts').getFullList({
        // скоуп аналитики: попытки моих учеников (+ «ничьих» до привязки)
        filter: andRelOwnerOrFree('student', 'student != ""'),
        sort: '-created',
        expand: 'session,session.work,session.mc_test,variant',
      });
    } catch (error) {
      console.error('Error fetching attempts for registered students:', error);
      return [];
    }
  },

};
