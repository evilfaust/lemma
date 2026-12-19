// ЕГЭ база №11 и №13: готовые типы генератора стереометрии
// (`utils/stereo/examTasks.js`) → слоты полного варианта базы и ЕДТ.
// Таблица лёгкая (без движка стереометрии): сам генератор грузится лениво
// в `egeBaseStereoTasks.js`. Сосуд бывает призмой или цилиндром, аквариум —
// кубом или параллелепипедом: такие типы записаны по разу на подтему банка,
// `match` отбирает задания нужной формы по тексту условия.

const ROUND = 'Круглые тела';
const PRISM = 'Призма';

export const STEREO_EXAM_ENTRIES = [
  // №11 — прикладная стереометрия
  { type: 'b11_pour', number: 11, subtopic: ROUND, match: 'цилиндрическ', label: 'Воду перелили в сосуд шире (цилиндр)' },
  { type: 'b11_pour', number: 11, subtopic: PRISM, match: 'призм', label: 'Воду перелили в сосуд шире (призма)' },
  { type: 'b11_detail', number: 11, subtopic: ROUND, match: 'цилиндрическ', label: 'Деталь в воде: объём детали (цилиндр)' },
  { type: 'b11_detail', number: 11, subtopic: PRISM, match: 'призм', label: 'Деталь в воде: объём детали (призма)' },
  { type: 'b11_coneVessel', number: 11, subtopic: ROUND, label: 'Конический сосуд: объём жидкости' },
  { type: 'b11_sphereMass', number: 11, subtopic: ROUND, label: 'Однородные шары: масса по диаметру' },
  { type: 'b11_mugs', number: 11, subtopic: ROUND, label: 'Две цилиндрические кружки' },
  { type: 'b11_aquarium', number: 11, subtopic: 'Куб', match: 'куба', label: 'Аквариум-куб: объём в литрах' },
  { type: 'b11_aquarium', number: 11, subtopic: 'Прямоугольный параллелепипед', match: 'параллелепипед', label: 'Аквариум-параллелепипед: объём в литрах' },
  { type: 'b11_stepsVolume', number: 11, subtopic: 'Объем составного многогранника', label: 'Деталь с прямыми углами: объём' },
  { type: 'b11_stepsSurface', number: 11, subtopic: 'Площадь поверхности составного многогранника', label: 'Деталь с прямыми углами: площадь поверхности' },
  { type: 'b11_countParts', number: 11, subtopic: 'Многогранники: ребра, грани', label: 'Сколько граней, рёбер, вершин' },
  { type: 'b11_pyramidCopy', number: 11, subtopic: 'Пирамида', label: 'Музейная копия пирамиды' },
  // №13 — задачи по стереометрии
  { type: 'b13_boxFaceDiag', number: 13, subtopic: 'Параллелепипед', label: 'Параллелепипед: рёбра и диагональ грани' },
  { type: 'b13_boxTwoEdges', number: 13, subtopic: 'Параллелепипед', label: 'Параллелепипед: два ребра и объём' },
  { type: 'b13_pyramidInBox', number: 13, subtopic: 'Параллелепипед', label: 'Пирамида из вершин параллелепипеда' },
  { type: 'b13_rightPrism', number: 13, subtopic: PRISM, label: 'Прямая треугольная призма: объём' },
  { type: 'b13_pyramidLateral', number: 13, subtopic: 'Пирамида', label: 'Правильная пирамида: боковая поверхность' },
  { type: 'b13_regPyramidVolume', number: 13, subtopic: 'Пирамида', label: 'Правильная пирамида: объём' },
  { type: 'b13_specialPyramid', number: 13, subtopic: 'Пирамида', label: 'Пирамида с ребром ⊥ основанию: объём' },
  { type: 'b13_pyramidHeight', number: 13, subtopic: 'Пирамида', label: 'Пирамида: высота по объёму' },
  { type: 'b13_twoCylinders', number: 13, subtopic: 'Цилиндр', label: 'Два цилиндра: во сколько раз' },
  { type: 'b13_cylSection', number: 13, subtopic: 'Цилиндр', label: 'Сечение цилиндра, параллельное оси' },
  { type: 'b13_twoCones', number: 13, subtopic: 'Конус', label: 'Два конуса: во сколько раз' },
  { type: 'b13_coneRadius', number: 13, subtopic: 'Конус', label: 'Конус: радиус по объёму' },
  { type: 'b13_coneCut', number: 13, subtopic: 'Конус', label: 'Отсечённый конус: объём' },
  { type: 'b13_twoSpheres', number: 13, subtopic: 'Шар', label: 'Два шара: во сколько раз' },
].map(entry => ({ ...entry, id: `stereo:${entry.type}${entry.match ? `:${entry.subtopic}` : ''}` }));
