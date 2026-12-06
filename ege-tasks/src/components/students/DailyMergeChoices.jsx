import { Select } from 'antd';

export default function DailyMergeChoices({ conflicts = [], choices, onChange }) {
  return conflicts.map(conflict => <div key={conflict.test} style={{ marginBottom: 12 }}>
    <p>{conflict.title}: выберите зачётную попытку. Вторая сохранится отдельно вместе с ответами и файлами, без нового долга.</p>
    <Select aria-label={`Зачётная попытка ${conflict.title}`} style={{ width: '100%' }} value={choices[conflict.test]} placeholder="Выберите результат"
      onChange={value => onChange({ ...choices, [conflict.test]: value })}
      options={[[conflict.from, 'Удаляемый аккаунт'], [conflict.to, 'Основной аккаунт']].map(([a, label]) => ({ value: a.id,
        label: `${label}: ${a.state === 'submitted' && a.grading_state === 'graded' ? `${a.score}/${a.max_score}` : a.state === 'submitted' ? 'ожидает проверки' : a.state === 'started' ? 'начат' : 'не начат'}` }))} />
  </div>);
}
