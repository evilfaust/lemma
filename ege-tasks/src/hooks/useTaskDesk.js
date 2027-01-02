import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../services/pocketbase';
import { entryOf } from '../utils/taskDesk';
import { searchTasksByMeaning } from '../utils/taskTextSearch';

// Список банка — на время жизни вкладки браузера: возврат на страницу
// показывает его сразу, свежий дочитывается следом.
let remembered = null;

/** Чтение по ключу: { data, failed, retry }; data = null — ещё не прочитано. */
function useLoaded(key, read) {
  const [state, setState] = useState({ key: null, data: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  const reader = useRef(read);
  reader.current = read;
  useEffect(() => {
    if (!key) return undefined;
    let alive = true;
    setState({ key, data: null, failed: false });
    reader.current(key).then(
      (data) => { if (alive) setState({ key, data, failed: false }); },
      (error) => {
        console.error('Error loading task desk data:', error);
        if (alive) setState({ key, data: null, failed: true });
      },
    );
    return () => { alive = false; };
  }, [key, attempt]);
  const fresh = Boolean(key) && state.key === key;
  return { data: fresh ? state.data : null, failed: fresh && state.failed, retry: () => setAttempt((n) => n + 1) };
}

/** Лёгкий список всего банка и его правка на месте. */
export function useTaskBankIndex() {
  const [entries, setEntries] = useState(remembered);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);

  const change = useCallback((update) => {
    setEntries((prev) => {
      remembered = update(prev || []);
      return remembered;
    });
  }, []);

  const reload = useCallback(async () => {
    const current = ++request.current;
    setFailed(false);
    try {
      const list = await api.getTaskDesk();
      if (current === request.current) change(() => list);
    } catch (error) {
      console.error('Error loading task desk:', error);
      if (current === request.current) setFailed(true);
    }
  }, [change]);

  useEffect(() => { reload(); return () => { request.current += 1; }; }, [reload]);

  /** Записали задачи — правим их в списке, новых дописываем. */
  const put = useCallback((tasks) => {
    request.current += 1; // список, который ещё читается, этих правок не знает
    change((prev) => {
      const next = new Map(prev.map((entry) => [entry.id, entry]));
      tasks.forEach((task) => next.set(task.id, entryOf(task, next.get(task.id))));
      return [...next.values()];
    });
  }, [change]);
  const drop = useCallback((ids) => {
    request.current += 1;
    const gone = new Set(ids);
    change((prev) => prev.filter(({ id }) => !gone.has(id)));
  }, [change]);

  return { entries, failed, reload, put, drop };
}

export const useDeskSearch = (query) => useLoaded(query, (text) => api.searchTaskDesk(text));
/** Поиск по смыслу: { found: Map id → близость, groups: Map id → «одна и та же задача» }. */
export const useMeaningSearch = (query) => useLoaded(query, searchTasksByMeaning);

/** Как класс решал задачи: { scores, students }. */
export function useClassScores(groupId) {
  return useLoaded(groupId, async (id) => {
    const students = (await api.getStudentsByGroup(id, { strict: true })).map((student) => student.id);
    return { students, scores: await api.getStudentsTaskScores(students) };
  });
}

/** Полные записи задач с id из списка: дочитываются только новые. */
export function useTaskRecords(ids) {
  const [records, setRecords] = useState(() => new Map());
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const key = ids.join(',');
  const known = useRef(records);
  known.current = records;

  const put = useCallback((tasks) => setRecords((prev) => new Map([...prev, ...tasks.map((task) => [task.id, task])])), []);

  useEffect(() => {
    const missing = key ? key.split(',').filter((id) => !known.current.has(id)) : [];
    if (!missing.length) { setFailed(false); return undefined; }
    let alive = true;
    setFailed(false);
    api.getTasksByIds(missing, { strict: true }).then(
      (tasks) => {
        // Записали, пока читали, — на экране уже свежее.
        if (alive) put([...missing.map((id) => ({ id, gone: true })), ...tasks].filter((task) => !known.current.has(task.id)));
      },
      () => { if (alive) setFailed(true); },
    );
    return () => { alive = false; };
  }, [key, attempt, put]);

  return { records, failed, put, retry: () => setAttempt((n) => n + 1) };
}

/** Подсветка найденных слов. Разметку не трогаем: её держит React — красит браузер. */
export function useWordHighlight(ref, words) {
  const key = useMemo(() => words.join(' '), [words]);
  useEffect(() => {
    const root = ref.current;
    if (!root || !key || !globalThis.CSS?.highlights || !globalThis.Highlight) return undefined;
    const list = key.split(' ');
    let timer;
    const paint = () => {
      const ranges = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!node.parentElement.closest('.td-text') || node.parentElement.closest('.katex, svg')) continue;
        const text = node.data.toLowerCase().replace(/ё/g, 'е');
        for (const word of list) {
          for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) {
            const range = new Range();
            range.setStart(node, at);
            range.setEnd(node, at + word.length);
            ranges.push(range);
          }
        }
      }
      CSS.highlights.set('task-desk', new Highlight(...ranges));
    };
    const later = () => { clearTimeout(timer); timer = setTimeout(paint, 60); };
    paint();
    const observer = new MutationObserver(later);
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    return () => { clearTimeout(timer); observer.disconnect(); CSS.highlights.delete('task-desk'); };
  }, [ref, key]);
}
