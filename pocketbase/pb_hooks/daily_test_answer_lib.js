// Проверка ЕДТ выполняется только сервером. parseFloat без проверки всей
// строки нельзя использовать: он засчитывает, например, «12xyz» как 12.
function clean(raw) {
  return String(raw ?? '').trim().replace(/^\$+|\$+$/g, '').trim()
    .replace(/^[a-zA-Z]\s*=\s*/, '').replace(/\{,\}/g, '.')
    .replace(/,/g, '.').replace(/−/g, '-');
}

function numeric(raw) {
  const value = clean(raw);
  if (/^[+-]?\d+(?:\.\d+)?$/.test(value)) return Number(value);
  const mixed = /^(-?\d+)\s*\\(?:d?frac)\s*\{(\d+)\}\s*\{(\d+)\}$/.exec(value);
  if (mixed && Number(mixed[3]) !== 0) return Number(mixed[1]) + (mixed[1].startsWith('-') ? -1 : 1) * Number(mixed[2]) / Number(mixed[3]);
  const slash = /^([+-]?\d+(?:\.\d+)?)\s*\/\s*([+-]?\d+(?:\.\d+)?)$/.exec(value);
  if (slash && Number(slash[2]) !== 0) return Number(slash[1]) / Number(slash[2]);
  const frac = /^(-?)\\(?:d?frac)\s*\{(-?\d+(?:\.\d+)?)\}\s*\{(-?\d+(?:\.\d+)?)\}$/.exec(value);
  if (frac && Number(frac[3]) !== 0) return (frac[1] ? -1 : 1) * Number(frac[2]) / Number(frac[3]);
  return NaN;
}

function check(raw, correct, kind = 'numeric') {
  const value = clean(raw);
  if (!value) return false;
  return String(correct ?? '').split('|').some(alternative => {
    const expected = clean(alternative);
    if (!expected) return false;
    if (kind === 'sequence' || /^0\d/.test(expected)) return value === expected;
    const a = numeric(value), b = numeric(expected);
    return Number.isFinite(a) && Number.isFinite(b) ? Math.abs(a - b) <= 1e-6 : value === expected;
  });
}

module.exports = { check, clean, numeric };
