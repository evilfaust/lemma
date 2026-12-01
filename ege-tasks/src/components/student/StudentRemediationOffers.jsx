import { useState } from 'react';
import { Button } from 'antd';
import { remediationLink } from '../../utils/remediationAvailability';
import { studentWorkTitle } from '../../utils/studentWorkTitle';
import './remediationOffers.css';

export default function StudentRemediationOffers({ attempts, error, loading, retry }) {
  const [expanded, setExpanded] = useState(false);
  if (loading || (!attempts.length && !error)) return null;
  return <section className="sh-section remediation-offers" aria-labelledby="remediation-offers-title">
    <div className="sh-section-head">
      <h2 id="remediation-offers-title" className="sh-section-title">Работа над ошибками{attempts.length ? ` · ${attempts.length}` : ''}</h2>
    </div>
    {error ? <div className="sh-card remediation-offer" role="status">
      <p>Не удалось проверить доступность работы над ошибками.</p>
      <Button onClick={retry}>Повторить загрузку</Button>
    </div> : <>
      {(expanded ? attempts : attempts.slice(0, 3)).map(attempt => <article key={attempt.id} className="sh-card remediation-offer">
        <div className="remediation-offer-status">Доступна работа над ошибками</div>
        <h3>{studentWorkTitle(attempt.expand?.session)}</h3>
        <p>Учитель открыл возможность исправить ошибки в сданной работе.</p>
        <div className="remediation-offer-meta">Сдано {new Date(attempt.submitted_at || attempt.created).toLocaleDateString('ru-RU')}</div>
        <Button size="large" type="primary" href={remediationLink(attempt)} aria-label={`Исправить ошибки: ${studentWorkTitle(attempt.expand?.session)}`}>Исправить ошибки</Button>
      </article>)}
      {attempts.length > 3 && <Button size="large" block aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
        {expanded ? 'Свернуть список' : `Все работы над ошибками · ${attempts.length}`}
      </Button>}
    </>}
  </section>;
}
