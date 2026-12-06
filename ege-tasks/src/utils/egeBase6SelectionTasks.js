import { shuffleArray } from './shuffle';
import { decimal, modelKey, randomInt, table } from './egeBase6Table';

function rating() {
  const weights = [randomInt(3, 6), randomInt(5, 8), randomInt(2, 4)];
  const offers = Array.from({ length: 4 }, () => [
    randomInt(18, 40) * 100, randomInt(3, 8), randomInt(3, 8), randomInt(3, 8),
  ]);
  const scores = offers.map(([price, f, q, d]) => weights[0] * f + weights[1] * q + weights[2] * d - price / 100);
  if (new Set(scores).size !== 4) return null;

  const findMax = randomInt(0, 1) === 1;
  const [f, q, d] = weights;
  return {
    statement_md: [
      `Рейтинг модели микроволновой печи рассчитывают по формуле $R = ${f}F + ${q}Q + ${d}D - 0{,}01P$, где $F$ — функциональность, $Q$ — качество, $D$ — дизайн, а $P$ — цена в рублях.`,
      table(['Модель', 'Цена, руб.', 'Функциональность', 'Качество', 'Дизайн'],
        offers.map((row, index) => ['АБВГ'[index], ...row])),
      `Найдите ${findMax ? 'наибольший' : 'наименьший'} рейтинг среди моделей из таблицы.`,
    ].join('\n\n'),
    answer: String(findMax ? Math.max(...scores) : Math.min(...scores)),
    modelKey: modelKey('rating', [weights, findMax], offers),
  };
}

function nearbyShop() {
  const limit = randomInt(9, 22);
  const basePrice = randomInt(40, 67) * 100;
  const offers = shuffleArray(Array.from({ length: 6 }, (_, index) => [
    basePrice + index * randomInt(4, 8) * 25,
    index < 2 ? limit + randomInt(1, 8) : limit - randomInt(0, 6),
  ]));
  return {
    statement_md: [
      `Покупатель хочет купить пылесос в магазине не дальше ${decimal(limit / 10)} км от дома. В таблице указаны цены одной и той же модели и расстояния до магазинов.`,
      table(['Магазин', 'Цена, руб.', 'Расстояние, км'],
        offers.map(([price, distance], index) => [index + 1, price, decimal(distance / 10)])),
      'Какова наименьшая цена среди подходящих магазинов? Ответ дайте в рублях.',
    ].join('\n\n'),
    answer: String(Math.min(...offers.filter(([, distance]) => distance <= limit).map(([price]) => price))),
    modelKey: modelKey('nearbyShop', limit, offers),
  };
}

function hotel() {
  const days = randomInt(2, 6);
  const distanceLimit = randomInt(15, 29);
  const priceLimit = randomInt(31, 55) * 100;
  const best = randomInt(78, 89);
  const offers = shuffleArray([
    [best, distanceLimit - randomInt(0, 5), priceLimit - randomInt(0, 4) * 100],
    [best - randomInt(1, 9), distanceLimit - randomInt(0, 8), priceLimit - randomInt(5, 9) * 100],
    [best + randomInt(1, 7), distanceLimit + randomInt(1, 8), priceLimit - randomInt(1, 8) * 100],
    [best + randomInt(1, 7), distanceLimit - randomInt(0, 8), priceLimit + randomInt(1, 8) * 100],
    [best - randomInt(1, 9), distanceLimit + randomInt(1, 8), priceLimit - randomInt(1, 8) * 100],
    [best - randomInt(1, 9), distanceLimit - randomInt(0, 8), priceLimit - randomInt(1, 8) * 100],
  ]);
  const eligible = offers.filter(([, distance, price]) => distance <= distanceLimit && price <= priceLimit);
  const [, , nightlyPrice] = eligible.sort(([scoreA], [scoreB]) => scoreB - scoreA)[0];
  return {
    statement_md: [
      `Туристу нужен номер на ${days} суток. Он рассматривает гостиницы не дальше ${decimal(distanceLimit / 10)} км от центра с ценой не выше ${priceLimit} руб. за сутки.`,
      table(['Гостиница', 'Рейтинг', 'До центра, км', 'Цена за сутки, руб.'],
        offers.map(([score, distance, price], index) => ['АБВГДЕ'[index], decimal(score / 10), decimal(distance / 10), price])),
      'Из подходящих гостиниц турист выберет гостиницу с наивысшим рейтингом. Сколько рублей он заплатит за всё проживание?',
    ].join('\n\n'),
    answer: String(days * nightlyPrice),
    modelKey: modelKey('hotel', [days, distanceLimit, priceLimit], offers),
  };
}

function checkedBaggage() {
  const sizeLimit = randomInt(15, 20) * 10;
  const massLimit = randomInt(20, 27) * 10;
  const suitcases = shuffleArray([
    [-randomInt(0, 7), -randomInt(0, 8)],
    [-randomInt(0, 7), -randomInt(0, 8)],
    [randomInt(1, 8), -randomInt(0, 8)],
    [-randomInt(0, 7), randomInt(1, 15)],
    [randomInt(1, 8), randomInt(1, 15)],
    [randomInt(1, 8), -randomInt(0, 8)],
  ].map(([sizeDiff, massDiff]) => {
    const length = randomInt(66, 87);
    const width = randomInt(25, 38);
    return [length, sizeLimit + sizeDiff - length - width, width, massLimit + massDiff];
  }));
  const accepted = suitcases.flatMap(([length, height, width, mass], index) =>
    length + height + width <= sizeLimit && mass <= massLimit ? [index + 1] : []);
  return {
    statement_md: [
      `Чемодан принимают в багаж, если сумма его длины, высоты и ширины не превышает ${sizeLimit} см, а масса — ${decimal(massLimit / 10)} кг.`,
      table(['№ чемодана', 'Длина, см', 'Высота, см', 'Ширина, см', 'Масса, кг'],
        suitcases.map(([length, height, width, mass], index) => [index + 1, length, height, width, decimal(mass / 10)])),
      'Какие чемоданы примут в багаж? Запишите номера всех подходящих чемоданов в порядке возрастания без пробелов и запятых.',
    ].join('\n\n'),
    answer: accepted.join(''),
    modelKey: modelKey('checkedBaggage', [sizeLimit, massLimit], suitcases),
  };
}

const TICKET_SCENARIOS = [
  {
    intro: 'В парке продаются билеты на один или два аттракциона.',
    needed: 'Посетитель хочет побывать на всех следующих аттракционах',
    question: 'Какие билеты нужно купить?',
    headings: ['№ билета', 'Аттракционы'],
    items: ['Колесо обозрения', 'Автодром', 'Тир', 'Карусель', 'Лабиринт'],
  },
  {
    intro: 'Турфирма предлагает экскурсии с посещением одного или двух объектов.',
    needed: 'Турист хочет посетить все следующие объекты',
    question: 'Какие экскурсии нужно заказать?',
    headings: ['№ экскурсии', 'Объекты'],
    items: ['Крепость', 'Музей часов', 'Ботанический сад', 'Маяк', 'Планетарий'],
  },
  {
    intro: 'Организаторы конференции выбирают переводчиков. Каждый переводчик работает с одним или двумя языками из таблицы.',
    needed: 'Команда должна обеспечить перевод со всех следующих языков',
    question: 'Каких переводчиков нужно нанять?',
    headings: ['№ переводчика', 'Языки'],
    items: ['Английский', 'Испанский', 'Немецкий', 'Французский', 'Итальянский'],
  },
];

function tickets() {
  const scenarioIndex = randomInt(0, TICKET_SCENARIOS.length - 1);
  const scenario = TICKET_SCENARIOS[scenarioIndex];
  const names = shuffleArray(scenario.items);
  const omitted = randomInt(0, 4);
  const required = [0, 1, 2, 3, 4].filter(index => index !== omitted);
  const offers = shuffleArray([[0, 1], [1, 2], [2, 3], [3, 4], [0, 4], [2]].map(items => [
    items, randomInt(11, 36) * 20 * (scenarioIndex === 2 ? 10 : 1),
  ]));
  const valid = [];
  // Всего шесть предложений. Перебираем подмножества, чтобы в бюджет
  // помещался ровно один комплект, покрывающий все нужные позиции.
  for (let mask = 1; mask < 2 ** offers.length; mask++) {
    const indices = offers.flatMap((_, index) => mask & (1 << index) ? [index] : []);
    const covered = new Set(indices.flatMap(index => offers[index][0]));
    if (required.every(item => covered.has(item))) {
      valid.push({ indices, price: indices.reduce((sum, index) => sum + offers[index][1], 0) });
    }
  }
  valid.sort((a, b) => a.price - b.price);
  const [first, second] = valid;
  if (first.price === second.price) return null;
  const budget = randomInt(first.price, second.price - 1);

  return {
    statement_md: [
      `${scenario.intro} ${scenario.needed}: ${required.map(index => names[index]).join(', ')}. Бюджет — не более ${budget} руб.`,
      table([...scenario.headings, 'Стоимость, руб.'],
        offers.map(([items, price], index) => [index + 1, items.map(item => names[item]).join(', '), price])),
      `${scenario.question} Запишите номера в порядке возрастания без пробелов и запятых.`,
    ].join('\n\n'),
    answer: first.indices.map(index => index + 1).join(''),
    modelKey: modelKey('tickets', [required, budget], offers),
  };
}

function pizzas() {
  const names = [['Пепперони', 'С ветчиной', 'С курицей'], ['Маргарита', 'Овощная', 'Четыре сыра']];
  const offers = shuffleArray(names.flatMap((group, index) => group.map(name => [
    name, ['Мясная', 'Без мяса'][index], randomInt(25, 57) * 20,
  ])));
  const pairs = offers.flatMap(([, type, price], index) => offers.slice(index + 1).flatMap(
    ([, otherType, otherPrice], offset) => type === otherType ? [] : [{ indices: [index, index + offset + 1], price: price + otherPrice }],
  )).sort((a, b) => a.price - b.price);
  const [first, second] = pairs;
  if (first.price === second.price) return null;
  const budget = randomInt(first.price, second.price - 1);
  return {
    statement_md: [
      `На встречу нужно заказать ровно две пиццы: одну мясную и одну без мяса. На заказ можно потратить не более ${budget} руб.`,
      table(['№ пиццы', 'Название', 'Тип', 'Цена, руб.'], offers.map((offer, index) => [index + 1, ...offer])),
      'Какие пиццы нужно заказать? Запишите их номера в порядке возрастания без пробелов и запятых.',
    ].join('\n\n'),
    answer: first.indices.map(index => index + 1).join(''),
    modelKey: modelKey('pizzas', budget, offers.map(([, type, price]) => [type, price])),
  };
}

function routeTime() {
  const stages = Array.from({ length: 3 }, () => [randomInt(5, 27), randomInt(54, 105), randomInt(6, 31)]);
  const totals = stages.map(row => row.reduce((sum, minutes) => sum + minutes, 0));
  if (new Set(totals).size !== 3) return null;
  return {
    statement_md: [
      'До посёлка можно добраться тремя маршрутами. Для каждого маршрута в таблице указано время на отдельных участках пути.',
      table(['Маршрут', 'До остановки пешком', 'В транспорте', 'От остановки пешком'],
        stages.map(([first, ride, last], index) => [
          'АБВ'[index], `${first} мин`, ride < 60 ? `${ride} мин` : `1 ч ${ride - 60} мин`, `${last} мин`,
        ])),
      'Сколько минут займёт весь путь по самому быстрому маршруту?',
    ].join('\n\n'),
    answer: String(Math.min(...totals)),
    modelKey: modelKey('routeTime', [], stages),
  };
}

function clockTime(minutes) {
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
  return `${hh}:${String(minutes % 60).padStart(2, '0')}`;
}

function train() {
  const timeLimit = randomInt(17, 23) * 30;
  const budget = randomInt(41, 72) * 50;
  const trains = shuffleArray([
    [timeLimit - randomInt(0, 8) * 5, budget - randomInt(0, 7) * 50],
    [timeLimit - randomInt(0, 8) * 5, budget + randomInt(1, 7) * 50],
    [timeLimit - randomInt(0, 8) * 5, budget + randomInt(1, 7) * 50],
    [timeLimit + randomInt(1, 12) * 5, budget - randomInt(0, 8) * 50],
    [timeLimit + randomInt(1, 12) * 5, budget + randomInt(1, 7) * 50],
    [timeLimit + randomInt(1, 12) * 5, budget - randomInt(0, 8) * 50],
  ].map(([duration, price]) => [duration, price, randomInt(228, 280) * 5]));
  const winner = trains.findIndex(([duration, price]) => duration <= timeLimit && price <= budget);
  return {
    statement_md: [
      `Пассажир хочет провести в поезде не более ${timeLimit} минут и заплатить за билет не более ${budget} руб. Все поезда прибывают на следующий день после отправления.`,
      table(['№ поезда', 'Отправление', 'Прибытие', 'Билет, руб.'],
        trains.map(([duration, price, departure], index) => [
          index + 1, clockTime(departure), clockTime(departure + duration - 1440), price,
        ])),
      'Запишите номер поезда, который подходит пассажиру.',
    ].join('\n\n'),
    answer: String(winner + 1),
    modelKey: modelKey('train', [timeLimit, budget], trains),
  };
}

export const selectionTasks = { rating, nearbyShop, hotel, checkedBaggage, tickets, pizzas, routeTime, train };
