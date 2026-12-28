import { useRef, useState } from 'react';
import { App, Button, Modal } from 'antd';
import { api } from '../../services/pocketbase';
import { remediationPlan, remediationProgress } from '../../utils/remediationSetup';

const names = (rows) => rows.map((r) => r.name).join(', ');

/** Работа над ошибками: открыть ученикам, кто сделал, закрыть. Рисовать, пока окно открыто. */
export default function RemediationDialog({ sessions, rows, canFixClass, onFixClass, onSaved, onClose }) {
  const { message } = App.useApp();
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const plan = remediationPlan(sessions);
  const { done, waiting, offline, total } = remediationProgress(rows);

  const write = async (patches, text) => {
    if (lock.current) return;
    lock.current = true;
    setSaving(true);
    const updated = [];
    try {
      for (const { id, patch } of patches) updated.push(await api.updateSession(id, patch));
      message.success(text);
    } catch (err) {
      console.error('Error saving remediation:', err);
      message.error(updated.length ? 'Изменились не все выдачи. Проверьте связь и нажмите ещё раз' : 'Не удалось сохранить. Проверьте связь и попробуйте ещё раз');
    }
    if (updated.length) onSaved(updated);
    lock.current = false;
    setSaving(false);
  };
  const open = () => write(plan.patches, 'Работа над ошибками открыта ученикам');
  const close = () => write(
    plan.eligible.filter((s) => s.allow_remediation).map((s) => ({ id: s.id, patch: { allow_remediation: false } })),
    'Работа над ошибками закрыта',
  );
  const extra = plan.opens || plan.reveals || plan.unlimits;

  return (
    <Modal open title="Работа над ошибками" onCancel={onClose} footer={null} width={540}>
      <div className="wr-rno">
        <p>Ученик один раз отвечает заново на задания, где ошибся. Верные ответы ему не показываются. Новый результат идёт в таблицу и журнал, первый сохраняется рядом.</p>

        {plan.available ? (
          <div className="wr-rno-on" role="status">
            <b>{total ? `Открыта ученикам. Сделали ${done.length} из ${total}` : 'Открыта ученикам. Ошибок пока ни у кого нет'}</b>
            <span>У ученика она на главной и на экране результата этой работы.</span>
          </div>
        ) : (
          <>
            {plan.on && <p className="wr-rno-warn">Включена, но ученикам сейчас недоступна.</p>}
            {extra && (
              <>
                <p>Вместе с ней:</p>
                <ul>
                  {plan.opens && <li>откроется приём ответов: кто ещё не сдал, тоже сможет отправить работу;</li>}
                  {plan.reveals && <li>ученики увидят свои результаты;</li>}
                  {plan.unlimits && <li>снимется истёкший строгий срок.</li>}
                </ul>
              </>
            )}
            {!plan.on && total + offline.length > 0 && <p>С ошибками сдали {total + offline.length} из {rows.length}.</p>}
          </>
        )}
        {done.length > 0 && <p><b>Сделали:</b> {names(done)}</p>}
        {plan.on && waiting.length > 0 && <p><b>Ещё не сделали:</b> {names(waiting)}</p>}
        {offline.length > 0 && <p className="wr-rno-dim">Бланк внесён без аккаунта, онлайн исправить не смогут: {names(offline)}</p>}

        <div className="wr-rno-acts">
          {!plan.available && <Button type="primary" loading={saving} onClick={open}>Открыть ученикам</Button>}
          {plan.eligible.some((s) => s.allow_remediation) && <Button disabled={saving} onClick={close}>Закрыть работу над ошибками</Button>}
        </div>

        {canFixClass && (
          <div className="wr-rno-alt">
            <span>Или дайте новые задачи, похожие на те, где класс ошибся.</span>
            <Button onClick={onFixClass}>Подобрать задачи…</Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
