import { api } from '../services/pocketbase';
import { pickOpenSession } from './lessonItems';

/**
 * Открытая выдача работы (`work`) или теста (`mc_test`): самая свежая из уже
 * открытых, иначе новая. Единственное место, где выдача заводится «заодно» —
 * когда работу добавляют к уроку; просмотр карточки её не создаёт (v3.9.620).
 *
 * `sessions` — уже прочитанный список выдач; без него читаем сами, и сбой
 * чтения — ошибка, а не повод завести вторую выдачу.
 * Возвращает { session, created }.
 */
export async function ensureOpenSession({ type, id, title, sessions }) {
  const isTest = type === 'mc_test';
  const known = sessions || await (isTest
    ? api.getSessionsByMCTest(id, { strict: true })
    : api.getSessionsByWork(id, { strict: true }));
  const open = pickOpenSession(known);
  if (open) return { session: open, created: false };
  // Ученик видит название работы, а не безликое «Самостоятельная работа».
  const student_title = (title || '').trim() || (isTest ? 'Тест' : 'Работа');
  const session = isTest
    ? await api.createMCTestSession(id, { student_title })
    : await api.createSession({ work: id, is_open: true, student_title });
  return { session, created: true };
}
