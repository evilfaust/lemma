import { normalizeLessonItems } from './lessonItems';
import { parseStudentLink } from './lessonMaterials';

// Идентификаторы старых выдач нужны, чтобы узнать исходную работу/тест.
export function journalLessonSessionIds(columns, lessons) {
  return [...new Set([
    ...columns.filter(c => c.source === 'session').map(c => c.session),
    ...lessons.flatMap(l => (Array.isArray(l.materials) ? l.materials : [])
      .filter(m => m?.type === 'session')
      .map(m => parseStudentLink(m.id)?.id || m.id)),
  ].filter(Boolean))];
}

// Область однозначности — текущий класс, а не вся база уроков.
// В одном уроке материал может встречаться дважды (старый формат + новый).
export function journalLessonCandidates(columns, lessons, groupId, sessions = new Map()) {
  const byMaterial = new Map();
  let unresolved = false;
  const add = (key, lesson) => {
    if (!byMaterial.has(key)) byMaterial.set(key, new Map());
    byMaterial.get(key).set(lesson.id, lesson);
  };
  for (const lesson of lessons) {
    if (!groupId || lesson.group !== groupId || lesson.status === 'cancelled') continue;
    for (const item of normalizeLessonItems(lesson.materials, sessions)) {
      const type = item.type || 'work';
      // Нельзя объявлять связь единственной, если часть старых выдач не загрузилась.
      if (type === 'session' && !sessions.has(item.id)) unresolved = true;
      if (['work', 'mc_test', 'session'].includes(type) && item.id) add(`${type}:${item.id}`, lesson);
    }
  }
  return new Map(columns.map(column => {
    const session = sessions.get(column.sessionId);
    const key = column.source === 'work' && column.workId ? `work:${column.workId}`
      : column.source === 'session' && (column.mcTestId || session?.mc_test)
        ? `mc_test:${column.mcTestId || session.mc_test}`
        : column.source === 'session' ? `session:${column.sessionId}` : '';
    return [column.key, unresolved ? [] : [...(byMaterial.get(key)?.values() || [])]];
  }));
}
