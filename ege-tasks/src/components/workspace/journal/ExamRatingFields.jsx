import { Checkbox, InputNumber, Switch, Typography } from 'antd';

const { Text } = Typography;

/**
 * Настройка рейтинга в окне зачёта / экзамена (v3.9.618).
 * value — { on, skip: [id], cuts: { 5, 4, 3 } }; parts — [{ id, title, summable }].
 */
export default function ExamRatingFields({ value, onChange, parts = [], error = '', linkedNames = [] }) {
  const patch = (p) => onChange({ ...value, ...p });
  const skip = new Set(value.skip);
  const toggle = (id, inSum) => {
    const next = new Set(skip);
    if (inSum) next.delete(id); else next.add(id);
    patch({ skip: [...next] });
  };
  const summable = parts.filter((p) => p.summable);
  const other = parts.filter((p) => !p.summable);
  return (
    <div className="cj-exam-parts cjr-fields">
      <label className="cjr-fields__switch">
        <Switch size="small" checked={value.on} onChange={(on) => patch({ on })} aria-label="Считать сумму и место" />
        <b>Рейтинг: сумма баллов и место</b>
      </label>
      {value.on && (
        <>
          <div className="cjr-fields__label">Какие части идут в сумму</div>
          <div className="cjr-fields__parts">
            {summable.map((p) => (
              <Checkbox key={p.id} checked={!skip.has(p.id)} onChange={(e) => toggle(p.id, e.target.checked)}>
                {p.title || 'Без названия'}
              </Checkbox>
            ))}
            {!summable.length && <Text type="secondary">Добавьте часть в баллах или с оценкой 2–5</Text>}
          </div>
          <Text type="secondary" className="cjr-fields__hint">
            Оценка входит баллами: 4+ — это 4,5, а 5− — это 5. Вес части в сумме не участвует.
            {other.length > 0 && ` Не суммируются: ${other.map((p) => `«${p.title}»`).join(', ')} — проценты, зачёт или онлайн-работа.`}
          </Text>
          <div className="cjr-fields__label">С какой суммы ставится оценка</div>
          <div className="cjr-fields__cuts">
            {[5, 4, 3].map((g) => (
              <InputNumber
                key={g}
                min={0}
                max={1000}
                step={0.5}
                decimalSeparator=","
                prefix={`«${g}» от`}
                value={value.cuts?.[g] ?? null}
                status={error ? 'error' : undefined}
                onChange={(n) => patch({ cuts: { ...value.cuts, [g]: n } })}
                aria-label={`Оценка ${g} — от какой суммы`}
              />
            ))}
          </div>
          {error && <div className="cjr-fields__err" role="alert">{error}</div>}
          <Text type="secondary" className="cjr-fields__hint">
            Подсказка итога будет по сумме. Без границ она останется средней по частям.
            {linkedNames.length > 0 && ` Части и границы применятся и в связанном экзамене: ${linkedNames.join(', ')}.`}
          </Text>
        </>
      )}
    </div>
  );
}
