import { Button } from 'antd';
import EditorMenu from './EditorMenu';

/** Липкая строка: варианты, отмена, ответы, вид и «Добавить задачи». */
export default function VariantBar({
  variants, index, onIndex, side, canSide, onSide, answers, onAnswers, canUndo, onUndo, onAdd, onOrder, newItems, variantItems,
}) {
  return (
    <div className="we-bar">
      <div className="we-vt" role="group" aria-label="Варианты">
        {!side && variants.map((v, i) => (
          <button key={v.number} type="button" aria-pressed={i === index} onClick={() => onIndex(i)}>
            Вариант {v.number}<small>{v.tasks.length}</small>
          </button>
        ))}
        <EditorMenu className={side ? 'is-text' : 'is-icon'} placement="bottomLeft" label="Новый вариант" title="Новый вариант"
          button={side ? '+ Вариант' : '+'} items={newItems} />
        {!side && variants.length > 0 && (
          <EditorMenu className="is-icon" placement="bottomLeft" label={`Действия с вариантом ${variants[index].number}`} title="Действия с вариантом" items={variantItems(index)} />
        )}
      </div>
      <span className="we-gap" />
      <button type="button" className="we-tg is-undo" disabled={!canUndo} title="Ctrl+Z" onClick={onUndo}>Отменить</button>
      <button type="button" className="we-tg is-switch" aria-pressed={answers} onClick={() => onAnswers(!answers)}>Ответы</button>
      <button type="button" className="we-tg is-order" onClick={onOrder}>Порядок</button>
      {canSide && (
        <span className="we-seg">
          <button type="button" aria-pressed={!side} onClick={() => onSide(false)}>По одному</button>
          <button type="button" aria-pressed={side} onClick={() => onSide(true)}>Рядом</button>
        </span>
      )}
      <Button className="we-add" onClick={onAdd}>Добавить задачи</Button>
    </div>
  );
}
