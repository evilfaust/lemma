// Редактор меняет только снимок черновика. Данные банка и выданные работы
// не перезаписываются. Все вызовы выполняются внутри manage-транзакции.
const lib = require('./daily_tests_lib.js');
function count(value) {
  if (!Number.isInteger(value) || value < 1 || value > 30) throw new BadRequestError('Укажите от 1 до 30 вариантов на тест');
  return value;
}
function prepare(app, auth, body, now) {
  const series = lib.seriesAccess(app, auth, body.series);
  if (series.getString('state') !== 'active' || series.getString('exam_type') !== 'base') throw new BadRequestError('Редактор недели доступен для действующей серии базы');
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 12) throw new BadRequestError('Подготовьте от 1 до 12 тестов');
  const variants = count(body.variants_count ?? 1);
  const existing = lib.rows(app, 'daily_tests', 'series = {:s}', { s: series.id });
  let sequence = existing.reduce((max, row) => Math.max(max, row.getInt('sequence')), 0);
  const tests = body.items.map(item => {
    if (!/^[a-z0-9]{15}$/.test(item.id || '')) throw new BadRequestError('Обновите форму подготовки недели');
    const opens = lib.date(item.opens_at), deadline = lib.date(item.deadline), title = lib.title(item.title);
    if (Date.parse(deadline) <= Date.parse(opens)) throw new BadRequestError('Срок сдачи должен быть позже открытия');
    const recipients = lib.recipients(app, auth, series, item.recipients, now);
    const old = existing.find(row => row.id === item.id);
    if (old) {
      if (old.getString('title') !== title || Date.parse(old.getString('opens_at')) !== Date.parse(opens)
        || Date.parse(old.getString('deadline')) !== Date.parse(deadline) || old.getBool('strict_deadline') !== !!item.strict_deadline
        || JSON.stringify(lib.json(old, 'recipients', null)) !== JSON.stringify(recipients)
        || lib.json(old, 'snapshot', {}).editor?.requested_variants !== variants) throw new BadRequestError('Этот пакет уже сохранён с другими настройками');
      return lib.testView(old);
    }
    const test = lib.create(app, 'daily_tests', { id: item.id, series: series.id, title, sequence: ++sequence, state: 'draft',
      opens_at: opens, deadline, strict_deadline: !!item.strict_deadline, recipients,
      snapshot: { version: 1, exam_type: 'base', source_title: title, variants: [], content_revision: 0, editor: { requested_variants: variants } } });
    lib.audit(app, auth, test, 'Создан черновик ЕДТ для редактора: ' + title);
    return lib.testView(test);
  });
  return { tests };
}
function save(app, auth, body, now) {
  const test = lib.testAccess(app, auth, body.id);
  if (test.getString('state') !== 'draft' || lib.rows(app, 'daily_test_assignments', 'test = {:t}', { t: test.id }).length) throw new BadRequestError('Изменять задания можно только у невыданного черновика');
  const series = lib.seriesAccess(app, auth, test.getString('series'));
  if (series.getString('state') !== 'active' || series.getString('exam_type') !== 'base') throw new BadRequestError('Редактор доступен для действующей серии базы');
  const previous = lib.json(test, 'snapshot', {});
  if (body.expected_revision !== (previous.content_revision || 0)) throw new BadRequestError('Вариант уже изменён в другом окне. Закройте редактор и откройте заново');
  if (!Array.isArray(body.variants)) throw new BadRequestError('Передайте варианты');
  count(body.variants.length);
  if (JSON.stringify(body.variants).length > 16000000) throw new BadRequestError('Изображения слишком большие. Уменьшите размер файлов');
  const text = (value, required = false) => {
    if (typeof value !== 'string' || value.length > 4000000 || (required && !value.trim())) throw new BadRequestError('Проверьте условие и ответ каждого задания');
    return value.trim();
  };
  const variants = body.variants.map((variant, index) => {
    if (!Array.isArray(variant.tasks) || variant.tasks.length !== 21) throw new BadRequestError('В каждом варианте базы должно быть 21 задание');
    const seen = new Set();
    const tasks = variant.tasks.map(task => {
      const topic = lib.record(app, 'topics', task.topic), number = topic.getInt('ege_number');
      if (topic.getString('exam_type') !== 'ege_base' || number < 1 || number > 21 || seen.has(number)) throw new BadRequestError('В варианте нужны все номера базы с 1 по 21');
      seen.add(number);
      const source = task.source_task ? lib.record(app, 'tasks', task.source_task) : null;
      if (source && source.getString('topic') !== topic.id) throw new BadRequestError('Замена не соответствует номеру ЕГЭ');
      const subtopics = Array.isArray(task.subtopics) ? [...new Set(task.subtopics)] : [];
      if (subtopics.some(id => lib.record(app, 'subtopics', id).getString('topic') !== topic.id)) throw new BadRequestError('Подтема не относится к номеру ЕГЭ');
      const statement = text(task.statement_md, true), image = text(task.image || '');
      if (image && !/^(?:data:image\/(?:png|jpeg|webp|gif|svg\+xml);base64,|\/api\/files\/|https:\/\/)/i.test(image)) throw new BadRequestError('Некорректная ссылка на рисунок');
      return { key: String(number), source_task: source?.id || '', topic: topic.id, number, subtopics, statement_md: statement,
        answer: text(task.answer, true), solution_md: text(task.solution_md || ''), criteria_md: text(task.criteria_md || ''),
        answer_kind: [7, 11].includes(number) || /последовательност[ьи].{0,30}цифр|набор.{0,20}цифр/i.test(statement) ? 'sequence' : 'numeric',
        response_type: 'short', grading_mode: 'auto', max_score: 1, image, show_image: !!task.show_image,
        // Правка задачи банка в редакторе: «Сохранить как работу» сверит её с карточкой.
        ...(task.edited === true && source ? { edited: true } : {}) };
    }).sort((a, b) => a.number - b.number);
    return { number: index + 1, tasks };
  });
  const workId = body.origin_work === undefined ? test.getString('source_work') : body.origin_work;
  const work = workId ? lib.record(app, 'works', workId) : null;
  if (work && work.id !== test.getString('source_work') && auth.getString('role') !== 'superadmin' && work.getString('owner') && work.getString('owner') !== auth.id) throw new ForbiddenError('Выберите свою исходную работу');
  test.set('source_work', work?.id || '');
  test.set('snapshot', { version: 1, exam_type: 'base', source_title: work?.getString('title') || test.getString('title'), variants,
    content_revision: (previous.content_revision || 0) + 1, editor: { requested_variants: variants.length, edited_at: new Date(now).toISOString() },
    // План номеров нужен быстрой замене задачи и после правки в редакторе.
    ...(previous.generation ? { generation: previous.generation } : {}) });
  app.save(test); lib.audit(app, auth, test, 'Сохранён состав ЕДТ в редакторе: ' + variants.length + ' вариантов');
  return { test: lib.testView(test) };
}
module.exports = { prepare, save };
