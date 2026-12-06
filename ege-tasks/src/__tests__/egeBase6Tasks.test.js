import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateEgeBase6Task, generateTableChoiceVariants } from '../utils/egeBase6Tasks';

function readRows(statement) {
  return statement.split('\n')
    .filter(line => line.startsWith('|'))
    .slice(2)
    .map(line => line.split('|').slice(1, -1).map(cell => cell.trim()));
}

const asNumber = value => Number(value.replace(',', '.'));

function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

afterEach(() => vi.restoreAllMocks());

describe('ЕГЭ база №6 · проверка по условию', () => {
  it('считает доставку по напечатанным ценам, включая заказ точно на пороге', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(6));
    const used = new Set();
    const winners = new Set();
    let onThreshold = false;
    for (let i = 0; i < 200; i++) {
      const { statement_md, answer } = generateEgeBase6Task('delivery', used);
      const quantity = Number(statement_md.match(/купить (\d+) настольных/)[1]);
      const offers = readRows(statement_md).map(([, price, shipping, rule]) => {
        const subtotal = quantity * Number(price);
        const threshold = Number(rule.match(/\d+/)?.[0] ?? Infinity);
        if (subtotal === threshold) onThreshold = true;
        return { total: subtotal + (subtotal > threshold ? 0 : Number(shipping)), free: subtotal > threshold };
      });
      expect(offers.filter(offer => offer.free)).toHaveLength(1);
      expect(new Set(offers.map(offer => offer.total)).size).toBe(3);
      const [winner] = offers.sort((a, b) => a.total - b.total);
      expect(Number(answer)).toBe(winner.total);
      winners.add(winner.free);
    }
    expect(onThreshold).toBe(true);
    expect(winners.size).toBe(2);
  });

  it('учитывает оплату сверх пакета и генерирует конечные пакеты по обе стороны лимита', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(16));
    const used = new Set();
    const mobileWinners = new Set();
    const internetWinners = new Set();
    for (let i = 0; i < 200; i++) {
      const { statement_md, answer } = generateEgeBase6Task('tariffs', used);
      const [, quantity, unit] = statement_md.match(/(\d+) (минут|МБ)/);
      const usage = Number(quantity);
      const plans = readRows(statement_md).map(([, fee, limit, rate]) => ({
        limit: limit === 'Без ограничений' ? Infinity : Number(limit),
        fee: Math.round(asNumber(fee) * 100),
        rate: rate === '—' ? 0 : Math.round(asNumber(rate) * 100),
      }));
      if (unit === 'МБ') {
        expect(plans.filter(plan => plan.limit >= usage && Number.isFinite(plan.limit))).toHaveLength(1);
        expect(plans.filter(plan => plan.limit > 0 && plan.limit < usage)).toHaveLength(1);
      }
      const costs = plans.map(plan => plan.fee + plan.rate * Math.max(usage - plan.limit, 0));
      expect(new Set(costs).size).toBe(3);
      const minimum = Math.min(...costs);
      expect(asNumber(answer)).toBe(minimum / 100);
      const { limit } = plans[costs.indexOf(minimum)];
      const winners = unit === 'МБ' ? internetWinners : mobileWinners;
      winners.add(limit === 0 ? 'без пакета' : limit < usage ? 'превышение' : 'без превышения');
    }
    expect(mobileWinners.size).toBe(3);
    expect(internetWinners.size).toBe(3);
  });

  it('проверяет все четыре ограничения ручной клади и включает граничные значения', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(26));
    const used = new Set();
    let onLimit = false;
    for (let i = 0; i < 160; i++) {
      const { statement_md, answer } = generateEgeBase6Task('luggage', used);
      const limits = [...statement_md.matchAll(/не более (\d+(?:,\d+)?)/g)].map(match => asNumber(match[1]));
      const failures = readRows(statement_md).map(([id, ...dimensions]) => ({
        id,
        exceeds: dimensions.map((value, index) => asNumber(value) - limits[index]),
      }));
      const accepted = failures.filter(bag => bag.exceeds.every(difference => difference <= 0));
      expect(accepted).toHaveLength(2);
      expect(answer).toBe(accepted.map(bag => bag.id).join(''));
      if (accepted.some(bag => bag.exceeds.includes(0))) onLimit = true;
      const rejected = failures.filter(bag => bag.exceeds.some(difference => difference > 0));
      expect(rejected.map(bag => bag.exceeds.map((difference, index) => difference > 0 ? index : null)
        .filter(index => index !== null)).sort()).toEqual([[0], [1], [2], [3]]);
    }
    expect(onLimit).toBe(true);
  });

  it('отбрасывает те же данные доставки после перестановки строк', () => {
    const used = new Set();
    const samples = [];
    const random = seededRandom(17);
    const mock = vi.spyOn(Math, 'random').mockImplementation(() => {
      const value = random();
      samples.push(value);
      return value;
    });
    const original = generateEgeBase6Task('delivery', used);
    const reordered = [...samples.slice(0, -2), 0.99, 0.99];
    let index = 0;
    mock.mockImplementation(() => reordered[index++]);
    const sameData = generateEgeBase6Task('delivery', new Set());
    expect(sameData.statement_md).not.toBe(original.statement_md);
    expect(sameData.answer).toBe(original.answer);

    index = 0;
    mock.mockImplementation(() => reordered[index++] ?? random());
    const next = generateEgeBase6Task('delivery', used);
    expect(next.statement_md).not.toBe(sameData.statement_md);
    expect(used.size).toBe(2);
  });

  it('даёт один порядок выбранных типов во всех тренировочных вариантах', () => {
    const variants = generateTableChoiceVariants({
      categories: { delivery: true, tariffs: false, luggage: true },
      categoryCounts: { delivery: 2 },
      questionsCount: 3,
      variantsCount: 2,
    });
    expect(variants.map(tasks => tasks.map(task => task.cat))).toEqual([
      ['delivery', 'luggage', 'delivery'],
      ['delivery', 'luggage', 'delivery'],
    ]);
    expect(new Set(variants.flat().map(task => task.statement_md)).size).toBe(6);
  });
});

describe('ЕГЭ база №6 · новые сюжеты по напечатанным данным', () => {
  const amounts = text => [...text.matchAll(/\d+(?:,\d+)?/g)].map(match => asNumber(match[0]));
  const min = values => Math.min(...values);
  const sum = values => values.reduce((total, value) => total + value, 0);
  const clockMinutes = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

  const solve = {
    rental(intro, rows) {
      const [distance, gasoline, diesel, gas] = amounts(intro);
      const priceByFuel = { Бензин: gasoline, 'Дизельное топливо': diesel, Газ: gas };
      return min(rows.map(([, fuel, usage, rent]) => Number(rent) + distance / 100 * Number(usage) * priceByFuel[fuel]));
    },
    freight(intro, rows) {
      const [mass, distance] = amounts(intro);
      expect(rows.some(([, , capacity]) => mass % asNumber(capacity) !== 0)).toBe(true);
      return min(rows.map(([, rate, capacity]) => {
        let trucks = 1;
        while (trucks * asNumber(capacity) < mass) trucks++;
        return trucks * Number(rate) * distance / 100;
      }));
    },
    rating(intro, rows, question) {
      const weights = [...intro.matchAll(/(\d+)([FQD])/g)].map(match => Number(match[1]));
      const scores = rows.map(([, price, ...values]) =>
        sum(values.map((value, index) => Number(value) * weights[index])) - Number(price) * 0.01);
      return question.includes('наибольший') ? Math.max(...scores) : min(scores);
    },
    hotel(intro, rows) {
      const [days, maxDistance, maxPrice] = amounts(intro);
      const eligible = rows.filter(([, , distance, price]) => asNumber(distance) <= maxDistance && Number(price) <= maxPrice);
      const best = Math.max(...eligible.map(([, rating]) => asNumber(rating)));
      const winners = eligible.filter(([, rating]) => asNumber(rating) === best);
      expect(winners).toHaveLength(1);
      expect(Number(winners[0][3])).toBeGreaterThan(min(eligible.map(([, , , price]) => Number(price))));
      return Number(winners[0][3]) * days;
    },
    nearbyShop(intro, rows) {
      const [limit] = amounts(intro);
      const best = min(rows.filter(([, , distance]) => asNumber(distance) <= limit).map(([, price]) => Number(price)));
      expect(best).toBeGreaterThan(min(rows.map(([, price]) => Number(price))));
      return best;
    },
    checkedBaggage(intro, rows) {
      const [sizeLimit, massLimit] = amounts(intro);
      const accepted = rows.filter(([, l, h, w, mass]) => Number(l) + Number(h) + Number(w) <= sizeLimit && asNumber(mass) <= massLimit);
      expect(accepted).toHaveLength(2);
      return accepted.map(([id]) => id).join('');
    },
    tickets(intro, rows) {
      const required = intro.match(/: ([^.]+)\. Бюджет/)[1].split(', ');
      const [budget] = amounts(intro);
      const subsets = rows.reduce((sets, row) => [...sets, ...sets.map(set => [...set, row])], [[]]);
      const feasible = subsets.filter(subset => {
        const covered = subset.flatMap(([, items]) => items.split(', '));
        return required.every(item => covered.includes(item)) && sum(subset.map(([, , price]) => Number(price))) <= budget;
      });
      expect(feasible).toHaveLength(1);
      return feasible[0].map(([id]) => id).join('');
    },
    pizzas(intro, rows) {
      const [budget] = amounts(intro);
      const meat = rows.filter(row => row[2] === 'Мясная');
      const veggie = rows.filter(row => row[2] === 'Без мяса');
      const feasible = meat.flatMap(([id, , , price]) =>
        veggie.filter(([, , , otherPrice]) => Number(price) + Number(otherPrice) <= budget)
          .map(([otherId]) => [id, otherId].sort().join('')));
      expect(feasible).toHaveLength(1);
      return feasible[0];
    },
    routeTime(_intro, rows) {
      return min(rows.map(([, ...stages]) => sum(stages.map(stage => {
        const [first, rest] = amounts(stage);
        return rest === undefined ? first : 60 * first + rest;
      }))));
    },
    train(intro, rows) {
      const [maxMinutes, budget] = amounts(intro);
      const winners = rows.filter(([, departure, arrival, price]) =>
        24 * 60 - clockMinutes(departure) + clockMinutes(arrival) <= maxMinutes && Number(price) <= budget);
      expect(winners).toHaveLength(1);
      return winners[0][0];
    },
    familyTrip(intro, rows) {
      const [people, distance] = amounts(intro);
      const [ticket] = amounts(rows[0][1]);
      const [consumption, perKm, fuel, toll] = amounts(rows[1][1]);
      return Math.min(ticket * people, consumption * distance / perKm * fuel + toll);
    },
    tiles(intro, rows) {
      const [width, length] = amounts(intro);
      return min(rows.map(([, side, count, price]) => {
        const packArea = (Number(side) / 100) ** 2 * Number(count);
        const needed = Math.ceil(Number((width * length / packArea).toFixed(9)));
        return needed * Number(price);
      }));
    },
    glass(intro, rows) {
      const [count, area] = amounts(intro);
      return min(rows.map(([, price, processing]) => Math.round(count * area * Number(price)) + count * Number(processing)));
    },
    nextDiscount(intro, rows) {
      const [threshold, discount] = amounts(intro);
      const [coat, ...extras] = rows.map(([, price]) => Number(price));
      const prices = extras.map((first, index) => {
        const second = extras[1 - index];
        const paid = coat + first;
        return paid + (paid > threshold ? second * (100 - discount) / 100 : second);
      });
      return Math.min(coat + sum(extras), ...prices);
    },
  };

  it.each(Object.keys(solve))('%s: условие даёт однозначный ответ', type => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(197));
    const used = new Set();
    for (let i = 0; i < 100; i++) {
      const { statement_md, answer } = generateEgeBase6Task(type, used);
      const [intro, , question] = statement_md.split('\n\n');
      const expected = solve[type](intro, readRows(statement_md), question);
      expect(asNumber(answer)).toBe(Number(Number(expected).toFixed(6)));
      if (typeof expected === 'string') expect(answer).toBe(expected);
    }
    expect(used.size).toBe(100);
  });
});
