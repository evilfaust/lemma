import { useEffect, useRef, useState } from 'react';
import { TOOLS, TOOL_GROUPS, REPLAY_TOOLS } from '../../utils/stereo';
// Полоса выглядит так же, как в планиметрии, — классы planim-rail / planim-flyout оттуда.
import '../planim/planim.css';

const MEMORY_KEY = 'stereo.groupTools.v1';
// Подписи групп на узкой полосе.
const SHORT = { Построения: 'Постр.', Плоскости: 'Плоск.', Величины: 'Велич.', Координаты: 'Коорд.' };
// Нижние группы раскрываются вверх — иначе список уходит за край экрана.
const OPENS_UP = new Set(TOOL_GROUPS.slice(-2));

const byGroup = (group) => TOOLS.filter((t) => t.group === group);
const groupOf = (key) => TOOLS.find((t) => t.key === key)?.group;

function loadMemory() {
  try {
    const saved = JSON.parse(localStorage.getItem(MEMORY_KEY));
    return saved && typeof saved === 'object' ? saved : {};
  } catch {
    return {};
  }
}

/**
 * Полоса инструментов стереоредактора: частые — всегда на виду, остальные —
 * в группах. Кнопка группы берёт последний её инструмент и раскрывает список.
 * @param live   — идёт эфир: только тогда нужно «Внимание»
 * @param replay — показ по шагам: строить нельзя (REPLAY_TOOLS)
 */
export default function StereoToolRail({ tool, onSelect, live = false, replay = false }) {
  const [open, setOpen] = useState(null);
  const [memory, setMemory] = useState(loadMemory);
  const ref = useRef(null);

  // Инструмент могли выбрать и клавишей — группа запоминает его так же.
  useEffect(() => {
    const group = groupOf(tool);
    if (!TOOL_GROUPS.includes(group)) return;
    setMemory((m) => (m[group] === tool ? m : { ...m, [group]: tool }));
  }, [tool]);
  useEffect(() => {
    try { localStorage.setItem(MEMORY_KEY, JSON.stringify(memory)); } catch { /* приватный режим */ }
  }, [memory]);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!ref.current?.contains(e.target)) setOpen(null); };
    // Esc закрывает список, а не сбрасывает инструмент: перехватываем раньше редактора.
    const esc = (e) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      setOpen(null);
    };
    document.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', esc, true);
    };
  }, [open]);

  const allowed = (t) => !replay || REPLAY_TOOLS.includes(t.key);
  const pick = (key) => { onSelect(key); setOpen(null); };

  const single = (t) => (
    <button
      key={t.key}
      type="button"
      className={`planim-rail__btn${tool === t.key ? ' is-active' : ''}`}
      aria-pressed={tool === t.key}
      title={`${t.name || t.label} (${t.hot})`}
      disabled={!allowed(t)}
      onClick={() => pick(t.key)}
    >
      <span className="planim-rail__glyph">{t.glyph}</span>
      <span className="planim-rail__label">{t.label}</span>
    </button>
  );

  return (
    <nav className="planim-rail stereo-rail" ref={ref} aria-label="Инструменты построения">
      {byGroup('main').map(single)}
      <span className="stereo-rail__sep" />
      {TOOL_GROUPS.map((group) => {
        const tools = byGroup(group);
        const usable = tools.filter(allowed);
        const active = groupOf(tool) === group;
        const shown = (active && tools.find((t) => t.key === tool))
          || usable.find((t) => t.key === memory[group]) || usable[0] || tools[0];
        return (
          <div className="planim-rail__group" key={group}>
            <button
              type="button"
              className={`planim-rail__btn${active ? ' is-active' : ''}`}
              aria-label={group}
              aria-haspopup="true"
              aria-expanded={open === group}
              title={`${group}: ${shown.name || shown.label} (${shown.hot})`}
              disabled={!usable.length}
              onClick={() => {
                if (open === group) { setOpen(null); return; }
                if (tool !== shown.key) onSelect(shown.key);
                setOpen(group);
              }}
            >
              <span className="planim-rail__glyph">{shown.glyph}</span>
              <span className="planim-rail__label">{SHORT[group] || group}</span>
              <span className="planim-rail__more" aria-hidden="true" />
            </button>
            {open === group && (
              <div
                className={`planim-flyout stereo-flyout${OPENS_UP.has(group) ? ' is-up' : ''}`}
                role="toolbar"
                aria-label={`Инструменты: ${group}`}
              >
                <div className="planim-flyout__title">{group}</div>
                {tools.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    className={`planim-flyout__tool${tool === t.key ? ' is-active' : ''}`}
                    aria-pressed={tool === t.key}
                    disabled={!allowed(t)}
                    onClick={() => pick(t.key)}
                  >
                    <span className="planim-rail__glyph">{t.glyph}</span>
                    <span>{t.name || t.label}</span>
                    <kbd>{t.hot}</kbd>
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
      <span className="stereo-rail__sep" />
      {byGroup('end')
        // Без эфира мигать некому; клавиша W работает всегда — тогда кнопка видна.
        .filter((t) => t.key !== 'attention' || live || tool === 'attention')
        .map(single)}
    </nav>
  );
}
