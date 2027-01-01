import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Input, Modal, Segmented, Spin } from 'antd';
import { api } from '../../services/pocketbase';
import { ATTACHMENT_KINDS, findAttachments } from '../../utils/hermesChat';

const SHOWN = 60;
const LOADERS = {
  // Чужую запись сервер всё равно не примет — не предлагаем её и здесь.
  work: async (me) => (await api.getWorks({ strict: true })).filter((w) => !w.owner || w.owner === me)
    .map((w) => ({ id: w.id, title: w.title || 'Без названия', hint: w.class ? `${w.class} класс` : '' })),
  group: async () => (await api.getTeachingGroups()).map((g) => ({ id: g.id, title: g.name, hint: g.year || '' })),
  student: async (me) => (await api.getStudents()).filter((s) => !s.owner || s.owner === me)
    .map((s) => ({ id: s.id, title: s.name || s.username, hint: s.student_class || '' }))
    .sort((a, b) => a.title.localeCompare(b.title, 'ru')),
};

/** Что приложить к вопросу: работа, класс или ученик. */
export default function AttachModal({ open, me, onClose, onPick }) {
  const [kind, setKind] = useState('work');
  const [query, setQuery] = useState('');
  const [lists, setLists] = useState({});
  const [failed, setFailed] = useState(false);
  const items = lists[kind];

  useEffect(() => {
    if (!open || items || failed) return undefined;
    let on = true;
    LOADERS[kind](me).then((list) => { if (on) setLists((prev) => ({ ...prev, [kind]: list })); })
      .catch(() => { if (on) setFailed(true); });
    return () => { on = false; };
  }, [open, kind, items, failed, me]);

  const found = useMemo(() => findAttachments(items || [], query), [items, query]);
  const pick = (item) => { onPick({ type: kind, id: item.id, title: item.title }); setQuery(''); onClose(); };

  return (
    <Modal open={open} onCancel={onClose} footer={null} title="Приложить к вопросу" width={560}>
      <div className="hm-attach">
        <Segmented
          block value={kind} onChange={(value) => { setKind(value); setFailed(false); }}
          options={Object.entries(ATTACHMENT_KINDS).map(([value, label]) => ({ value, label }))}
        />
        <Input allowClear value={query} placeholder="Поиск по названию" aria-label="Поиск по названию" onChange={(e) => setQuery(e.target.value)} />
        {failed ? (
          <Alert type="warning" showIcon message="Список не загрузился." action={<Button size="small" onClick={() => setFailed(false)}>Повторить</Button>} />
        ) : !items ? <div className="hm-center"><Spin /></div> : (
          <div className="hm-attach-list">
            {found.slice(0, SHOWN).map((item) => (
              <button type="button" key={item.id} onClick={() => pick(item)}>
                <span>{item.title}</span>{item.hint && <small>{item.hint}</small>}
              </button>
            ))}
            {!found.length && <p className="hm-dim">Ничего не нашлось.</p>}
            {found.length > SHOWN && <p className="hm-dim">Показаны первые {SHOWN} из {found.length}. Уточните поиск.</p>}
          </div>
        )}
      </div>
    </Modal>
  );
}
