/** Подписи выдач работы: { id: «Выдача 3 · Иванова Мария» | «Выдача 3 — 11.12.2026» }. Выдачи — новые первыми. */
export function sessionLabelsOf(sessions, students = {}) {
  return Object.fromEntries(sessions.map((session, i) => {
    const number = sessions.length - i;
    const student = students[session.id]?.name;
    return [session.id, student ? `Выдача ${number} · ${student}`
      : `Выдача ${number} — ${new Date(session.created).toLocaleDateString('ru-RU')}`];
  }));
}
