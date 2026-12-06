import { shuffleArray } from './shuffle';
import { decimal, modelKey, randomInt, table } from './egeBase6Table';
import { priceTasks } from './egeBase6PriceTasks';
import { selectionTasks } from './egeBase6SelectionTasks';
import { generateTextTaskVariants, generateUniqueTextTask } from './textTaskGeneration';

const TWO = 'Выбор варианта из двух возможных';
const THREE = 'Выбор варианта из трех возможных';
const FOUR = 'Выбор варианта из четырех возможных';
const COMBINATION = 'Подбор комплекта или комбинации';

export const EGE_BASE_6_TYPES = {
  delivery: { label: 'Покупка с доставкой', subtopic: THREE },
  tariffs: { label: 'Сравнение тарифов', subtopic: THREE },
  luggage: { label: 'Ручная кладь', subtopic: COMBINATION },
  rental: { label: 'Аренда авто и топливо', subtopic: THREE },
  freight: { label: 'Грузоперевозка', subtopic: THREE },
  rating: { label: 'Рейтинг по формуле', subtopic: FOUR },
  hotel: { label: 'Выбор гостиницы', subtopic: COMBINATION },
  nearbyShop: { label: 'Магазин в пределах расстояния', subtopic: COMBINATION },
  checkedBaggage: { label: 'Багаж по сумме габаритов', subtopic: COMBINATION },
  tickets: { label: 'Комплект билетов или услуг', subtopic: COMBINATION },
  pizzas: { label: 'Заказ пиццы в рамках бюджета', subtopic: COMBINATION },
  routeTime: { label: 'Время в пути по маршруту', subtopic: THREE },
  train: { label: 'Выбор поезда по расписанию', subtopic: COMBINATION },
  familyTrip: { label: 'Поездка семьи: поезд или автомобиль', subtopic: TWO },
  tiles: { label: 'Плитка целыми упаковками', subtopic: THREE },
  glass: { label: 'Стекло с обработкой', subtopic: THREE },
  nextDiscount: { label: 'Скидка на следующую покупку', subtopic: THREE },
};

export const TABLE_CHOICE_LABELS = Object.fromEntries(
  Object.entries(EGE_BASE_6_TYPES).map(([type, { label }]) => [type, label]),
);

export const TABLE_CHOICE_GROUPS = [
  { label: 'Стоимость и тарифы', keys: ['delivery', 'tariffs', 'tiles', 'glass', 'nextDiscount'] },
  { label: 'Поездки и перевозки', keys: ['rental', 'freight', 'familyTrip', 'routeTime', 'train'] },
  { label: 'Сравнение и отбор по условиям', keys: ['rating', 'nearbyShop', 'hotel', 'luggage', 'checkedBaggage'] },
  { label: 'Подбор комплекта', keys: ['tickets', 'pizzas'] },
];

function delivery() {
  const quantity = randomInt(8, 24);
  const basePrice = randomInt(180, 480);
  const prices = [basePrice, basePrice + randomInt(4, 18), basePrice + randomInt(20, 34)];
  const freeDeliveryIndex = randomInt(0, 2);
  const paidDeliveryIndex = (freeDeliveryIndex + randomInt(1, 2)) % 3;
  const offers = prices.map((price, index) => {
    const subtotal = quantity * price;
    // Ровно один магазин с порогом даёт бесплатную доставку, другой — нет.
    const threshold = index === freeDeliveryIndex ? subtotal - randomInt(1, 10) * 10
      : index === paidDeliveryIndex ? subtotal + randomInt(0, 10) * 10
      : null;
    return [price, randomInt(12, 66) * 10, threshold];
  });
  const totals = offers.map(([price, fee, threshold]) => {
    const subtotal = quantity * price;
    return subtotal + (threshold !== null && subtotal > threshold ? 0 : fee);
  });
  if (new Set(totals).size !== 3) return null;

  const rows = shuffleArray(offers).map(([price, fee, threshold], index) => [
    'АБВ'[index], price, fee, threshold === null ? '—' : `При заказе дороже ${threshold} руб.`,
  ]);
  return {
    statement_md: [
      `Для школьного кружка нужно купить ${quantity} настольных ламп. В таблице указаны цены трёх магазинов и стоимость доставки всего заказа. Все лампы нужно купить в одном магазине.`,
      table(['Магазин', 'Цена лампы, руб.', 'Доставка, руб.', 'Условие бесплатной доставки'], rows),
      'Сколько рублей будет стоить самый дешёвый заказ с учётом доставки?',
    ].join('\n\n'),
    answer: String(Math.min(...totals)),
    modelKey: modelKey('delivery', quantity, offers),
  };
}

function tariffs() {
  const internet = randomInt(0, 1) === 1;
  const included = randomInt(15, 40) * 10;
  const usage = included + randomInt(3, 14) * 10;
  // Храним цены в копейках, в том числе для дробных тарифов за трафик.
  const rate = randomInt(2, 5) * (internet ? 20 : 100);
  const overage = rate - randomInt(1, internet ? 3 : rate / 100 - 1) * (internet ? 10 : 100);
  const feeStep = internet ? 200 : 1000;
  const fee = randomInt(25, 90) * feeStep;
  const cheapestOfFirstTwo = Math.min(usage * rate, fee + (usage - included) * overage);
  const thirdFee = Math.max(fee + feeStep, cheapestOfFirstTwo + randomInt(-16, 16) * feeStep);
  const offers = [[0, 0, rate], [fee, included, overage], internet
    ? [thirdFee, usage + randomInt(0, 15) * 10, overage - 5]
    : [thirdFee, null, null]];
  const totals = offers.map(([fixed, limit, extra]) => fixed + (limit === null ? 0 : Math.max(usage - limit, 0) * extra));
  if (new Set(totals).size !== 3) return null;

  const unit = internet ? 'МБ' : 'Минута';
  const rows = shuffleArray(offers).map(([fixed, limit, extra], index) => [
    'АБВ'[index], decimal(fixed / 100), limit ?? 'Без ограничений', extra === null ? '—' : decimal(extra / 100),
  ]);
  return {
    statement_md: [
      internet
        ? `Пользователь выбирает тариф домашнего интернета. За месяц он расходует ${usage} МБ трафика.`
        : `Клиент выбирает тариф мобильной связи. За месяц клиент разговаривает по телефону ${usage} минут.`,
      `К абонентской плате добавляется оплата за ${internet ? 'трафик' : 'минуты'} сверх пакета.`,
      table(['Тариф', 'Абонентская плата, руб. в месяц', internet ? 'МБ в пакете' : 'Минуты в пакете', `${unit} сверх пакета, руб.`], rows),
      'Сколько рублей придётся заплатить за месяц по самому дешёвому тарифу?',
    ].join('\n\n'),
    answer: decimal(Math.min(...totals) / 100),
    modelKey: modelKey('tariffs', usage, offers),
  };
}

function luggage() {
  // Масса хранится в десятых долях килограмма, чтобы точно проверять границы.
  const limits = [randomInt(50, 58), randomInt(35, 42), randomInt(18, 25), randomInt(7, 12) * 10];
  const misses = shuffleArray([0, 1, 2, 3]);
  const bags = shuffleArray([null, null, ...misses].map(miss => limits.map((limit, index) =>
    miss === index ? limit + randomInt(1, 5) : limit - randomInt(0, 6)
  )));
  const answer = bags.flatMap((bag, index) =>
    bag.every((value, dimension) => value <= limits[dimension]) ? [index + 1] : []
  ).join('');
  const kg = value => (value / 10).toFixed(1).replace(/\.0$/, '').replace('.', ',');
  const [length, height, width, mass] = limits;
  return {
    statement_md: [
      `Авиакомпания разрешает брать в ручную кладь сумки длиной не более ${length} см, высотой не более ${height} см, шириной не более ${width} см и массой не более ${kg(mass)} кг. Параметры сумок приведены в таблице.`,
      table(['№ сумки', 'Длина, см', 'Высота, см', 'Ширина, см', 'Масса, кг'],
        bags.map(([l, h, w, m], index) => [index + 1, l, h, w, kg(m)])),
      'Какие сумки подходят для ручной клади? Запишите их номера в порядке возрастания без пробелов и запятых.',
    ].join('\n\n'),
    answer,
    modelKey: modelKey('luggage', limits, bags),
  };
}

const makeTask = { delivery, tariffs, luggage, ...priceTasks, ...selectionTasks };

export function generateEgeBase6Task(type, usedModels, usedStatements) {
  return generateUniqueTextTask(makeTask[type], EGE_BASE_6_TYPES[type].label, usedModels, usedStatements);
}

export function generateTableChoiceVariants(settings) {
  return generateTextTaskVariants(settings, EGE_BASE_6_TYPES, generateEgeBase6Task);
}
