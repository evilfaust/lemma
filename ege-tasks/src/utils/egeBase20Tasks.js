// ЕГЭ база №20 «Текстовые задачи»: движение (прямая, вода, окружность),
// совместная работа, проценты и смеси, прогрессии — сюжеты банка «Решу».
// Задание строится от ответа: сначала выбираются «хорошие» неизвестные, из
// них считаются данные условия, поэтому ответ точный (целое или конечная
// десятичная). Сторож — __tests__/egeBase20Tasks.test.jsx: подставляет ответ
// в условие задачи по НАПЕЧАТАННЫМ числам.
import { rand, randInt } from './linearExpr';
import { fmt, plural } from './egeBase15Tasks';
import { generateTextTaskVariants, generateUniqueTextTask } from './textTaskGeneration';

const STRAIGHT = 'Задачи на движение по прямой';
const WATER = 'Задачи на движение по воде';
const CIRCLE = 'Задачи на движение по окружности';
const WORK = 'Задачи на совместную работу';
const MIX = 'Задачи на проценты, сплавы и смеси';
const PROGRESSION = 'Задачи на прогрессии';

const HOURS = ['час', 'часа', 'часов'];
// Минуты везде стоят после «за», «через», «на» — винительный падеж: «за 21 минуту».
const MINUTES = ['минуту', 'минуты', 'минут'];
const n = (value, forms) => `${fmt(value)} ${plural(value, forms)}`;
const hours = h => n(h, HOURS);
const pick = (...items) => rand(items);
const isInt = x => Math.abs(x - Math.round(x)) < 1e-9;

function answerOf(value) {
  const rounded = Math.round(value * 100) / 100;
  if (Math.abs(rounded - value) > 1e-9 || value <= 0) return null;
  return String(rounded).replace('.', ',');
}
function task(type, params, value, statement_md) {
  const answer = answerOf(value);
  return answer === null ? null : { statement_md, answer, modelKey: JSON.stringify([type, params]) };
}

// ── Движение по прямой ──
function meetTime() {
  const t = randInt(2, 6), v1 = randInt(8, 18) * 5, v2 = randInt(8, 18) * 5;
  return task('meetTime', [t, v1, v2], t,
    `Из двух городов, расстояние между которыми равно ${(v1 + v2) * t} км, навстречу друг другу одновременно выехали два автомобиля. Через сколько часов автомобили встретятся, если их скорости равны ${v1} км/ч и ${v2} км/ч?`);
}

function meetSpeedA() {
  const t = randInt(2, 6), vA = randInt(8, 18) * 5, vB = randInt(8, 18) * 5;
  return task('meetSpeedA', [t, vA, vB], vA,
    `Из городов A и B, расстояние между которыми равно ${(vA + vB) * t} км, навстречу друг другу одновременно выехали два автомобиля и встретились через ${hours(t)} на расстоянии ${vB * t} км от города B. Найдите скорость автомобиля, выехавшего из города A. Ответ дайте в км/ч.`);
}

function meetDelayed() {
  const v1 = randInt(10, 18) * 5, v2 = randInt(10, 18) * 5, t = randInt(2, 6);
  const d = v1 * (1 + t) + v2 * t;
  return task('meetDelayed', [v1, v2, t], v1 * (1 + t),
    `Расстояние между городами A и B равно ${d} км. Из города A в город B со скоростью ${v1} км/ч выехал первый автомобиль, а через час после этого навстречу ему из города B выехал со скоростью ${v2} км/ч второй автомобиль. На каком расстоянии от города A автомобили встретятся? Ответ дайте в километрах.`);
}

function raceTwo() {
  const v = randInt(8, 70), k = randInt(1, 24), h = randInt(1, 5);
  const D = h * v * (v + k) / k;
  if (!isInt(D) || D > 900 || D < 60) return null;
  const cars = v > 30;
  const who = cars ? ['Два автомобиля', 'автомобиля', 'Первый ехал', 'второго'] : ['Два велосипедиста', 'велосипедиста', 'Первый ехал', 'второго'];
  const askFirst = Math.random() < 0.5;
  return task('raceTwo', [v, k, h, askFirst], askFirst ? v + k : v,
    `${who[0]} одновременно отправились в ${D}-километровый пробег. ${who[2]} со скоростью, на ${k} км/ч большей, чем скорость ${who[3]}, и прибыл к финишу на ${hours(h)} раньше ${who[3]}. Найдите скорость ${who[1]}, пришедшего к финишу ${askFirst ? 'первым' : 'вторым'}. Ответ дайте в км/ч.`);
}

function returnWithStop() {
  const v = randInt(8, 30), k = randInt(1, 6), s = randInt(1, 4);
  const d = s * v * (v + k) / k;
  if (!isInt(d) || d > 400 || d < 40) return null;
  return task('returnWithStop', [v, k, s], v + k,
    `Велосипедист выехал с постоянной скоростью из города А в город В, расстояние между которыми равно ${d} км. На следующий день он отправился обратно со скоростью на ${k} км/ч больше прежней. По дороге он сделал остановку на ${hours(s)}. В результате он затратил на обратный путь столько же времени, сколько на путь из А в В. Найдите скорость велосипедиста на пути из В в А. Ответ дайте в км/ч.`);
}

function avgThirds() {
  const v = [randInt(4, 24) * 5, randInt(4, 24) * 5, randInt(4, 24) * 5];
  if (new Set(v).size < 3) return null;
  const avg = 3 / v.reduce((s, x) => s + 1 / x, 0);
  return task('avgThirds', v, avg,
    `Первую треть пути автомобиль ехал со скоростью ${v[0]} км/ч, вторую треть — со скоростью ${v[1]} км/ч, а последнюю — со скоростью ${v[2]} км/ч. Найдите среднюю скорость автомобиля на протяжении всего пути. Ответ дайте в км/ч.`);
}

function avgSegments() {
  const v = [randInt(8, 22) * 5, randInt(8, 22) * 5, randInt(8, 22) * 5], t = [randInt(1, 3), randInt(1, 3), randInt(1, 3)];
  const d = v.map((x, i) => x * t[i]);
  if (new Set(v).size < 3) return null;
  return task('avgSegments', [v, t], (d[0] + d[1] + d[2]) / (t[0] + t[1] + t[2]),
    `Первые ${d[0]} км автомобиль ехал со скоростью ${v[0]} км/ч, следующие ${d[1]} км — со скоростью ${v[1]} км/ч, а затем ${d[2]} км — со скоростью ${v[2]} км/ч. Найдите среднюю скорость автомобиля на протяжении всего пути. Ответ дайте в км/ч.`);
}

function train() {
  const delta = randInt(1, 8) * 3, v = randInt(6, 18) * 5, h = randInt(1, 6);
  const D = h * v * (v + delta) / delta;
  if (!isInt(D) || D > 1200 || D < 100) return null;
  return task('train', [v, delta, h], v,
    `Товарный поезд каждую минуту проезжает на ${delta * 1000 / 60} метров меньше, чем скорый, и на путь в ${D} км тратит времени на ${hours(h)} больше, чем скорый. Найдите скорость товарного поезда. Ответ дайте в км/ч.`);
}

// ── Движение по воде ──
function boatEquation() {
  const c = randInt(1, 5), v = randInt(c + 4, 25), h = randInt(1, 8);
  const D = h * (v * v - c * c) / (2 * c);
  return isInt(D) && D >= 20 && D <= 400 ? { c, v, h, D } : null;
}
function boatSpeed() {
  const b = boatEquation();
  return b && task('boatSpeed', [b.c, b.v, b.h], b.v,
    `Моторная лодка прошла против течения реки ${b.D} км и вернулась в пункт отправления, затратив на обратный путь на ${hours(b.h)} меньше. Найдите скорость лодки в неподвижной воде, если скорость течения равна ${b.c} км/ч. Ответ дайте в км/ч.`);
}
function boatCurrent() {
  const b = boatEquation();
  return b && task('boatCurrent', [b.c, b.v, b.h], b.c,
    `Моторная лодка прошла против течения реки ${b.D} км и вернулась в пункт отправления, затратив на обратный путь на ${hours(b.h)} меньше. Найдите скорость течения, если скорость лодки в неподвижной воде равна ${b.v} км/ч. Ответ дайте в км/ч.`);
}

function riverStop() {
  const c = randInt(1, 5), v = randInt(c + 6, 30), s = randInt(2, 12);
  const k = randInt(1, 30), D = k * (v * v - c * c);
  const go = D / (v + c) + D / (v - c);
  if (!isInt(go) || D > 600 || D < 50 || go + s > 60) return null;
  return task('riverStop', [c, v, s, D], v,
    `Теплоход проходит по течению реки до пункта назначения ${D} км и после стоянки возвращается в пункт отправления. Найдите скорость теплохода в неподвижной воде, если скорость течения равна ${c} км/ч, стоянка длится ${hours(s)}, а в пункт отправления теплоход возвращается через ${hours(go + s)} после отплытия из него. Ответ дайте в км/ч.`);
}

function seaTrip() {
  const v1 = randInt(10, 60), v2 = randInt(10, 90) * 10;
  return task('seaTrip', [v1, v2], 2 * v1 * v2 / (v1 + v2),
    `Путешественник переплыл море на яхте со средней скоростью ${v1} км/ч. Обратно он летел на спортивном самолёте со скоростью ${v2} км/ч. Найдите среднюю скорость путешественника на протяжении всего пути. Ответ дайте в км/ч.`);
}

function shipsFollow() {
  const v = randInt(8, 30), k = randInt(1, 8), h = randInt(1, 8);
  const D = h * v * (v + k) / k;
  if (!isInt(D) || D > 500 || D < 50) return null;
  return task('shipsFollow', [v, k, h], v,
    `От пристани A к пристани B отправился с постоянной скоростью первый теплоход, а через ${hours(h)} после этого следом за ним со скоростью, на ${k} км/ч большей, отправился второй. Расстояние между пристанями равно ${D} км. Найдите скорость первого теплохода, если в пункт B оба теплохода прибыли одновременно. Ответ дайте в км/ч.`);
}

// ── Движение по окружности ──
function lapAhead() {
  const L = randInt(8, 25), t = rand([20, 30, 40, 45, 48, 50, 60]), v1 = randInt(70, 120);
  const v2 = v1 - L * 60 / t;
  if (!isInt(v2) || v2 < 30) return null;
  return task('lapAhead', [L, t, v1], v2,
    `Из одной точки круговой трассы, длина которой равна ${L} км, одновременно в одном направлении стартовали два автомобиля. Скорость первого автомобиля равна ${v1} км/ч, и через ${n(t, MINUTES)} после старта он опережал второй автомобиль на один круг. Найдите скорость второго автомобиля. Ответ дайте в км/ч.`);
}

function diametric() {
  const L = randInt(4, 30), delta = randInt(3, 30);
  const minutes = L / 2 / delta * 60;
  if (!isInt(minutes)) return null;
  return task('diametric', [L, delta], minutes,
    `Два мотоциклиста стартуют одновременно в одном направлении из двух диаметрально противоположных точек круговой трассы, длина которой равна ${L} км. Через сколько минут мотоциклисты поравняются в первый раз, если скорость одного из них на ${delta} км/ч больше скорости другого?`);
}

function racers() {
  const L = randInt(2, 6), v2 = randInt(60, 120), delta = randInt(4, 30), N = randInt(20, 70);
  const t = 60 * L / delta, m = 60 * N * L * delta / (v2 * (v2 + delta));
  if (!isInt(t) || !isInt(m) || m < 2) return null;
  return task('racers', [L, v2, delta, N], v2,
    `Два гонщика участвуют в гонках. Им предстоит проехать ${N} кругов по кольцевой трассе протяжённостью ${L} км. Оба гонщика стартовали одновременно, а на финиш первый пришёл раньше второго на ${n(m, MINUTES)}. Чему равнялась средняя скорость второго гонщика, если известно, что первый гонщик в первый раз обогнал второго на круг через ${n(t, MINUTES)}? Ответ дайте в км/ч.`);
}

const ORDINAL = ['', 'первый', 'второй', 'третий', 'четвёртый', 'пятый', 'шестой', 'седьмой', 'восьмой', 'девятый', 'десятый', 'одиннадцатый', 'двенадцатый'];
function clockHands() {
  const h = randInt(1, 11), k = randInt(2, 12);
  const minutes = (60 * h + 720 * (k - 1)) / 11; // часовая впереди на 30h°, сближение 5,5°/мин
  if (!isInt(minutes)) return null;
  return task('clockHands', [h, k], minutes,
    `Часы со стрелками показывают ${n(h, HOURS)} ровно. Через сколько минут минутная стрелка в ${ORDINAL[k]} раз поравняется с часовой?`);
}

// ── Совместная работа ──
const timeText = minutes => (minutes >= 60
  ? `${n(Math.floor(minutes / 60), HOURS)}${minutes % 60 ? ` ${n(minutes % 60, MINUTES)}` : ''}`
  : n(minutes, MINUTES));

function threePumps() {
  const T = randInt(4, 20), a = randInt(T + 1, 4 * T), b = randInt(T + 1, 6 * T);
  const rest = 1 / T - 1 / a - 1 / b;
  if (rest <= 0) return null;
  const c = 1 / rest;
  if (!isInt(c) || c > 200 || new Set([a, b, Math.round(c)]).size < 3) return null;
  return task('threePumps', [a, b, Math.round(c)], T,
    `Первый насос наполняет бак за ${timeText(a)}, второй — за ${timeText(b)}, а третий — за ${timeText(Math.round(c))}. За сколько минут наполнят бак три насоса, работая одновременно?`);
}

const PAIRS = [['Валя', 'Галя', 'Гали'], ['Даша', 'Маша', 'Маши'], ['Игорь', 'Паша', 'Паши'], ['Оля', 'Катя', 'Кати']];
function pairAndOne() {
  const T = randInt(6, 30), G = randInt(T + 2, 6 * T);
  const other = T * G / (G - T);
  if (!isInt(other)) return null;
  const [first, second] = rand(PAIRS);
  const verb = first === 'Игорь' ? 'красят забор' : 'пропалывают грядку';
  const one = first === 'Игорь' ? 'красит забор' : 'пропалывает грядку';
  return task('pairAndOne', [T, G], other,
    `${first} и ${second} ${verb} за ${n(T, MINUTES)}, а ${second === 'Паша' ? 'один' : 'одна'} ${second} — за ${n(G, MINUTES)}. За сколько минут ${one} ${first === 'Игорь' ? 'один' : 'одна'} ${first}?`);
}

function twoPipesDiff() {
  const x = randInt(2, 90), k = randInt(1, 90);
  const T = x * (x + k) / (2 * x + k);
  if (!isInt(T)) return null;
  return task('twoPipesDiff', [x, k], x,
    `Первая труба наполняет резервуар на ${n(k, MINUTES)} дольше, чем вторая. Обе трубы наполняют этот же резервуар за ${n(T, MINUTES)}. За сколько минут наполняет этот резервуар одна вторая труба?`);
}

function detailsOrder() {
  const v = randInt(4, 30), k = randInt(1, 6), h = randInt(1, 6);
  const N = h * v * (v + k) / k;
  if (!isInt(N) || N > 800 || N < 40) return null;
  return task('detailsOrder', [v, k, h], v, pick(
    `Заказ на ${n(N, ['деталь', 'детали', 'деталей'])} первый рабочий выполняет на ${hours(h)} быстрее, чем второй. Сколько деталей в час делает второй рабочий, если известно, что первый за час делает на ${k} ${plural(k, ['деталь', 'детали', 'деталей'])} больше?`,
    `Первая труба пропускает на ${k} ${plural(k, ['литр', 'литра', 'литров'])} воды в минуту меньше, чем вторая. Сколько литров воды в минуту пропускает первая труба, если резервуар объёмом ${N} литров она заполняет на ${n(h, MINUTES)} дольше, чем вторая труба?`,
  ));
}

function twoOrders() {
  const v = randInt(5, 30), k = randInt(1, 6), a = randInt(4, 30), h = randInt(1, 8);
  const N1 = (v + k) * a, N2 = v * (a + h);
  if (N1 === N2) return null;
  return task('twoOrders', [v, k, a, h], v + k,
    `На изготовление ${n(N1, ['детали', 'деталей', 'деталей'])} первый рабочий тратит на ${hours(h)} меньше, чем второй рабочий на изготовление ${n(N2, ['детали', 'деталей', 'деталей'])}. Известно, что первый рабочий за час делает на ${k} ${plural(k, ['деталь', 'детали', 'деталей'])} больше, чем второй. Сколько деталей в час делает первый рабочий?`);
}

function workersJoin() {
  const T = randInt(4, 20), t = randInt(1, T - 1);
  return task('workersJoin', [T, t], t + (T - t) / 2,
    `Каждый из двух рабочих одинаковой квалификации может выполнить заказ за ${hours(T)}. Через ${hours(t)} после того, как один из них приступил к выполнению заказа, к нему присоединился второй рабочий, и работу над заказом они довели до конца уже вместе. Сколько часов потребовалось на выполнение всего заказа?`);
}

// ── Проценты, сплавы и смеси ──
function dilution() {
  const V = randInt(2, 15), W = randInt(1, 12), p = randInt(5, 60);
  const c = V * p / (V + W);
  if (!isInt(c)) return null;
  return task('dilution', [V, W, p], c,
    `В сосуд, содержащий ${n(V, ['литр', 'литра', 'литров'])} ${p}-процентного водного раствора некоторого вещества, добавили ${n(W, ['литр', 'литра', 'литров'])} воды. Сколько процентов составляет концентрация получившегося раствора?`);
}

function equalMix() {
  const p = randInt(5, 60), q = p + 2 * randInt(1, 15);
  return task('equalMix', [p, q], (p + q) / 2,
    `Смешали некоторое количество ${p}-процентного раствора некоторого вещества с таким же количеством ${q}-процентного раствора этого вещества. Сколько процентов составляет концентрация получившегося раствора?`);
}

function alloys() {
  const a = randInt(1, 9) * 5, c = a + randInt(1, 8) * 5, b = c + randInt(1, 8) * 5;
  const x = randInt(1, 20) * 10, y = x * (c - a) / (b - c);
  if (!isInt(y) || b > 95 || y > 400) return null;
  return { a, b, c, x, y, metal: rand(['меди', 'никеля']) };
}
function alloyThird() {
  const s = alloys();
  return s && task('alloyThird', [s.a, s.b, s.c, s.x], s.x + s.y,
    `Имеется два сплава. Первый содержит ${s.a}% ${s.metal}, второй — ${s.b}% ${s.metal}. Из этих двух сплавов получили третий сплав, содержащий ${s.c}% ${s.metal}. Масса первого сплава равна ${s.x} кг. Найдите массу третьего сплава. Ответ дайте в килограммах.`);
}
function alloyDifference() {
  const s = alloys();
  if (!s || s.y <= s.x) return null;
  return task('alloyDifference', [s.a, s.b, s.c, s.x], s.y - s.x,
    `Имеется два сплава. Первый содержит ${s.a}% ${s.metal}, второй — ${s.b}% ${s.metal}. Из этих двух сплавов получили третий сплав, содержащий ${s.c}% ${s.metal}. Масса первого сплава равна ${s.x} кг. На сколько килограммов масса первого сплава была меньше массы второго?`);
}

function stocks() {
  const p = randInt(1, 9) * 10;
  return task('stocks', [p], p,
    `В четверг акции компании подорожали на некоторое число процентов, а в пятницу подешевели на то же самое число процентов. В результате они стали стоить на ${p * p / 100}% дешевле, чем при открытии торгов в четверг. На сколько процентов подорожали акции компании в четверг?`);
}

function deposits() {
  const r = randInt(2, 20), S = randInt(10, 90) * 100;
  const X = S * (100 + r) * r / 10000;
  if (!isInt(X)) return null;
  return task('deposits', [r, S], r,
    `Клиент А. сделал вклад в банке в размере ${n(S, ['рубль', 'рубля', 'рублей'])}. Проценты по вкладу начисляются раз в год и прибавляются к текущей сумме вклада. Ровно через год на тех же условиях такой же вклад в том же банке сделал клиент Б. Ещё ровно через год клиенты А. и Б. закрыли вклады и забрали все накопившиеся деньги. При этом клиент А. получил на ${n(X, ['рубль', 'рубля', 'рублей'])} больше клиента Б. Какой процент годовых начислял банк по этим вкладам?`);
}

function acidWater() {
  const x = randInt(1, 12) * 10, y = randInt(1, 12) * 10, a = randInt(1, 12) * 5, b = a + randInt(2, 12) * 5;
  const total = x + y + 10;
  const c = (a * x + b * y) / total, d = (a * x + b * y + 500) / total;
  if (!isInt(c) || !isInt(d) || b > 95) return null;
  return task('acidWater', [x, y, a, b], x,
    `Смешав ${a}-процентный и ${b}-процентный растворы кислоты и добавив 10 кг чистой воды, получили ${c}-процентный раствор кислоты. Если бы вместо 10 кг воды добавили 10 кг 50-процентного раствора той же кислоты, то получили бы ${d}-процентный раствор кислоты. Сколько килограммов ${a}-процентного раствора использовали для получения смеси?`);
}

// ── Прогрессии ──
function arithmetic() {
  const days = randInt(4, 12), a1 = randInt(2, 15), d = randInt(1, 6);
  const last = a1 + (days - 1) * d;
  return { days, a1, d, last, total: days * (a1 + last) / 2 };
}
function tunnelLast() {
  const s = arithmetic();
  return task('tunnelLast', [s.days, s.a1, s.d], s.last,
    `Рабочие прокладывают тоннель длиной ${n(s.total, ['метр', 'метра', 'метров'])}, ежедневно увеличивая норму прокладки на одно и то же число метров. Известно, что за первый день рабочие проложили ${n(s.a1, ['метр', 'метра', 'метров'])} тоннеля. Определите, сколько метров тоннеля проложили рабочие в последний день, если вся работа была выполнена за ${n(s.days, ['день', 'дня', 'дней'])}.`);
}
function touristThird() {
  const s = arithmetic();
  return task('touristThird', [s.days, s.a1, s.d], s.a1 + 2 * s.d,
    `Турист идёт из одного города в другой, каждый день проходя больше, чем в предыдущий день, на одно и то же расстояние. Известно, что за первый день турист прошёл ${n(s.a1, ['километр', 'километра', 'километров'])}. Определите, сколько километров прошёл турист за третий день, если весь путь он прошёл за ${n(s.days, ['день', 'дня', 'дней'])}, а расстояние между городами составляет ${n(s.total, ['километр', 'километра', 'километров'])}.`);
}
function fenceDays() {
  const s = arithmetic();
  return task('fenceDays', [s.days, s.a1, s.d], s.days,
    `Бригада маляров красит забор длиной ${n(s.total, ['метр', 'метра', 'метров'])}, ежедневно увеличивая норму покраски на одно и то же число метров. Известно, что за первый и последний день в сумме бригада покрасила ${n(s.a1 + s.last, ['метр', 'метра', 'метров'])} забора. Определите, сколько дней бригада маляров красила весь забор.`);
}
function profitGrowth() {
  const p = rand([10, 20, 25, 50]), years = randInt(2, 4), start = 2000 + randInt(0, 15);
  const P = randInt(1, 30) * 100000;
  const result = P * ((100 + p) / 100) ** years;
  if (!isInt(Math.round(result * 1e6) / 1e6)) return null;
  return task('profitGrowth', [p, years, P], Math.round(result),
    `Бизнесмен получил в ${start} году прибыль в размере ${n(P, ['рубль', 'рубля', 'рублей'])}. Каждый следующий год его прибыль увеличивалась на ${p}% по сравнению с предыдущим годом. Сколько рублей составила прибыль бизнесмена за ${start + years} год?`);
}

const MAKERS = {
  meetTime, meetSpeedA, meetDelayed, raceTwo, returnWithStop, avgThirds, avgSegments, train,
  boatSpeed, boatCurrent, riverStop, seaTrip, shipsFollow,
  lapAhead, diametric, racers, clockHands,
  threePumps, pairAndOne, twoPipesDiff, detailsOrder, twoOrders, workersJoin,
  dilution, equalMix, alloyThird, alloyDifference, stocks, deposits, acidWater,
  tunnelLast, touristThird, fenceDays, profitGrowth,
};

const TYPES = {
  meetTime: ['Встречное движение: время встречи', STRAIGHT],
  meetSpeedA: ['Встречное движение: скорость по месту встречи', STRAIGHT],
  meetDelayed: ['Встреча, второй выехал позже', STRAIGHT],
  raceTwo: ['Пробег: один быстрее и раньше', STRAIGHT],
  returnWithStop: ['Обратный путь с остановкой', STRAIGHT],
  avgThirds: ['Средняя скорость: трети пути', STRAIGHT],
  avgSegments: ['Средняя скорость: участки пути', STRAIGHT],
  train: ['Товарный и скорый поезд', STRAIGHT],
  boatSpeed: ['Лодка против течения: скорость лодки', WATER],
  boatCurrent: ['Лодка против течения: скорость течения', WATER],
  riverStop: ['Теплоход со стоянкой', WATER],
  seaTrip: ['Средняя скорость: яхта и самолёт', WATER],
  shipsFollow: ['Два теплохода прибыли одновременно', WATER],
  lapAhead: ['Опередил на круг', CIRCLE],
  diametric: ['Старт из противоположных точек', CIRCLE],
  racers: ['Гонщики: обгон на круг и финиш', CIRCLE],
  clockHands: ['Стрелки часов', CIRCLE],
  threePumps: ['Три насоса вместе', WORK],
  pairAndOne: ['Вдвоём и один', WORK],
  twoPipesDiff: ['Две трубы: одна дольше', WORK],
  detailsOrder: ['Заказ: кто быстрее на час', WORK],
  twoOrders: ['Два разных заказа', WORK],
  workersJoin: ['Второй рабочий присоединился', WORK],
  dilution: ['Раствор разбавили водой', MIX],
  equalMix: ['Смешали поровну', MIX],
  alloyThird: ['Два сплава: масса третьего', MIX],
  alloyDifference: ['Два сплава: разность масс', MIX],
  stocks: ['Акции подорожали и подешевели', MIX],
  deposits: ['Вклады клиентов А и Б', MIX],
  acidWater: ['Кислота: вода или раствор', MIX],
  tunnelLast: ['Тоннель: последний день', PROGRESSION],
  touristThird: ['Турист: третий день', PROGRESSION],
  fenceDays: ['Забор: число дней', PROGRESSION],
  profitGrowth: ['Прибыль растёт на процент', PROGRESSION],
};

// У этих сюжетов мало разных чисел — потолок заданий на лист (экран скажет сам).
const MAX_TASKS = { clockHands: 10, stocks: 8 };
export const EGE_BASE_20_TYPES = Object.fromEntries(
  Object.entries(TYPES).map(([type, [label, subtopic]]) => [type, { label, subtopic, maxTasks: MAX_TASKS[type] }]),
);
export const WORD_PROBLEM_LABELS = Object.fromEntries(Object.entries(TYPES).map(([type, [label]]) => [type, label]));
export const WORD_PROBLEM_GROUPS = [
  ['Движение по прямой', STRAIGHT], ['Движение по воде', WATER], ['Движение по окружности', CIRCLE],
  ['Совместная работа', WORK], ['Проценты, сплавы и смеси', MIX], ['Прогрессии', PROGRESSION],
].map(([label, subtopic]) => ({ label, keys: Object.keys(TYPES).filter(type => TYPES[type][1] === subtopic) }));

/** Одно задание типа или null (числа не подошли). */
export function makeWordProblem(type) {
  for (let attempt = 0; attempt < 2000; attempt++) {
    const t = MAKERS[type]();
    if (t) return t;
  }
  return null;
}

export function generateEgeBase20Task(type, usedModels, usedStatements) {
  return generateUniqueTextTask(() => makeWordProblem(type), TYPES[type][0], usedModels, usedStatements);
}

export function generateWordProblemVariants(settings) {
  return generateTextTaskVariants(settings, EGE_BASE_20_TYPES, generateEgeBase20Task);
}
