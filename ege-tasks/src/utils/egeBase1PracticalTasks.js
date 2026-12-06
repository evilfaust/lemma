import { decimal, everydayTask, randomInt } from './egeBase1TaskData';

const rubles = cents => decimal(cents / 100);
const fuelPrice = () => randomInt(52, 74) * 100 + randomInt(0, 9) * 10;

function fuelChange() {
  const liters = randomInt(7, 12);
  const price = fuelPrice();
  const extra = randomInt(0, 1) * randomInt(35, 80) * 100;
  const payment = 1000;
  const purchase = extra ? ` и купил бутылку воды за ${extra / 100} руб.` : '';
  return everydayTask('fuelChange', [liters, price, extra, payment], (payment * 100 - liters * price - extra) / 100,
    `На заправке водитель купил ${liters} л бензина по ${rubles(price)} руб. за литр${purchase}. Сколько рублей сдачи он получит с ${payment} руб.?`);
}

function fuelVolume() {
  const liters = randomInt(6, 13);
  const price = fuelPrice();
  const payment = 1000;
  const change = payment * 100 - liters * price;
  return everydayTask('fuelVolume', [price, payment, change], liters,
    `Литр бензина стоит ${rubles(price)} руб. Водитель дал кассиру ${payment} руб. и получил ${rubles(change)} руб. сдачи. Сколько литров бензина залили в бак?`);
}

function fuelExpense() {
  const hundreds = randomInt(6, 65);
  const consumption = randomInt(5, 12);
  const price = fuelPrice();
  return everydayTask('fuelExpense', [hundreds, consumption, price], hundreds * consumption * price / 100,
    `За месяц водитель проехал ${hundreds * 100} км. На каждые 100 км он расходует ${consumption} л бензина. Литр стоит ${rubles(price)} руб. Сколько рублей водитель потратил на бензин за месяц?`);
}

function weightedChange() {
  const wholeKg = randomInt(1, 3);
  const tenths = randomInt(1, 9);
  const price = randomInt(12, 23) * 10;
  const total = (wholeKg * 10 + tenths) * price / 10;
  const payment = total < 500 ? 500 : 1000;
  return everydayTask('weightedChange', [wholeKg, tenths, price, payment], payment - total,
    `На рынке купили ${wholeKg} кг ${tenths * 100} г яблок по цене ${price} руб. за килограмм. Сколько рублей сдачи получит покупатель с ${payment} руб.?`);
}

function meter() {
  const electricity = randomInt(0, 1) === 1;
  const start = electricity ? randomInt(2200, 9800) : randomInt(105, 850);
  const difference = electricity ? randomInt(70, 220) : randomInt(4, 23);
  const rate = (electricity ? randomInt(430, 680) : randomInt(2600, 5700)) + randomInt(1, 99);
  const service = electricity ? 'электроэнергию' : 'холодную воду';
  const unit = electricity ? 'кВт·ч' : 'м³';
  return everydayTask('meter', [start, difference, rate], difference * rate / 100,
    `В начале месяца счётчик показывал ${start} ${unit}, а в конце месяца — ${start + difference} ${unit}. Тариф за ${service} составляет ${rubles(rate)} руб. за единицу расхода. Сколько рублей нужно заплатить за месяц?`);
}

function phone() {
  const call = randomInt(0, 1) === 1;
  const quantity = randomInt(6, 32);
  const rate = randomInt(14, 38) * 10;
  const rest = randomInt(12, 48) * 100 + randomInt(0, 9) * 10;
  const balance = rubles(rest + quantity * rate);
  const statement = call
    ? `До звонка на счёте было ${balance} руб., после звонка осталось ${rubles(rest)} руб. Минута разговора стоит ${rubles(rate)} руб. Сколько минут длился разговор?`
    : `На счёте было ${balance} руб. Число отправленных сообщений — ${quantity}, цена каждого — ${rubles(rate)} руб. Сколько рублей осталось на счёте?`;
  return everydayTask('phone', [call, quantity, rate, rest], call ? quantity : rest / 100, statement);
}

function overnight() {
  const hour = randomInt(16, 23);
  const minute = randomInt(0, 11) * 5;
  const elapsed = randomInt(9, Math.min(26, 47 - hour));
  const arrivalHour = hour + elapsed - 24;
  const time = hours => `${String(hours).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return everydayTask('overnight', [hour, minute, elapsed], elapsed,
    `Поезд отправился в ${time(hour)} и прибыл в ${time(arrivalHour)} на следующий день. Время отправления и прибытия указано в одном часовом поясе. Сколько часов поезд был в пути?`);
}

function unitConversion() {
  const scenario = randomInt(0, 5);
  if (scenario === 0) {
    const inches = randomInt(24, 85);
    return everydayTask('unitConversion', [scenario, inches], Math.round(inches * 254 / 100),
      `Диагональ экрана равна ${inches} дюймам. В одном дюйме 2,54 см. Выразите диагональ в сантиметрах. Ответ округлите до целого числа.`);
  }
  if (scenario === 1) {
    const feet = randomInt(1800, 4400) * 10;
    return everydayTask('unitConversion', [scenario, feet], feet * 305 / 1000,
      `Высотомер самолёта показывает ${feet} футов. Для расчёта считайте, что один фут равен 30,5 см. На какой высоте в метрах летит самолёт?`);
  }
  if (scenario === 2) {
    const mph = randomInt(20, 75);
    return everydayTask('unitConversion', [scenario, mph], Math.round(mph * 1609 / 1000),
      `Спидометр показывает ${mph} миль в час. Считайте, что миля равна 1609 м. Выразите скорость в километрах в час и округлите ответ до целого числа.`);
  }
  if (scenario === 3) {
    const mph = randomInt(23, 68) / 2;
    return everydayTask('unitConversion', [scenario, mph], mph,
      `Автомобиль движется со скоростью ${decimal(mph * 8 / 5)} км/ч. Какую скорость в милях в час показывает спидометр? Считайте, что одна миля равна 1,6 км.`);
  }
  if (scenario === 4) {
    const seconds = randomInt(6, 15);
    const perSecond = randomInt(5, 10);
    return everydayTask('unitConversion', [scenario, seconds, perSecond], perSecond * 36 / 10,
      `Спортсмен пробежал ${seconds * perSecond} м за ${seconds} с. Какова его средняя скорость на этой дистанции в километрах в час?`);
  }
  const foreignPrice = randomInt(3, 18);
  const amount = randomInt(2, 6);
  const exchange = randomInt(73, 120) * 100 + randomInt(1, 19) * 5;
  return everydayTask('unitConversion', [scenario, foreignPrice, amount, exchange], Math.round(foreignPrice * amount * exchange / 100),
    `В поездке турист купил ${amount} кг фруктов по ${foreignPrice} денежных единиц за килограмм. При обмене одна денежная единица стоила ${rubles(exchange)} руб. Во сколько рублей обошлись фрукты? Ответ округлите до целого числа.`);
}

function proportion() {
  const scenario = randomInt(0, 2);
  if (scenario === 0) {
    const perMinute = randomInt(2, 5);
    const elapsed = randomInt(9, 20);
    const time = elapsed + randomInt(8, 28);
    return everydayTask('proportion', [scenario, perMinute, elapsed, time], perMinute * time / 10,
      `Велосипедист за ${elapsed} мин проехал ${decimal(perMinute * elapsed / 10)} км. Сколько километров он проедет за ${time} мин, если сохранит ту же скорость?`);
  }
  if (scenario === 1) {
    const speed = randomInt(4, 12);
    const elapsed = randomInt(6, 20);
    const time = elapsed + randomInt(9, 28);
    return everydayTask('proportion', [scenario, speed, elapsed, time], time,
      `Файл размером ${speed * elapsed} МБ загрузился за ${elapsed} с. За сколько секунд загрузится файл размером ${speed * time} МБ при той же постоянной скорости?`);
  }
  const servings = randomInt(5, 14);
  const mass = randomInt(3, 9) * 40;
  const guests = randomInt(2, 18);
  if (guests === servings || mass * guests % servings !== 0) return null;
  return everydayTask('proportion', [scenario, servings, mass, guests], mass * guests / servings,
    `В старом рецепте пирога на ${servings} порций указано ${decimal(mass / 400)} фунта сухофруктов. Считайте, что один фунт равен 0,4 кг. Сколько граммов сухофруктов нужно на ${guests} порций при тех же пропорциях?`);
}

function payback() {
  const cost = randomInt(24, 76) * 100;
  const before = randomInt(85, 145) * 10;
  const after = before - randomInt(23, 59) * 10;
  return everydayTask('payback', [cost, before, after], Math.ceil(cost / (before - after)),
    `Установка счётчиков воды стоит ${cost} руб. До установки семья ежемесячно платила за воду ${before} руб., а после установки — ${after} руб. Через сколько полных месяцев экономия впервые будет не меньше стоимости установки, если платежи сохранятся?`);
}

function serviceFee() {
  const price = randomInt(32, 150) * 100;
  const fee = randomInt(7, 18);
  return everydayTask('serviceFee', [price, fee], price * (100 + fee) / 100,
    `Шкаф стоит ${price} руб. За сборку берут ${fee}% от цены шкафа. Сколько рублей стоят покупка и сборка вместе?`);
}

function percentDrop() {
  const old = randomInt(38, 130) * 100;
  const percent = randomInt(8, 39);
  const current = old * (100 - percent) / 100;
  return everydayTask('percentDrop', [old, current], percent,
    `В начале сезона настольная лампа стоила ${old} руб. После снижения цены она стоит ${current} руб. На сколько процентов уменьшилась цена?`);
}

function bouquetCost() {
  const people = randomInt(11, 25);
  const ordinary = randomInt(1, 3) * 2 + 1;
  const special = ordinary + randomInt(1, 3) * 2;
  const price = randomInt(9, 23) * 10;
  return everydayTask('bouquetCost', [people, ordinary, special, price], ((people - 2) * ordinary + 2 * special) * price,
    `Выпускники дарят букеты ${people} сотрудникам школы, включая директора и классного руководителя. Число роз в букете для директора и в букете для классного руководителя — по ${special}, для остальных — по ${ordinary}. Одна роза стоит ${price} руб. Сколько рублей стоят все розы?`);
}

function printing() {
  const minutes = randomInt(3, 18);
  const seconds = randomInt(7, 36);
  return everydayTask('printing', [minutes, seconds], Math.floor(minutes * 60 / seconds),
    `Принтер начинает печать сразу и тратит на каждую страницу ${seconds} с. Сколько целых страниц он успеет напечатать за ${minutes} мин?`);
}

export const practicalTasks = {
  fuelChange, fuelVolume, fuelExpense, weightedChange, meter, phone, overnight,
  unitConversion, proportion, payback, serviceFee, percentDrop, bouquetCost, printing,
};
