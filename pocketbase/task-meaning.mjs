// Текст задачи для поиска по смыслу (v3.9.664). Модель сравнивает слова и
// формул почти не понимает, поэтому вид формулы называем словами: «логарифмическое
// неравенство с переменным основанием». Плюс подтема и приёмы из решения.
// 🚨 Это текст ТОЛЬКО поиска (vec_search). «Похожие», дубли и параллельные
// варианты живут на buildTaskEmbeddingText (vec_tasks): их пороги подобраны под него.
// Правка правил меняет text_hash — следующий `npm run index` пересчитает задачи.
import { cleanLatex, stripDrawings } from './task-embedding-text.mjs';

const VAR = '[a-zA-Zхуа]';
// Формула без слов-команд: чтобы буквы из \sin и \cdot не сошли за переменные.
const letters = (tex) => tex.replace(/\\[a-zA-Z]+/g, ' ');
const hasVar = (tex) => new RegExp(VAR).test(letters(tex));

/** Содержимое скобок {…} сразу после места at (или один символ). */
function group(tex, at) {
  while (tex[at] === ' ') at += 1;
  if (tex[at] !== '{') return { body: tex[at] === '\\' ? (/^\\[a-zA-Z]+/.exec(tex.slice(at))?.[0] || '') : tex[at] || '', end: at + 1 };
  let depth = 0;
  for (let i = at; i < tex.length; i += 1) {
    if (tex[i] === '{') depth += 1;
    else if (tex[i] === '}' && (depth -= 1) === 0) return { body: tex.slice(at + 1, i), end: i + 1 };
  }
  return { body: tex.slice(at + 1), end: tex.length };
}
const after = (tex, re) => [...tex.matchAll(re)].map((hit) => group(tex, hit.index + hit[0].length));

/** Что есть в формуле: набор признаков. */
function features(tex) {
  const found = new Set();
  if (/\\(?:log|lg|ln)(?![a-z])/.test(tex)) found.add('log');
  if (after(tex, /\\log\s*_/g).some(({ body }) => hasVar(body))) found.add('varbase');
  if (after(tex, /\\sqrt\s*(?:\[[^\]]*\])?/g).some(({ body }) => hasVar(body))) found.add('root');
  // Показатель степени с переменной; x^{n} и e^{iφ} различать незачем.
  if (after(tex, /\^/g).some(({ body }) => hasVar(body) && !/^\s*\\(?:circ|prime)/.test(body))) found.add('exp');
  if (/\\(?:sin|cos|tg|tan|ctg|cot|arcsin|arccos|arctg|arctan)(?![a-z])/.test(tex)) found.add('trig');
  const bars = tex.replace(/\\left\s*\||\\right\s*\||\\[lr]vert/g, '|').replace(/\\(?:mid|parallel)/g, ' ');
  if (/\|[^|]+\|/.test(bars) && hasVar(/\|([^|]+)\|/.exec(bars)[1])) found.add('abs');
  for (const hit of tex.matchAll(/\\[dt]?frac/g)) {
    if (hasVar(group(tex, group(tex, hit.index + hit[0].length).end).body)) found.add('frac');
  }
  if (/\^\s*\{?\s*[3-9]/.test(tex) && hasVar(tex)) found.add('high');
  else if (/[a-zA-Zх)]\s*\^\s*\{?\s*2/.test(tex)) found.add('square');
  return found;
}

const ADJECTIVES = [
  ['log', 'логарифмическ'], ['exp', 'показательн'], ['root', 'иррациональн'], ['trig', 'тригонометрическ'], ['frac', 'дробно-рациональн'],
];
const KINDS = {
  inequality: ['неравенство', 'ое'], equation: ['уравнение', 'ое'], value: ['выражение', 'ое'], function: ['функция', 'ая'],
};
// Окончания разные: логарифмическОЕ, показательнОЕ, логарифмическАЯ.
const INEQUALITY = /\\(?:leqslant|geqslant|leq?|geq?|lt|gt)(?![a-zA-Z])|[<>≤≥]/;

/** Чем является формула: по словам условия, затем по знаку. */
function kindOf(tex, prose) {
  if (INEQUALITY.test(tex) && /неравенств|решите|найдите все/.test(prose)) return 'inequality';
  if (/=/.test(tex) && /уравнени|решите|корень|корни|систем/.test(prose) && !/функци/.test(prose)) return 'equation';
  if (/функци|график|производн/.test(prose)) return 'function';
  if (/значени[ея] выражени|вычислите|упростите|преобразуйте/.test(prose)) return 'value';
  return null;
}

/** Вид формул задачи словами: [«логарифмическое неравенство», «неравенство с модулем»]. */
export function formulaWords(statement) {
  const text = stripDrawings(statement).replace(/\u00ad/g, '');
  const formulas = [...text.matchAll(/\$\$([\s\S]+?)\$\$|\$([^$]+)\$/g)].map((hit) => hit[1] || hit[2]);
  const prose = text.replace(/\$\$[\s\S]+?\$\$|\$[^$]+\$/g, ' ').toLowerCase().replace(/ё/g, 'е');
  const words = new Set();
  for (const tex of formulas) {
    const kind = kindOf(tex, prose);
    if (!kind) continue;
    const has = features(tex);
    const [noun, ending] = KINDS[kind];
    const solve = kind === 'inequality' || kind === 'equation';
    if (solve && !hasVar(tex)) continue;
    const own = ADJECTIVES.filter(([key]) => has.has(key) && (key !== 'frac' || solve)).map(([, stem]) => `${stem}${ending} ${noun}`);
    own.forEach((word) => words.add(word));
    if (has.has('varbase') && solve) words.add(`логарифмическое ${noun} с переменным основанием`);
    if (has.has('abs')) words.add(`${noun} с модулем`);
    if (solve && !own.length && !has.has('abs')) {
      if (has.has('high')) words.add(`${noun} высокой степени`);
      else if (has.has('square')) words.add(`квадратное ${noun}`);
      else words.add(`линейное ${noun}`);
    }
    if (solve && /\\begin\{(?:cases|array|aligned)\}/.test(tex)) words.add(kind === 'equation' ? 'система уравнений' : 'система неравенств');
  }
  if (/параметр|при каких значениях a|найдите все значения/.test(prose)) words.add('задача с параметром');
  if (/отрезк|промежутк/.test(prose) && /корни/.test(prose) && [...words].some((word) => word.endsWith('уравнение'))) {
    words.add('уравнение с отбором корней на отрезке');
  }
  return [...words].slice(0, 7);
}

const METHODS = [
  [/теорем[а-я]* косинусов/, 'теорема косинусов'], [/теорем[а-я]* синусов/, 'теорема синусов'],
  [/теорем[а-я]* пифагора/, 'теорема Пифагора'], [/теорем[а-я]* менелая/, 'теорема Менелая'], [/теорем[а-я]* чевы/, 'теорема Чевы'],
  [/теорем[а-я]* виета/, 'теорема Виета'], [/теорем[а-я]* безу/, 'теорема Безу'], [/трех перпендикуляр/, 'теорема о трёх перпендикулярах'],
  [/метод[а-я]* интервалов/, 'метод интервалов'], [/рационализаци/, 'метод рационализации'],
  [/посторонн/, 'посторонние корни'], [/сделаем замену|замен[а-я]* переменн|введем замену/, 'замена переменной'],
  [/метод[а-я]* координат|систем[а-я]* координат/, 'метод координат'], [/метод[а-я]* объем/, 'метод объёмов'],
  [/подобн/, 'подобие треугольников'], [/вспомогательн[а-я]* окружност/, 'вспомогательная окружность'],
  [/формул[а-я]* герона/, 'формула Герона'], [/двойн[а-я]* угл/, 'формулы двойного угла'], [/формул[а-я]* приведения/, 'формулы приведения'],
  [/формул[а-я]* байеса/, 'формула Байеса'], [/формул[а-я]* бернулли/, 'формула Бернулли'],
  [/разност[а-я]* квадратов/, 'разность квадратов'], [/монотонн/, 'монотонность функции'], [/малая теорема ферма|по модулю/, 'остатки от деления'],
];
/** Приёмы, названные в решении. */
export function methodWords(solution) {
  const text = String(solution || '').replace(/\u00ad/g, '').toLowerCase().replace(/ё/g, 'е');
  return METHODS.filter(([re]) => re.test(text)).map(([, word]) => word).slice(0, 5);
}

const sentence = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** task: { statement, topic, subtopics: [названия], solution } */
export function buildMeaningText({ statement, topic = '', subtopics = [], solution = '' }) {
  const title = topic.replace(/^(?:ЕГЭ-База|ОГЭ|ВПР)\.?\s*№?\s*\d*\.?\s*/i, '').trim();
  const lines = [
    [title, ...subtopics.filter((name) => name && name !== title)].filter(Boolean).join('. '),
    formulaWords(statement).map(sentence).join('. '),
    cleanLatex(statement),
    methodWords(solution).join(', '),
  ];
  return lines.filter(Boolean).join('.\n').trim();
}

/* ── Выдача ── */

const ASKED = [
  [/логарифм/, 'логарифмическ'], [/показательн/, 'показательн'], [/иррационал|с корнем|с корнями|с радикал/, 'иррациональн'],
  [/тригонометр/, 'тригонометрическ'], [/модул/, 'с модулем'], [/переменн[а-я]* основани/, 'переменным основанием'],
  [/дробн/, 'дробно-рациональн'], [/квадратн/, 'квадратн'], [/линейн/, 'линейн'],
];
const KIND_BONUS = 0.1;
/**
 * Вид формулы, названный в запросе: «логарифмическое уравнение», «неравенство с модулем».
 * Возвращает прибавку к близости задачи: у формул слова условия одинаковы, и без неё
 * ближе оказывались короткие задачи соседних видов. Вид не назван — прибавок нет.
 */
export function askedKind(query) {
  const text = String(query || '').toLowerCase().replace(/ё/g, 'е');
  const noun = (/неравенств/.test(text) && 'неравенств') || (/уравнени/.test(text) && 'уравнени') || '';
  const stems = ASKED.filter(([re]) => re.test(text)).map(([, stem]) => stem);
  if (!noun || !stems.length) return null;
  return (statement) => {
    const words = formulaWords(statement).filter((word) => word.includes(noun));
    return KIND_BONUS * (stems.filter((stem) => words.some((word) => word.includes(stem))).length / stems.length);
  };
}

/** С какой близости задача ещё «про это»: считаем от лучшей находки, у коротких запросов она ниже. */
export const NEAR_GAP = 0.1;
export const NEAR_GAP_KIND = 0.15; // вид формулы назван: чужие и так ниже на KIND_BONUS
export const NEAR_FLOOR = 0.45;
export function nearCutoff(cosines, kindAsked = false) {
  return cosines.length ? Math.max(NEAR_FLOOR, cosines[0] - (kindAsked ? NEAR_GAP_KIND : NEAR_GAP)) : NEAR_FLOOR;
}

const SAME_WORDS = 0.8;
/** Условие без чисел: слова и, отдельно, строение формул. */
function shape(statement) {
  const text = stripDrawings(String(statement || '')).replace(/\u00ad/g, '').toLowerCase().replace(/ё/g, 'е');
  const words = new Map();
  for (const word of text.replace(/\$[^$]*\$/g, ' ').match(/[а-яa-z]{3,}/g) || []) words.set(word, (words.get(word) || 0) + 1);
  // «$84\pi$» и «84π» — одно и то же число, а не формула.
  const formula = (text.match(/\$[^$]+\$/g) || []).filter((tex) => !/^[\d\s.,{}$π%°]*$/.test(tex.replace(/\\(?:pi|circ|,)|\^/g, ''))).join(' ')
    .replace(/\\(?:left|right|displaystyle|dfrac|tfrac)(?![a-z])/g, (cmd) => (cmd.endsWith('frac') ? '\\frac' : ''))
    .replace(/\d+(?:\{?[.,]\}?\d+)?/g, '#').replace(/\\?(?:leqslant|geqslant|leq?|geq?|lt|gt)(?![a-z])|[<>]/g, '≶').replace(/[-+−]/g, '±').replace(/[\s{}$\\,;.]/g, '');
  return { words, size: [...words.values()].reduce((sum, n) => sum + n, 0), formula };
}
function sameShape(a, b) {
  // В коротких условиях («Решите уравнение …») слова одинаковы у всех — решает формула.
  if ((a.size < 12 || b.size < 12) && a.formula !== b.formula) return false;
  let common = 0;
  for (const [word, n] of a.words) common += Math.min(n, b.words.get(word) || 0);
  const all = a.size + b.size - common;
  return all === 0 ? a.formula !== '' && a.formula === b.formula : common / all >= SAME_WORDS;
}

/** Номер группы для каждого условия: одна и та же задача с другими числами — один номер (место первой). */
export function groupLookalikes(statements) {
  const shapes = statements.map(shape);
  const leaders = [];
  return shapes.map((own, i) => {
    const leader = leaders.find((at) => sameShape(shapes[at], own));
    if (leader !== undefined) return leader;
    leaders.push(i);
    return i;
  });
}
