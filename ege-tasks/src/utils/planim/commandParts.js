// Общие кусочки разбора команд: имена, числа, место подписи.

export const NAME = "[A-Z][0-9]*'{0,3}";
export const NUM = '-?\\d+(?:[.,]\\d+)?';
export const toNum = (s) => Number(String(s).replace(',', '.'));
export const fmt = (x) => String(Math.round(Number(x) * 10000) / 10000).replace('.', ',');

// Сдвиг подписи, поставленной мышью: «длина AB 5 @(0,4; -0,3)» — от середины
// отрезка, «угол ABC 60 @(0,5; 0,6)» — от вершины (единицы чертежа).
const AT_TAIL = new RegExp(`\\s*@\\s*\\(\\s*(${NUM})\\s*;\\s*(${NUM})\\s*\\)\\s*$`);

export function takeAt(tail) {
  const src = String(tail || '').replace(/−/g, '-');
  const m = AT_TAIL.exec(src);
  if (!m) return { rest: String(tail || '').trim(), at: null };
  return { rest: src.slice(0, m.index).trim(), at: { x: toNum(m[1]), y: toNum(m[2]) } };
}

export const atText = (at) => (at && Number.isFinite(Number(at.x)) && Number.isFinite(Number(at.y))
  ? ` @(${fmt(at.x)}; ${fmt(at.y)})` : '');

/** Живая подпись: пусто или «=» — точное значение, «≈» — десятичной. */
export const liveMode = (rest) => (/^=?$/.test(rest) ? 'exact' : /^(?:≈|~|прибл[а-яё]*)$/i.test(rest) ? 'dec' : null);
