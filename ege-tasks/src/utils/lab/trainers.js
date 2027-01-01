/**
 * Тренажёры лаборатории — лёгкий реестр (без генераторов и экранов): его
 * читают кабинет ученика и маршруты. Сами тренажёры грузятся по требованию
 * (`components/lab/trainer/loadTrainer.js`).
 *
 * 🚨 Ключи, число уровней и заданий сверяются с сервером
 * (`pocketbase/pb_hooks/lab_trainer_lib.js`, TRAINERS) и с модулями
 * тренажёров — `labTrainerServer.test.js`. Новый тренажёр: запись здесь +
 * в TRAINERS сервера + модуль `components/lab/<ключ>/…Module.jsx` в `loadTrainer.js`.
 */
/**
 * Темы главной страницы раздела. ordered — тренажёры темы проходят по порядку
 * (на карточке номер). Порядок самих карточек — порядок в TRAINERS.
 */
export const TRAINER_TOPICS = [
  { key: 'inequalities', title: 'Неравенства, числа, текстовые задачи', tone: 'blue' },
  { key: 'functions', title: 'Функции и тригонометрия', tone: 'violet' },
  { key: 'exp', title: 'Показательные уравнения и неравенства', tone: 'fuchsia', ordered: true, note: 'сначала первая часть, потом замена' },
  { key: 'logs', title: 'Логарифмы', tone: 'teal', ordered: true, note: 'по порядку: от вычисления до второй части ЕГЭ' },
];

/** Части экзамена — отбор на главной; у тренажёра они в `marks[].track`. */
export const TRAINER_TRACKS = [
  { key: 'base', title: 'База' },
  { key: 'part1', title: 'Профиль, 1 часть' },
  { key: 'part2', title: 'Профиль, 2 часть' },
];

export const TRAINERS = [
  {
    key: 'interval', title: 'Метод интервалов', topic: 'inequalities',
    marks: [{ track: 'part2', text: 'Основа профиля №15' }],
    about: 'Корни, порядок на прямой, кратность, знаки и запись ответа.',
    levelCount: 10, tasksPerLevel: 5,
  },
  {
    key: 'derivgraph', title: 'График функции и производная', topic: 'functions',
    marks: [{ track: 'base', text: 'База №7' }, { track: 'part1', text: 'Профиль №8' }],
    about: 'Что нарисовано — f или f′, что искать на рисунке и отметить это прямо на графике.',
    levelCount: 9, tasksPerLevel: 5,
  },
  {
    key: 'extremum', title: 'Исследование функции', topic: 'functions',
    marks: [{ track: 'part1', text: 'Профиль №12' }],
    about: 'Производная, её нули и знаки: точки экстремума, наибольшее и наименьшее на отрезке.',
    levelCount: 9, tasksPerLevel: 5,
  },
  {
    key: 'base18', title: 'Числа и неравенства', topic: 'inequalities',
    marks: [{ track: 'base', text: 'База №18' }],
    about: 'Числа на прямой, число m, решения неравенств: сначала решить каждую строку, потом найти пару.',
    levelCount: 10, tasksPerLevel: 5,
  },
  {
    key: 'wordprob', title: 'Текстовые задачи', topic: 'inequalities',
    marks: [{ track: 'base', text: 'База №20' }, { track: 'part1', text: 'Профиль №10' }],
    about: 'Что взять за x, таблица, уравнение и ответ: движение, работа, сплавы, прогрессии.',
    levelCount: 10, tasksPerLevel: 5,
  },
  {
    key: 'trigeq', title: 'Тригонометрические уравнения: №13 а', topic: 'functions', advanced: true,
    marks: [{ track: 'part2', text: 'Профиль №13 а' }],
    about: 'Одна функция, корни t и серии: от простейших до однородных и двойного угла.',
    levelCount: 9, tasksPerLevel: 5,
  },
  {
    key: 'roots', title: 'Отбор корней на окружности', topic: 'functions',
    marks: [{ track: 'part2', text: 'Профиль №13 б' }],
    about: 'Точки серий, дуга отрезка и корни на ней — каждый с нужным оборотом.',
    levelCount: 8, tasksPerLevel: 5,
  },
  {
    key: 'expeq', title: 'Показательные уравнения и неравенства', topic: 'exp',
    marks: [{ track: 'base', text: 'База №17, №18' }, { track: 'part1', text: 'Профиль №6' }],
    about: 'Обе части — степени одного числа; в неравенстве знак решает основание.',
    levelCount: 10, tasksPerLevel: 5,
  },
  {
    key: 'expsub', title: 'Показательные: №13 а и №15', topic: 'exp', advanced: true,
    marks: [{ track: 'part2', text: 'Профиль №13 а' }, { track: 'part2', text: 'Профиль №15' }],
    about: 'Замена t = aˣ, отбор t > 0, три основания и возврат к x.',
    levelCount: 10, tasksPerLevel: 5,
  },
  {
    key: 'lognum', title: 'Логарифм числа', topic: 'logs',
    marks: [{ track: 'base', text: 'База №16' }, { track: 'part1', text: 'Профиль №7' }],
    about: 'Основание и аргумент — степени одного числа: записать степенями и поделить показатели.',
    levelCount: 8, tasksPerLevel: 5,
  },
  {
    key: 'logprop', title: 'Свойства логарифмов', topic: 'logs',
    marks: [{ track: 'base', text: 'База №16' }, { track: 'part1', text: 'Профиль №7' }],
    about: 'Выбрать верный шаг преобразования: неверные варианты — частые ошибки учеников.',
    levelCount: 9, tasksPerLevel: 5,
  },
  {
    key: 'logeq', title: 'Логарифмические уравнения', topic: 'logs',
    marks: [{ track: 'base', text: 'База №17' }, { track: 'part1', text: 'Профиль №6' }],
    about: 'ОДЗ, уравнение без логарифма, корни и отбор посторонних.',
    levelCount: 9, tasksPerLevel: 5,
  },
  {
    key: 'logineq', title: 'Логарифмические неравенства', topic: 'logs',
    marks: [{ track: 'part2', text: 'Основа профиля №15' }],
    about: 'ОДЗ, знак по основанию, неравенство без логарифма и ответ с учётом ОДЗ.',
    levelCount: 7, tasksPerLevel: 5,
  },
  {
    key: 'logeq13', title: 'Логарифмические уравнения: №13 а', topic: 'logs', advanced: true,
    marks: [{ track: 'part2', text: 'Профиль №13 а' }],
    about: 'Замена t = log x, разные основания, квадратное под логарифмом с отбором корней.',
    levelCount: 7, tasksPerLevel: 5,
  },
  {
    key: 'logineq15', title: 'Логарифмические неравенства: №15', topic: 'logs', advanced: true,
    marks: [{ track: 'part2', text: 'Профиль №15' }],
    about: 'Квадрат под логарифмом, замена, переменное основание и рационализация.',
    levelCount: 6, tasksPerLevel: 5,
  },
];

export const topicOf = (trainer) => TRAINER_TOPICS.find(t => t.key === trainer.topic);

/**
 * Разделы главной: темы с тренажёрами выбранной части экзамена (пусто — все).
 * Номер `n` в упорядоченной теме не зависит от отбора.
 */
export function trainerSections(track = null) {
  return TRAINER_TOPICS.map(topic => ({
    ...topic,
    trainers: TRAINERS.filter(t => t.topic === topic.key)
      .map((t, i) => ({ ...t, n: topic.ordered ? i + 1 : null }))
      .filter(t => !track || t.marks.some(m => m.track === track)),
  })).filter(s => s.trainers.length);
}

export const trainerByKey = (key) => TRAINERS.find(t => t.key === key) || null;

/** Адрес тренажёра у ученика. */
export const trainerPath = (key) => `/student/lab/${key}`;

/**
 * Тренажёр по адресу ученического приложения: /student/lab/<ключ>; старый
 * адрес /student/lab-interval (с id работы пилота или без) — метод интервалов.
 */
export function trainerFromPath(pathname) {
  if (/^\/student\/lab-interval(?:\/[a-z0-9]{15})?\/?$/.test(pathname)) return 'interval';
  const m = /^\/student\/lab\/([a-z][a-z0-9_]*)\/?$/.exec(pathname);
  return m && trainerByKey(m[1]) ? m[1] : null;
}
