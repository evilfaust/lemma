import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { Button, Input } from 'antd';
import { CloseOutlined } from '@ant-design/icons';
import MathInline from '../shared/MathInline';
import { LATEX_SECTIONS, plainTex, searchLatex } from '../../utils/latexReference';
import './latexPanel.css';

const Item = memo(function Item({ item, tile, onInsert }) {
  const code = plainTex(item.tex);
  return (
    <button type="button" className={tile ? 'latex-tile' : 'latex-row'} onClick={() => onInsert(item.tex)}
      aria-label={`Вставить: ${item.name || code}`} title={tile ? [item.name, code].filter(Boolean).join(' — ') : undefined}>
      <span className="latex-view"><MathInline latex={code} /></span>
      <span className="latex-about">
        {!tile && item.name && <span className="latex-name">{item.name}</span>}
        <code>{code}</code>
      </span>
    </button>
  );
});

/**
 * Справочник LaTeX под предпросмотром задачи: разделы, поиск по-русски и по
 * команде. Окно не перекрывает — поле и предпросмотр видны, пока выбираешь.
 * @param onInsert — (tex) => void, команда с отметкой места ‹…›
 */
export default function LatexPanel({ onInsert, onClose }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(LATEX_SECTIONS[0].key);
  // Окно задачи перерисовывается на каждую букву в поле: с постоянным insert
  // сотни формул справочника при этом заново не рисуются.
  const insertRef = useRef(onInsert);
  insertRef.current = onInsert;
  const insert = useCallback((tex) => insertRef.current(tex), []);
  const searching = Boolean(query.trim());
  const found = useMemo(() => searchLatex(query), [query]);
  const section = LATEX_SECTIONS.find((item) => item.key === active);
  const items = searching ? found : section.items;
  const tiles = !searching && section.view === 'tiles';

  const onKeyDown = (event) => {
    if (event.key !== 'Escape') return;
    // Esc здесь закрывает справочник, а не всю задачу.
    event.preventDefault();
    onClose();
  };

  return (
    <section className="latex-panel" aria-label="Справочник LaTeX" onKeyDown={onKeyDown}>
      <div className="latex-panel-head">
        <Input size="small" allowClear autoFocus value={query} onChange={(event) => setQuery(event.target.value)}
          placeholder="Найти: система, угол, \sqrt…" aria-label="Найти команду LaTeX"
          onPressEnter={(event) => { event.preventDefault(); if (found[0]) insert(found[0].tex); }} />
        <Button size="small" type="text" icon={<CloseOutlined />} aria-label="Закрыть справочник LaTeX" onClick={onClose} />
      </div>
      {!searching && (
        <div className="latex-sections">
          {LATEX_SECTIONS.map(({ key, title }) => (
            <button key={key} type="button" aria-pressed={key === active} onClick={() => setActive(key)}>{title}</button>
          ))}
        </div>
      )}
      <div key={searching ? 'found' : active} className={tiles ? 'latex-items is-tiles' : 'latex-items'}>
        {items.map((item) => <Item key={item.tex} item={item} tile={tiles} onInsert={insert} />)}
        {searching && !found.length && (
          <p className="task-editor-muted">Ничего не нашлось. Попробуйте другое слово или команду без «\».</p>
        )}
      </div>
    </section>
  );
}
