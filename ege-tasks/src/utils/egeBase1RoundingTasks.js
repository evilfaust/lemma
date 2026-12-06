import { decimal, everydayTask, randomInt } from './egeBase1TaskData';

function glue() {
  const coverage = randomInt(4, 8);
  const rolls = randomInt(6, 24) * coverage + randomInt(1, coverage - 1);
  return everydayTask('glue', [rolls, coverage], Math.ceil(rolls / coverage),
    `Число рулонов обоев для ремонта — ${rolls}. Клея из одной пачки хватит на ${coverage} рул. обоев. Какое наименьшее число пачек клея нужно купить?`);
}

function rooms() {
  const places = randomInt(2, 5);
  const students = randomInt(22, 148);
  return everydayTask('rooms', [students, places], Math.ceil(students / places),
    `В общежитии нужно разместить студентов. Число студентов — ${students}. В одной комнате можно разместить не более ${places} человек. Какое наименьшее число комнат потребуется?`);
}

function passengerSeats() {
  const ship = randomInt(0, 1) === 1;
  const passengers = ship ? randomInt(28, 57) * 20 : randomInt(12, 33) * 7;
  const staff = randomInt(12, 32);
  const capacity = ship ? randomInt(9, 17) * 5 : randomInt(30, 52);
  const statement = ship
    ? `Число пассажиров теплохода — ${passengers}, а членов экипажа — ${staff}. В одной спасательной шлюпке ${capacity} мест. Какое наименьшее число шлюпок нужно, чтобы в них одновременно поместились все люди с теплохода?`
    : `Из лагеря нужно за один рейс вывезти всех детей и взрослых. Число детей — ${passengers}, а взрослых — ${staff}. В каждом автобусе ${capacity} пассажирских мест. Какое наименьшее число автобусов нужно заказать?`;
  return everydayTask('passengerSeats', [passengers, staff, capacity], Math.ceil((passengers + staff) / capacity), statement);
}

function materialPacks() {
  const scenario = randomInt(0, 3);
  if (scenario === 0) {
    const area = randomInt(24, 84);
    const grams = randomInt(9, 16) * 20;
    const kg = randomInt(2, 8) / 2;
    return everydayTask('materialPacks', [scenario, area, grams, kg], Math.ceil(area * grams / (kg * 1000)),
      `Площадь потолка — ${area} м². На каждый квадратный метр требуется ${grams} г краски. Краска продаётся в банках по ${decimal(kg)} кг. Сколько банок нужно купить, чтобы покрасить весь потолок?`);
  }
  if (scenario === 1) {
    const people = randomInt(82, 176);
    const days = randomInt(3, 9);
    const grams = randomInt(6, 12) * 5;
    const kg = randomInt(1, 3);
    return everydayTask('materialPacks', [scenario, people, days, grams, kg], Math.ceil(people * days * grams / (kg * 1000)),
      `В лагере ${people} человек. На одного человека расходуют ${grams} г сахара в день. Сколько упаковок по ${kg} кг нужно купить, если сахар будут расходовать в течение ${days} дней?`);
  }
  if (scenario === 2) {
    const liters = randomInt(4, 17);
    const grams = randomInt(7, 14);
    const pack = randomInt(2, 5) * 5;
    return everydayTask('materialPacks', [scenario, liters, grams, pack], Math.ceil(liters * grams / pack),
      `По рецепту на литр маринада требуется ${grams} г лимонной кислоты. Хозяйка готовит ${liters} л маринада. Кислота продаётся в пакетиках по ${pack} г. Какое наименьшее число пакетиков нужно купить?`);
  }
  const days = randomInt(7, 26);
  const daily = randomInt(2, 4);
  const pack = randomInt(4, 10) * 2;
  return everydayTask('materialPacks', [scenario, days, daily, pack], Math.ceil(days * daily / pack),
    `Курс рассчитан на приём по одной таблетке ${daily} раза в день в течение ${days} дней. В упаковке ${pack} таблеток. Какое наименьшее число упаковок потребуется?`);
}

function wallRolls() {
  const width = randomInt(21, 39);
  const length = randomInt(40, 59);
  const rollCoverage = randomInt(12, 19);
  return everydayTask('wallRolls', [width, length, rollCoverage], Math.ceil(2 * (width + length) / rollCoverage),
    `Размеры прямоугольной комнаты — ${decimal(width / 10)} м на ${decimal(length / 10)} м. Одного рулона обоев хватает на ${decimal(rollCoverage / 10)} м стены по её длине при оклейке от пола до потолка. Сколько рулонов нужно купить, чтобы оклеить все стены? Считайте, что проёмы не вычитают и обрезки можно использовать без потерь.`);
}

function address() {
  const entrances = randomInt(2, 7);
  const floors = randomInt(5, 16);
  const perFloor = randomInt(3, 6);
  const perEntrance = floors * perFloor;
  const apartment = randomInt(1, entrances * perEntrance);
  const askFloor = randomInt(0, 1) === 1;
  const answer = askFloor ? Math.floor((apartment - 1) % perEntrance / perFloor) + 1 : Math.ceil(apartment / perEntrance);
  return everydayTask('address', [entrances, floors, perFloor, apartment, askFloor], answer,
    `Число подъездов в доме — ${entrances}, этажей в каждом подъезде — ${floors}, квартир на каждом этаже — ${perFloor}. Квартиры нумеруются с первой, снизу вверх в каждом подъезде, затем нумерация продолжается в следующем подъезде. ${askFloor ? 'На каком этаже' : 'В каком подъезде'} находится квартира № ${apartment}?`);
}

function budget() {
  const cents = randomInt(24, 83) * 100 + randomInt(1, 19) * 5;
  const money = randomInt(3, 12) * 50;
  return everydayTask('budget', [cents, money], Math.floor(money * 100 / cents),
    `Одна упаковка йогурта стоит ${decimal(cents / 100)} руб. Какое наибольшее число таких упаковок можно купить на ${money} руб.?`);
}

function promo() {
  const price = randomInt(7, 19) * 5;
  const paidPerGift = randomInt(2, 4);
  const budget = randomInt(16, 36) * 25;
  const paid = Math.floor(budget / price);
  return everydayTask('promo', [price, paidPerGift, budget], paid + Math.floor(paid / paidPerGift),
    `Батончик стоит ${price} руб. По акции за каждые ${paidPerGift} оплаченных батончика покупатель получает ещё один бесплатно. Остальные батончики можно покупать поштучно по обычной цене. Сколько батончиков можно получить, потратив не более ${budget} руб.?`);
}

function oddBouquet() {
  const price = randomInt(8, 24) * 10;
  const money = randomInt(9, 35) * 100;
  const affordable = Math.floor(money / price);
  const answer = affordable % 2 ? affordable : affordable - 1;
  return everydayTask('oddBouquet', [price, money], answer,
    `Один тюльпан стоит ${price} руб. На букет есть ${money} руб. Из какого наибольшего числа тюльпанов можно составить букет, если в нём должно быть нечётное число цветов?`);
}

function discountedBudget() {
  const price = randomInt(60, 210);
  const discount = randomInt(2, 7) * 5;
  const money = randomInt(8, 23) * 50;
  return everydayTask('discountedBudget', [price, discount, money], Math.floor(money * 100 / (price * (100 - discount))),
    `Одна тетрадь стоит ${price} руб. На каждую тетрадь дают скидку ${discount}%. Какое наибольшее число тетрадей можно купить на ${money} руб. с учётом скидки?`);
}

function paidDays() {
  const rate = randomInt(13, 35);
  const balance = randomInt(14, 50) * 10;
  return everydayTask('paidDays', [rate, balance], Math.floor(balance / rate),
    `Каждое утро со счёта абонента списывают ${rate} руб. за пользование связью в этот день. Если денег на очередное списание не хватает, связь в этот день недоступна. Сегодня до списания на счёте было ${balance} руб. Сколько дней, включая сегодняшний, абонент сможет пользоваться связью без пополнения счёта?`);
}

export const roundingTasks = { glue, rooms, passengerSeats, materialPacks, wallRolls, address, budget, promo, oddBouquet, discountedBudget, paidDays };
