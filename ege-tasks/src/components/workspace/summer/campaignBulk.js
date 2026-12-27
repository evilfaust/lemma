// Массовая сборка программ класса по слабым темам (v3.9.550).
//
// Чистая часть: кому собирать и как пройти по ученикам. Сама сборка одного
// ученика (профиль → работы → выдачи) приходит функцией build — её даёт
// страница кампании, тесты подставляют свою.

/**
 * Кому собирать: нет программы или программа пустая (черновик без пунктов).
 * Программы с пунктами не трогаем — «Пересобрать» у конкретного ученика
 * удаляет его работы и результаты, массово так делать нельзя.
 * 🚨 Звать только по прочитанным данным: пустые programs/itemCount после сбоя
 * чтения означали бы «собрать всем заново» (страница кампании это проверяет,
 * а сборка перечитывает пункты ещё раз — `onlyIfEmpty`).
 *
 * @param {object[]} students
 * @param {object}   programs   studentId → программа кампании
 * @param {Map}      itemCount  programId → число пунктов
 */
export function studentsToBuild(students = [], programs = {}, itemCount = new Map()) {
  return students.filter((s) => {
    const prog = programs[s.id];
    return !prog || !(itemCount.get(prog.id) > 0);
  });
}

/**
 * Пройти по ученикам по одному (параллельно нельзя: на каждого — десятки
 * запросов создания работ и выдач). Ошибка одного не останавливает остальных.
 * build(student) → { items: number, skipped? } ; onProgress({ done, total, student }).
 * shouldStop() — кнопка «Остановить».
 * → { built, empty, skipped, failed: [{ student, error }], stopped }
 */
export async function runBulkBuild({ students = [], build, onProgress, shouldStop } = {}) {
  const res = { built: 0, empty: 0, skipped: 0, failed: [], stopped: false };
  let done = 0;
  for (const student of students) {
    if (shouldStop?.()) { res.stopped = true; break; }
    try {
      const out = await build(student);
      if (out?.skipped) res.skipped += 1;
      else if ((out?.items || 0) > 0) res.built += 1;
      else res.empty += 1;
    } catch (error) {
      res.failed.push({ student, error });
    }
    done += 1;
    onProgress?.({ done, total: students.length, student });
  }
  return res;
}
