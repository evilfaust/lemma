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
export const TRAINERS = [
  {
    key: 'interval', title: 'Метод интервалов', exam: 'Неравенства',
    about: 'Корни, порядок, знаки и запись ответа — шаг за шагом.',
    levelCount: 10, tasksPerLevel: 5,
  },
  {
    key: 'extremum', title: 'Исследование функции', exam: 'ЕГЭ профиль №12',
    about: 'Производная, её нули и знаки: точки максимума и минимума, наибольшее и наименьшее значение на отрезке.',
    levelCount: 9, tasksPerLevel: 5,
  },
  {
    key: 'base18', title: 'Числа и неравенства', exam: 'ЕГЭ база №18',
    about: 'Числа и отрезки, точки на прямой, число m, неравенства и их решения — каждую строку решаешь сам, потом ищешь пару.',
    levelCount: 10, tasksPerLevel: 5,
  },
  {
    key: 'roots', title: 'Отбор корней на окружности', exam: 'ЕГЭ профиль №13 б',
    about: 'Серии корней и отрезок: точки серий, дуга отрезка и точки на ней — на окружности, потом каждый корень с нужным оборотом.',
    levelCount: 8, tasksPerLevel: 5,
  },
  {
    key: 'lognum', title: 'Логарифм числа', exam: 'ЕГЭ база №16, профиль №7',
    about: 'Основание и аргумент — степени одного числа: запиши их степенями и подели показатели. От log₂ 8 до log_√3 (1/27).',
    levelCount: 8, tasksPerLevel: 5,
  },
  {
    key: 'logprop', title: 'Свойства логарифмов', exam: 'ЕГЭ база №16, профиль №7',
    about: 'Сумма и разность, множитель перед логарифмом, частное и произведение, основное тождество: выбери верный шаг — неверные это частые ошибки.',
    levelCount: 9, tasksPerLevel: 5,
  },
  {
    key: 'logeq', title: 'Логарифмические уравнения', exam: 'ЕГЭ профиль №6, база №17',
    about: 'ОДЗ, уравнение без логарифма, корни и отбор посторонних — от log₂(3x + 1) = 4 до неизвестного в основании.',
    levelCount: 9, tasksPerLevel: 5,
  },
  {
    key: 'logineq', title: 'Логарифмические неравенства', exam: 'Основа №15 профильного ЕГЭ',
    about: 'ОДЗ, знак по основанию, неравенство без логарифма и ответ с учётом ОДЗ — от log₂(x − 3) < 4 до суммы логарифмов.',
    levelCount: 7, tasksPerLevel: 5,
  },
  {
    key: 'logeq13', title: 'Логарифмические уравнения: №13 а', exam: 'ЕГЭ профиль №13 а',
    about: 'Продвинутый: замена t = log x, разные основания, logₓ a и logₐ x, квадратное под логарифмом с отбором корней.',
    levelCount: 7, tasksPerLevel: 5,
  },
  {
    key: 'logineq15', title: 'Логарифмические неравенства: №15', exam: 'ЕГЭ профиль №15',
    about: 'Продвинутый: квадрат под логарифмом, замена t = log x, переменное основание и метод рационализации.',
    levelCount: 6, tasksPerLevel: 5,
  },
];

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
