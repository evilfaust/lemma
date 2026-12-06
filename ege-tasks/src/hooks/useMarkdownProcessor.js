import { useState, useEffect, useRef, useCallback } from 'react'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import remarkRehype from 'remark-rehype'
import rehypeKatex from 'rehype-katex'
import rehypeStringify from 'rehype-stringify'
import DOMPurify from 'dompurify'
import { numberLineSvgFromSpec } from '../utils/numberLine'
import { coordPlotSvgFromSpec } from '../utils/coordPlot'
import { chartSvgFromSpec } from '../utils/chartSpec'
import { stereoSvgFromSpec, isStillStereoSpec } from '../utils/stereo/dsl'
import { stereoSpecFromInline, STEREO_INLINE_WIDTH } from '../utils/stereo/inline'
import { planimSvgFromSpec } from '../utils/planim/dsl'
import { planimSpecFromInline, PLANIM_INLINE_WIDTH } from '../utils/planim/inline'
import { gridPaperSvgFromSpec } from '../utils/gridPaper'
import { prepareMarkdownTables } from '../utils/markdownTables'
import remarkTableModifiers, { rehypeTableTitles } from '../utils/remarkTableModifiers'
import '../shared/components/markdownTables.css'  // стили классов md-table--*

// Декодирование HTML-сущностей внутри <code> (rehype экранирует < & " > ).
function decodeEntities(s) {
  return String(s)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
}

// Debounce delay in ms
const DEBOUNCE_DELAY = 150

/**
 * Custom syntax (each on its own line):
 *
 *   :::    → column break (jump to next column)
 *   ~      → empty line (1em)
 *   ~~     → small space (0.5em)
 *   ~~~    → large space (2em)
 *
 * GeoGebra block (однострочный — основной формат):
 *   :::geogebra ggb-triangle-01:::
 *
 * GeoGebra block (многострочный — обратная совместимость):
 *   :::geogebra
 *   id: ggb-triangle-01
 *   app: geometry
 *   height: 520
 *   caption: Треугольник ABC
 *   :::
 *
 * Все данные (app, height, caption, base64) берутся из theme_settings.geogebra_applets.
 * В HTML остаётся только data-geogebra-id.
 */

const MARKERS = {
  colBreak: 'COLBREAK_7f3a9b',
  vspace: 'VSPACE_7f3a9b',
  vspaceSm: 'VSPACESM_7f3a9b',
  vspaceLg: 'VSPACELG_7f3a9b',
  geogebraPrefix: 'GGBLOCK_7f3a9b_',
  calloutOpenPrefix: 'CALLOUTOPEN7f3a9b',
  calloutClose: 'CALLOUTCLOSE7f3a9b',
  pagebreak: 'PAGEBREAK7f3a9b',
}

// Каллауты теории: блок ":::definition Заголовок \n тело \n :::"
const CALLOUT_LABELS = {
  condition: 'Условие задачи',
  definition: 'Определение',
  theorem: 'Теорема',
  example: 'Пример',
  remark: 'Замечание',
  proof: 'Доказательство',
  answer: 'Ответ',
  qed: 'Что и требовалось доказать',
  note: 'Заметка',
}
const CALLOUT_OPEN_RE = new RegExp(
  `^:::(${Object.keys(CALLOUT_LABELS).join('|')})\\b\\s*(.*)$`,
)

function parseGeoGebraConfig(rawConfig = '') {
  const allowedApps = new Set(['geometry', 'graphing', 'classic', '3d'])
  const cfg = {
    id: '',
    app: 'geometry',
    height: 520,
    caption: '',
  }

  rawConfig
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .forEach((line) => {
      const idx = line.indexOf(':')
      if (idx === -1) return
      const key = line.slice(0, idx).trim().toLowerCase()
      const value = line.slice(idx + 1).trim()
      if (!value) return

      if (key === 'id') {
        cfg.id = value
        return
      }
      if (key === 'app') {
        const normalized = value.toLowerCase()
        if (allowedApps.has(normalized)) cfg.app = normalized
        return
      }
      if (key === 'height') {
        const num = Number(value)
        if (Number.isFinite(num)) cfg.height = Math.min(900, Math.max(260, Math.round(num)))
        return
      }
      if (key === 'caption') {
        cfg.caption = value.replace(/^"(.*)"$/, '$1')
      }
    })

  return cfg
}

// Однострочный формат: :::geogebra ggb-id:::
const INLINE_GEO_RE = /^:::geogebra\s+(\S+)\s*:::$/

function preprocess(md) {
  const normalized = prepareMarkdownTables(md.replace(/\r\n/g, '\n'))
  const lines = normalized.split('\n')
  const outLines = []
  const geogebraBlocks = []
  const callouts = []

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim()

    // Каллаут теории: :::definition Заголовок \n тело \n :::
    const calloutMatch = trimmed.match(CALLOUT_OPEN_RE)
    if (calloutMatch) {
      const type = calloutMatch[1]
      const title = (calloutMatch[2] || '').trim() || CALLOUT_LABELS[type]
      const marker = `${MARKERS.calloutOpenPrefix}${callouts.length}E`
      callouts.push({ marker, type, title })

      const bodyLines = []
      i += 1
      for (; i < lines.length; i += 1) {
        if (lines[i].trim() === ':::') break
        bodyLines.push(lines[i])
      }
      // Маркеры окружаем пустыми строками → становятся отдельными <p>.
      // Заголовок идёт в одном абзаце с маркером: его разбирает тот же
      // markdown, поэтому $…$ в заголовке — формула, как и в теле блока.
      outLines.push('', `${marker} ${title}`, '', ...bodyLines, '', MARKERS.calloutClose, '')
      continue
    }

    // Однострочный формат: :::geogebra ggb-id:::
    const inlineMatch = trimmed.match(INLINE_GEO_RE)
    if (inlineMatch) {
      const marker = `${MARKERS.geogebraPrefix}${geogebraBlocks.length}`
      geogebraBlocks.push({
        marker,
        config: { id: inlineMatch[1], app: 'geometry', height: 520, caption: '' },
      })
      outLines.push(marker)
      continue
    }

    // Многострочный формат (обратная совместимость): :::geogebra\n...\n:::
    if (trimmed !== ':::geogebra') {
      outLines.push(lines[i])
      continue
    }

    const startIndex = i
    const blockLines = []
    let closed = false
    i += 1

    for (; i < lines.length; i += 1) {
      if (lines[i].trim() === ':::') {
        closed = true
        break
      }
      blockLines.push(lines[i])
    }

    if (!closed) {
      outLines.push(lines[startIndex])
      outLines.push(...blockLines)
      i = startIndex + blockLines.length
      continue
    }

    const marker = `${MARKERS.geogebraPrefix}${geogebraBlocks.length}`
    geogebraBlocks.push({
      marker,
      config: parseGeoGebraConfig(blockLines.join('\n')),
    })
    outLines.push(marker)
  }

  const processed = outLines
    .join('\n')
    .replace(/^:::(pagebreak|newpage)\s*$/gim, MARKERS.pagebreak)
    .replace(/^:::\s*$/gm, MARKERS.colBreak)
    .replace(/^~~~\s*$/gm, MARKERS.vspaceLg)
    .replace(/^~~\s*$/gm, MARKERS.vspaceSm)
    .replace(/^~\s*$/gm, MARKERS.vspace)

  return {
    text: processed,
    geogebraBlocks,
    callouts,
  }
}

function escapeAttr(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function postprocess(html, columns, geogebraBlocks = [], callouts = []) {
  let result = html
    .replace(new RegExp(`<p>\\s*${MARKERS.vspaceLg}\\s*</p>`, 'g'), '<div class="vspace vspace-lg"></div>')
    .replace(new RegExp(`<p>\\s*${MARKERS.vspaceSm}\\s*</p>`, 'g'), '<div class="vspace vspace-sm"></div>')
    .replace(new RegExp(`<p>\\s*${MARKERS.vspace}\\s*</p>`, 'g'), '<div class="vspace"></div>')
    .replace(new RegExp(MARKERS.vspaceLg, 'g'), '<div class="vspace vspace-lg"></div>')
    .replace(new RegExp(MARKERS.vspaceSm, 'g'), '<div class="vspace vspace-sm"></div>')
    .replace(new RegExp(MARKERS.vspace, 'g'), '<div class="vspace"></div>')

  // Каллауты: маркер-открытие → стилизованный div + лейбл, маркер-закрытие → </div>
  // Заголовок уже прошёл markdown (формулы — KaTeX), берём его HTML из абзаца.
  callouts.forEach((c) => {
    const open = (label) => `<div class="theory-callout theory-callout--${c.type}"><div class="theory-callout__label">${label}</div>`
    result = result
      .replace(new RegExp(`<p>\\s*${c.marker}\\s*([\\s\\S]*?)</p>`, 'g'), (_, label) => open(label.trim()))
      .replace(new RegExp(`${c.marker}[^<]*`, 'g'), () => open(escapeAttr(c.title)))
  })
  result = result.replace(
    new RegExp(`<p>\\s*${MARKERS.calloutClose}\\s*</p>|${MARKERS.calloutClose}`, 'g'),
    '</div>',
  )

  // Числовая прямая: fenced-блок ```numline → <pre><code class="language-numline">
  // → инлайновый <svg> со штриховкой (общая сборка numberLineSvgFromSpec).
  result = result.replace(
    /<pre><code class="language-numline">([\s\S]*?)<\/code><\/pre>/g,
    (_, body) => {
      const spec = decodeEntities(body)
      return `<div class="numline-block" style="text-align:center;margin:10px 0">${numberLineSvgFromSpec(spec)}</div>`
    },
  )

  // Inline-форма для ячеек таблиц: <code>numline: …</code> → компактный <svg>.
  result = result.replace(
    /<code>numline:\s*([\s\S]*?)<\/code>/gi,
    (_, body) => {
      const spec = decodeEntities(body)
      return `<span class="numline-inline" style="display:inline-block;vertical-align:middle">${numberLineSvgFromSpec(spec, { width: 200 })}</span>`
    },
  )

  // Координатная плоскость: fenced-блок ```plot (алиас ```vectors) → график
  // функции / векторы (общая сборка coordPlotSvgFromSpec).
  result = result.replace(
    /<pre><code class="language-(?:plot|vectors)">([\s\S]*?)<\/code><\/pre>/g,
    (_, body) => {
      const spec = decodeEntities(body)
      return `<div class="coordplot-block" style="text-align:center;margin:10px 0">${coordPlotSvgFromSpec(spec)}</div>`
    },
  )

  // Inline-форма для ячеек таблиц: <code>plot: …</code> → компактный <svg>.
  result = result.replace(
    /<code>(?:plot|vectors):\s*([\s\S]*?)<\/code>/gi,
    (_, body) => {
      const spec = decodeEntities(body)
      return `<span class="coordplot-inline" style="display:inline-block;vertical-align:middle">${coordPlotSvgFromSpec(spec, { width: 200, maxHeight: 200 })}</span>`
    },
  )

  // График по таблице значений: fenced-блок ```chart (осадки по дням,
  // столбики по месяцам) — общая сборка chartSvgFromSpec (utils/chartSpec.js).
  result = result.replace(
    /<pre><code class="language-chart">([\s\S]*?)<\/code><\/pre>/g,
    (_, body) => {
      const spec = decodeEntities(body)
      return `<div class="coordplot-block chartplot-block" style="text-align:center;margin:10px 0">${chartSvgFromSpec(spec)}</div>`
    },
  )

  // Inline-форма для ячеек таблиц: <code>chart: …</code>.
  result = result.replace(
    /<code>chart:\s*([\s\S]*?)<\/code>/gi,
    (_, body) => {
      const spec = decodeEntities(body)
      return `<span class="coordplot-inline chartplot-inline" style="display:inline-block;vertical-align:middle">${chartSvgFromSpec(spec, { inline: true })}</span>`
    },
  )

  // Стереочертёж: fenced-блок ```stereo → статичный SVG (тело + построения,
  // невидимые линии пунктиром). Грамматика — utils/stereo/dsl.js.
  result = result.replace(
    /<pre><code class="language-stereo">([\s\S]*?)<\/code><\/pre>/g,
    (_, body) => {
      const spec = decodeEntities(body)
      let svg
      try { svg = stereoSvgFromSpec(spec) } catch { svg = '<span style="color:#b91c1c">Чертёж не построился</span>' }
      // Исходник — в data-атрибуте: в статье теории блок оживает (useStereoBlocks),
      // а картинка остаётся для печати и PDF. «статично» — только картинка.
      const live = isStillStereoSpec(spec) ? '' : ` data-stereo-spec="${escapeAttr(spec)}"`
      return `<div class="stereo-block"${live} style="text-align:center;margin:10px 0">${svg}</div>`
    },
  )

  // Inline-форма для ячеек таблиц: <code>stereo: куб 4; …</code> → компактный <svg>.
  result = result.replace(
    /<code>stereo:\s*([\s\S]*?)<\/code>/gi,
    (_, body) => {
      const spec = stereoSpecFromInline(decodeEntities(body))
      let svg
      try { svg = stereoSvgFromSpec(spec, { maxWidth: STEREO_INLINE_WIDTH }) } catch { svg = '<span style="color:#b91c1c">Чертёж не построился</span>' }
      return `<span class="stereo-inline" style="display:inline-block;vertical-align:middle;width:${STEREO_INLINE_WIDTH}px;max-width:100%">${svg}</span>`
    },
  )

  // Планиметрический чертёж: fenced-блок ```planim → статичный SVG (фигуры,
  // построения, пометки). Грамматика — utils/planim/dsl.js.
  result = result.replace(
    /<pre><code class="language-planim">([\s\S]*?)<\/code><\/pre>/g,
    (_, body) => {
      const spec = decodeEntities(body)
      let svg
      try { svg = planimSvgFromSpec(spec) } catch { svg = '<span style="color:#b91c1c">Чертёж не построился</span>' }
      return `<div class="stereo-block planim-block" style="text-align:center;margin:10px 0">${svg}</div>`
    },
  )

  // Inline-форма для ячеек таблиц: <code>planim: …</code> → компактный <svg>.
  result = result.replace(
    /<code>planim:\s*([\s\S]*?)<\/code>/gi,
    (_, body) => {
      const spec = planimSpecFromInline(decodeEntities(body))
      let svg
      try { svg = planimSvgFromSpec(spec, { maxWidth: PLANIM_INLINE_WIDTH }) } catch { svg = '<span style="color:#b91c1c">Чертёж не построился</span>' }
      return `<span class="stereo-inline planim-inline" style="display:inline-block;vertical-align:middle;width:${PLANIM_INLINE_WIDTH}px;max-width:100%">${svg}</span>`
    },
  )

  // Поле «в клетку» под рукописное решение: fenced-блок ```grid (алиасы
  // ```cells / ```клетка). Не чертёж, а место для записи — поэтому блок
  // на всю ширину колонки, без центрирования и без масштабирования.
  result = result.replace(
    /<pre><code class="language-(?:grid|cells|клетка)">([\s\S]*?)<\/code><\/pre>/g,
    (_, body) => {
      const spec = decodeEntities(body)
      return `<div class="grid-paper-block" style="margin:10px 0">${gridPaperSvgFromSpec(spec)}</div>`
    },
  )

  // Inline-форма для ячеек таблиц: <code>grid: 10x6</code> → поле в клетку,
  // занимающее ячейку целиком.
  result = result.replace(
    /<code>(?:grid|cells|клетка):\s*([\s\S]*?)<\/code>/gi,
    (_, body) => {
      const spec = decodeEntities(body)
      return `<span class="grid-paper-inline" style="display:block">${gridPaperSvgFromSpec(spec)}</span>`
    },
  )

  // Размер картинки: ![alt](url){S|M|L|XL} → class на <img>, токен убираем.
  result = result.replace(
    /<img\b([^>]*?)\s*\/?>\s*\{(s|m|l|xl)\}/gi,
    (_, attrs, size) => `<img${attrs} class="theory-img theory-img--${size.toLowerCase()}">`,
  )

  // Внешние ссылки — в новой вкладке: клик в превью редактора иначе уводит со
  // страницы с несохранённой статьёй. Файлы Библиотеки материалов (pb-files,
  // /api/files/materials/…) помечаем классом — в вёрстке это скрепка.
  result = result.replace(
    /<a href="(https?:\/\/[^"]*)"/g,
    (_, href) => {
      const cls = href.includes('/api/files/materials/') ? ' class="theory-file-link"' : ''
      return `<a href="${href}"${cls} target="_blank" rel="noopener noreferrer"`
    },
  )

  // Ручной разрыв страницы (печать): :::pagebreak → <div class="theory-pagebreak">
  result = result.replace(
    new RegExp(`<p>\\s*${MARKERS.pagebreak}\\s*</p>|${MARKERS.pagebreak}`, 'g'),
    '<div class="theory-pagebreak"></div>',
  )

  const colBreakPattern = `<p>\\s*${MARKERS.colBreak}\\s*</p>|${MARKERS.colBreak}`
  const hasColBreak = new RegExp(colBreakPattern).test(result)

  if (columns > 1 && hasColBreak) {
    const splitRegex = new RegExp(colBreakPattern, 'g')
    const parts = result.split(splitRegex).filter((p) => p.trim())
    result = parts.map((part) => `<div class="col-section">${part}</div>`).join('')
  } else {
    result = result.replace(new RegExp(colBreakPattern, 'g'), '')
  }

  geogebraBlocks.forEach((item) => {
    const blockHtml = `<div class="geogebra-embed" data-geogebra-id="${escapeAttr(item.config.id)}"></div>`
    const markerPattern = new RegExp(`<p>\\s*${item.marker}\\s*</p>|${item.marker}`, 'g')
    result = result.replace(markerPattern, blockHtml)
  })

  return result
}

export function useMarkdownProcessor(markdown, columns = 1) {
  const [html, setHtml] = useState('')
  const timeoutRef = useRef(null)
  const processorRef = useRef(null)
  const columnsRef = useRef(columns)
  columnsRef.current = columns

  // Create processor once
  if (!processorRef.current) {
    processorRef.current = unified()
      .use(remarkParse)
      .use(remarkGfm)
      .use(remarkMath)
      .use(remarkTableModifiers)
      .use(remarkRehype)
      .use(rehypeTableTitles)
      .use(rehypeKatex)
      .use(rehypeStringify)
  }

  const processMarkdown = useCallback(async (text) => {
    try {
      const { text: preprocessed, geogebraBlocks, callouts } = preprocess(text)
      const result = await processorRef.current.process(preprocessed)
      const withCustom = postprocess(String(result), columnsRef.current, geogebraBlocks, callouts)

      const cleanHtml = DOMPurify.sanitize(withCustom, {
        ADD_TAGS: ['math', 'semantics', 'mrow', 'mi', 'mo', 'mn', 'msup', 'msub',
          'mfrac', 'mroot', 'msqrt', 'munder', 'mover', 'mtable', 'mtr',
          'mtd', 'annotation', 'div', 'table', 'thead', 'tbody', 'tr',
          'th', 'td', 'caption', 'colgroup', 'col',
          'svg', 'g', 'line', 'rect', 'circle', 'path', 'text', 'polygon', 'tspan'],
        ADD_ATTR: ['class', 'style', 'encoding', 'xmlns', 'aria-hidden', 'target', 'rel',
          'viewBox', 'role', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r',
          'd', 'fill', 'stroke', 'stroke-width', 'width', 'height', 'transform',
          'font-size', 'font-style', 'text-anchor',
          'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray',
          'font-weight', 'font-family', 'opacity', 'fill-opacity', 'points', 'dy', 'text-decoration'],
        ALLOW_DATA_ATTR: true,
      })
      setHtml(cleanHtml)
    } catch (error) {
      console.error('Markdown processing error:', error)
      setHtml('<p style="color: red;">Ошибка рендеринга</p>')
    }
  }, [])

  useEffect(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current)
    }

    timeoutRef.current = setTimeout(() => {
      processMarkdown(markdown)
    }, DEBOUNCE_DELAY)

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
      }
    }
  }, [markdown, columns, processMarkdown])

  return html
}
