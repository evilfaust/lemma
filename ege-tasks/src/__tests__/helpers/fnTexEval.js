/**
 * Вычислитель напечатанной функции одной переменной — для сторожа тренажёра
 * «Исследование функции». Независим от `derivativeCalc`: читает ТО, ЧТО
 * НАПЕЧАТАНО, — числа с «{,}», x, \frac/\dfrac, \sqrt, степени, e^{…},
 * \ln, \log_{a}, \sin, \cos, \pi, скобки (\left/\right) и неявное умножение
 * (2x\sqrt{x}, (x - 8) e^{x - 7}). Аргумент функции без скобок — следующий
 * множитель (\sin x, \ln x). Разбор — один раз (`compileFn`), дальше — вызовы.
 */
const cache = new Map();

export function compileFn(src) {
  if (cache.has(src)) return cache.get(src);
  const s = String(src)
    .replace(/\\left|\\right/g, '')
    .replace(/\{,\}/g, '.')
    .replace(/\\[,!;]|\\ /g, ' ')
    .replace(/−/g, '-');
  let i = 0;
  const ws = () => { while (s[i] === ' ') i++; };
  const peek = (t) => { ws(); return s.startsWith(t, i); };
  const eat = (t) => { if (peek(t)) { i += t.length; return true; } return false; };
  const need = (t) => { if (!eat(t)) throw new Error(`ожидалось «${t}» в позиции ${i}: ${src}`); };
  const num = (v) => () => v;

  function expr() {
    let f = term();
    for (;;) {
      if (eat('+')) { const a = f, b = term(); f = (x) => a(x) + b(x); }
      else if (peek('-')) { i++; const a = f, b = term(); f = (x) => a(x) - b(x); }
      else return f;
    }
  }
  function term() {
    let f = unary();
    for (;;) {
      if (eat('\\cdot')) { const a = f, b = unary(); f = (x) => a(x) * b(x); continue; }
      ws();
      if (i < s.length && /[\d(\\xe{]/.test(s[i])) { const a = f, b = power(); f = (x) => a(x) * b(x); }
      else return f;
    }
  }
  function unary() {
    if (eat('-')) { const a = unary(); return (x) => -a(x); }
    if (eat('+')) return unary();
    return power();
  }
  function power() {
    const b = atom();
    ws();
    if (!eat('^')) return b;
    ws();
    let e;
    if (s[i] === '{') { i++; e = expr(); need('}'); } else { e = num(Number(s[i])); i += 1; }
    return (x) => Math.pow(b(x), e(x));
  }
  function group() { ws(); need('{'); const f = expr(); need('}'); return f; }
  const FN = [['\\ln', Math.log], ['\\sin', Math.sin], ['\\cos', Math.cos]];
  function atom() {
    ws();
    if (eat('(')) { const f = expr(); need(')'); return f; }
    if (s[i] === '{') return group();
    if (eat('\\dfrac') || eat('\\frac')) { const a = group(), b = group(); return (x) => a(x) / b(x); }
    if (eat('\\sqrt')) { const a = group(); return (x) => { const v = a(x); return v < 0 ? NaN : Math.sqrt(v); }; }
    if (eat('\\pi')) return num(Math.PI);
    if (eat('\\log_')) {
      const b = s[i] === '{' ? group() : (() => { const v = Number(s[i]); i += 1; return num(v); })();
      const a = power();
      return (x) => { const v = a(x); return v > 0 ? Math.log(v) / Math.log(b(x)) : NaN; };
    }
    for (const [name, fn] of FN) if (eat(name)) { const a = power(); return (x) => fn(a(x)); }
    if (s[i] === 'x') { i++; return (x) => x; }
    if (s[i] === 'e') { i++; return num(Math.E); }
    const m = /^\d+(\.\d+)?/.exec(s.slice(i));
    if (m) { i += m[0].length; return num(parseFloat(m[0])); }
    throw new Error(`не разобрано «${s.slice(i, i + 12)}»: ${src}`);
  }
  const f = expr();
  ws();
  if (i < s.length) throw new Error(`лишний хвост «${s.slice(i)}»: ${src}`);
  cache.set(src, f);
  return f;
}

export const evalFn = (src, x) => compileFn(src)(x);

/** Числовая производная напечатанной функции (центральная разность). */
export function numDeriv(src, x, h = 1e-5) {
  const f = compileFn(src);
  return (f(x + h) - f(x - h)) / (2 * h);
}
