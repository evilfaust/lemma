/**
 * Блок-подсказка шага тренажёра: маленькая схема слева и пояснение справа
 * (пунктирная рамка). Один вид во всех тренажёрах лаборатории; схема —
 * SVG с классами trainer.css (ivt-bg-plus, ivt-hollow, ivt-ink-fill…).
 */
export default function StepHint({ figure, children }) {
  return (
    <div className="ivt-hint" role="note">
      {figure}
      <span>{children}</span>
    </div>
  );
}
