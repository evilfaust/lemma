import { useEffect, useState } from 'react';
import { Alert, Button, Modal, Spin } from 'antd';
import { CheckCircleFilled, ExclamationCircleFilled, WarningFilled } from '@ant-design/icons';
import { api } from '../../../../shared/services/pocketbase';
import { checkReadiness, loadReadiness, volumeText } from './readiness';
import './readiness.css';

const SHOWN = 6;

function Names({ names }) {
  const [all, setAll] = useState(false);
  const shown = all ? names : names.slice(0, SHOWN);
  return (
    <div className="vr-names">
      {shown.join(', ')}
      {names.length > shown.length && <> <button type="button" onClick={() => setAll(true)}>и ещё {names.length - shown.length}</button></>}
    </div>
  );
}

/**
 * «Проверить» и «Выдать классу» — одно окно: что увидят ученики и что им
 * помешает. Выдать можно и с замечаниями: решает учитель.
 *
 * data — { campaign, students, programs, items, blocks }; onIssue — null, если уже выдано.
 */
export default function ReadinessModal({ open, data, issuing, onIssue, onAddPrograms, onClose }) {
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const { campaign, students, programs, items, blocks } = data;

  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    setState({ status: 'loading' });
    loadReadiness(api, { items, blocks })
      .then((found) => { if (alive) setState({ status: 'ready', found }); })
      .catch((error) => {
        console.error('Readiness load:', error);
        if (alive) setState({ status: 'failed' });
      });
    return () => { alive = false; };
  }, [open, items, blocks, attempt]);

  const result = open && state.status === 'ready' ? checkReadiness({ campaign, students, programs, items, blocks, ...state.found }) : null;
  const without = result?.problems.some((p) => p.key === 'without');

  return (
    <Modal
      open={open} onCancel={onClose} width={620} title={onIssue ? 'Выдать задание классу?' : 'Проверка задания'}
      footer={[
        <Button key="close" onClick={onClose}>{onIssue ? 'Отмена' : 'Закрыть'}</Button>,
        ...(onIssue ? [
          <Button key="issue" type="primary" loading={issuing} disabled={!campaign.group} onClick={onIssue}>Выдать</Button>,
        ] : []),
      ]}
    >
      {onIssue && <p className="vr-lead">Ученики сразу увидят общее задание и свои работы.</p>}
      {state.status === 'loading' && <div className="vr-state"><Spin /> <span>Проверяю работы, сроки и задачи…</span></div>}
      {state.status === 'failed' && (
        <Alert type="error" showIcon message="Проверить не удалось: работы не прочитались"
          action={<Button size="small" onClick={() => setAttempt((n) => n + 1)}>Повторить</Button>} />
      )}
      {result && (
        <>
          {!result.problems.length && <p className="vr-ok"><CheckCircleFilled /> Замечаний нет.</p>}
          <ul className="vr-list">
            {result.problems.map((p) => (
              <li key={p.key} className={`is-${p.tone}`}>
                {p.tone === 'rose' ? <ExclamationCircleFilled /> : <WarningFilled />}
                <div>
                  {p.text}{p.names && ` (${p.names.length})`}
                  {p.names && <Names names={p.names} />}
                  {p.key === 'without' && without && (
                    <Button size="small" onClick={onAddPrograms}>Открыть им задание</Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <p className="vr-volume">{volumeText(result.volume)}</p>
        </>
      )}
    </Modal>
  );
}
