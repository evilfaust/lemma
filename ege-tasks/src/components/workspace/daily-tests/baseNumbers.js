import { useMemo } from 'react';
import { useReferenceData } from '../../../contexts/ReferenceDataContext';
import { generatorsForTopic } from '../../../utils/egeBaseGeneratedTasks';

/** Темы базы по номерам 1–21 (первая действующая тема номера). */
export function useBaseNumbers() {
  const { egeBaseTopics = [], subtopics = [] } = useReferenceData();
  return useMemo(() => {
    const byNumber = new Map();
    for (const topic of egeBaseTopics) {
      const number = Number(topic.ege_number);
      if (!topic.archived && number >= 1 && number <= 21 && !byNumber.has(number)) byNumber.set(number, topic);
    }
    return Array.from({ length: 21 }, (_, index) => {
      const topic = byNumber.get(index + 1) || null;
      return { number: index + 1, topic, title: topic ? shortTopicTitle(topic.title) : '', subtopics: topic ? subtopics.filter(item => item.topic === topic.id) : [] };
    });
  }, [egeBaseTopics, subtopics]);
}

/** «ЕГЭ-База. №7 Анализ графиков» → «Анализ графиков»: номер и так стоит слева. */
export const shortTopicTitle = title => String(title || '').replace(/^ЕГЭ[-\s]?База[.\s]*№\s*\d+\s*/i, '') || title;

/** Генераторы номера: selected — только для этих тем. */
export const generatorsOf = (row, selected = []) => (row?.topic ? generatorsForTopic({ ...row.topic, exam_type: 'ege_base' }, row.subtopics, selected) : []);
