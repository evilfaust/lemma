import { Alert } from 'antd';
const valueOf = value => value === null || value === undefined ? 'Не указан' : value === '' ? 'Пусто' : String(value);
export default function ResultChangeSummary({ changes }) {
  return <Alert type="info" message="Изменения перед сохранением" description={<>
    {changes.length ? <ul>{changes.map((change, i) => <li key={i}><b>{change.label}:</b> {valueOf(change.before)} → {valueOf(change.after)}</li>)}</ul> : <p>Изменения полей не обнаружены. Сохранение повторит проверку текущего выполнения.</p>}
    <p>Итог пересчитает сервер. Ручные баллы остальных заданий сохранятся; изменённое письменное решение потребует новой оценки.</p>
  </>} />;
}
