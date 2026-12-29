import { useContext } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import NumberLineSVG from '../../components/shared/NumberLineSVG';
import CoordPlotSVG from '../../components/shared/CoordPlotSVG';
import ChartBlockSVG from '../../components/shared/ChartBlockSVG';
import GridPaperSVG from '../../components/shared/GridPaperSVG';
import StereoSVG from '../../components/shared/StereoSVG';
import PlanimSVG from '../../components/shared/PlanimSVG';
import { stereoSpecFromInline, STEREO_INLINE_WIDTH } from '../../utils/stereo/inline';
import { planimSpecFromInline, PLANIM_INLINE_WIDTH } from '../../utils/planim/inline';
import { FigureSlotContext } from '../../components/shared/drawingPrintContext';
import { takeFigureMark } from '../../utils/figureMark';
import { prepareMarkdownTables } from '../../utils/markdownTables';
import { keepListNumbers } from '../../utils/listNumbers';
import remarkTableModifiers, { rehypeTableTitles } from '../../utils/remarkTableModifiers';
import remarkImageSize from '../../utils/remarkImageSize';
import './markdownTables.css';
import './imageSize.css';

// Из <pre>-узла react-markdown достаёт fenced-блок чертежа (```numline /
// ```plot / ```vectors / ```chart / ```grid) и его содержимое. Возвращает { kind, spec }
// либо null, если это обычный блок кода.
// `\b` не годится: у кириллического алиаса ```клетка границы слова нет.
const DRAWING_LANG = /language-(numline|plot|vectors|chart|grid|cells|клетка|stereo|planim)(?![a-z0-9-])/i;

function drawingKind(lang) {
  const l = lang.toLowerCase();
  if (l === 'numline') return 'numline';
  if (l === 'plot' || l === 'vectors') return 'plot';
  if (l === 'chart') return 'chart';
  if (l === 'stereo') return 'stereo';
  if (l === 'planim') return 'planim';
  return 'grid';
}

function extractDrawingSpec(children) {
  const child = Array.isArray(children) ? children[0] : children;
  const cls = child?.props?.className || '';
  const m = DRAWING_LANG.exec(cls);
  if (!m) return null;
  const raw = child.props.children;
  const text = Array.isArray(raw) ? raw.join('') : raw;
  return { kind: drawingKind(m[1]), spec: String(text ?? '').replace(/\n$/, '') };
}

// Unicode-символы вне ASCII, которых нет в дефолтных шрифтах KaTeX
// (кружковые цифры из маршрутных листов и т.п.). Внутри $...$ KaTeX падает
// в strict mode с "Unrecognized Unicode character" + "No character metrics".
// Оборачиваем их в \text{…} перед передачей в rehype-katex.
const UNICODE_TEXT_CHARS = /[①②③④⑤⑥⑦⑧⑨⑩❶❷❸❹❺❻❼❽❾❿]/g;

/**
 * Препроцессинг: внутри $...$ и $$...$$ оборачивает «неизвестные» символы
 * в \text{…}, чтобы KaTeX мог их корректно отрисовать.
 */
function preprocessLatex(text) {
  if (!text || typeof text !== 'string') return text;
  if (!UNICODE_TEXT_CHARS.test(text)) return text;
  UNICODE_TEXT_CHARS.lastIndex = 0;

  // Сначала $$...$$ (жадно по содержимому, но не пересекая блоки),
  // затем $...$. Текст вне математических разделителей не трогаем.
  const wrap = (mathBody) =>
    mathBody.replace(UNICODE_TEXT_CHARS, (ch) => `\\text{${ch}}`);

  return text
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, body) => `$$${wrap(body)}$$`)
    .replace(/\$([^$\n]+?)\$/g, (_, body) => `$${wrap(body)}$`);
}

// strict: 'ignore' — пропускать неизвестные символы без warnings в консоль.
// trust: true — разрешает \textcolor и подобные команды (плейсхолдеры маршрут. листов).
// `\gap{…}` — пропуск ТДФ (utils/tdfMarkup.js раскрывает его до рендера); если
// текст пункта попал сюда без обработки, формула покажет содержимое, а не ошибку.
const rehypeKatexOptions = {
  strict: 'ignore',
  trust: true,
  throwOnError: false,
  macros: { '\\gap': '{#1}' },
};

/**
 * Универсальный компонент для рендеринга текста с Markdown и LaTeX формулами
 * Поддерживает:
 * - Markdown разметку (заголовки, списки, таблицы, жирный текст и т.д.)
 * - Inline формулы $...$
 * - Блочные формулы $$...$$
 * - answerBoxes=true: пустые ячейки таблицы рендерятся как поля для записи ответа
 * - модификаторы таблиц: «{без линий}» / «{бланк}» перед таблицей
 *   (см. utils/remarkTableModifiers.js)
 * - размер картинки: ![подпись](адрес){S|M|L|XL} (utils/remarkImageSize.js)
 */
const MathRenderer = ({ text, content, inline = true, answerBoxes = false }) => {
  const slot = useContext(FigureSlotContext);
  const sourceText = text ?? content;
  if (!sourceText) return null;

  const processedText = preprocessLatex(keepListNumbers(prepareMarkdownTables(sourceText)));

  // Помеченный чертёж печатного листа получает своё место (FigureSlotContext)
  const placed = (key, kind, inline, node) => (key != null && slot ? slot(key, { kind, inline, node }) : node);

  // Кастомные компоненты для react-markdown
  const components = {
    // Fenced-блок ```numline → числовая прямая, ```plot/```vectors →
    // координатная плоскость (график функции / векторы). Иначе — обычный <pre>.
    pre: ({ children, ...props }) => {
      const drawing = extractDrawingSpec(children);
      // Поле в клетку — НЕ чертёж: его нельзя масштабировать под ширину блока
      // (клетка обязана остаться 5 мм) и нельзя прятать в режиме «без чертежей»
      // — это место, куда ученик пишет решение. Поэтому мимо .mr-figure.
      if (drawing?.kind === 'grid') {
        return <GridPaperSVG spec={drawing.spec} style={{ margin: '8px 0' }} />;
      }
      if (drawing) {
        const { key, spec } = takeFigureMark(drawing.spec);
        return (
          // `mr-figure` — зацепка для печатных листов: по ней (и только по ней)
          // масштабируются встроенные чертежи. Общего правила по svg в тексте
          // быть НЕ должно — оно схлопывает радикал KaTeX.
          <span className="mr-figure" style={{ display: 'block', textAlign: 'center', margin: '8px 0' }}>
            {placed(key, drawing.kind, false, (
              <>
                {drawing.kind === 'plot' && <CoordPlotSVG spec={spec} />}
                {drawing.kind === 'chart' && <ChartBlockSVG spec={spec} />}
                {drawing.kind === 'numline' && <NumberLineSVG spec={spec} />}
                {drawing.kind === 'stereo' && <StereoSVG spec={spec} />}
                {drawing.kind === 'planim' && <PlanimSVG spec={spec} />}
              </>
            ))}
          </span>
        );
      }
      return <pre {...props}>{children}</pre>;
    },
    // Inline-форма для ячеек таблиц: `numline: domain 0 2; ray left 1 open`
    // и `plot: x -3 3; f x^2`. Блочная форма (```numline / ```plot) ловится
    // через `pre` выше и сюда не доходит.
    code: ({ className, children, ...props }) => {
      const raw = Array.isArray(children) ? children.join('') : children;
      const source = String(raw ?? '');
      const lead = className ? null : /^(stereo|planim|plot|vectors|chart|numline):/i.exec(source);
      const { key, spec } = takeFigureMark(lead ? source.slice(lead[0].length) : '');
      if (key != null) {
        const node = components.code({ children: `${lead[0]} ${spec}` });
        return placed(key, lead[1].toLowerCase(), true, node);
      }
      const str = source;
      if (!className && /^numline:/i.test(str)) {
        return <NumberLineSVG spec={str.replace(/^numline:\s*/i, '')} width={200} />;
      }
      if (!className && /^(plot|vectors):/i.test(str)) {
        return <CoordPlotSVG spec={str.replace(/^(plot|vectors):\s*/i, '')} width={200} maxHeight={200} />;
      }
      // `chart: x 1 5 step 1; values 2 4 3` — график по таблице значений в ячейке.
      if (!className && /^chart:/i.test(str)) {
        return <ChartBlockSVG spec={str.replace(/^chart:\s*/i, '')} inline />;
      }
      // `stereo: куб 4; M на AA1 1:2` — стереочертёж в ячейке таблицы.
      if (!className && /^stereo:/i.test(str)) {
        return <StereoSVG spec={stereoSpecFromInline(str.replace(/^stereo:\s*/i, ''))} maxWidth={STEREO_INLINE_WIDTH} inline />;
      }
      // `planim: треугольник ABC 5 6 7; H = высота B AC` — планиметрический чертёж в ячейке.
      if (!className && /^planim:/i.test(str)) {
        return <PlanimSVG spec={planimSpecFromInline(str.replace(/^planim:\s*/i, ''))} maxWidth={PLANIM_INLINE_WIDTH} inline />;
      }
      // `grid: 10x6` — поле в клетку под запись решения прямо в ячейке.
      if (!className && /^(grid|cells|клетка):/i.test(str)) {
        return <GridPaperSVG spec={str.replace(/^(grid|cells|клетка):\s*/i, '')} />;
      }
      return <code className={className} {...props}>{children}</code>;
    },
    img: ({ node: _node, alt, ...props }) => {
      const { key, spec } = takeFigureMark(alt);
      return placed(key, 'image', true, <img alt={key == null ? alt : spec} {...props} />);
    },
    p: ({ children, ...props }) => (
      <p {...props} style={{ margin: 0 }}>
        {children}
      </p>
    ),
    // Ссылки markdown ([текст](url) и автолинки gfm) — настоящие <a>,
    // открываются в новой вкладке (rel для безопасности).
    a: ({ children, ...props }) => (
      <a {...props} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ),
    table: ({ children, className, ...props }) => (
      <table {...props} className={className} style={{
        borderCollapse: 'collapse',
        width: '100%',
        marginBottom: '1em',
        border: '1px solid #ddd'
      }}>
        {children}
      </table>
    ),
    thead: ({ children, ...props }) => (
      <thead {...props} style={{ backgroundColor: '#f5f5f5' }}>
        {children}
      </thead>
    ),
    // Пустые ячейки помечены классом `md-cell--blank` (remarkTableModifiers) —
    // высоту под рукописный ответ им задаёт markdownTables.css. answerBoxes
    // добавляет ещё и явную рамку-поле.
    td: ({ children, className, ...props }) => {
      const blank = /\bmd-cell--blank\b/.test(className || '');
      const cls = [className, blank && answerBoxes ? 'md-cell--box' : null]
        .filter(Boolean).join(' ') || undefined;
      return (
        <td {...props} className={cls} style={{ border: '1px solid #ddd', padding: '4px 8px' }}>
          {children}
        </td>
      );
    },
    th: ({ children, ...props }) => (
      <th {...props} style={{
        border: '1px solid #ddd',
        padding: '6px 8px',
        backgroundColor: '#f5f5f5',
        fontWeight: 600,
      }}>
        {children}
      </th>
    ),
  };

  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath, remarkTableModifiers, remarkImageSize]}
      rehypePlugins={[rehypeTableTitles, [rehypeKatex, rehypeKatexOptions]]}
      components={components}
    >
      {processedText}
    </ReactMarkdown>
  );
};

export default MathRenderer;
