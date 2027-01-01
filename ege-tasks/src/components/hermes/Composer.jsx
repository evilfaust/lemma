import { useState } from 'react';
import { Button, Input, Tag } from 'antd';
import { PaperClipOutlined } from '@ant-design/icons';
import { MAX_ATTACHMENTS, MAX_QUESTION } from '../../utils/hermesChat';
import useIsMobile from '../../hooks/useIsMobile';
import AttachModal from './AttachModal';
import { attachmentLabel } from './Conversation';

/** Поле вопроса. value — { text, files }: хранит страница, чтобы текст пережил переход между переписками. */
export default function Composer({ value, me, waiting, busy, onChange, onSend }) {
  const [picking, setPicking] = useState(false);
  const isMobile = useIsMobile();
  const { text, files } = value;
  const ready = text.trim() && !waiting && !busy;
  const onKeyDown = (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || isMobile) return;
    event.preventDefault();
    if (ready) onSend();
  };
  const attach = (file) => {
    if (!files.some((item) => item.id === file.id)) onChange({ text, files: [...files, file] });
  };
  return (
    <div className="hm-composer">
      {files.length > 0 && (
        <div className="hm-files">
          {files.map((item) => (
            <Tag key={item.id} closable onClose={() => onChange({ text, files: files.filter((file) => file.id !== item.id) })}>{attachmentLabel(item)}</Tag>
          ))}
        </div>
      )}
      <Input.TextArea
        value={text} maxLength={MAX_QUESTION} autoSize={{ minRows: 2, maxRows: 10 }} aria-label="Вопрос Гермесу"
        placeholder={isMobile ? 'Вопрос Гермесу' : 'Вопрос Гермесу. Enter — отправить, Shift+Enter — новая строка'}
        onChange={(event) => onChange({ text: event.target.value, files })} onKeyDown={onKeyDown}
      />
      <div className="hm-acts">
        <Button icon={<PaperClipOutlined />} disabled={files.length >= MAX_ATTACHMENTS} onClick={() => setPicking(true)}>Приложить</Button>
        <Button type="primary" loading={busy} disabled={!ready} onClick={onSend}>Отправить</Button>
      </div>
      <AttachModal open={picking} me={me} onClose={() => setPicking(false)} onPick={attach} />
    </div>
  );
}
