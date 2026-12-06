import { afterEach, describe, expect, it, vi } from 'vitest';
import { EGE_BASE_1_TYPES, EVERYDAY_MATH_GROUPS, generateEgeBase1Task, generateEverydayMathVariants } from '../utils/egeBase1Tasks';
import { buildSheetMarkdown } from '../utils/sheetMarkdown';
import { parseWorkMarkdown } from '../utils/workImportFormat';
import { buildImportRows } from '../utils/workImportPlan';

function generate() {
  return generateEverydayMathVariants({
    categories: { packs: true, shelves: true, change: true, savings: true },
    questionsCount: 30,
    variantsCount: 10,
  });
}

describe('ЕГЭ база №1', () => {
  it('сохраняет порядок типов и проверяемые ответы в 300 уникальных условиях', () => {
    const variants = generate();
    expect(variants).toHaveLength(10);
    expect(variants[0].slice(0, 4).map(task => task.cat)).toEqual(['packs', 'shelves', 'change', 'savings']);
    expect(variants.every(tasks => tasks.length === 30)).toBe(true);
    expect(new Set(variants.flat().map(task => task.statement_md)).size).toBe(300);

    for (const tasks of variants) {
      expect(tasks.map(task => task.cat)).toEqual(variants[0].map(task => task.cat));
      for (const task of tasks) {
        const [a, b, c] = task.statement_md.match(/\d+/g).map(Number);
        const answer = Number(task.answer);
        expect(Number.isInteger(answer) && answer > 0).toBe(true);
        if (task.cat === 'packs') {
          expect(answer * c).toBeGreaterThan(a * b);
          expect((answer - 1) * c).toBeLessThan(a * b);
        } else if (task.cat === 'shelves') {
          expect(answer * c).toBeLessThan(a * b);
          expect((answer + 1) * c).toBeGreaterThan(a * b);
        } else if (task.cat === 'change') {
          expect([500, 1000, 2000]).toContain(c);
          expect(a * b + answer).toBe(c);
        } else {
          expect(b + answer).toBe(a * c);
        }
      }
    }
  });

  it('возвращает условия и ответы через импорт работы с существующими подтемами №1', () => {
    const tasksData = generate().slice(0, 2).map(tasks => tasks.slice(0, 4));
    const topic = { id: 'topic1', title: 'ЕГЭ-База. №1 Простейшие текстовые задачи', exam_type: 'ege_base' };
    const subtopics = [
      { id: 'up', name: 'Округление с избытком', topic: topic.id },
      { id: 'down', name: 'Округление с недостатком', topic: topic.id },
      { id: 'other', name: 'Разные задачи', topic: topic.id },
    ];
    const md = buildSheetMarkdown({ generator: 'everyday_math', tasksData }, { format: 'work' });
    const parsed = parseWorkMarkdown(md);
    expect(parsed.errors).toEqual([]);
    expect(parsed.warnings).toEqual([]);
    expect(parsed.work.examType).toBe('ege_base');
    const rows = buildImportRows(parsed, { topics: [topic], subtopics });
    expect(rows.map(row => row.topicId)).toEqual(Array(8).fill(topic.id));
    expect(rows.map(row => row.subtopicId)).toEqual(['up', 'down', 'other', 'other', 'up', 'down', 'other', 'other']);
    expect(rows.map(({ task }) => [task.statement_md, task.answer]))
      .toEqual(tasksData.flat().map(task => [task.statement_md, task.answer]));
  });
});

afterEach(() => vi.restoreAllMocks());

describe('ЕГЭ база №1 · новые сюжеты по напечатанным данным', () => {
  const cents = rubles => Math.round(rubles * 100);
  const solve = {
    glue: ([rolls, coverage]) => Math.ceil(rolls / coverage),
    rooms: ([people, places]) => Math.ceil(people / places),
    passengerSeats: ([passengers, staff, places]) => Math.ceil((passengers + staff) / places),
    materialPacks(numbers, statement) {
      if (statement.includes('краски')) {
        const [area, grams, kg] = numbers;
        return Math.ceil(area * grams / (kg * 1000));
      }
      if (statement.includes('В лагере')) {
        const [people, grams, kg, days] = numbers;
        return Math.ceil(people * grams * days / (kg * 1000));
      }
      const [first, second, pack] = numbers;
      return Math.ceil(first * second / pack);
    },
    wallRolls: ([width, length, coverage]) => Math.ceil(Math.round(20 * (width + length)) / Math.round(10 * coverage)),
    address([entrances, floors, perFloor, apartment], statement) {
      const byFloor = Math.ceil(apartment / perFloor);
      expect(apartment).toBeLessThanOrEqual(entrances * floors * perFloor);
      return statement.includes('На каком этаже') ? byFloor - floors * Math.floor((byFloor - 1) / floors) : Math.ceil(byFloor / floors);
    },
    budget: ([price, money]) => Math.floor(cents(money) / cents(price)),
    promo([price, group, money]) {
      let count = 0;
      const cost = n => (n - Math.floor(n / (group + 1))) * price;
      while (cost(count + 1) <= money) count++;
      return count;
    },
    oddBouquet([price, money]) {
      let count = 1;
      while (price * (count + 2) <= money) count += 2;
      return count;
    },
    discountedBudget: ([price, discount, money]) => Math.floor(cents(money) / (price * (100 - discount))),
    paidDays: ([fee, balance]) => Math.floor(balance / fee),
    fuelChange([liters, price, ...expenses]) {
      const payment = expenses.at(-1);
      const extra = expenses.length > 1 ? expenses[0] : 0;
      return (cents(payment - extra) - liters * cents(price)) / 100;
    },
    fuelVolume: ([price, payment, change]) => (cents(payment) - cents(change)) / cents(price),
    fuelExpense: ([distance, per, liters, price]) => distance / per * liters * price,
    weightedChange: ([kg, grams, price, payment]) => payment - (kg + grams / 1000) * price,
    meter: ([first, last, price]) => (last - first) * price,
    phone: ([a, b, c], statement) => statement.includes('До звонка') ? (cents(a) - cents(b)) / cents(c) : (cents(a) - b * cents(c)) / 100,
    overnight([hour, minute, nextHour, nextMinute]) {
      expect(hour).toBeLessThan(24);
      expect(nextHour).toBeLessThan(24);
      return ((24 - hour + nextHour) * 60 - minute + nextMinute) / 60;
    },
    unitConversion([a, b, c], statement) {
      if (statement.includes('дюймам')) return Math.round(a * b);
      if (statement.includes('футов')) return a * b / 100;
      if (statement.includes('миль в час. Считайте')) return Math.round(a * b / 1000);
      if (statement.includes('спидометр')) return a / b;
      if (statement.includes('Спортсмен')) return (a / b) * 3.6;
      return Math.round(a * b * cents(c) / 100);
    },
    proportion([a, b, c, d], statement) {
      if (statement.includes('Велосипедист')) return (b / a) * c;
      if (statement.includes('Файл')) return c / (a / b);
      return (b * c * 1000 / a) * d;
    },
    payback([cost, before, after]) {
      let months = 0;
      while ((before - after) * months < cost) months++;
      return months;
    },
    serviceFee: ([price, percent]) => price + (price / 100) * percent,
    percentDrop: ([oldPrice, price]) => (oldPrice - price) / oldPrice * 100,
    bouquetCost: ([people, special, ordinary, price]) => ((people - 2) * ordinary + special * 2) * price,
    printing: ([seconds, minutes]) => Math.floor(minutes * 60 / seconds),
  };

  it('каждый тип виден в настройках ровно один раз и имеет проверку ответа', () => {
    const keys = Object.keys(EGE_BASE_1_TYPES).sort();
    expect(EVERYDAY_MATH_GROUPS.flatMap(group => group.keys).sort()).toEqual(keys);
    expect([...Object.keys(solve), 'packs', 'shelves', 'change', 'savings'].sort()).toEqual(keys);
  });

  it('поддерживает максимальную квоту каждого типа на листе из десяти вариантов', () => {
    for (const type of Object.keys(EGE_BASE_1_TYPES)) {
      const variants = generateEverydayMathVariants({
        categories: { [type]: true }, categoryCounts: { [type]: 30 }, questionsCount: 16, variantsCount: 10,
      });
      expect(variants.map(tasks => tasks.length)).toEqual(Array(10).fill(30));
      expect(new Set(variants.flat().map(task => task.statement_md)).size).toBe(300);
    }
  });

  it.each(Object.keys(solve))('%s: совпадает с независимым расчётом', type => {
    let state = 501;
    vi.spyOn(Math, 'random').mockImplementation(() => {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return state / 2 ** 32;
    });
    const used = new Set();
    for (let i = 0; i < 100; i++) {
      const { statement_md, answer } = generateEgeBase1Task(type, used);
      const numbers = [...statement_md.matchAll(/\d+(?:,\d+)?/g)].map(([value]) => Number(value.replace(',', '.')));
      expect(answer).toMatch(/^\d+(,\d{1,2})?$/);
      expect(Number(answer.replace(',', '.'))).toBeCloseTo(solve[type](numbers, statement_md), 8);
    }
    expect(used.size).toBe(100);
  });
});
