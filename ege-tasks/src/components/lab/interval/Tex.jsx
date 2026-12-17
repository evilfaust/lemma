import katex from 'katex';
import 'katex/dist/katex.min.css';

// Формулы тренажёра: одна и та же подпись рисуется десятки раз за задание,
// поэтому KaTeX — через кэш, а не через MathRenderer (markdown здесь не нужен).
const cache = new Map();

function render(tex, display) {
  const key = `${display ? 'D' : 'I'}${tex}`;
  let html = cache.get(key);
  if (html === undefined) {
    html = katex.renderToString(tex, { throwOnError: false, displayMode: false });
    if (cache.size > 2000) cache.clear();
    cache.set(key, html);
  }
  return html;
}

export function Tex({ tex, className }) {
  // eslint-disable-next-line react/no-danger
  return <span className={className} dangerouslySetInnerHTML={{ __html: render(tex) }} />;
}

/** Текст с формулами в $…$, **жирным** и абзацами через пустую строку. */
export function TexText({ text }) {
  return String(text || '').split(/\n\n+/).map((para, pi) => (
    <p key={pi} className="ivt-para">
      {para.split(/(\$[^$]+\$|\*\*[^*]+\*\*)/g).map((chunk, i) => {
        if (chunk.startsWith('$') && chunk.endsWith('$') && chunk.length > 1) return <Tex key={i} tex={chunk.slice(1, -1)} />;
        if (chunk.startsWith('**') && chunk.endsWith('**')) return <b key={i}>{chunk.slice(2, -2)}</b>;
        return chunk;
      })}
    </p>
  ));
}

/** Формула словами — для подписей кнопок (экранный диктор не читает TeX). */
export function speak(tex) {
  return String(tex)
    .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '$1/$2')
    .replace(/\\sqrt\{([^{}]*)\}/g, 'корень из $1')
    .replace(/\{,\}/g, ',')
    .replace(/\\[a-z]+/gi, '')
    .replace(/[{}]/g, '')
    .replace(/-/g, 'минус ')
    .replace(/\s+/g, ' ')
    .trim();
}
