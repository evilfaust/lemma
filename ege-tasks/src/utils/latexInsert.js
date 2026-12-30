// Вставка команды LaTeX в текст поля (панель «LaTeX» в окне задачи).

/** Курсор внутри формулы `$…$` / `$$…$$`? Считаем неэкранированные доллары. */
export function insideMath(text, pos) {
  let open = false;
  for (let i = 0; i < pos && i < text.length; i++) {
    if (text[i] === '\\') { i += 1; continue; }
    if (text[i] === '$') {
      if (text[i + 1] === '$') i += 1;
      open = !open;
    }
  }
  return open;
}

/** Внутри чертежа (```plot … или `plot: …`) доллары не ставим: там их не ждут. */
function insideCode(text, pos) {
  const before = text.slice(0, pos);
  if ((before.match(/```/g) || []).length % 2) return true;
  const line = before.slice(before.lastIndexOf('\n') + 1).replace(/```/g, '');
  return (line.match(/`/g) || []).length % 2 === 1;
}

/**
 * Ставит команду по курсору, вне формулы — в $…$. Выделенное в поле встаёт на
 * место ‹…›; символ без такого места заменяет выделенное, как обычный ввод.
 * @param {{start:number,end:number}|null} range каретка; null — в конец текста
 * @returns {{text:string, start:number, end:number}} текст и что в нём выделить
 */
export function insertTex(text, range, tex) {
  const cur = String(text ?? '');
  const usable = range && range.start >= 0 && range.end >= range.start && range.end <= cur.length;
  let from = usable ? range.start : cur.length;
  const to = usable ? range.end : cur.length;

  const [, before, slot, after] = tex.match(/^([^‹]*)‹([^›]*)›(.*)$/s) || [null, tex, null, ''];
  const picked = cur.slice(from, to);
  // Выделили формулу вместе с долларами — берём её без них.
  const bare = picked.trim().replace(/^\$([^$]+)\$$/, '$1');
  const wraps = slot !== null && Boolean(bare) && !bare.includes('$') && !bare.includes('\n');
  // Несколько строк или текст с формулами в команду не поместить — не трогаем.
  if (slot !== null && !wraps) from = to;

  const raw = insideMath(cur, from) || insideCode(cur, from);
  const prev = cur.slice(0, from);
  const next = cur.slice(to);
  const inner = wraps ? bare : slot ?? '';
  const body = before + inner + after;
  let open = ''; let close = '';
  if (raw) {
    // «\alpha» + «x» = «\alphax»: между командой и буквой нужен пробел.
    if (/\\[a-zA-Z]+$/.test(prev) && /^[a-zA-Z]/.test(body)) open = ' ';
    if (/\\[a-zA-Z]+$/.test(body) && /^[a-zA-Z]/.test(next)) close = ' ';
  } else {
    // Два доллара подряд — уже другая формула, «$$».
    open = prev.endsWith('$') ? ' $' : '$';
    close = next.startsWith('$') ? '$ ' : '$';
  }

  const at = prev.length + open.length;
  const result = prev + open + body + close + next;
  // Подставленный образец выделен: печатаешь — он заменяется.
  if (slot !== null && !wraps) {
    return { text: result, start: at + before.length, end: at + before.length + slot.length };
  }
  // Иначе курсор за командой, но ещё внутри формулы.
  const caret = at + body.length + (raw ? close.length : 0);
  return { text: result, start: caret, end: caret };
}
