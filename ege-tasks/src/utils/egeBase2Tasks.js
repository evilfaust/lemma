// ЕГЭ база №2 «Размеры и единицы измерения»: соответствие «величина ↔
// возможное значение» (А–Г → 1–4). Каталог реальных объектов: у каждого —
// правдоподобный диапазон в базовых единицах (м, кг, с, м², м³) и единица,
// в которой значение печатается. 🚨 Однозначность: значение одного объекта
// не попадает даже в растянутый диапазон другого (`clashes`), иначе пару можно
// подобрать двумя способами (запас ×3, волейбольная и баскетбольная площадки
// вместе не встретятся). Сторож — __tests__/egeBase2Tasks.test.js.
import { rand, randInt } from './linearExpr';
import { fmt, plural } from './egeBase15Tasks';
import { generateTextTaskVariants, generateUniqueTextTask } from './textTaskGeneration';

// Единицы: множитель к базовой и формы слова (или одно сокращение).
export const UNITS = {
  мм: { k: 0.001, word: 'мм' }, см: { k: 0.01, word: 'см' }, м: { k: 1, word: 'м' }, км: { k: 1000, word: 'км' },
  мг: { k: 1e-6, word: 'мг' }, г: { k: 0.001, word: 'г' }, кг: { k: 1, word: 'кг' }, т: { k: 1000, word: 'т' },
  с: { k: 1, forms: ['секунда', 'секунды', 'секунд'] },
  мин: { k: 60, forms: ['минута', 'минуты', 'минут'] },
  ч: { k: 3600, forms: ['час', 'часа', 'часов'] },
  сут: { k: 86400, forms: ['сутки', 'суток', 'суток'] },
  год: { k: 365.25 * 86400, forms: ['год', 'года', 'лет'] },
  'кв. мм': { k: 1e-6, word: 'кв. мм' }, 'кв. см': { k: 1e-4, word: 'кв. см' }, 'кв. м': { k: 1, word: 'кв. м' }, 'кв. км': { k: 1e6, word: 'кв. км' },
  мл: { k: 1e-6, word: 'мл' }, л: { k: 0.001, word: 'л' }, 'м³': { k: 1, word: 'м³' }, 'км³': { k: 1e9, word: 'км³' },
};

// [название, от, до, единица, шаг] — диапазон в ЕДИНИЦЕ печати.
const ITEMS = {
  length: [
    ['толщина листа бумаги', 0.1, 0.1, 'мм', 0.1],
    ['толщина монеты', 1.5, 2.5, 'мм', 0.5],
    ['диаметр монеты', 18, 27, 'мм', 1],
    ['длина указательного пальца', 7, 9, 'см', 1],
    ['длина карандаша', 15, 19, 'см', 1],
    ['ширина садовой скамейки', 40, 50, 'см', 5],
    ['рост взрослого мужчины', 1.7, 1.9, 'м', 0.1],
    ['рост жирафа', 4.5, 5.5, 'м', 0.5],
    ['высота девятиэтажного дома', 27, 30, 'м', 1],
    ['длина футбольного поля', 100, 110, 'м', 5],
    ['высота Эйфелевой башни', 324, 324, 'м', 1],
    ['высота полёта пассажирского самолёта', 9, 11, 'км', 1],
    ['расстояние между двумя соседними городами', 150, 400, 'км', 10],
    ['радиус Земли', 6400, 6400, 'км', 100],
  ],
  mass: [
    ['масса таблетки лекарства', 200, 500, 'мг', 50],
    ['масса куриного яйца', 50, 70, 'г', 5],
    ['масса яблока', 120, 250, 'г', 10],
    ['масса литрового пакета молока', 1, 1.1, 'кг', 0.1],
    ['масса мешка картошки', 20, 40, 'кг', 5],
    ['масса взрослого человека', 55, 90, 'кг', 1],
    ['масса легкового автомобиля', 1, 2, 'т', 0.1],
    ['масса взрослого слона', 4, 6, 'т', 0.5],
    ['масса взрослого кита', 100, 150, 'т', 10],
  ],
  time: [
    ['продолжительность вспышки фотоаппарата', 0.05, 0.1, 'с', 0.01],
    ['время бега на 100 м у школьника', 13, 16, 'с', 0.1],
    ['длительность звучания одной песни', 3, 5, 'мин', 0.5],
    ['продолжительность урока', 40, 45, 'мин', 5],
    ['длительность полнометражного фильма', 90, 150, 'мин', 5],
    ['длительность авиаперелёта Москва — Владивосток', 8, 9, 'ч', 0.5],
    ['продолжительность летних каникул', 90, 92, 'сут', 1],
    ['время обращения Земли вокруг Солнца', 365, 365, 'сут', 1],
    ['средняя продолжительность жизни человека', 70, 80, 'год', 1],
  ],
  area: [
    ['площадь одной стороны монеты', 300, 500, 'кв. мм', 10],
    ['площадь почтовой марки', 4, 6, 'кв. см', 0.5],
    ['площадь купюры', 90, 100, 'кв. см', 1],
    ['площадь поверхности тумбочки', 0.2, 0.3, 'кв. м', 0.05],
    ['площадь письменного стола', 0.9, 1.2, 'кв. м', 0.1],
    ['площадь балкона в жилом доме', 2, 4, 'кв. м', 0.5],
    ['площадь комнаты', 15, 20, 'кв. м', 1],
    ['площадь волейбольной площадки', 162, 162, 'кв. м', 1],
    ['площадь баскетбольной площадки', 420, 420, 'кв. м', 1],
    ['площадь футбольного поля', 7000, 7500, 'кв. м', 100],
    ['площадь города Москвы', 2511, 2511, 'кв. км', 1],
  ],
  volume: [
    ['объём чайной ложки', 5, 5, 'мл', 1],
    ['объём стакана', 200, 250, 'мл', 50],
    ['объём пакета сока', 1, 2, 'л', 0.5],
    ['объём ведра', 10, 12, 'л', 1],
    ['объём ящика для инструментов', 60, 80, 'л', 5],
    ['объём бытового холодильника', 300, 400, 'л', 10],
    ['объём комнаты', 40, 60, 'м³', 5],
    ['объём железнодорожного вагона', 120, 140, 'м³', 10],
    ['объём бассейна', 400, 600, 'м³', 50],
    ['объём воды в Ладожском озере', 908, 908, 'км³', 1],
    ['объём воды в озере Байкал', 23615, 23615, 'км³', 1],
  ],
};

/** Каталог объектов по виду величины: { label, min, max (в базовых), unit, step }. */
export const UNIT_ITEMS = Object.fromEntries(Object.entries(ITEMS).map(([kind, list]) => [kind, list.map(
  ([label, from, to, unit, step]) => ({ label, kind, unit, step, from, to, min: from * UNITS[unit].k, max: to * UNITS[unit].k }),
)]));

/** Запись значения: «3,5 минуты», «23 615 км³». */
export function valueText(value, unit) {
  const u = UNITS[unit];
  const shown = fmt(Math.round(value * 1e6) / 1e6);
  return `${shown} ${u.forms ? plural(value, u.forms) : u.word}`;
}

function pickValue(item) {
  const steps = Math.round((item.to - item.from) / item.step);
  return Math.round((item.from + randInt(0, steps) * item.step) * 1e6) / 1e6;
}

/** Запас правдоподобия: значение одного объекта не попадает в диапазон другого, растянутый в столько раз. */
export const CLASH_FACTOR = 3;
/** Значение base (в базовых единицах) правдоподобно и для объекта b? */
export const clashes = (base, b) => base >= b.min / CLASH_FACTOR && base <= b.max * CLASH_FACTOR;

const LETTERS = ['А', 'Б', 'В', 'Г'];
function shuffled(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = randInt(0, i); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

function buildTask(type, items) {
  const values = items.map(item => ({ item, value: pickValue(item) }));
  for (const [i, { value, item }] of values.entries()) {
    const base = value * UNITS[item.unit].k;
    if (values.some((other, j) => j !== i && clashes(base, other.item))) return null;
  }
  const right = shuffled(values.map((v, i) => i)); // позиция справа → номер объекта
  const answer = values.map((_, i) => right.indexOf(i) + 1).join('');
  if (answer === '1234') return null; // ответ «по порядку» — слишком легко
  const statement_md = [
    'Установите соответствие между величинами и их возможными значениями: к каждому элементу первого столбца подберите соответствующий элемент из второго столбца.',
    ['| ВЕЛИЧИНЫ | ВОЗМОЖНЫЕ ЗНАЧЕНИЯ |', '|---|---|',
      ...values.map((v, i) => {
        const r = values[right[i]];
        return `| ${LETTERS[i]}) ${v.item.label} | ${i + 1}) ${valueText(r.value, r.item.unit)} |`;
      })].join('\n'),
    'Запишите в ответ цифры, расположив их в порядке, соответствующем буквам:',
    [`| ${LETTERS.join(' | ')} |`, `| ${LETTERS.map(() => '---').join(' | ')} |`, `| ${LETTERS.map(() => ' ').join(' | ')} |`].join('\n'),
  ].join('\n\n');
  return { statement_md, answer, modelKey: JSON.stringify([type, values.map(v => [v.item.label, v.value])]) };
}

const sameKind = kind => () => {
  const pool = UNIT_ITEMS[kind];
  const chosen = shuffled(pool).slice(0, 4);
  return buildTask(kind, chosen);
};

function mixed() {
  const kinds = shuffled(Object.keys(UNIT_ITEMS)).slice(0, 4);
  return buildTask('mixed', kinds.map(kind => rand(UNIT_ITEMS[kind])));
}

const MAKERS = {
  length: sameKind('length'), mass: sameKind('mass'), time: sameKind('time'),
  area: sameKind('area'), volume: sameKind('volume'), mixed,
};

const TYPES = {
  length: ['Единицы длины', 'Единицы измерения длины'],
  mass: ['Единицы массы', 'Единицы измерения массы'],
  time: ['Единицы времени', 'Единицы измерения времени'],
  area: ['Единицы площади', 'Единицы измерения площади'],
  volume: ['Единицы объёма', 'Единицы измерения объёма'],
  mixed: ['Разные величины в одном задании', 'Различные единицы измерения'],
};

export const EGE_BASE_2_TYPES = Object.fromEntries(
  Object.entries(TYPES).map(([type, [label, subtopic]]) => [type, { label, subtopic }]),
);
export const UNITS_MATCH_LABELS = Object.fromEntries(Object.entries(TYPES).map(([type, [label]]) => [type, label]));
export const UNITS_MATCH_GROUPS = [{ label: 'Величины и их значения · ЕГЭ база №2', keys: Object.keys(TYPES) }];

/** Одно задание типа или null (не нашлось однозначной четвёрки). */
export function makeUnitsTask(type) {
  for (let attempt = 0; attempt < 2000; attempt++) {
    const t = MAKERS[type]();
    if (t) return t;
  }
  return null;
}

export function generateEgeBase2Task(type, usedModels, usedStatements) {
  return generateUniqueTextTask(() => makeUnitsTask(type), TYPES[type][0], usedModels, usedStatements);
}

export function generateUnitsMatchVariants(settings) {
  return generateTextTaskVariants(settings, EGE_BASE_2_TYPES, generateEgeBase2Task);
}
