import { useState } from 'react';
import { App } from 'antd';
import { aiHeaders } from '../services/pocketbase';
import { parseMatchingTask } from '../utils/parseMatchingTask';

const DEFINE_API_BASE = import.meta.env.VITE_DEFINE_API_URL?.replace('/define', '') || 'https://l.oipav.ru';

// URL pdf-service (та же логика, что в TaskImporter): VITE override или
// production-домен через window.location.hostname, fallback на localhost:3001.
const PDF_SERVICE_URL = (() => {
  const envUrl = import.meta.env.VITE_PDF_SERVICE_URL;
  if (envUrl) return envUrl;
  if (typeof window !== 'undefined' && window.location?.hostname) {
    if (window.location.hostname.includes('localhost')) return 'http://localhost:3001';
    // Прод через nginx proxy /pdf на тот же домен
    return `${window.location.protocol}//${window.location.hostname}/pdf`;
  }
  return 'http://localhost:3001';
})();

/**
 * «Починить» в окне задачи — всё, что правит уже набранный текст: битые корни,
 * текст в таблицу, ИИ. Любая правка идёт через apply — её снимает «Отменить».
 *
 * @param fields — какие поля чинить: ['statement_md', …]
 * @param apply — (changes, label) => void: записать { поле: текст }
 * @param openingRef — номер открытия окна: ответ ИИ по прошлой задаче в эту не пишем
 * @returns {{ repairs: Array, repairing: boolean }}
 */
export default function useTaskRepairs({ form, fields, inserts, statementRef, apply, openingRef, aiEnabled, isNew }) {
  const { message } = App.useApp();
  const [repairing, setRepairing] = useState(false);

  /** Выделенное в условии или всё условие; put — вставить результат на то же место. */
  const statementPart = () => {
    const el = statementRef.current?.resizableTextArea?.textArea;
    const full = form.getFieldValue('statement_md') || '';
    // В режиме «Код» textarea нет — выделение сообщает сам редактор.
    const caret = el ? { start: el.selectionStart, end: el.selectionEnd } : inserts.fieldCaret('statement_md');
    const { start = 0, end = 0 } = caret || {};
    const whole = start === end;
    return {
      full,
      text: whole ? full : full.slice(start, end),
      put: (result) => (whole ? result : full.slice(0, start) + result + full.slice(end)),
    };
  };

  const toTable = () => {
    const part = statementPart();
    if (!part.text.trim()) return;
    const result = parseMatchingTask(part.text);
    if (!result) {
      message.warning('Не удалось распознать структуру — попробуйте «Починить → Таблица с ИИ»');
      return;
    }
    apply({ statement_md: part.put(result) }, 'текст в таблицу');
    message.success('Таблица построена');
  };

  /** Работа с ИИ: ответ, пришедший после смены задачи, никому не показываем. */
  const askAi = async (work, failed) => {
    const opening = openingRef.current;
    const stale = () => openingRef.current !== opening;
    setRepairing(true);
    try {
      await work(stale);
    } catch (error) {
      if (!stale()) message.error(failed(error));
    } finally {
      setRepairing(false);
    }
  };

  const toTableAi = () => {
    const part = statementPart();
    if (!part.text.trim()) return undefined;
    return askAi(async (stale) => {
      const resp = await fetch(`${DEFINE_API_BASE}/parse-matching`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...aiHeaders() },
        body: JSON.stringify({ text: part.text }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const { markdown } = await resp.json();
      if (stale()) return;
      if ((form.getFieldValue('statement_md') || '') !== part.full) {
        message.warning('Условие изменили, пока ИИ отвечал: ваши правки оставлены. Запустите ещё раз.');
      } else if (!markdown) {
        message.warning('ИИ не смог распознать структуру задачи.');
      } else {
        apply({ statement_md: part.put(markdown) }, 'таблица с ИИ');
        message.success('Таблица построена с ИИ');
      }
    }, () => 'Ошибка при обращении к ИИ. Проверьте подключение.');
  };

  // Ответы собираем и подставляем разом: одна правка — одна отмена, а сбой на
  // полпути не оставляет задачу исправленной наполовину.
  const latexAi = () => askAi(async (stale) => {
    const sent = {};
    const fixed = {};
    for (const field of fields.filter((name) => name !== 'answer')) {
      const text = form.getFieldValue(field);
      if (!String(text || '').trim()) continue;
      sent[field] = text;
      const resp = await fetch(`${PDF_SERVICE_URL}/latex-fix`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...aiHeaders() },
        body: JSON.stringify({ text, role: field.replace('_md', '') }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error || `ответ сервера ${resp.status}`);
      }
      const data = await resp.json();
      if (stale()) return;
      if (data.text && data.text !== text) fixed[field] = data.text;
    }
    // Поле правили, пока ИИ отвечал, — набранное важнее его ответа.
    const busy = Object.keys(fixed).filter((field) => form.getFieldValue(field) !== sent[field]);
    busy.forEach((field) => delete fixed[field]);
    const count = Object.keys(fixed).length;
    if (count) apply(fixed, 'исправление LaTeX с ИИ');
    if (busy.length) message.warning('Текст изменили, пока ИИ отвечал: ваши правки оставлены. Запустите ещё раз.');
    else if (!count) message.info('ИИ не нашёл, что исправить');
    else message.success(`ИИ исправил полей: ${count}. Проверьте и сохраните задачу.`);
  }, (error) => `Не получилось исправить LaTeX, текст прежний: ${error.message}`);

  const withCriteria = fields.includes('criteria_md');
  const repairs = [
    {
      key: 'roots', label: 'Битые корни', hint: `Условие, ответ${withCriteria ? ', решение и критерии' : ' и решение'}. Мгновенно, без сети`,
      onClick: () => inserts.fixRootsIn(fields, `условие, ответ, решение${withCriteria ? ', критерии' : ''}`),
    },
    {
      key: 'table', label: 'Текст в таблицу', hint: 'Выделенное в условии или всё условие. Мгновенно, без сети', onClick: toTable,
    },
    aiEnabled && {
      key: 'table-ai', label: 'Таблица с ИИ', hint: 'Если обычный способ не распознал таблицу', onClick: toTableAi,
    },
    aiEnabled && !isNew && {
      key: 'latex-ai', label: 'Исправить LaTeX с ИИ', hint: withCriteria ? 'Условие, решение и критерии' : 'Условие и решение', onClick: latexAi,
    },
  ].filter(Boolean);

  return { repairs, repairing };
}
