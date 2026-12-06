import { shuffleArray } from './shuffle';
import { decimal, modelKey, randomInt, table } from './egeBase6Table';

function priceComparison({ type, parameters, offers, totals, intro, headers, question }) {
  const answer = Math.min(...totals);
  if (totals.filter(total => total === answer).length !== 1) return null;

  const rows = shuffleArray(offers).map((offer, index) => ['АБВ'[index], ...offer]);
  return {
    statement_md: [intro, table(headers, rows), question].join('\n\n'),
    answer: decimal(answer),
    modelKey: modelKey(type, parameters, offers),
  };
}

function rental() {
  const distance = randomInt(20, 64) * 10;
  const fuelPrices = [
    ['Бензин', randomInt(56, 68)],
    ['Дизельное топливо', randomInt(65, 79)],
    ['Газ', randomInt(30, 44)],
  ];
  const cars = fuelPrices.map(([fuel], index) => [fuel, randomInt(6, 10) + index * 2, randomInt(35, 59) * 100]);
  return priceComparison({
    type: 'rental',
    parameters: [distance, fuelPrices],
    offers: cars,
    totals: cars.map(([, consumption, rent], index) => rent + distance * consumption * fuelPrices[index][1] / 100),
    intro: `Для поездки на ${distance} км нужно арендовать автомобиль на сутки и оплатить топливо. Цена литра бензина — ${fuelPrices[0][1]} руб., дизельного топлива — ${fuelPrices[1][1]} руб., газа — ${fuelPrices[2][1]} руб.`,
    headers: ['Автомобиль', 'Топливо', 'Расход, л на 100 км', 'Аренда на сутки, руб.'],
    question: 'Сколько рублей будет стоить самый дешёвый вариант с учётом топлива?',
  });
}

function freight() {
  const distance = randomInt(5, 23) * 100;
  const mass = randomInt(28, 64);
  const capacities = [randomInt(6, 11), randomInt(12, 18), randomInt(19, 25)] // в полутоннах
    .map(value => value / 2);
  const baseRate = randomInt(22, 48) * 100;
  const carriers = capacities.map(capacity => [Math.round(baseRate * capacity / 5 / 100) * 100 + randomInt(0, 8) * 100, capacity]);
  const trucks = capacities.map(capacity => Math.ceil(mass / capacity));
  if (capacities.every((capacity, index) => trucks[index] * capacity === mass)) return null;

  return priceComparison({
    type: 'freight',
    parameters: [mass, distance],
    offers: carriers.map(([rate, capacity]) => [rate, decimal(capacity)]),
    totals: carriers.map(([rate], index) => trucks[index] * rate * distance / 100),
    intro: `Нужно перевезти ${mass} т груза на ${distance} км. Все машины заказывают у одного перевозчика. Каждая заказанная машина совершает один рейс и оплачивается по указанному тарифу, даже если загружена не полностью.`,
    headers: ['Перевозчик', 'Тариф одной машины, руб. за 100 км', 'Грузоподъёмность одной машины, т'],
    question: 'Сколько рублей будет стоить самая дешёвая перевозка?',
  });
}

function familyTrip() {
  const people = randomInt(2, 5);
  const distance = randomInt(20, 55) * 10;
  const ticket = randomInt(65, 115) * 10;
  const consumption = randomInt(6, 12);
  const fuel = randomInt(56, 74);
  const toll = randomInt(2, 11) * 100;
  const trainCost = people * ticket;
  const carCost = distance * consumption * fuel / 100 + toll;
  if (trainCost === carCost) return null;

  return {
    statement_md: [
      `Семья из ${people} человек выбирает, как поехать в другой город: поездом или на своём автомобиле. Длина автомобильного маршрута — ${distance} км. Остальные расходы не учитываются.`,
      table(['Вариант', 'Данные для расчёта'], [
        ['Поезд', `Билет на одного человека — ${ticket} руб.`],
        ['Автомобиль', `Расход — ${consumption} л на 100 км, цена топлива — ${fuel} руб. за литр, проезд по платной дороге — ${toll} руб. за весь автомобиль`],
      ]),
      'Сколько рублей будет стоить более дешёвая поездка для всей семьи?',
    ].join('\n\n'),
    answer: decimal(Math.min(trainCost, carCost)),
    modelKey: modelKey('familyTrip', [people, distance], [[ticket], [consumption, fuel, toll]]),
  };
}

function tiles() {
  const width = randomInt(3, 7);
  const length = width + randomInt(0, 4);
  const area = width * length;
  const pricePerSquareMeter = randomInt(9, 19) * 100;
  const packs = [20, 25, 50].map(side => {
    const count = randomInt(6, 11);
    const basePrice = pricePerSquareMeter * side ** 2 * count / 10000;
    return [side, count, Math.round(basePrice / 10) * 10 + randomInt(-7, 7) * 10];
  });
  const tileCounts = packs.map(([side]) => area * (100 / side) ** 2);
  if (tileCounts.every((count, index) => count % packs[index][1] === 0)) return null;

  return priceComparison({
    type: 'tiles',
    parameters: [width, length].sort((a, b) => a - b),
    offers: packs,
    totals: packs.map(([, count, price], index) => Math.ceil(tileCounts[index] / count) * price),
    intro: `Прямоугольный пол размером ${width} м на ${length} м нужно полностью покрыть квадратной плиткой одного размера. Плитка продаётся только целыми упаковками. Швы и запас не учитываются.`,
    headers: ['Вариант', 'Сторона плитки, см', 'Плиток в упаковке', 'Цена упаковки, руб.'],
    question: 'Сколько рублей будет стоить самый дешёвый вариант покупки?',
  });
}

function glass() {
  const count = randomInt(12, 44);
  const hundredths = randomInt(3, 9) * 5;
  const area = hundredths / 100;
  const basePrice = randomInt(36, 60) * 100;
  const processing = randomInt(5, 11) * 50;
  const offers = Array.from({ length: 3 }, (_, index) => [
    basePrice + index * randomInt(3, 6) * 100,
    processing + (2 - index) * randomInt(6, 16) * 10,
  ]);
  return priceComparison({
    type: 'glass',
    parameters: [count, hundredths],
    offers,
    totals: offers.map(([price, fee]) => count * (hundredths * price / 100 + fee)),
    intro: `Для витрин требуется заказать ${count} одинаковых стёкол площадью ${decimal(area)} м² каждое. Стекло оплачивается по площади, а резка и шлифовка — за каждую деталь. Весь заказ нужно сделать в одной мастерской.`,
    headers: ['Мастерская', 'Стекло, руб. за м²', 'Резка и шлифовка одной детали, руб.'],
    question: 'Сколько рублей будет стоить самый дешёвый заказ?',
  });
}

function nextDiscount() {
  const basePrice = randomInt(32, 69) * 100;
  const accessories = shuffleArray([randomInt(5, 12) * 100, randomInt(13, 26) * 100]);
  const threshold = basePrice + randomInt(4, 23) * 100;
  const percent = randomInt(2, 6) * 5;
  const fullPrice = basePrice + accessories[0] + accessories[1];
  const totals = [fullPrice, ...accessories.map((price, index) =>
    fullPrice - (basePrice + price > threshold ? accessories[1 - index] * percent / 100 : 0)
  )];
  if (Math.min(...totals) === fullPrice) return null;

  return {
    statement_md: [
      `Если сумма первой покупки превышает ${threshold} руб., магазин даёт скидку ${percent}% на вторую покупку. Товары из первой покупки оплачиваются полностью. Покупатель хочет приобрести все три товара из таблицы.`,
      table(['Товар', 'Цена, руб.'], [['Куртка', basePrice], ['Шапка', accessories[0]], ['Шарф', accessories[1]]]),
      'Он может купить всё сразу либо сначала купить куртку и один аксессуар, а затем купить оставшийся аксессуар. Сколько рублей он заплатит за все товары при самом выгодном порядке покупок?',
    ].join('\n\n'),
    answer: String(Math.min(...totals)),
    modelKey: modelKey('nextDiscount', [basePrice, threshold, percent], accessories),
  };
}

export const priceTasks = { rental, freight, familyTrip, tiles, glass, nextDiscount };
