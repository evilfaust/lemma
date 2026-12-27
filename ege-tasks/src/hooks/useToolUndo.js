import { useCallback, useState } from 'react';

const eq = (a, b) => (a ?? '') === (b ?? '');
const matches = (part, now) => Object.keys(part).every((key) => eq(part[key], now[key]));
const pick = (keys, now) => Object.fromEntries(keys.map((key) => [key, now[key]]));

/**
 * «Отменить» и «Вернуть» для правок, которые сделал не учитель, а инструмент:
 * ИИ, «Починить», вставка, «Сверить с «Решу»». Набранное руками отменяет
 * Ctrl+Z самого поля — но оно забывает всё, как только текст поменяла программа.
 *
 * Правка — { label, before, after }: только изменённые поля. Отмена возвращает
 * before целиком; если после правки в этих полях ещё и печатали, набранное
 * уходит вместе с ней, но остаётся в «Вернуть».
 *
 * @param now — { поле: значение } сейчас
 * @param write — ({ поле: значение }) => void
 */
export default function useToolUndo({ now, write }) {
  const [{ past, future }, setHistory] = useState({ past: [], future: [] });

  // Правки, от которых и так ничего не осталось (стёрли руками), пропускаем.
  const at = past.findLastIndex((edit) => !matches(edit.before, now));
  const last = at < 0 ? null : past[at];
  const next = future.at(-1);

  /** Инструмент изменил поля: before и after — { поле: значение }. */
  const record = useCallback((before, after, label) => {
    const keys = Object.keys(after).filter((key) => !eq(before[key], after[key]));
    if (!keys.length) return;
    const edit = { label, before: pick(keys, before), after: pick(keys, after) };
    setHistory((prev) => ({ past: [...prev.past, edit], future: [] }));
  }, []);

  const reset = useCallback(() => setHistory({ past: [], future: [] }), []);

  /** Возвращает true, если вместе с правкой ушло набранное после неё. */
  const undo = () => {
    if (!last) return false;
    write(last.before);
    setHistory({
      past: past.slice(0, at),
      future: [...future, { ...last, after: pick(Object.keys(last.before), now) }],
    });
    return !matches(last.after, now);
  };

  // После отмены в поле уже печатали — «Вернуть» затёрло бы набранное.
  const canRedo = Boolean(next) && matches(next.before, now);
  const redo = () => {
    if (!canRedo) return;
    write(next.after);
    setHistory({ past: [...past, next], future: future.slice(0, -1) });
  };

  return {
    record, reset, undo, redo,
    undoLabel: last?.label || null,
    redoLabel: canRedo ? next.label : null,
    // Поле последним менял инструмент: Ctrl+Z в нём — отмена его правки, а
    // если после неё печатали, Ctrl+Z сперва снимает набранное.
    canUndoIn: (field) => Boolean(last) && field in last.after && matches(last.after, now),
    canRedoIn: (field) => canRedo && field in next.after,
  };
}
