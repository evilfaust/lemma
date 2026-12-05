import { useState } from 'react';

const FIELDS = ['title', 'class', 'date', 'variant', 'level'];
const keyOf = (field, variant) => field === 'variant' ? `variant:${variant}` : field;

function read(key) {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '{}');
    return Object.fromEntries(Object.entries(data || {}).filter(([field, value]) =>
      typeof value === 'string' && (FIELDS.includes(field) || /^variant:/.test(field))));
  } catch { return {}; }
}

function write(key, edits) {
  try {
    if (Object.keys(edits).length) localStorage.setItem(key, JSON.stringify(edits));
    else localStorage.removeItem(key);
  } catch { /* В приватном режиме правки остаются до закрытия страницы. */ }
}

/** Правки титула локальны для браузера, вида экзамена и сохранённой работы. */
export default function useKimCoverHead(exam, workId) {
  const key = `kim.coverHead.${exam}.${workId || 'draft'}`;
  const [state, setState] = useState(() => ({ key, edits: read(key) }));
  // При загрузке другой работы её тексты нужны уже на первом рендере.
  if (state.key !== key) setState({ key, edits: read(key) });
  const edits = state.key === key ? state.edits : read(key);
  const update = (patch) => setState(prev => {
    const next = patch(prev.key === key ? prev.edits : read(key));
    write(key, next);
    return { key, edits: next };
  });
  const restore = (field, variant) => update(prev => {
    const next = { ...prev };
    delete next[keyOf(field, variant)];
    return next;
  });
  return {
    coverEdits: edits,
    copyCoverToWork: id => write(`kim.coverHead.${exam}.${id}`, edits),
    onCoverCommit: (field, value, variant, defaultValue) => {
      const text = String(value ?? '').replace(/\s+/g, ' ').trim();
      if (text === defaultValue) restore(field, variant);
      else update(prev => ({ ...prev, [keyOf(field, variant)]: text }));
    },
    onCoverRestore: restore,
    onCoverReset: (variant) => update(prev => Object.fromEntries(
      Object.entries(prev).filter(([field]) => field.startsWith('variant:') && field !== keyOf('variant', variant)),
    )),
  };
}
