import { randomInt } from './egeBase1TaskData';
import { practicalTasks } from './egeBase1PracticalTasks';
import { roundingTasks } from './egeBase1RoundingTasks';
import { generateTextTaskVariants, generateUniqueTextTask } from './textTaskGeneration';

const UP = 'Округление с избытком';
const DOWN = 'Округление с недостатком';
const OTHER = 'Разные задачи';

export const EGE_BASE_1_TYPES = {
  packs: { label: 'Округление вверх', subtopic: UP },
  shelves: { label: 'Округление вниз', subtopic: DOWN },
  change: { label: 'Покупка и сдача', subtopic: OTHER },
  savings: { label: 'Экономия с проездным или подпиской', subtopic: OTHER },
  glue: { label: 'Клей для обоев', subtopic: UP },
  rooms: { label: 'Расселение по комнатам', subtopic: UP },
  passengerSeats: { label: 'Автобусы и шлюпки', subtopic: UP },
  materialPacks: { label: 'Расход и покупка упаковок', subtopic: UP },
  wallRolls: { label: 'Обои по периметру комнаты', subtopic: UP },
  address: { label: 'Номер подъезда или этажа', subtopic: UP },
  budget: { label: 'Сколько товаров можно купить', subtopic: DOWN },
  promo: { label: 'Товар в подарок по акции', subtopic: DOWN },
  oddBouquet: { label: 'Букет из нечётного числа цветов', subtopic: DOWN },
  discountedBudget: { label: 'Покупка со скидкой в рамках бюджета', subtopic: DOWN },
  paidDays: { label: 'На сколько дней хватит баланса', subtopic: DOWN },
  fuelChange: { label: 'Сдача на заправке', subtopic: OTHER },
  fuelVolume: { label: 'Объём топлива по сдаче', subtopic: OTHER },
  fuelExpense: { label: 'Расходы на топливо по пробегу', subtopic: OTHER },
  weightedChange: { label: 'Сдача при покупке на вес', subtopic: OTHER },
  meter: { label: 'Плата по показаниям счётчика', subtopic: OTHER },
  phone: { label: 'Оплата звонков и сообщений', subtopic: OTHER },
  overnight: { label: 'Время поездки через полночь', subtopic: OTHER },
  unitConversion: { label: 'Перевод единиц и валюты', subtopic: OTHER },
  proportion: { label: 'Пропорция: путь, загрузка и рецепт', subtopic: OTHER },
  payback: { label: 'Окупаемость установки счётчика', subtopic: OTHER },
  serviceFee: { label: 'Цена покупки с доплатой за услугу', subtopic: OTHER },
  percentDrop: { label: 'На сколько процентов снизилась цена', subtopic: OTHER },
  bouquetCost: { label: 'Стоимость разных букетов', subtopic: OTHER },
  printing: { label: 'Сколько страниц успеет напечатать принтер', subtopic: OTHER },
};

export const EVERYDAY_MATH_LABELS = Object.fromEntries(
  Object.entries(EGE_BASE_1_TYPES).map(([type, { label }]) => [type, label]),
);

export const EVERYDAY_MATH_GROUPS = [
  { label: 'Вместимость, упаковки и адреса', keys: ['packs', 'glue', 'rooms', 'passengerSeats', 'materialPacks', 'wallRolls', 'address', 'shelves'] },
  { label: 'Покупки, сдача и скидки', keys: ['change', 'weightedChange', 'budget', 'promo', 'oddBouquet', 'discountedBudget', 'serviceFee', 'percentDrop', 'bouquetCost'] },
  { label: 'Транспорт, связь и коммунальные платежи', keys: ['savings', 'fuelChange', 'fuelVolume', 'fuelExpense', 'overnight', 'paidDays', 'meter', 'phone', 'payback'] },
  { label: 'Величины, пропорции и производительность', keys: ['unitConversion', 'proportion', 'printing'] },
];

function packs() {
  const days = randomInt(5, 12);
  const daily = randomInt(18, 68) * 5;
  const packSize = randomInt(4, 10) * 50;
  const total = days * daily;
  if (total % packSize === 0) return null;
  return {
    statement_md: `Для работы кружка ежедневно нужно ${daily} листов бумаги. Занятия продлятся ${days} дней. В одной пачке ${packSize} листов. Какое наименьшее количество пачек бумаги нужно купить на все дни?`,
    answer: String(Math.ceil(total / packSize)),
    modelKey: JSON.stringify(['packs', days, daily, packSize]),
  };
}

function shelves() {
  const boxes = randomInt(5, 12);
  const inBox = randomInt(18, 48);
  const capacity = randomInt(28, 62);
  const books = boxes * inBox;
  if (books % capacity === 0) return null;
  return {
    statement_md: `В библиотеку привезли ${boxes} одинаковых коробок с книгами. Число книг в каждой коробке — ${inBox}. На каждой полке помещается не более ${capacity} книг. Сколько полок можно заполнить полностью?`,
    answer: String(Math.floor(books / capacity)),
    modelKey: JSON.stringify(['shelves', boxes, inBox, capacity]),
  };
}

function change() {
  const quantity = randomInt(5, 9);
  const price = randomInt(65, 190);
  const total = quantity * price;
  const payment = [500, 1000, 2000].find(note => note > total);
  return {
    statement_md: `Один билет стоит ${price} руб. Покупатель купил ${quantity} билетов и дал кассиру купюру достоинством ${payment} руб. Сколько рублей сдачи должен получить покупатель?`,
    answer: String(payment - total),
    modelKey: JSON.stringify(['change', quantity, price, payment]),
  };
}

function savings() {
  const trips = randomInt(20, 48);
  const fare = randomInt(35, 85);
  const pass = Math.floor((trips * fare - randomInt(12, 35) * 10) / 10) * 10;
  return {
    statement_md: randomInt(0, 1)
      ? `Один номер журнала в розницу стоит ${fare} руб., а годовая подписка — ${pass} руб. Число номеров за год — ${trips}. Сколько рублей можно сэкономить, купив подписку вместо всех номеров по отдельности?`
      : `Разовая поездка стоит ${fare} руб., а месячный проездной — ${pass} руб. Пассажир купил проездной. Число поездок за месяц — ${trips}. Сколько рублей он сэкономил по сравнению с оплатой каждой поездки отдельно?`,
    answer: String(trips * fare - pass),
    modelKey: JSON.stringify(['savings', trips, fare, pass]),
  };
}

const makeTask = { packs, shelves, change, savings, ...roundingTasks, ...practicalTasks };

export function generateEgeBase1Task(type, usedModels, usedStatements) {
  return generateUniqueTextTask(makeTask[type], EGE_BASE_1_TYPES[type].label, usedModels, usedStatements);
}

export function generateEverydayMathVariants(settings) {
  return generateTextTaskVariants(settings, EGE_BASE_1_TYPES, generateEgeBase1Task);
}
