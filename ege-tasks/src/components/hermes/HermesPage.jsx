import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { Alert, App, Button, Popconfirm, Spin, Typography } from 'antd';
import { ArrowLeftOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { api } from '../../services/pocketbase';
import { useAuth } from '../../contexts/AuthContext';
import { useHermesChat, useHermesOverview } from '../../hooks/useHermesChat';
import useIsMobile from '../../hooks/useIsMobile';
import { jobStatus, waitingReply } from '../../utils/hermesChat';
import Composer from './Composer';
import Conversation from './Conversation';
import './hermes.css';

const NEW = 'new';
const EMPTY = { text: '', files: [] };
const EXAMPLES = [
  'Какие темы хуже всего даются 11 классу? На чём это основано?',
  'Кто из класса не сдал последнюю работу?',
  'Собери работу из 6 задач на логарифмы для базы, два варианта',
];

function ChatList({ data, current, onOpen }) {
  return (
    <nav className="hm-list" aria-label="Переписки с Гермесом">
      <Button block icon={<PlusOutlined />} onClick={() => onOpen(NEW)}>Новая переписка</Button>
      {data.chats.map((chat) => (
        <button
          type="button" key={chat.id} className={`hm-item${chat.id === current ? ' is-on' : ''}`}
          aria-current={chat.id === current ? 'page' : undefined} onClick={() => onOpen(chat.id)}
        >
          <span>{chat.title}</span>
          {chat.busy ? <small>отвечает…</small> : chat.unread && chat.id !== current && <small className="is-new">новый ответ</small>}
        </button>
      ))}
      {data.jobs.length > 0 && (
        <>
          <h3>Работа над ошибками</h3>
          {data.jobs.map((job) => (
            <Link key={job.id} className="hm-item" to={`/app/works/${job.work}/results`}>
              <span>{job.title}</span><small>{jobStatus(job)}</small>
            </Link>
          ))}
        </>
      )}
    </nav>
  );
}

function Welcome({ onExample }) {
  return (
    <div className="hm-welcome">
      <h2>О чём спросить Гермеса</h2>
      <p>Он читает классы, работы, результаты, журнал и банк задач и может собрать черновик работы. Выдать работу или поставить отметку он отсюда не может.</p>
      {EXAMPLES.map((text) => <button type="button" key={text} onClick={() => onExample(text)}>{text}</button>)}
      <p className="hm-dim">Вопросы и то, что Гермес прочитает в Lemma, уходят в OpenAI, в том числе имена и результаты учеников.</p>
    </div>
  );
}

/** Раздел «Гермес»: переписка, черновики работ и список поручений. Доступ решает сервер. */
export default function HermesPage() {
  const { message } = App.useApp();
  const { teacher } = useAuth();
  const isMobile = useIsMobile();
  const [params, setParams] = useSearchParams();
  const asked = params.get('chat') || '';
  const id = asked === NEW ? '' : asked;
  const overview = useHermesOverview();
  const { data, failed, put, reload } = useHermesChat(id);
  const [inputs, setInputs] = useState({});
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const place = useRef(asked);
  place.current = asked;

  const slot = id || NEW;
  const input = inputs[slot] || EMPTY;
  const setInput = (value) => setInputs((prev) => ({ ...prev, [slot]: value }));
  const open = (chat) => setParams(chat ? { chat } : {});

  const { reload: reloadList } = overview;
  // Ответ пришёл — обновить и отметку в списке.
  const waiting = !!waitingReply(data?.messages);
  const waited = useRef(false);
  useEffect(() => {
    if (waited.current && !waiting) reloadList();
    waited.current = waiting;
  }, [waiting, reloadList]);
  const run = useCallback(async (action, failText, done) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    const from = place.current;
    try {
      const result = await action();
      // Пока ждали, могли открыть другую переписку: её экран не подменяем.
      if (place.current === from) done(result);
      reloadList();
    } catch (error) {
      message.error([400, 403, 404].includes(error?.status) && error.response?.message ? error.response.message : failText);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, [message, reloadList]);

  const send = () => run(
    async () => {
      const result = await api.sendHermesMessage({ chat: id || undefined, text: input.text.trim(), attachments: input.files.map(({ type, id: file }) => ({ type, id: file })) });
      setInputs((prev) => ({ ...prev, [slot]: EMPTY }));
      return result;
    },
    'Вопрос не отправлен. Проверьте связь.',
    (result) => { put(result); if (!id) setParams({ chat: result.chat.id }, { replace: true }); },
  );
  const stop = () => run(() => api.stopHermes(id), 'Не удалось остановить. Проверьте связь.', put);
  const retry = useCallback(() => run(() => api.retryHermes(id), 'Вопрос не отправлен. Проверьте связь.', put), [run, id, put]);
  const accept = useCallback((body) => run(() => api.acceptHermesDraft(id, body), 'Не удалось создать работу. Проверьте связь и нажмите ещё раз.', put), [run, id, put]);
  const rename = (title) => {
    if (title.trim() && title.trim() !== data.chat.title) run(() => api.renameHermesChat(id, title.trim()), 'Не удалось переименовать. Проверьте связь.', put);
  };
  const remove = () => run(() => api.removeHermesChat(id), 'Не удалось удалить. Проверьте связь.', () => open(isMobile ? '' : NEW));

  if (!overview.data) {
    return overview.failed
      ? <div className="hm-center"><Alert type="warning" showIcon message="Раздел не загрузился." action={<Button size="small" onClick={reloadList}>Повторить</Button>} /></div>
      : <div className="hm-center"><Spin /></div>;
  }
  if (!overview.data.available) return <Navigate to="/app/today" replace />;

  const showList = !isMobile || !asked;
  const showTalk = !isMobile || !!asked;
  return (
    <div className="hm-page">
      {showList && <ChatList data={overview.data} current={id} onOpen={open} />}
      {showTalk && (
        <section className="hm-talk">
          {(isMobile || id) && (
            <header className="hm-head">
              {isMobile && <Button type="text" icon={<ArrowLeftOutlined />} aria-label="Все переписки" onClick={() => open('')} />}
              {data && (
                <>
                  <Typography.Text strong editable={{ text: data.chat.title, tooltip: 'Переименовать', maxLength: 200, onChange: rename }}>{data.chat.title}</Typography.Text>
                  <Popconfirm title="Удалить переписку?" description="Созданные работы останутся." okText="Удалить" cancelText="Отмена" onConfirm={remove}>
                    <Button type="text" icon={<DeleteOutlined />} disabled={busy} aria-label="Удалить переписку" />
                  </Popconfirm>
                </>
              )}
            </header>
          )}
          <div className="hm-scroll">
            {failed && (
              <Alert
                type="warning" showIcon message={failed === 'missing' ? 'Переписка не найдена.' : 'Нет связи. Показано то, что загрузилось раньше.'}
                action={failed === 'missing' ? undefined : <Button size="small" onClick={reload}>Повторить</Button>}
              />
            )}
            {!id && <Welcome onExample={(text) => setInput({ ...input, text })} />}
            {id && !data && !failed && <div className="hm-center"><Spin /></div>}
            {data && <Conversation key={id} data={data} busy={busy} onStop={stop} onRetry={retry} onAccept={accept} />}
          </div>
          {(!id || data) && (
            <Composer key={slot} value={input} me={teacher?.id} waiting={waiting} busy={busy} onChange={setInput} onSend={send} />
          )}
        </section>
      )}
    </div>
  );
}
