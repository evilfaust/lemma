// Размер чертежей/картинок в КИМ-печати, выбираемый per-задача (S/M/L/XL).
// M = исторический дефолт (max-height 35mm, контейнер 48% ширины задачи) —
// именно так картинки печатались до появления переключателя, поэтому задачи
// без явного выбора выглядят как раньше.
//
// Применяется инлайн-стилем (перебивает базовые правила .kim-book-task-image
// из EgeVariantGenerator.css) одинаково в фазе измерения и в печати — чтобы
// пагинация КИМ учитывала реальную высоту увеличенной картинки.

export const DEFAULT_KIM_IMAGE_SIZE = 'm';

export const KIM_IMAGE_SIZE_OPTIONS = [
  { value: 's', label: 'S' },
  { value: 'm', label: 'M' },
  { value: 'l', label: 'L' },
  { value: 'xl', label: 'XL' },
];

// Чертёж в ЯЧЕЙКЕ таблицы (задачи вида «на каком рисунке изображено множество
// решений» — 4 числовые прямые галереей). База здесь другая: доля от ширины
// ячейки, а не от ширины колонки текста, иначе 48% ячейки — это мизер.
const CELL_CFG = {
  s:  '50%',
  m:  '70%',
  l:  '85%',
  xl: '100%',
};

const CFG = {
  s:  { maxWidth: '35%',  maxHeight: '24mm' },
  m:  { maxWidth: '48%',  maxHeight: '35mm' },
  l:  { maxWidth: '70%',  maxHeight: '55mm' },
  xl: { maxWidth: '100%', maxHeight: '85mm' },
};

// Чертёж СБОКУ от условия (режим «справа / слева» печатного листа): доля
// полосы условия под рисунок. Шкала своя — при 70–100% из «под условием»
// тексту рядом не осталось бы места. Потолок высоты картинки общий (CFG).
const SIDE_CFG = {
  s:  '30%',
  m:  '40%',
  l:  '50%',
  xl: '60%',
};

// Стиль для КОНТЕЙНЕРА картинки (.kim-book-task-image) — ограничивает ширину.
export function kimImageBoxStyle(size) {
  const c = CFG[size] || CFG[DEFAULT_KIM_IMAGE_SIZE];
  return { maxWidth: c.maxWidth };
}

// Стиль для самого <img> — ограничивает высоту.
export function kimImageImgStyle(size) {
  const c = CFG[size] || CFG[DEFAULT_KIM_IMAGE_SIZE];
  return { maxWidth: '100%', maxHeight: c.maxHeight };
}

// Та же шкала, но CSS-переменными — для печатного листа print-sheet, где
// размер должен достаться разом внешним картинкам, inline-картинкам markdown и
// внутренним SVG (```numline / ```plot). Инлайн-стилем их все не накрыть:
// у наших SVG уже есть свой style, а картинки в тексте рендерит react-markdown.
export function figureSizeVars(size, scale = 1) {
  const c = CFG[size] || CFG[DEFAULT_KIM_IMAGE_SIZE];
  const scaled = (value) => `${parseFloat(value) * scale}${value.endsWith('%') ? '%' : 'mm'}`;
  return {
    '--ps-fig-w': scaled(c.maxWidth),
    '--ps-fig-h': scaled(c.maxHeight),
    '--ps-fig-cell-w': scaled(CELL_CFG[size] || CELL_CFG[DEFAULT_KIM_IMAGE_SIZE]),
    '--ps-fig-side-w': scaled(SIDE_CFG[size] || SIDE_CFG[DEFAULT_KIM_IMAGE_SIZE]),
  };
}

// Та же шкала для КИМ-буклета (worksheet/KimTaskContent): графики, диаграммы и
// числовые прямые (```plot / ```chart / ```numline, `numline:` в ячейках) —
// это SVG, их размер задаётся переменными на `.kim-book-task-content`.
export function kimFigureVars(size) {
  const c = CFG[size] || CFG[DEFAULT_KIM_IMAGE_SIZE];
  return {
    '--kim-fig-w': c.maxWidth,
    '--kim-fig-h': c.maxHeight,
    '--kim-fig-cell-w': CELL_CFG[size] || CELL_CFG[DEFAULT_KIM_IMAGE_SIZE],
    '--kim-fig-side-w': SIDE_CFG[size] || SIDE_CFG[DEFAULT_KIM_IMAGE_SIZE],
  };
}

// Высота буквы формулы на печатном листе print-sheet, мм: кегль условия
// `.ps-task-text` (3.9mm × --ps-scale) × `.ps-root .katex` (1.04em). Буквы на
// построенном под лист чертеже (planimPrintSvgFromSpec) — ровно такие.
export const PS_TEXT_MM = 3.9;
export const PS_KATEX_EM = 1.04;
export const psLetterMm = (fontScale = 1) => PS_TEXT_MM * (Number(fontScale) || 1) * PS_KATEX_EM;

// То же для КИМ-буклета (A5): кегль условия `.kim-book-task-content` 12.5px ×
// `.kim-book-task-content .katex` 0.97em (EgeVariantGenerator.css). Полоса
// условия — контентная зона A5 (138.5 мм, .kim-measure-page) минус колонка
// номера 7.5 мм и зазор 2.5 мм (.kim-book-task).
const PX_MM = 25.4 / 96;
export const KIM_LETTER_MM = 12.5 * PX_MM * 0.97;
export const KIM_TEXT_WIDTH_MM = 138.5 - 7.5 - 2.5;

/**
 * Место чертежа на листе print-sheet в миллиметрах — то же, что задают CSS-
 * переменные figureSizeVars: ширина — доля полосы условия (`--ps-fig-w`, сбоку —
 * `--ps-fig-side-w`), высота — потолок `--ps-fig-h`.
 *
 * @param {string} size — s | m | l | xl
 * @param {number} textWidthMm — ширина полосы условия
 * @param {{ side?: boolean }} opts — чертёж сбоку от условия
 */
export function figureBoxMm(size, textWidthMm, { side = false } = {}) {
  const c = CFG[size] || CFG[DEFAULT_KIM_IMAGE_SIZE];
  const share = side ? (SIDE_CFG[size] || SIDE_CFG[DEFAULT_KIM_IMAGE_SIZE]) : c.maxWidth;
  return {
    widthMm: (textWidthMm * parseFloat(share)) / 100,
    heightMm: parseFloat(c.maxHeight),
  };
}

// Чертёж, который строится ПОД ЛИСТ (```planim / ```stereo, DrawingPrintContext),
// масштабируется не картинкой: буквы и поля вокруг них постоянного размера
// (≈ 4 буквы условия, ~16 мм при кегле 1). В общей рамке figureBoxMm они
// съедали одинаковые миллиметры у любого размера, и само тело куба выходило
// 14,6 → 19,7 → 39,9 → 70,4 мм (S → XL, разбор 18.10.2026): S и M почти
// одинаковы, M → L — вдвое. Поэтому шкала таких чертежей — по САМОМУ ТЕЛУ,
// ровными шагами ×1,5, а место под подписи добавляется к рамке сверху.
// Картинки (PNG, SVG из GeoGebra) по-прежнему идут по общей шкале CFG.
export const BUILT_BODY_MM = {
  s: 20,
  m: 30,
  l: 45,
  xl: 68,
};
// Подписи и поля вокруг тела — в буквах условия (меряно на кубе: 15,6 мм при букве 4,06 мм)
export const BUILT_LABEL_LETTERS = 4;

/**
 * Место под чертёж, построенный под лист: ширина — та же доля полосы, что у
 * figureBoxMm, высота — тело по шкале BUILT_BODY_MM + запас под подписи.
 *
 * @param {string} size — s | m | l | xl
 * @param {number} textWidthMm — ширина полосы условия
 * @param {{ side?: boolean, letterMm?: number }} opts
 */
export function drawingBoxMm(size, textWidthMm, { side = false, letterMm = psLetterMm(1) } = {}) {
  const body = BUILT_BODY_MM[size] || BUILT_BODY_MM[DEFAULT_KIM_IMAGE_SIZE];
  return {
    widthMm: figureBoxMm(size, textWidthMm, { side }).widthMm,
    heightMm: Math.round((body + BUILT_LABEL_LETTERS * letterMm) * 10) / 10,
  };
}
