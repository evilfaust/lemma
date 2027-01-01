import { memo, useEffect, useRef, useState } from 'react';
import { Alert, Button, Spin, Tag } from 'antd';
import { ATTACHMENT_KINDS, isOffline, waitedFor, waitingReply } from '../../utils/hermesChat';
import MathRenderer from '../MathRenderer';
import WorkDraft from './WorkDraft';

export const attachmentLabel = (item) => `${ATTACHMENT_KINDS[item.type]}: ${item.title}`;

function Waiting({ message, offline, busy, onStop }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="hm-msg is-hermes">
      {offline ? (
        <Alert type="warning" showIcon message="Гермес не выходит на связь" description="Вопрос сохранён. Он ответит, когда появится." />
      ) : (
        <div className="hm-wait"><Spin size="small" /> <span role="status">Гермес отвечает</span> <span>{waitedFor(message)}</span></div>
      )}
      <Button size="small" disabled={busy} onClick={onStop}>Остановить</Button>
    </div>
  );
}

// Формулы и чертежи тяжёлые: пока опрашиваем сервер, старые сообщения не перерисовываем.
const Message = memo(({ message, last, busy, onRetry, onAccept }) => {
  if (message.role === 'user') {
    return (
      <div className="hm-msg is-teacher">
        <div className="hm-question">{message.text}</div>
        {message.attachments.length > 0 && (
          <div className="hm-files">{message.attachments.map((item) => <Tag key={item.id}>{attachmentLabel(item)}</Tag>)}</div>
        )}
      </div>
    );
  }
  const retry = last && <Button size="small" disabled={busy} onClick={onRetry}>Спросить ещё раз</Button>;
  return (
    <div className="hm-msg is-hermes">
      {message.status === 'failed' && <Alert type="warning" showIcon message={message.error || 'Гермес не смог ответить.'} action={retry} />}
      {message.status === 'stopped' && <p className="hm-dim">Ответ остановлен. {retry}</p>}
      {message.text && <div className="hm-answer"><MathRenderer text={message.text} /></div>}
      {message.drafts.map((draft, index) => (
        // eslint-disable-next-line react/no-array-index-key
        <WorkDraft key={index} draft={draft} busy={busy} onAccept={(body) => onAccept({ message: message.id, draft: index, ...body })} />
      ))}
    </div>
  );
}, (a, b) => a.last === b.last && a.busy === b.busy && a.onRetry === b.onRetry && a.onAccept === b.onAccept
  && JSON.stringify(a.message) === JSON.stringify(b.message));

/** Сообщения переписки; новый вопрос и новый ответ прокручиваются в видимую область. */
export default function Conversation({ data, busy, onStop, onRetry, onAccept }) {
  const end = useRef(null);
  const { messages } = data;
  const waiting = waitingReply(messages);
  const last = messages[messages.length - 1];
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'end' }); }, [data.chat.id, last?.id, last?.status]);
  return (
    <div className="hm-messages">
      {messages.filter((message) => message !== waiting).map((message) => (
        <Message key={message.id} message={message} last={message === last} busy={busy} onRetry={onRetry} onAccept={onAccept} />
      ))}
      {waiting && <Waiting message={waiting} offline={isOffline(data)} busy={busy} onStop={onStop} />}
      <div ref={end} />
    </div>
  );
}
