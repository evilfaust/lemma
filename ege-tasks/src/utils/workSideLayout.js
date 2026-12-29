// «Вертикальные полосы»: A4 режется вдоль на две половины, в каждой — вариант
// целиком. Здесь только раскладка вариантов по листам — без DOM, под тестом
// workSideBySidePrint.test.jsx.

import { takeFigureMark } from './figureMark';

/** Что стоит слева и справа на листе. */
export const SIDE_PAIRINGS = [
  { value: 'pairs', label: 'Два разных варианта' },
  { value: 'same', label: 'Один вариант дважды' },
];

export const normalizePairing = (value) => (value === 'same' ? 'same' : 'pairs');

/**
 * Листы → пары индексов вариантов [слева, справа]. Всегда целое число листов
 * без пустых половин и с одинаковым тиражом каждого варианта:
 *  - same  — вариант слева и справа: n листов;
 *  - pairs — чётное n: 1–2, 3–4 (n/2 листов); нечётное — набор дважды по
 *    кругу: 1–2, 3–1, 2–3 (n листов, каждый вариант по две полосы).
 * Один вариант в любом режиме — один лист с двумя копиями.
 */
export function sidePages(count, pairing = 'pairs') {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (!n) return [];
  if (normalizePairing(pairing) === 'same' || n === 1) {
    return Array.from({ length: n }, (_, i) => [i, i]);
  }
  const slots = n * (n % 2 ? 2 : 1);
  const pages = [];
  for (let i = 0; i < slots; i += 2) pages.push([i % n, (i + 1) % n]);
  return pages;
}

/** Подпись под переключателем: сколько листов и полос на вариант. */
export function sidePagesHint(count, pairing = 'pairs') {
  const pages = sidePages(count, pairing).length;
  if (!pages) return '';
  const strips = (pages * 2) / count;
  const sheets = `${pages} ${plural(pages, 'лист', 'листа', 'листов')}`;
  const each = `по ${strips} ${plural(strips, 'полосе', 'полосы', 'полос')} на вариант`;
  return count > 1 ? `Комплект — ${sheets}, ${each}.` : `${sheets}: вариант слева и справа.`;
}

function plural(n, one, few, many) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

// ── Чертежи «по месту» ────────────────────────────────────────────────────────
// Высота полосы раздаётся чертежам по потребности: низкий (широкий) чертёж
// получает свою высоту при полной ширине, остаток делится поровну между
// высокими («налив до уровня»). Иначе ромб или высокий треугольник выходили
// мелкими — с надписями поверх фигуры, — а у трапеции место пустовало.

const PLANIM_BLOCK = /(`{3,}|~{3,})\s*planim\b[^\n]*\n([\s\S]*?)\n\s*\1/g;

/** Единственный блок ```planim условия и есть ли вокруг него текст. */
export function planimOfStatement(md) {
  const text = md || '';
  const blocks = [...text.matchAll(PLANIM_BLOCK)];
  if (blocks.length !== 1) return null;
  const { key, spec } = takeFigureMark(blocks[0][2]);
  return { ...(key != null ? { key } : {}), spec, withText: text.replace(blocks[0][0], '').trim() !== '' };
}

/**
 * Высоты чертежей (мм) по задачам; null — у задачи нет одного ```planim.
 * @param {Array} tasks
 * @param {{ widthMm, availMm, letterMm, naturalMm }} opts — naturalMm(spec) →
 *   высота чертежа при полной ширине (строит сам чертёж, см. компонент полосы)
 */
export function stripDrawingHeights(tasks, {
  availMm, naturalMm, padMm = 3, textMm = 9, minMm = 14,
}) {
  const parts = tasks.map(t => planimOfStatement(t?.statement_md));
  // Своя высота чертежа (task.figures) — занятое место, в дележе он не участвует
  const own = parts.map((p, i) => (p && tasks[i].figures?.items?.[p.key]?.size) || 0);
  const naturals = parts.map((p, i) => {
    if (!p || own[i]) return null;
    const h = naturalMm(p.spec);
    return Number.isFinite(h) && h > 0 ? h : null;
  });
  const fixed = tasks.length * padMm
    + parts.reduce((s, p, i) => s + own[i] + ((!p || (naturals[i] == null && !own[i]) || p.withText) ? textMm : 0), 0);
  const drawn = naturals.filter(h => h != null).sort((a, b) => a - b);
  let rest = Math.max(0, availMm - fixed);
  let left = drawn.length;
  let cap = Infinity;
  for (const h of drawn) {
    if (h <= rest / left) { rest -= h; left -= 1; } else { cap = rest / left; break; }
  }
  return naturals.map(h => (h == null ? null
    : Math.round(Math.max(minMm, Math.min(h, cap)) * 10) / 10));
}
