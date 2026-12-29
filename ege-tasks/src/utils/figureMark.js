// Метка чертежа печатного листа — «%fig N» в начале его текста (или подписи
// картинки). Ставит её utils/sheetFigures, снимает MathRenderer. Отдельным
// модулем без зависимостей: MathRenderer есть на каждом экране, и ученическом.
/** Ключ отдельной картинки задачи (не из текста условия). */
export const EXTERNAL_FIGURE = 'img';

const MARK = /^\s*%fig (\w+)[ \t]*(?:;|\n|$)?\s*/;

/** Метка в начале текста чертежа → { key, spec }; key = null — метки нет. */
export function takeFigureMark(spec) {
  const text = String(spec ?? '');
  const m = MARK.exec(text);
  return m ? { key: m[1], spec: text.slice(m[0].length) } : { key: null, spec: text };
}

export const figureMarkOf = (md) => /%fig (\w+)/.exec(String(md || ''))?.[1] ?? null;
