// Задачи генераторов Lemma для номеров плана недели (ЕДТ, этап 2).
// Модуль генераторов тяжёлый — загружается только когда он нужен.
import { generatorNumbers } from '../../../utils/dailyWeekPlan';

const baseTopic = topic => ({ ...topic, exam_type: 'ege_base' });

/** { [номер]: [задача × count] } для номеров с генератором; {} — генераторов нет. */
export async function generatePlanTasks({ plan, topics, subtopics, count }) {
  const numbers = generatorNumbers(plan);
  if (!numbers.length) return {};
  const { generateEgeBaseTask } = await import('../../../utils/egeBaseGeneratedTasks');
  const generated = {}, used = new Set(), usedModels = new Set();
  for (const number of numbers) {
    const topic = topics.find(item => Number(item?.ege_number) === number);
    if (!topic) throw new Error(`Нет темы задания №${number}`);
    generated[number] = [];
    for (let i = 0; i < count; i++) {
      generated[number].push(await generateEgeBaseTask({ topic: baseTopic(topic), subtopics, generatorId: plan[number].generator,
        selectedSubtopics: plan[number].subtopics || [], used, usedModels }));
    }
  }
  return generated;
}

/** Одна новая задача генератора взамен задания черновика. */
export async function generateOneTask({ topic, subtopics, generatorId, selectedSubtopics = [], avoid = [] }) {
  const { generateEgeBaseTask } = await import('../../../utils/egeBaseGeneratedTasks');
  return generateEgeBaseTask({ topic: baseTopic(topic), subtopics, generatorId, selectedSubtopics, used: new Set(avoid), usedModels: new Set() });
}
