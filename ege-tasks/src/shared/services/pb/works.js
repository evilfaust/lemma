import { pb, _logAudit, withOwner, andOwner, currentTeacher } from './client.js';
import { getFullListByOr } from './chunked.js';
import { shuffleArray } from '../../utils/shuffle';
import { escapeFilter } from '../../utils/escapeFilter';
import { variantOrder } from '../../../utils/variantOrder';
import { fateFromRows, statsFromRecords, statsFromRows, withFate } from '../../../utils/workStats';
import { normalizeCodeQuery, oldCodesOf } from '../../../utils/taskCode';
import { copyWorkFolder } from '../../../utils/workFolders';

// Название работы хранится копией в двух местах: в плане каникулярной программы
// (study_program_items.title) и в заголовке выдачи (work_sessions.student_title).
// После переименования работы подтягиваем те копии, которые совпадали со старым
// названием — то есть были снимком, а не своей меткой, заданной учителем.
async function syncWorkTitleSnapshots(workId, prevTitle, nextTitle) {
  try {
    const [items, sessions] = await Promise.all([
      pb.collection('study_program_items').getFullList({
        filter: `title = "${escapeFilter(prevTitle)}"`,
      }).catch(() => []),
      pb.collection('work_sessions').getFullList({
        filter: `work = "${escapeFilter(workId)}" && student_title = "${escapeFilter(prevTitle)}"`,
      }).catch(() => []),
    ]);

    await Promise.all([
      ...items
        .filter((it) => it.params?.workId === workId)
        .map((it) => pb.collection('study_program_items').update(it.id, { title: nextTitle })),
      ...sessions.map((s) => pb.collection('work_sessions').update(s.id, { student_title: nextTitle })),
    ]);
  } catch (error) {
    // Не роняем переименование работы из-за синхронизации копий.
    console.error('Error syncing work title snapshots:', error);
  }
}

// Скрытое поле PocketBase пишет через отдельный вход в серверном хуке.
function withWorkClassMarker({ class_marker, ...data }) {
  return class_marker === undefined ? data : { ...data, classMarker: class_marker };
}

// Ответ GET /api/lemma/works ({ fields, rows, topicFields, topics }) → записи
// в том же виде, что отдаёт коллекция: булевы поля и тема в expand.
// Неожиданная форма → null, вызывающий читает по-старому.
export function worksFromRows(data) {
  if (!Array.isArray(data?.fields) || !data.fields.includes('id') || !Array.isArray(data.rows)) return null;
  const toRecords = (fields, rows, booleans) => (rows || []).map(row => {
    const record = {};
    fields.forEach((name, i) => { record[name] = booleans.includes(name) ? Boolean(row[i]) : row[i]; });
    return record;
  });
  const topics = new Map(toRecords(data.topicFields || [], data.topics, ['archived']).map(topic => [topic.id, topic]));
  return toRecords(data.fields, data.rows, ['archived', 'is_pinned', 'show_open'])
    .map(work => (topics.has(work.topic) ? { ...work, expand: { topic: topics.get(work.topic) } } : work))
    .sort((a, b) => (a.created < b.created ? 1 : a.created > b.created ? -1 : 0));
}

export const worksApi = {
  // ============ РАБОТЫ (WORKS) ============

  async getWorkFolders() {
    const folders = await pb.collection('work_folders').getFullList({ fields: 'path' });
    return folders.map(({ path }) => JSON.parse(path));
  },

  // В каких папках лежат эти работы. Сбой — исключение.
  async getWorksFolders(ids) {
    return getFullListByOr('works', 'id', ids, { fields: 'id,folder,folder_path' });
  },

  async manageWorkFolder(action, { from, path }) {
    return pb.send('/api/lemma/work-folders', { method: 'POST', body: { action, from, path } });
  },

  async createWorkFromBasket(id, work, variants) {
    return pb.send('/api/lemma/task-basket-work', {
      method: 'POST',
      body: { id, work, variants: variants.map(({ number, tasks }) => ({ number, order: variantOrder(tasks) })) },
    });
  },

  async createEgeBaseWorkWithDrafts(id, work, variants) {
    const drafts = new Map();
    const composition = variants.map(variant => {
      for (const task of variant.tasks) {
        if (task.isDraft && !drafts.has(task.id)) {
          const { id, topic, subtopic, statement_md, answer, source } = task;
          drafts.set(id, { id, topic, subtopic, statement_md, answer, source });
        }
      }
      return { number: variant.number, order: variantOrder(variant.tasks) };
    });
    return pb.send('/api/lemma/ege-base-work', {
      method: 'POST',
      body: { id, work, variants: composition, drafts: [...drafts.values()] },
    });
  },

  // Создать работу
  async createWork(data) {
    try {
      const rec = await pb.collection('works').create(withOwner(withWorkClassMarker(data)));
      _logAudit('create', 'works', rec.id, rec.title);
      return rec;
    } catch (error) {
      console.error('Error creating work:', error);
      throw error;
    }
  },

  // Получить все работы. Основной путь — хук works_list.pb.js (v3.9.620): один
  // SQL вместо обработчика на каждую запись (2–6 с → доли секунды); отбор по
  // архиву, теме и названию — здесь же. Без хука — прежний запрос коллекции.
  // Полей import_meta и original_files в списке нет: они есть у getWork(id).
  // strict — ошибку бросить: без него сбой связи неотличим от «Нет работ».
  async getWorks(options = {}) {
    const {
      includeArchived = false,
      archived = false,
      search = '',
      topic = null,
      strict = false,
    } = options;

    try {
      let works = null;
      try {
        works = worksFromRows(await pb.send('/api/lemma/works', { method: 'GET', requestKey: null }));
      } catch (error) {
        // Нет связи (0) или кончился вход (401/403): прежний запрос не поможет,
        // а гостю PocketBase ответит пустым списком — это не «Нет работ».
        if (error?.status !== 404 && !(error?.status >= 500)) throw error;
        console.warn('Список работ одним запросом недоступен, читаем по-старому:', error.status);
      }
      if (works) {
        const query = search.toLowerCase();
        return works.filter(work => (includeArchived || work.archived === Boolean(archived))
          && (!topic || work.topic === topic)
          && (!query || String(work.title || '').toLowerCase().includes(query)));
      }

      const filterArr = [];

      if (!includeArchived) {
        if (archived) {
          filterArr.push('archived = true');
        } else {
          // Если поле archived ещё не проставлено (null), считаем как false
          filterArr.push('(archived = false || archived = null)');
        }
      }

      if (topic) {
        filterArr.push(`topic = "${escapeFilter(topic)}"`);
      }

      if (search) {
        filterArr.push(`title ~ "${escapeFilter(search)}"`);
      }

      const filterString = andOwner(filterArr.length > 0 ? filterArr.join(' && ') : '');

      const records = await pb.collection('works').getFullList({
        sort: '-created',
        expand: 'topic',
        filter: filterString,
      });
      return records;
    } catch (error) {
      console.error('Error fetching works:', error);
      if (strict) throw error;
      return [];
    }
  },

  // Где стоит задача с этим кодом (поиск «Моих работ»): { taskIds, workIds }.
  // Находит и по прежнему коду со старой распечатки («12-034»). Запрос не похож
  // на полный код → null.
  async findWorksByTaskCode(query) {
    const text = String(query || '').trim();
    const code = normalizeCodeQuery(text) || (/^\d{1,3}-\d{3,}$/.test(text) ? text : '');
    if (!code || code.endsWith('-')) return null;
    const found = await pb.collection('tasks').getFullList({
      filter: `code = "${escapeFilter(code)}" || old_codes ~ "${escapeFilter(code)}"`,
      fields: 'id,code,old_codes',
      requestKey: null,
    });
    const taskIds = found.filter(task => task.code === code || oldCodesOf(task).includes(code)).map(task => task.id);
    if (!taskIds.length) return { taskIds, workIds: [] };
    const variants = await pb.collection('variants').getFullList({
      filter: taskIds.map(id => `tasks ~ "${id}"`).join(' || '),
      fields: 'work',
      requestKey: null,
    });
    return { taskIds, workIds: [...new Set(variants.map(variant => variant.work).filter(Boolean))] };
  },

  // Сводка карточек «Моих работ» (v3.9.554): { [workId]: { sessions, attempts,
  // totalScore, totalMax, avgScore, session } } — utils/workStats.js.
  // Один SQL в хуке work_stats.pb.js; без хука (404, старый сервер) — прежний
  // путь: все выдачи работ, затем все их попытки.
  async getWorkStats(workIds = []) {
    const ids = [...new Set(workIds.filter(Boolean))];
    if (!ids.length) return {};
    try {
      const res = await pb.send('/api/lemma/work-stats', {
        method: 'POST', body: { ids }, requestKey: null,
      });
      return withFate(statsFromRows(res?.items), fateFromRows(res?.fateFields, res?.fate));
    } catch (error) {
      if (error?.status !== 404) console.warn('work-stats: запасной путь', error);
    }
    const sessions = await this.getSessionsByWorks(ids, { strict: true });
    const attempts = sessions.length
      ? await this.getAttemptsBySessions(sessions.map(s => s.id))
      : [];
    return statsFromRecords(sessions, attempts);
  },

  // ── Шаринг работ (v3.9.118) ──────────────────────────────────────────────

  // Общие работы всех учителей (вкладка «Общие работы»).
  // expand: owner → автор (teachers.viewRule открыт для учителей), topic → тема.
  async getSharedWorks({ strict = false } = {}) {
    try {
      return await pb.collection('works').getFullList({
        filter: 'visibility = "shared" && (archived = false || archived = null)',
        sort: '-created',
        expand: 'topic,owner',
      });
    } catch (error) {
      console.error('Error fetching shared works:', error);
      if (strict) throw error;
      return [];
    }
  },

  // Поделиться / сделать личной. Правка только владельцем (правила PB).
  async setWorkVisibility(id, visibility) {
    const rec = await pb.collection('works').update(id, { visibility });
    _logAudit('update', 'works', id, `visibility → ${visibility}: ${rec.title || id}`);
    return rec;
  },

  // ============ ПОКАЗ УСЛОВИЙ УЧЕНИКАМ (v3.9.306) ============
  // Работа без выдачи: student.oipav.ru/r/<id> — только условия, решение в
  // тетради. Выдачи, попытки и результаты этот режим не трогает.

  // Открыть/закрыть показ и выбрать классы (кабинет). Правка — только владелец.
  async setWorkShowSharing(id, { open, groups }) {
    const rec = await pb.collection('works').update(id, {
      show_open: !!open,
      show_groups: Array.isArray(groups) ? groups : [],
    });
    _logAudit('update', 'works', id, `${rec.title || id}: ${open ? 'условия открыты ученикам' : 'показ условий закрыт'}`);
    return rec;
  },

  // Работа для ученика по ссылке (без входа). null — нет или показ закрыт:
  // viewRule у works публичный (так ученик открывает выдачу), поэтому закрытую
  // работу отсекает сама страница — та же UI-only защита, что у всей платформы.
  async getShownWork(id) {
    try {
      const w = await pb.collection('works').getOne(id, {
        fields: 'id,title,class,show_open,updated',
        requestKey: null,
      });
      return w?.show_open ? w : null;
    } catch (error) {
      if ([403, 404].includes(error?.status)) return null;
      throw error;
    }
  },

  // Варианты работы для показа — без expand: задачи грузятся отдельно, без ответов.
  async getShownWorkVariants(workId) {
    return pb.collection('variants').getFullList({
      filter: `work = "${escapeFilter(workId)}"`,
      sort: 'number',
      fields: 'id,number,tasks,order',
      requestKey: null,
    });
  },

  // Задачи для ученика: условие и картинка. Ответ, решение и пояснение НЕ
  // запрашиваются — ученик решает сам (решение пользователя 12.07.2026).
  async getShownTasks(ids) {
    const uniq = [...new Set((ids || []).filter(Boolean))];
    if (!uniq.length) return [];
    return getFullListByOr('tasks', 'id', uniq, {
      fields: 'id,collectionId,collectionName,statement_md,image,has_image',
      requestKey: null,
    });
  },

  // Картинки условий (task_images, роль condition): внешние ссылки «Решу» в
  // условии подменяются на свои файлы (TaskStatementRenderer).
  async getShownTaskImages(ids) {
    const uniq = [...new Set((ids || []).filter(Boolean))];
    if (!uniq.length) return [];
    try {
      const list = await getFullListByOr('task_images', 'task', uniq, {
        fields: 'id,collectionId,collectionName,task,file,original_url,sdamgia_file_id,role',
        requestKey: null,
      });
      return list.filter((r) => (r.role || 'condition') === 'condition');
    } catch {
      return []; // без своих файлов условие покажется с исходными ссылками
    }
  },

  // Передать работу другому учителю (владелец/superadmin — правила PB):
  // вместе с работой уходят все её выдачи, иначе новый владелец не увидит
  // результаты. Варианты/попытки привязаны к работе/выдаче — едут сами.
  async transferWork(workId, teacherId) {
    const rec = await pb.collection('works').update(workId, { owner: teacherId });
    const sessions = await pb.collection('work_sessions').getFullList({
      filter: `work = "${escapeFilter(workId)}"`,
      fields: 'id',
    });
    for (const s of sessions) {
      await pb.collection('work_sessions').update(s.id, { owner: teacherId });
    }
    _logAudit('update', 'works', workId, `передана учителю ${teacherId} (+${sessions.length} выдач): ${rec.title || workId}`);
    return rec;
  },

  // Клонировать работу себе (свою или общую чужую): копия работы + всех
  // вариантов (задачи и порядок). Своя копия встаёт в ту же папку, что исходная;
  // выдачи, попытки и закрепление не копируются.
  async cloneWork(workId) {
    const src = await pb.collection('works').getOne(workId);
    const variants = await pb.collection('variants').getFullList({
      filter: `work = "${escapeFilter(workId)}"`,
      sort: 'number',
    });
    const data = {
      title: `${src.title || 'Работа'} (копия)`,
      class: src.class,
      ...(src.exam_level ? { exam_level: src.exam_level } : {}),
      ...(src.class_marker ? { class_marker: src.class_marker } : {}),
      time_limit: src.time_limit,
      ...copyWorkFolder(src, currentTeacher()?.id),
      ...(src.print_layout ? { print_layout: src.print_layout } : {}),
    };
    if (src.topic) data.topic = src.topic;
    const rec = await pb.collection('works').create(withOwner(withWorkClassMarker(data)));
    for (const v of variants) {
      await pb.collection('variants').create({
        work: rec.id,
        number: v.number,
        tasks: v.tasks,
        ...(v.order != null ? { order: v.order } : {}),
      });
    }
    _logAudit('create', 'works', rec.id, `клон работы ${src.title || workId} (${variants.length} вар.)`);
    return rec;
  },

  // Получить работу по ID. strict — сбой связи отличается от «нет такой работы»:
  // null только при 404, остальное — исключение.
  async getWork(id, { strict = false } = {}) {
    try {
      return await pb.collection('works').getOne(id, {
        expand: 'topic',
      });
    } catch (error) {
      console.error('Error fetching work:', error);
      if (strict && error?.status !== 404) throw error;
      return null;
    }
  },

  // Удалить работу
  async deleteWork(id) {
    try {
      let summary = id;
      try {
        const w = await pb.collection('works').getOne(id, { fields: 'id,title' });
        summary = w.title || id;
      } catch (_) {}
      const res = await pb.collection('works').delete(id);
      _logAudit('delete', 'works', id, summary);
      return res;
    } catch (error) {
      console.error('Error deleting work:', error);
      throw error;
    }
  },

  // Обновить работу. Название работы копируется в план каникулярной программы
  // (study_program_items.title) и в заголовок выдачи (work_sessions.student_title) —
  // при переименовании подтягиваем эти снимки, см. syncWorkTitleSnapshots.
  // Прикрепить фото/скан оригинала к работе (импорт работы целиком).
  // Файлы идут в works.original_files — при спорной формуле всегда можно
  // свериться с рукописью. Ошибка загрузки не должна ронять импорт: работа
  // и задачи к этому моменту уже созданы.
  async uploadWorkOriginals(workId, files = []) {
    const list = Array.from(files || []).filter(Boolean);
    if (!workId || list.length === 0) return null;
    try {
      const formData = new FormData();
      list.forEach((file) => formData.append('original_files', file));
      return await pb.collection('works').update(workId, formData);
    } catch (error) {
      console.error('Error uploading work originals:', error);
      return null;
    }
  },

  async updateWork(id, data) {
    try {
      let prevTitle = null;
      if ('title' in data) {
        const before = await pb.collection('works').getOne(id, { fields: 'id,title' }).catch(() => null);
        prevTitle = before?.title || null;
      }
      const rec = await pb.collection('works').update(id, withWorkClassMarker(data));
      if (prevTitle && rec.title && rec.title !== prevTitle) {
        await syncWorkTitleSnapshots(id, prevTitle, rec.title);
      }
      return rec;
    } catch (error) {
      console.error('Error updating work:', error);
      throw error;
    }
  },

  // Архивировать работу
  async archiveWork(id) {
    return this.updateWork(id, { archived: true });
  },

  // Разархивировать работу
  async unarchiveWork(id) {
    return this.updateWork(id, { archived: false });
  },

  // ============ ВАРИАНТЫ (VARIANTS) ============

  // Создать вариант
  async createVariant(data) {
    try {
      return await pb.collection('variants').create(data);
    } catch (error) {
      console.error('Error creating variant:', error);
      throw error;
    }
  },

  // Варианты ДРУГИХ работ, содержащие любую из задач (для предупреждения
  // «задачи уже встречаются в других работах»). taskIds — состав одной работы,
  // фильтр строится OR-цепочкой.
  // Состав всех вариантов (только id задач и работа) — «Банк задач» считает
  // по нему, какие задачи и темы уже выдавались. Вариантов сотни, поле лёгкое.
  async getAllVariantTasks() {
    try {
      return await pb.collection('variants').getFullList({
        fields: 'work,tasks',
        batch: 1000,
        requestKey: null,
      });
    } catch (error) {
      console.error('Error fetching variant tasks:', error);
      return [];
    }
  },

  async getVariantsContainingTasks(taskIds = [], excludeWorkId = null, { strict = false } = {}) {
    try {
      return await getFullListByOr(
        'variants',
        'tasks',
        taskIds,
        {
          expand: 'work',
          fields: 'id,work,tasks,expand.work.id,expand.work.title,expand.work.archived',
        },
        {
          op: '~',
          extraFilter: excludeWorkId ? `work != "${escapeFilter(excludeWorkId)}"` : '',
        },
      );
    } catch (error) {
      console.error('Error fetching variants containing tasks:', error);
      if (strict) throw error;
      return [];
    }
  },

  // Получить все варианты работы
  async getVariantsByWork(workId, { strict = false } = {}) {
    // Пустой id нашёл бы варианты без работы — остатки удалённых работ
    if (!workId) return [];
    try {
      const records = await pb.collection('variants').getFullList({
        filter: `work = "${escapeFilter(workId)}"`,
        sort: 'number',
        expand: 'tasks,tasks.topic',
      });
      return records;
    } catch (error) {
      console.error('Error fetching variants:', error);
      if (strict) throw error;
      return [];
    }
  },

  // Только id последних работ (для эталонов новизны и т.п.) — вместо полного
  // getWorks с expand: список работ у учителя доходит до сотен записей.
  async getRecentWorkIds(limit = 5, excludeId = null) {
    try {
      const filterArr = ['(archived = false || archived = null)'];
      if (excludeId) filterArr.push(`id != "${escapeFilter(excludeId)}"`);
      const res = await pb.collection('works').getList(1, limit, {
        filter: andOwner(filterArr.join(' && ')),
        sort: '-created',
        fields: 'id',
        skipTotal: true,
      });
      return res.items.map((w) => w.id);
    } catch (error) {
      console.error('Error fetching recent work ids:', error);
      return [];
    }
  },

  // Варианты сразу нескольких работ, без expand — когда нужны только составы
  // (оценка новизны, эталонные наборы). Один запрос вместо N последовательных.
  async getVariantsByWorks(workIds = [], { fields = 'id,work,number,tasks', strict = false } = {}) {
    try {
      return await getFullListByOr('variants', 'work', workIds, { fields, sort: 'number' });
    } catch (error) {
      if (strict) throw error;
      console.error('Error fetching variants by works:', error);
      return [];
    }
  },

  // Получить вариант по ID
  async getVariant(id, { strict = false } = {}) {
    try {
      return await pb.collection('variants').getOne(id, {
        expand: 'work,tasks,tasks.topic',
      });
    } catch (error) {
      console.error('Error fetching variant:', error);
      if (strict) throw error;
      return null;
    }
  },

  // Удалить вариант
  async deleteVariant(id) {
    try {
      return await pb.collection('variants').delete(id);
    } catch (error) {
      console.error('Error deleting variant:', error);
      throw error;
    }
  },

  // Обновить вариант
  async updateVariant(id, data) {
    try {
      return await pb.collection('variants').update(id, data);
    } catch (error) {
      console.error('Error updating variant:', error);
      throw error;
    }
  },

};
