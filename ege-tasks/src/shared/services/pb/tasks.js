import { pb, _logAudit } from './client.js';
import { getFullListByOr } from './chunked.js';
import { shuffleArray } from '../../utils/shuffle';
import { escapeFilter } from '../../utils/escapeFilter';
import { searchCaseVariants, MIN_SEARCH_LENGTH } from '../../utils/searchVariants';
import { parseSdamgiaSearch } from '../../utils/sdamgiaSearch';
import { normalizeCodeQuery } from '../../../utils/taskCode';

// Тема задачи — на клиенте, а не через expand (аудит 25.10.2026): в списке
// темы expand=topic повторял одну и ту же запись темы в каждой из 500 задач —
// ~20 % ответа и ~0,3 с сервера. Здесь тема одна на весь список, форма та же
// (record.expand.topic — полная запись темы), её читают 17 экранов.
async function withTopicExpand(records) {
  const ids = [...new Set((records || []).map((r) => r.topic).filter(Boolean))];
  if (!ids.length) return records;
  let topics;
  try {
    topics = await getFullListByOr('topics', 'id', ids, { requestKey: null });
  } catch (error) {
    console.error('Error fetching topics for tasks:', error);
    return records;
  }
  const byId = new Map(topics.map((t) => [t.id, t]));
  for (const r of records) {
    const topic = byId.get(r.topic);
    if (topic) r.expand = { ...(r.expand || {}), topic };
  }
  return records;
}

// Что переходит в копию задачи (рисунки — отдельно, в copyTask).
const COPIED_FIELDS = [
  'topic', 'subtopic', 'tags', 'difficulty', 'statement_md', 'answer', 'solution_md', 'explanation_md',
  'criteria_md', 'max_score', 'exam_part', 'source', 'year', 'image_url', 'latex_needs_review',
];

export const tasksApi = {
  _buildTasksFilter(filters = {}) {
    const filterArr = [];

    // Поиск по коду, тексту и номеру с «Решу ЕГЭ/ОГЭ». Кириллица в SQLite
    // регистрозависима, поэтому перебираем написания — см. searchCaseVariants.
    const search = String(filters.search || '').trim();
    const sdamgia = parseSdamgiaSearch(search);
    if (sdamgia.exact) {
      // Ссылка или «№ 311151» — по тексту такое искать нечего.
      // `!= ""` обязательно: PocketBase создаёт индекс необязательного поля
      // частичным (WHERE sdamgia_id != ''), а SQLite берёт такой индекс только
      // если это условие есть и в запросе — иначе скан 25 тыс. строк.
      filterArr.push(`(sdamgia_id != "" && sdamgia_id = "${escapeFilter(sdamgia.id)}")`);
    } else if (search.length >= MIN_SEARCH_LENGTH) {
      const conds = searchCaseVariants(search).flatMap((v) => {
        const term = escapeFilter(v);
        return [`code ~ "${term}"`, `statement_md ~ "${term}"`];
      });
      // Код набран как попало («п12 34», латинская P) → канонический П12-034;
      // прежний код со старой распечатки («12-034») ищется в old_codes (v3.9.397).
      const codeQuery = normalizeCodeQuery(search);
      if (codeQuery) conds.push(`code ~ "${escapeFilter(codeQuery)}"`);
      conds.push(`old_codes ~ "${escapeFilter(search)}"`);
      // Голое число могло быть и куском условия — номер решу добавляем как
      // ещё один вариант, а не вместо текстового поиска.
      if (sdamgia.id) conds.push(`sdamgia_id = "${escapeFilter(sdamgia.id)}"`);
      filterArr.push(`(${conds.join(' || ')})`);
    }

    if (filters.topic) {
      filterArr.push(`topic = "${escapeFilter(filters.topic)}"`);
    }

    // Фильтрация по подтеме - это Multiple relation (массив)
    // Используем оператор ~ для проверки наличия ID в массиве
    if (filters.subtopic) {
      filterArr.push(`subtopic ~ "${escapeFilter(filters.subtopic)}"`);
    }

    // Фильтрация по массиву подтем (несколько подтем)
    if (filters.subtopics && filters.subtopics.length > 0) {
      const subtopicFilters = filters.subtopics.map(stId => `subtopic ~ "${escapeFilter(stId)}"`);
      filterArr.push(`(${subtopicFilters.join(' || ')})`);
    }

    // Фильтрация по тегам (несколько тегов)
    if (filters.tags && filters.tags.length > 0) {
      const tagFilters = filters.tags.map(tagId => `tags ~ "${escapeFilter(tagId)}"`);
      filterArr.push(`(${tagFilters.join(' || ')})`);
    }

    if (filters.difficulty) {
      filterArr.push(`difficulty = "${escapeFilter(filters.difficulty)}"`);
    }

    if (filters.hasAnswer !== undefined) {
      filterArr.push(filters.hasAnswer ? `answer != ""` : `answer = ""`);
    }

    if (filters.hasSolution !== undefined) {
      filterArr.push(filters.hasSolution ? `solution_md != ""` : `solution_md = ""`);
    }

    if (filters.hasImage !== undefined) {
      filterArr.push(filters.hasImage ? `has_image = true` : `has_image = false`);
    }

    if (filters.source) {
      filterArr.push(`source ~ "${escapeFilter(filters.source)}"`);
    }

    if (filters.year) {
      filterArr.push(`year = ${Number(filters.year) || 0}`);
    }

    // Фильтрация по контексту (exam_type темы)
    if (filters.exam_type) {
      filterArr.push(`topic.exam_type = "${escapeFilter(filters.exam_type)}"`);
    }

    // «Требует проверки» — сюда ведут строки обзора «Банка задач».
    if (filters.issue === 'latex') filterArr.push('latex_needs_review = true');
    if (filters.issue === 'notopic') filterArr.push('topic = ""');

    return filterArr.length > 0 ? filterArr.join(' && ') : '';
  },

  // Внутри одной темы код сортируется по номеру (code_seq): строкой
  // «П16-1000» встал бы раньше «П16-999». Без темы — строкой, буквы экзамена
  // при этом группируют задачи (v3.9.397).
  _buildTasksSort(sortBy, filters = {}) {
    const byCode = filters.topic ? 'code_seq,code' : 'code';
    switch (sortBy) {
      case 'difficulty':
        return `difficulty,${byCode}`;
      case 'created':
        return '-created';
      case 'updated':
        return '-updated';
      case 'code':
      default:
        return byCode;
    }
  },

  // strict — сбой бросается: иначе он выглядит как «Нет задач».
  async getTasksPage({ page = 1, perPage = 20, filters = {}, strict = false } = {}) {
    try {
      const filterString = this._buildTasksFilter(filters);
      const sort = this._buildTasksSort(filters.sortBy, filters);

      const result = await pb.collection('tasks').getList(page, perPage, {
        filter: filterString,
        expand: 'tags,subtopic',
        sort,
      });
      await withTopicExpand(result.items);
      return result;
    } catch (error) {
      console.error('Error fetching tasks page:', error);
      if (strict) throw error;
      return {
        items: [],
        page,
        perPage,
        totalItems: 0,
        totalPages: 0,
      };
    }
  },

  async getTasks(filters = {}, { strict = false } = {}) {
    try {
      const filterString = this._buildTasksFilter(filters);
      const sort = this._buildTasksSort(filters.sortBy, filters);

      const records = await pb.collection('tasks').getFullList({
        filter: filterString,
        expand: 'tags,subtopic',
        sort,
      });
      return await withTopicExpand(records);
    } catch (error) {
      console.error('Error fetching tasks:', error);
      if (strict) throw error;
      return [];
    }
  },

  /**
   * Сюжеты ОГЭ для практического блока заданий 1–5.
   *
   * Задания 1–5 ОГЭ самодостаточны (вводная + план вшиты в текст), но
   * сгруппированы в «сюжеты» через relation tasks.context → task_contexts
   * (один план/ситуация = один контекст). Чтобы собрать связный блок 1–5
   * с ОБЩИМ планом, генератор берёт все 5 заданий из одного сюжета.
   *
   * Возвращает только ПОЛНЫЕ сюжеты (есть хотя бы по одной задаче каждого
   * из номеров 1..5). Внутри — задачи сгруппированы по номеру задания.
   * Поле `title` — название сюжета (из task_contexts) для выбора учителем.
   *
   * @returns {Promise<Array<{ id: string, title: string, byNum: Object<number, Array> }>>}
   */
  async getOgeContextBlocks() {
    try {
      const tasks = await pb.collection('tasks').getFullList({
        filter: 'context != "" && topic.exam_type = "oge"',
        expand: 'topic,context,tags,subtopic',
        sort: 'code',
      });

      const blocks = new Map();
      for (const t of tasks) {
        const num = t.expand?.topic?.ege_number;
        if (!num || num < 1 || num > 5) continue;
        if (!blocks.has(t.context)) {
          blocks.set(t.context, {
            id: t.context,
            title: t.expand?.context?.title || '',
            byNum: {},
          });
        }
        const b = blocks.get(t.context);
        if (!b.title && t.expand?.context?.title) b.title = t.expand.context.title;
        (b.byNum[num] ||= []).push(t);
      }

      // Только полные сюжеты — где есть все номера 1..5
      return [...blocks.values()]
        .filter(b => [1, 2, 3, 4, 5].every(n => (b.byNum[n] || []).length > 0))
        .sort((a, b) => (a.title || '').localeCompare(b.title || '', 'ru'));
    } catch (error) {
      console.error('Error fetching OGE context blocks:', error);
      return [];
    }
  },

  // Получить случайные задачи
  // strict — сбой чтения бросить: «не прочиталось» ≠ «в банке нет задач».
  async getRandomTasks(count, filters = {}, { strict = false } = {}) {
    try {
      const allTasks = await this.getTasks(filters, { strict });

      // Перемешиваем массив
      const shuffled = shuffleArray(allTasks);

      // Берем первые count элементов
      return shuffled.slice(0, count);
    } catch (error) {
      console.error('Error fetching random tasks:', error);
      if (strict) throw error;
      return [];
    }
  },

  // Получить задачи БЕЗ ПОВТОРЕНИЙ (исключая уже использованные)
  async getRandomTasksWithoutRepetition(count, filters = {}, excludeTaskIds = []) {
    try {
      const allTasks = await this.getTasks(filters);

      // Фильтруем, исключая уже использованные задачи
      const availableTasks = allTasks.filter(task => !excludeTaskIds.includes(task.id));

      if (availableTasks.length < count) {
        console.warn(`Доступно только ${availableTasks.length} неиспользованных задач из ${count} запрошенных`);
      }

      // Перемешиваем массив
      const shuffled = shuffleArray(availableTasks);

      // Берем первые count элементов
      return shuffled.slice(0, count);
    } catch (error) {
      console.error('Error fetching tasks without repetition:', error);
      return [];
    }
  },

  // Получить задачи с ПРОГРЕССИВНОЙ СЛОЖНОСТЬЮ
  async getTasksWithProgressiveDifficulty(count, filters = {}, excludeTaskIds = []) {
    try {
      const allTasks = await this.getTasks(filters);

      // Фильтруем, исключая уже использованные задачи
      const availableTasks = allTasks.filter(task => !excludeTaskIds.includes(task.id));

      // Группируем задачи по сложности
      const tasksByDifficulty = {
        '1': [],
        '2': [],
        '3': [],
        '4': [],
        '5': []
      };

      availableTasks.forEach(task => {
        const difficulty = task.difficulty || '1';
        if (tasksByDifficulty[difficulty]) {
          tasksByDifficulty[difficulty].push(task);
        }
      });

      // Перемешиваем задачи в каждой группе сложности
      Object.keys(tasksByDifficulty).forEach(diff => {
        tasksByDifficulty[diff] = shuffleArray(tasksByDifficulty[diff]);
      });

      // Рассчитываем распределение по сложности (прогрессивное)
      // Например, для 10 задач: 4 легких, 3 средних, 2 сложных, 1 очень сложная
      const distribution = this._calculateProgressiveDistribution(count);

      // Собираем задачи согласно распределению
      const result = [];
      distribution.forEach(({ difficulty, taskCount }) => {
        const tasks = tasksByDifficulty[difficulty].slice(0, taskCount);
        result.push(...tasks);
      });

      return result;
    } catch (error) {
      console.error('Error fetching tasks with progressive difficulty:', error);
      return [];
    }
  },

  // Вспомогательный метод для расчета прогрессивного распределения
  _calculateProgressiveDistribution(totalCount) {
    // Распределение: 40% сложность 1, 30% сложность 2, 20% сложность 3, 10% сложность 4+5
    const dist = [
      { difficulty: '1', taskCount: Math.ceil(totalCount * 0.4) },
      { difficulty: '2', taskCount: Math.ceil(totalCount * 0.3) },
      { difficulty: '3', taskCount: Math.ceil(totalCount * 0.2) },
      { difficulty: '4', taskCount: Math.ceil(totalCount * 0.07) },
      { difficulty: '5', taskCount: Math.ceil(totalCount * 0.03) }
    ];

    // Корректируем, чтобы сумма была ровно totalCount
    let currentSum = dist.reduce((sum, d) => sum + d.taskCount, 0);
    while (currentSum > totalCount) {
      // Уменьшаем с конца
      for (let i = dist.length - 1; i >= 0 && currentSum > totalCount; i--) {
        if (dist[i].taskCount > 0) {
          dist[i].taskCount--;
          currentSum--;
        }
      }
    }

    return dist.filter(d => d.taskCount > 0);
  },

  // Коды задач темы — для подсказки «будет ≈ П12-427» (раньше тянулась вся
  // тема с условиями и решениями ради одного поля).
  async getTaskCodesByTopic(topicId) {
    if (!topicId) return [];
    const records = await pb.collection('tasks').getFullList({
      filter: `topic = "${escapeFilter(topicId)}" && code != ""`,
      fields: 'code',
      batch: 1000,
      requestKey: null,
    });
    return records.map((r) => r.code).filter(Boolean);
  },

  // id тегов задач под фильтром каталога — только поле tags
  // (для «доступных тегов» генератора).
  async getTaskTagIds(filters = {}) {
    const records = await pb.collection('tasks').getFullList({
      filter: this._buildTasksFilter(filters),
      fields: 'tags',
      batch: 1000,
      requestKey: null,
    });
    const ids = new Set();
    for (const r of records) {
      const tags = Array.isArray(r.tags) ? r.tags : (r.tags ? [r.tags] : []);
      tags.forEach((id) => { if (id) ids.add(id); });
    }
    return [...ids];
  },

  // Получить задачу по ID
  async getTask(id) {
    try {
      return await pb.collection('tasks').getOne(id, {
        expand: 'topic,tags,subtopic',
      });
    } catch (error) {
      console.error('Error fetching task:', error);
      return null;
    }
  },

  // Создать задачу
  async createTask(data) {
    try {
      const rec = await pb.collection('tasks').create(data);
      _logAudit('create', 'tasks', rec.id, rec.code || rec.statement_md?.slice(0, 80));
      return rec;
    } catch (error) {
      console.error('Error creating task:', error);
      throw error;
    }
  },

  /**
   * Новая задача из готовой; patch — правки поверх неё (как у updateTask).
   * Код присвоит сервер. Номер и ссылка «Решу» не переносятся: это уже другая
   * задача, и «Сверить с «Решу»» затёрло бы её правки.
   *
   * Рисунки скачиваются ДО создания: не скачались — копии нет. Файлы копии
   * свои, поэтому прежнюю задачу потом можно удалить.
   * @returns {Promise<{ task: object, lost: number }>} lost — рисунков не
   *   удалось сохранить (задача при этом уже создана)
   */
  async copyTask(task, patch = {}) {
    const load = async (url, name) => {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const blob = await resp.blob();
      return new File([blob], name, { type: blob.type });
    };

    const data = { has_image: Boolean(task.has_image) };
    COPIED_FIELDS.forEach((key) => { if (task[key]) data[key] = task[key]; });
    Object.assign(data, patch);
    if (data.image === null) delete data.image; // рисунок убрали
    const keepsFile = task.image && !('image' in patch) && !patch.image_url;
    let images;
    try {
      const records = await pb.collection('task_images').getFullList({ filter: `task = "${escapeFilter(task.id)}"`, sort: 'role,order' });
      if (keepsFile) data.image = await load(pb.files.getUrl(task, task.image), task.image);
      images = await Promise.all(records.map(async (record) => ({
        record, file: await load(this.getTaskImageRecordUrl(record), record.file),
      })));
    } catch (error) {
      console.error('Error loading images for a task copy:', error);
      error.userText = 'Не удалось скачать рисунки задачи, копия не создана.';
      throw error;
    }

    let copy = await this.createTask(data);
    let lost = 0;
    const texts = {};
    for (const { record, file } of images) {
      try {
        const own = await this.createTaskImage({
          task: copy.id, role: record.role, order: record.order, fileBlob: file,
          sdamgia_file_id: record.sdamgia_file_id, original_url: record.original_url,
          width: record.width, height: record.height,
        });
        // В тексте стоят ссылки на файлы прежней задачи — у копии они свои.
        for (const key of ['statement_md', 'solution_md', 'criteria_md']) {
          const text = texts[key] ?? copy[key] ?? '';
          const next = text.replaceAll(`/${record.id}/${record.file}`, `/${own.id}/${own.file}`);
          if (next !== text) texts[key] = next;
        }
      } catch {
        lost += 1; // причину уже записал createTaskImage
      }
    }
    // Копия уже есть: сбой здесь — не повод предлагать создать её ещё раз.
    if (Object.keys(texts).length) {
      try { copy = await this.updateTask(copy.id, texts); } catch { lost = images.length; }
    }
    return { task: copy, lost };
  },

  /**
   * Где стоит задача и как её решают — для окна правки. Работы — те, что видит
   * учитель; hidden — сколько ещё работ у коллег. Ответы: ученики Lemma (own) и
   * журнал «Решу» (reshu), { c: верных, n: всего }.
   * Ошибка — исключение: «не узнали» ≠ «нигде не стоит».
   */
  async getTaskStanding(task) {
    const count = async (collection, filter) => (
      await pb.collection(collection).getList(1, 1, { filter, fields: 'id', requestKey: null })
    ).totalItems;
    const score = async (collection, filter) => {
      const [n, c] = await Promise.all([count(collection, filter), count(collection, `${filter} && is_correct = true`)]);
      return { c, n };
    };
    const [variants, own, reshu] = await Promise.all([
      pb.collection('variants').getFullList({
        filter: `tasks ~ "${escapeFilter(task.id)}"`, fields: 'work,number', requestKey: null,
      }),
      score('attempt_answers', `task = "${escapeFilter(task.id)}"`),
      task.sdamgia_id ? score('ext_journal_task_results', `problem_id = "${escapeFilter(task.sdamgia_id)}"`) : { c: 0, n: 0 },
    ]);
    const ids = [...new Set(variants.map((variant) => variant.work).filter(Boolean))];
    const works = await getFullListByOr('works', 'id', ids, { fields: 'id,title,created,archived', requestKey: null });
    return {
      works: works
        .map((work) => ({
          ...work,
          variants: variants.filter((variant) => variant.work === work.id).map((variant) => variant.number).sort((a, b) => a - b),
        }))
        .sort((a, b) => String(b.created).localeCompare(String(a.created))),
      hidden: ids.length - works.length,
      own,
      reshu,
    };
  },

  // Лёгкий индекс задач темы для поиска дублей при импорте работы целиком
  // (WORK_IMPORT_FORMAT.md). Отличается от getTaskStatementsAndCodes наличием
  // id и answer: найденную задачу нужно не только опознать, но и подставить
  // в вариант вместо создания копии.
  async getTasksForDedup(topicId) {
    if (!topicId) return [];
    try {
      return await pb.collection('tasks').getFullList({
        filter: `topic = "${escapeFilter(topicId)}"`,
        fields: 'id,code,statement_md,answer',
      });
    } catch (error) {
      console.error('Error fetching tasks for dedup:', error);
      return [];
    }
  },

  // Карта sdamgia_id → task.id для набора решу-id (для связки внешних результатов).
  async getTaskIdsBySdamgiaIds(sdamgiaIds = []) {
    const map = {};
    try {
      const ids = [...new Set(sdamgiaIds.map(String).filter(Boolean))];
      if (!ids.length) return map;
      const CHUNK = 40;
      for (let i = 0; i < ids.length; i += CHUNK) {
        const chunk = ids.slice(i, i + CHUNK);
        // `!= ""` снаружи — иначе частичный индекс idx_tasks_sdamgia_id не берётся.
        const ors = chunk.map((s) => `sdamgia_id = "${escapeFilter(s)}"`).join(' || ');
        const filter = `sdamgia_id != "" && (${ors})`;
        const recs = await pb.collection('tasks').getFullList({ filter, fields: 'id,sdamgia_id' });
        for (const r of recs) if (r.sdamgia_id) map[r.sdamgia_id] = r.id;
      }
    } catch (error) {
      console.error('Error mapping sdamgia ids:', error);
    }
    return map;
  },

  // Задачи банка по списку решу-id — для работы по номерам «Решу ЕГЭ».
  // Одна sdamgia_id может жить в нескольких задачах (база и профиль, дубль) —
  // отдаём все, выбор делает `pickBankTask` (utils/reshuTaskList.js).
  async getTasksBySdamgiaIds(sdamgiaIds = []) {
    const ids = [...new Set(sdamgiaIds.map(String).filter(Boolean))];
    if (!ids.length) return [];
    // `!= ""` снаружи — иначе частичный индекс idx_tasks_sdamgia_id не берётся.
    return getFullListByOr('tasks', 'sdamgia_id', ids, {
      fields: 'id,code,topic,sdamgia_id,statement_md,answer,exam_part,has_image',
    }, { extraFilter: 'sdamgia_id != ""' });
  },

  // Обновить задачу
  async updateTask(id, data) {
    try {
      const rec = await pb.collection('tasks').update(id, data);
      _logAudit('update', 'tasks', rec.id, rec.code || rec.statement_md?.slice(0, 80));
      return rec;
    } catch (error) {
      console.error('Error updating task:', error);
      throw error;
    }
  },

  // Удалить задачу
  async deleteTask(id) {
    try {
      // Заранее получаем code для журнала (после delete уже не достанем).
      let summary = id;
      try {
        const t = await pb.collection('tasks').getOne(id, { fields: 'id,code' });
        summary = t.code || id;
      } catch (_) {}
      const res = await pb.collection('tasks').delete(id);
      _logAudit('delete', 'tasks', id, summary);
      return res;
    } catch (error) {
      console.error('Error deleting task:', error);
      throw error;
    }
  },

  /**
   * Где используются задачи: id задачи → список мест («работы», «листки»…).
   * Нужна, чтобы НЕ удалять задачу, которая где-то стоит: необязательные
   * relation PocketBase при удалении молча чистит (задача пропала бы из
   * работы), а `listok_items` удаляет каскадом вместе с задачей.
   * Ошибка любого запроса — исключение: «не знаем» ≠ «не используется».
   */
  async getTasksUsage(taskIds = []) {
    const ids = [...new Set(taskIds.filter(Boolean))];
    const usage = new Map();
    if (!ids.length) return usage;
    const refs = [
      ['variants', 'tasks', '~', 'работы'],
      ['cards', 'tasks', '~', 'карточки'],
      ['attempt_answers', 'task', '=', 'ответы учеников'],
      ['listok_items', 'task', '=', 'листки'],
      ['marathons', 'tasks', '~', 'марафоны'],
      ['route_sheets', 'tasks', '~', 'маршрутные листы'],
      ['cryptograms', 'tasks', '~', 'шифровки'],
      ['qr_worksheets', 'tasks', '~', 'QR-листы'],
      ['pixel_art_worksheets', 'tasks', '~', 'пиксель-арты'],
      ['pixel_art_team_sets', 'shared_tasks', '~', 'командные раскраски'],
      ['mc_tests', 'variants', '~', 'тесты A/B/C/D'],
    ];
    const lists = await Promise.all(refs.map(([col, field, op]) => getFullListByOr(
      col, field, ids, { fields: `id,${field}` }, { op },
    )));
    refs.forEach(([, field, , label], i) => {
      for (const rec of lists[i]) {
        const raw = rec[field];
        const text = typeof raw === 'string' ? raw : JSON.stringify(raw ?? '');
        for (const id of ids) {
          if (!text.includes(id)) continue;
          const places = usage.get(id) || [];
          if (!places.includes(label)) places.push(label);
          usage.set(id, places);
        }
      }
    });
    return usage;
  },

  // Удалить задачу принудительно: сначала убрать из всех связанных записей.
  // 🚨 Задачу, которую решали ученики, PocketBase не удалит (ответы на неё
  // ссылаются), поэтому проверяем ДО правок: раньше она успевала пропасть из
  // всех работ, а сама оставалась (3.9.625).
  async forceDeleteTask(taskId) {
    const answered = await pb.collection('attempt_answers').getList(1, 1, {
      filter: `task = "${escapeFilter(taskId)}"`, fields: 'id', skipTotal: true, requestKey: null,
    });
    if (answered.items.length) {
      const error = new Error('Задачу решали ученики');
      error.code = 'has_answers';
      throw error;
    }
    const refs = [
      'variants',
      'cards',
      'qr_worksheets',
      'pixel_art_worksheets',
      'marathons',
    ];
    for (const col of refs) {
      try {
        const records = await pb.collection(col).getFullList({
          filter: `tasks ~ "${taskId}"`,
        });
        for (const rec of records) {
          const ids = Array.isArray(rec.tasks) ? rec.tasks : [];
          const next = ids.filter(id => id !== taskId);
          try {
            await pb.collection(col).update(rec.id, { tasks: next });
          } catch {
            // если поле обязательно и стало пустым — удаляем всю запись
            try { await pb.collection(col).delete(rec.id); } catch {}
          }
        }
      } catch {}
    }
    return await pb.collection('tasks').delete(taskId);
  },

  // Получить URL изображения
  getImageUrl(record, filename) {
    return pb.files.getUrl(record, filename);
  },

  // Получить универсальный URL изображения задачи (локальный файл или внешний URL)
  getTaskImageUrl(task) {
    if (!task) return '';
    if (task.image_url) return task.image_url;
    if (task.image) return pb.files.getUrl(task, task.image);
    return '';
  },

  // ============ ИЗОБРАЖЕНИЯ ЗАДАЧ (task_images, для ЕГЭ часть 2) ============

  /**
   * Получить все картинки задачи, сгруппированные по ролям и упорядоченные.
   * Возвращает { condition: [rec, ...], solution: [...], criteria: [...] }.
   */
  async getTaskImages(taskId) {
    if (!taskId) return { condition: [], solution: [], criteria: [] };
    try {
      const items = await pb.collection('task_images').getFullList({
        filter: `task = "${taskId}"`,
        sort: 'role,order',
      });
      const grouped = { condition: [], solution: [], criteria: [] };
      for (const it of items) {
        const role = it.role || 'condition';
        if (!grouped[role]) grouped[role] = [];
        grouped[role].push(it);
      }
      return grouped;
    } catch (error) {
      console.error('Error fetching task_images:', error);
      return { condition: [], solution: [], criteria: [] };
    }
  },

  /**
   * URL файла из task_images record. role/order игнорируются — берём `file` напрямую.
   */
  getTaskImageRecordUrl(record) {
    if (!record || !record.file) return '';
    return pb.files.getUrl(record, record.file);
  },

  /**
   * Поиск задачи по sdamgia_id — для идемпотентности импорта.
   * Возвращает запись или null.
   */
  async findTaskBySdamgiaId(sdamgiaId) {
    if (!sdamgiaId) return null;
    try {
      const safe = String(sdamgiaId).replace(/"/g, '');
      const items = await pb.collection('tasks').getList(1, 1, {
        filter: `sdamgia_id != "" && sdamgia_id = "${safe}"`,
      });
      return items.items[0] || null;
    } catch (error) {
      console.error('Error finding task by sdamgia_id:', error);
      return null;
    }
  },

  /**
   * Создать запись task_images. `fileBlob` — File или Blob с изображением.
   * Поля null/undefined опускаются (PB не принимает null в text/url).
   */
  async createTaskImage({ task, role, order, fileBlob, fileName, sdamgia_file_id, original_url, width, height }) {
    if (!task) throw new Error('createTaskImage: task обязателен');
    const fd = new FormData();
    fd.append('task', task);
    fd.append('role', role || 'condition');
    if (order != null) fd.append('order', String(order));
    if (fileBlob) {
      const name = fileName || `img_${role}_${order || 1}.png`;
      const file = fileBlob instanceof File ? fileBlob : new File([fileBlob], name, { type: fileBlob.type || 'image/png' });
      fd.append('file', file);
    }
    if (sdamgia_file_id) fd.append('sdamgia_file_id', String(sdamgia_file_id));
    if (original_url) fd.append('original_url', original_url);
    if (width != null) fd.append('width', String(width));
    if (height != null) fd.append('height', String(height));
    try {
      return await pb.collection('task_images').create(fd);
    } catch (error) {
      console.error('Error creating task_image:', error);
      throw error;
    }
  },

  /**
   * Удалить запись task_images. Каскад не нужен — это лист дерева.
   */
  async deleteTaskImage(id) {
    try {
      return await pb.collection('task_images').delete(id);
    } catch (error) {
      console.error('Error deleting task_image:', error);
      throw error;
    }
  },

  /**
   * Скачать картинку с внешнего URL и залить в task_images.
   * Возвращает созданную запись или null при ошибке.
   * Идемпотентность по sdamgia_file_id — если запись для этой (task, file_id) уже
   * существует, она НЕ создаётся повторно (возвращается существующая).
   */
  async uploadTaskImageFromUrl({ task, role, order, url, sdamgia_file_id }) {
    if (!task || !url) return null;
    try {
      // Дедуп по (task, role, order): защита от повторного импорта той же задачи.
      // Не дедупим по file_id — одна и та же картинка sdamgia может встретиться
      // в задаче на разных позициях (напр., чертёж и в условии, и в решении,
      // или один чертёж дважды в длинном решении).
      if (order != null) {
        const found = await pb.collection('task_images').getList(1, 1, {
          filter: `task = "${task}" && role = "${role}" && order = ${order}`,
        });
        if (found.items[0]) return found.items[0];
      }

      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const blob = await resp.blob();
      // Имя файла из URL (?id=145381 → 145381.png)
      const idMatch = String(url).match(/[?&]id=(\d+)/);
      const ext = (blob.type || '').includes('svg') ? 'svg'
                 : (blob.type || '').includes('jpeg') ? 'jpg'
                 : 'png';
      const fileName = `${sdamgia_file_id || idMatch?.[1] || `img_${role}_${order}`}.${ext}`;

      return await this.createTaskImage({
        task,
        role,
        order,
        fileBlob: blob,
        fileName,
        sdamgia_file_id,
        original_url: url,
      });
    } catch (error) {
      console.error(`Error uploading image from ${url}:`, error);
      return null;
    }
  },

};
