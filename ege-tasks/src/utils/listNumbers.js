// Номера пунктов, которые написал автор, — на экране и в печати те же.
//
// Markdown берёт номер только у ПЕРВОГО пункта списка, дальше считает сам:
// ответ «5) … \n\n 9) … \n\n 10) …» печатался как 5, 6, 7. Новый список с
// нужного номера начинается, если сменить разделитель («9.» вместо «9)») —
// на вид это ничего не меняет: точку после номера ставит браузер.

const MARKER = /^( {0,3})(\d{1,9})([.)])(?=[ \t]+\S)/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;

/** Текст markdown, в котором пропуски в нумерации («5) … 9) …») сохраняются. */
export function keepListNumbers(text) {
  if (typeof text !== 'string' || !/^ {0,3}\d{1,9}[.)][ \t]/m.test(text)) return text;
  let fence = null;
  let prev = null; // последний пункт списка: { n, mark } — с тем знаком, что вышел
  let blank = false;
  return text.split('\n').map((line) => {
    const f = FENCE.exec(line);
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !line.slice(f[0].length).trim()) fence = null;
      return line;
    }
    if (f) { fence = f[1]; if (!/^ /.test(line)) prev = null; return line; }
    if (!line.trim()) { blank = true; return line; }
    const m = MARKER.exec(line);
    if (!m) {
      // Абзац без отступа после пустой строки закрывает список
      if (blank && !/^\s/.test(line)) prev = null;
      blank = false;
      return line;
    }
    blank = false;
    const n = Number(m[2]);
    let mark = m[3];
    if (prev) {
      const fresh = prev.raw !== m[3] || n > prev.n + 1; // новый список: знак сменил автор или номер пропущен
      mark = fresh ? (prev.mark === ')' ? '.' : ')') : prev.mark;
    }
    prev = { n, mark, raw: m[3] };
    return mark === m[3] ? line : `${m[1]}${m[2]}${mark}${line.slice(m[0].length)}`;
  }).join('\n');
}
