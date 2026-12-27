// Задачи генераторов Lemma для номеров плана.
// Модуль генераторов тяжёлый — загружается только когда он нужен.
import { generatorNumbers } from '../../../utils/dailyWeekPlan';
import { ANY } from '../../../utils/dailyDesk';

const baseTopic = topic => ({ ...topic, exam_type: 'ege_base' });

/** Порядок типов номера: сначала ещё не встречавшиеся, внутри — случайно. */
function typeOrder(available, seen, pick) {
  const fresh = available.filter(item => !seen.has(item.id)), known = available.filter(item => seen.has(item.id));
  const shuffled = pool => {
    const rest = [...pool], result = [];
    while (rest.length) {
      const id = pick(rest);
      result.push(id);
      rest.splice(rest.findIndex(item => item.id === id), 1);
    }
    return result;
  };
  return [...shuffled(fresh), ...shuffled(known)];
}

/**
 * { [номер]: [задача × tests × variants] } для номеров с генератором; {} — генераторов нет.
 * Порядок — по тестам, внутри теста по вариантам. «Любой» тип: у вариантов одного
 * теста тип общий, а в тестах недели — разный (varied) или один и тот же.
 */
export async function generatePlanTasks({ plan, topics, subtopics, tests, variants = 1, varied = true }) {
  const numbers = generatorNumbers(plan);
  if (!numbers.length) return {};
  const { generateEgeBaseTask, generatorsForTopic, pickRandomGenerator } = await import('../../../utils/egeBaseGeneratedTasks');
  const generated = {}, used = new Set(), usedModels = new Set();
  for (const number of numbers) {
    const found = topics.find(item => Number(item?.ege_number) === number);
    if (!found) throw new Error(`Нет темы задания №${number}`);
    const topic = baseTopic(found), selectedSubtopics = plan[number].subtopics || [];
    const make = async (generatorId, models) => {
      const list = [];
      for (let i = 0; i < variants; i += 1) list.push(await generateEgeBaseTask({ topic, subtopics, generatorId, selectedSubtopics, used, usedModels: models }));
      return list;
    };
    const fixed = plan[number].generator !== ANY && plan[number].generator;
    const available = fixed ? [{ id: fixed }] : generatorsForTopic(topic, subtopics, selectedSubtopics);
    if (!available.length) throw new Error(`№${number}: генератора для этих тем нет`);
    const seen = new Set();
    let last = '';
    generated[number] = [];
    for (let test = 0; test < tests; test += 1) {
      const order = fixed ? [fixed] : !varied && last ? [last, ...available.map(item => item.id).filter(id => id !== last)]
        : typeOrder(available, seen, pool => pickRandomGenerator(pool));
      let made = null, problem = null;
      // Тип мог исчерпать сюжеты: сначала следующий тип, потом повтор сюжета с другими числами.
      for (const models of [usedModels, new Set()]) {
        for (const id of order) {
          try { made = await make(id, models); last = id; seen.add(id); break; } catch (error) { problem = error; }
        }
        if (made) break;
      }
      if (!made) throw new Error(`№${number}: ${problem?.message || 'генератор не дал задачу'}`);
      generated[number].push(...made);
    }
  }
  return generated;
}

/** Одна новая задача генератора взамен задания черновика; generatorId = ANY — любой тип номера. */
export async function generateOneTask({ topic, subtopics, generatorId, currentId = null, selectedSubtopics = [], avoid = [] }) {
  const { generateEgeBaseTask, generatorsForTopic, pickRandomGenerator } = await import('../../../utils/egeBaseGeneratedTasks');
  const id = generatorId === ANY ? pickRandomGenerator(generatorsForTopic(baseTopic(topic), subtopics, selectedSubtopics), currentId) : generatorId;
  return generateEgeBaseTask({ topic: baseTopic(topic), subtopics, generatorId: id, selectedSubtopics, used: new Set(avoid), usedModels: new Set() });
}
