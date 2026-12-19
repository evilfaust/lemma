// ЕГЭ база №15 «Проценты, доли и отношения»: сюжеты банка «Решу».
// Задание строится от ответа в целых числах (цены в рублях, проценты целые),
// поэтому ответ точный: целое или конечная десятичная. Сторож —
// __tests__/egeBase15Tasks.test.jsx: пересчитывает ответ по напечатанным числам.
import { gcd, rand, randInt } from './linearExpr';
import { generateTextTaskVariants, generateUniqueTextTask } from './textTaskGeneration';

const SUBTOPIC = 'Проценты, округление';

/** Число в тексте: тысячи — через неразрывный пробел (20 000), дробь — с запятой. */
export function fmt(n) {
  const [int, frac] = String(n).split('.');
  const grouped = Math.abs(n) >= 10000 ? int.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') : int;
  return frac ? `${grouped},${frac}` : grouped;
}
/** Ответ: целое или конечная десятичная не длиннее двух знаков (иначе null). */
function answerOf(value) {
  const rounded = Math.round(value * 100) / 100;
  if (Math.abs(rounded - value) > 1e-9 || value <= 0) return null;
  return String(rounded).replace('.', ',');
}
const pick = (...items) => rand(items);
/** Форма слова по числу: plural(21, ['рубль', 'рубля', 'рублей']) → «рубль». */
export function plural(n, [one, few, many]) {
  if (!Number.isInteger(n)) return few; // 1,5 рубля
  const mod10 = n % 10, mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}
const rub = n => `${fmt(n)} ${plural(n, ['рубль', 'рубля', 'рублей'])}`;
const count = (n, forms) => `${fmt(n)} ${plural(n, forms)}`;
function task(type, params, value, statement_md) {
  const answer = answerOf(value);
  return answer === null ? null : { statement_md, answer, modelKey: JSON.stringify([type, params]) };
}
/** p% от n — целое? */
const whole = (n, p) => (n * p) % 100 === 0;

// [название, женский род]
const GOODS = [
  ['чайник', false], ['пылесос', false], ['куртка', true], ['телевизор', false],
  ['велосипед', false], ['кофеварка', true], ['рюкзак', false], ['микроволновка', true],
];
const FRUITS = ['слив', 'огурцов', 'яблок', 'груш', 'помидоров', 'винограда'];

// ── Процент от числа и число по проценту ──
function percentOf() {
  const p = randInt(1, 19) * 5;
  const n = randInt(2, 90) * 100;
  if (!whole(n, p)) return null;
  const statement = pick(
    `Только ${p}% из ${fmt(n)} выпускников города правильно решили задачу. Сколько выпускников из этого города правильно решили задачу?`,
    `В городе ${fmt(n * 10)} жителей, причём ${p}% из них — пенсионеры. Сколько пенсионеров в этом городе?`,
  );
  const total = statement.startsWith('В городе') ? n * 10 : n;
  return task('percentOf', [p, total], total * p / 100, statement);
}

function wholeByPart() {
  const p = rand([2, 4, 5, 8, 10, 12, 15, 20, 25, 30, 40]);
  const total = randInt(10, 120) * 10;
  if (!whole(total, p)) return null;
  const part = total * p / 100;
  return task('wholeByPart', [p, part], total, pick(
    `В школе французский язык изучают ${count(part, ['ученик', 'ученика', 'учеников'])}, что составляет ${p}% от числа всех учеников. Сколько учеников учится в школе?`,
    `Призёрами городской олимпиады стали ${count(part, ['ученик', 'ученика', 'учеников'])}, что составило ${p}% от числа участников. Сколько человек участвовало в олимпиаде?`,
  ));
}

function partPercent() {
  const price = randInt(3, 15) * 10;
  const p = randInt(1, 30);
  if (!whole(price, p)) return null;
  const paid = price - price * p / 100;
  return task('partPercent', [price, paid], p,
    `Магазин делает пенсионерам скидку на определённое количество процентов от цены покупки. Пакет кефира стоит в магазине ${rub(price)}. Пенсионер заплатил за пакет кефира ${rub(paid)}. Сколько процентов составляет скидка для пенсионеров?`);
}

// ── Повышение и снижение цены ──
function raise() {
  const price = randInt(3, 60) * 10, p = randInt(1, 10) * 5;
  if (!whole(price, p)) return null;
  const fruit = rand(FRUITS);
  return task('raise', [price, p], price * (100 + p) / 100, pick(
    `В сентябре 1 кг ${fruit} стоил ${rub(price)}. В октябре они подорожали на ${p}%. Сколько рублей стоил 1 кг ${fruit} после подорожания в октябре?`,
    `Ежемесячная плата за телефон составляет ${rub(price)}. В следующем году она увеличится на ${p}%. Сколько рублей будет составлять ежемесячная плата за телефон в следующем году?`,
  ));
}

function raiseTwice() {
  const price = randInt(2, 30) * 10, p = randInt(1, 6) * 5, q = randInt(1, 6) * 5;
  const fruit = rand(FRUITS);
  return task('raiseTwice', [price, p, q], price * (100 + p) * (100 + q) / 10000,
    `В сентябре 1 кг ${fruit} стоил ${rub(price)}, в октябре они подорожали на ${p}%, а в ноябре ещё на ${q}%. Сколько рублей стоил 1 кг ${fruit} после подорожания в ноябре?`);
}

function discountTwice() {
  const price = randInt(4, 60) * 100, p = randInt(1, 8) * 5, q = randInt(1, 8) * 5;
  const [item, fem] = rand(GOODS);
  const cost = fem ? 'стала стоить' : 'стал стоить';
  const was = fem ? 'она стоила' : 'он стоил';
  return task('discountTwice', [item, price, p, q], price * (100 - p) * (100 - q) / 10000,
    `В период распродажи магазин снижал цены дважды: в первый раз на ${p}%, во второй — на ${q}%. Сколько рублей ${cost} ${item} после второго снижения цен, если до начала распродажи ${was} ${rub(price)}?`);
}

function upThenDown() {
  const price = randInt(5, 60) * 100, p = randInt(1, 8) * 5, q = randInt(1, 8) * 5;
  return task('upThenDown', [price, p, q], price * (100 + p) * (100 - q) / 10000,
    `Цена на чемодан была сначала повышена на ${p}%, а затем новая цена снижена на ${q}%. До этих изменений чемодан стоил ${rub(price)}. Сколько рублей он стоит после двух изменений цены?`);
}

function priceBefore() {
  const before = randInt(5, 60) * 100, p = randInt(1, 30), up = Math.random() < 0.6;
  if (!whole(before, p)) return null;
  const after = before * (up ? 100 + p : 100 - p) / 100;
  return task('priceBefore', [before, p, up], before,
    `Цена на электрический чайник была ${up ? 'повышена' : 'снижена'} на ${p}% и составила ${rub(after)}. Сколько рублей стоил чайник до ${up ? 'повышения' : 'снижения'} цены?`);
}

function changePercent() {
  const before = randInt(3, 80) * 50, p = randInt(1, 12) * 5, up = Math.random() < 0.5;
  if (!whole(before, p)) return null;
  const after = before * (up ? 100 + p : 100 - p) / 100;
  return task('changePercent', [before, after], p, up
    ? `Футболка стоила ${rub(before)}. После повышения цены она стала стоить ${rub(after)}. На сколько процентов была повышена цена футболки?`
    : `Мобильный телефон стоил ${rub(before)}. Через некоторое время цену на эту модель снизили до ${rub(after)}. На сколько процентов была снижена цена?`);
}

function ratioPercentChange() {
  const down = Math.random() < 0.6;
  const p = randInt(2, down ? 45 : 60);
  const k = (down ? 100 - p : 100 + p) / 100;
  return task('ratioPercentChange', [k], p, down
    ? `Число дорожно-транспортных происшествий в летний период составило ${fmt(k)} числа дорожно-транспортных происшествий в зимний период. На сколько процентов уменьшилось число дорожно-транспортных происшествий летом по сравнению с зимой?`
    : `Число посетителей музея в июле составило ${fmt(k)} числа посетителей в июне. На сколько процентов выросло число посетителей в июле по сравнению с июнем?`);
}

// ── Налоги, скидки и покупки ──
const NDFL = 13;

function ndflNet() {
  const salary = randInt(10, 90) * 1000;
  return task('ndflNet', [salary], salary * (100 - NDFL) / 100,
    `Налог на доходы физических лиц составляет ${NDFL}% от начисленной заработной платы. Сколько рублей получит работник после уплаты налога, если начисленная заработная плата составляет ${rub(salary)}?`);
}

function ndflGross() {
  const salary = randInt(10, 90) * 1000;
  return task('ndflGross', [salary], salary,
    `Налог на доходы составляет ${NDFL}% от заработной платы. После удержания налога на доходы работница получила ${rub(salary * (100 - NDFL) / 100)}. Сколько рублей составляет её заработная плата?`);
}

function roses() {
  const fee = randInt(5, 40) * 100, price = randInt(6, 30) * 10;
  const net = fee * (100 - NDFL) / 100;
  if (net % price === 0 || net < price) return null;
  return task('roses', [fee, price], Math.floor(net / price),
    `Студент получил свой первый гонорар в размере ${rub(fee)}. На все полученные деньги он решил купить букет роз. Какое наибольшее количество роз сможет купить студент, если удержанный у него налог на доходы составляет ${NDFL}% гонорара, а розы стоят ${rub(price)} за штуку?`);
}

function maxItems() {
  const price = randInt(2, 40) * 5, p = randInt(1, 8) * 5, up = Math.random() < 0.5;
  const money = randInt(3, 30) * 50;
  const newPrice = price * (up ? 100 + p : 100 - p) / 100;
  if (Math.abs(newPrice * 100 - Math.round(newPrice * 100)) > 1e-9) return null;
  const count = Math.floor(money / newPrice + 1e-9);
  if (count < 2 || Math.abs(money / newPrice - count) < 1e-9) return null;
  const item = pick(['Шариковая ручка стоит', 'ручек'], ['Тетрадь стоит', 'тетрадей'], ['Флакон шампуня стоит', 'флаконов']);
  return task('maxItems', [price, p, up, money], count,
    `${item[0]} ${rub(price)}. Какое наибольшее число ${item[1]} можно будет купить на ${rub(money)} после ${up ? 'повышения' : 'понижения'} цены на ${p}%?`);
}

function bulkDiscount() {
  const price = randInt(5, 60), threshold = rand([5, 10, 20, 50]), n = threshold + randInt(1, 40), p = randInt(1, 6) * 5;
  const total = n * price * (100 - p) / 100;
  return task('bulkDiscount', [price, n, threshold, p], total,
    `Тетрадь стоит ${rub(price)}. Сколько рублей заплатит покупатель за ${count(n, ['тетрадь', 'тетради', 'тетрадей'])}, если при покупке больше ${threshold} тетрадей магазин делает скидку ${p}% от стоимости всей покупки?`);
}

function tickets() {
  const adult = randInt(10, 90) * 10, p = rand([50, 50, 25, 40, 60]), kids = randInt(8, 30), adults = randInt(1, 4);
  if (!whole(adult, p)) return null;
  return task('tickets', [adult, p, kids, adults], adults * adult + kids * adult * p / 100,
    `Железнодорожный билет для взрослого стоит ${rub(adult)}. Стоимость билета для школьника составляет ${p}% от стоимости билета для взрослого. Группа состоит из ${count(kids, ['школьника', 'школьников', 'школьников'])} и ${count(adults, ['взрослого', 'взрослых', 'взрослых'])}. Сколько рублей стоят билеты на всю группу?`);
}

function wholesale() {
  const wholesalePrice = randInt(10, 150), p = rand([10, 20, 25, 30, 40, 50]);
  if (!whole(wholesalePrice, p)) return null;
  const retail = wholesalePrice * (100 + p) / 100, money = randInt(10, 100) * 100;
  if (money % wholesalePrice === 0) return null;
  return task('wholesale', [wholesalePrice, p, money], Math.floor(money / wholesalePrice),
    `Розничная цена учебника ${rub(retail)}, она на ${p}% выше оптовой цены. Какое наибольшее число таких учебников можно купить по оптовой цене на ${rub(money)}?`);
}

// ── Доли и отношения ──
function boysGirls() {
  const g = randInt(51, 60), total = randInt(4, 30) * 25;
  const diff = total * (2 * g - 100) / 100;
  if (!Number.isInteger(diff) || !whole(total, g)) return null;
  const [major, minor] = Math.random() < 0.5 ? ['девочки', 'мальчиков'] : ['мальчики', 'девочек'];
  const asked = rand(['total', 'major']);
  const majorGen = major === 'девочки' ? 'девочек' : 'мальчиков';
  return task('boysGirls', [g, diff, asked], asked === 'total' ? total : total * g / 100, asked === 'total'
    ? `В школе ${major} составляют ${g}% числа всех учащихся. Сколько в этой школе всего учащихся, если ${minor} в ней на ${count(diff, ['человек', 'человека', 'человек'])} меньше, чем ${majorGen}?`
    : `В школе ${major} составляют ${g}% числа всех учащихся. Сколько в этой школе ${majorGen}, если их на ${count(diff, ['человек', 'человека', 'человек'])} больше, чем ${minor}?`);
}

function ratioSplit() {
  const a = randInt(1, 7), b = randInt(a + 1, 11);
  const unit = randInt(2, 15), total = (a + b) * unit;
  return task('ratioSplit', [a, b, total], b * unit, pick(
    `На пост председателя школьного совета претендовали два кандидата. В голосовании приняли участие ${count(total, ['человек', 'человека', 'человек'])}. Голоса между кандидатами распределились в отношении ${a}:${b}. Сколько голосов получил победитель?`,
    `Акции предприятия распределены между государством и частными акционерами в отношении ${a}:${b} соответственно. Общая прибыль предприятия после уплаты налогов за год составила ${total} млн рублей. Какая сумма из этой прибыли должна пойти на выплату частным акционерам? Ответ дайте в миллионах рублей.`,
  ));
}

function ratioDifference() {
  const a = randInt(1, 8), b = randInt(a + 1, 12), unit = randInt(2, 20);
  return task('ratioDifference', [a, b, unit], b * unit,
    `Длины двух рек относятся как ${a}:${b}, при этом одна из них длиннее другой на ${(b - a) * unit} км. Найдите длину большей реки. Ответ дайте в километрах.`);
}

// Пары a:b без общего делителя, где доля каждой части — целый процент (a + b делит 100).
const RATIO_PAIRS = [4, 5, 10, 20, 25, 50, 100].flatMap(sum => Array.from({ length: sum - 1 }, (_, i) => [sum - i - 1, i + 1]))
  .filter(([a, b]) => a !== b && gcd(a, b) === 1);

function ratioPercent() {
  const [a, b] = rand(RATIO_PAIRS);
  const askLeaf = Math.random() < 0.5;
  return task('ratioPercent', [a, b, askLeaf], 100 * (askLeaf ? b : a) / (a + b),
    `Число хвойных деревьев в парке относится к числу лиственных как ${a}:${b}. Других деревьев в парке нет. Сколько процентов деревьев в парке составляют ${askLeaf ? 'лиственные' : 'хвойные'}?`);
}

function pills() {
  const mass = rand([20, 25, 40, 50, 60, 80, 100]), p = rand([4, 5, 8, 10, 12, 20]);
  const active = mass * p / 100; // мг в таблетке
  const count = randInt(1, 4), weight = randInt(3, 12);
  const dose = active * count / weight; // мг на кг
  if (Math.abs(dose * 100 - Math.round(dose * 100)) > 1e-9) return null;
  return task('pills', [mass, p, weight, dose], count,
    `Одна таблетка лекарства весит ${mass} мг и содержит ${p}% активного вещества. Ребёнку врач прописывает ${fmt(Math.round(dose * 100) / 100)} мг активного вещества на каждый килограмм веса в сутки. Сколько таблеток этого лекарства следует дать ребёнку весом ${weight} кг в течение суток?`);
}

const MAKERS = {
  percentOf, wholeByPart, partPercent,
  raise, raiseTwice, discountTwice, upThenDown, priceBefore, changePercent, ratioPercentChange,
  ndflNet, ndflGross, roses, maxItems, bulkDiscount, tickets, wholesale,
  boysGirls, ratioSplit, ratioDifference, ratioPercent, pills,
};

const LABELS = {
  percentOf: 'Процент от числа', wholeByPart: 'Число по его проценту', partPercent: 'Сколько процентов составляет скидка',
  raise: 'Цена после повышения', raiseTwice: 'Два повышения подряд', discountTwice: 'Два снижения подряд',
  upThenDown: 'Повышение, затем снижение', priceBefore: 'Цена до изменения', changePercent: 'На сколько процентов изменилась цена',
  ratioPercentChange: 'Изменение в процентах по доле',
  ndflNet: 'Зарплата после налога', ndflGross: 'Зарплата до налога', roses: 'Покупка на гонорар после налога',
  maxItems: 'Сколько товаров после смены цены', bulkDiscount: 'Скидка за большую покупку', tickets: 'Билеты для группы',
  wholesale: 'Покупка по оптовой цене',
  boysGirls: 'Мальчики и девочки в процентах', ratioSplit: 'Деление в отношении', ratioDifference: 'Отношение и разность',
  ratioPercent: 'Отношение в процентах', pills: 'Таблетки и доза лекарства',
};

const GROUPS = [
  ['Процент от числа и число по проценту', ['percentOf', 'wholeByPart', 'partPercent']],
  ['Повышение и снижение цены', ['raise', 'raiseTwice', 'discountTwice', 'upThenDown', 'priceBefore', 'changePercent', 'ratioPercentChange']],
  ['Налоги, скидки и покупки', ['ndflNet', 'ndflGross', 'roses', 'maxItems', 'bulkDiscount', 'tickets', 'wholesale']],
  ['Доли и отношения', ['boysGirls', 'ratioSplit', 'ratioDifference', 'ratioPercent', 'pills']],
];

export const EGE_BASE_15_TYPES = Object.fromEntries(
  Object.keys(MAKERS).map(type => [type, { label: LABELS[type], subtopic: SUBTOPIC }]),
);
export const PERCENT_LABELS = LABELS;
export const PERCENT_GROUPS = GROUPS.map(([label, keys]) => ({ label, keys }));

/** Одно задание типа или null (числа не подошли). */
export function makePercentTask(type) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const t = MAKERS[type]();
    if (t) return t;
  }
  return null;
}

export function generateEgeBase15Task(type, usedModels, usedStatements) {
  return generateUniqueTextTask(() => makePercentTask(type), LABELS[type], usedModels, usedStatements);
}

export function generatePercentVariants(settings) {
  return generateTextTaskVariants(settings, EGE_BASE_15_TYPES, generateEgeBase15Task);
}
