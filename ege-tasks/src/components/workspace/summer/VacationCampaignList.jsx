import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, App, Button, Space, Spin } from 'antd';
import { CalendarOutlined, DownOutlined, PlusOutlined, RightOutlined, UserOutlined } from '@ant-design/icons';
import { api } from '../../../shared/services/pocketbase';
import { WorkspacePageHeader, EmptyState } from '../ui';
import { buildGroupLineage } from '../../../utils/yearRollover';
import { useAuth } from '../../../contexts/AuthContext';
import CampaignRow from './home/CampaignRow';
import DeleteCampaignModal from './home/DeleteCampaignModal';
import NewCampaignModal from './home/NewCampaignModal';
import useCampaignSummaries from './home/useCampaignSummaries';
import { changeCampaignStatus } from './home/campaignActions';
import { homeSections } from './home/homeModel';
import './home/vacationHome.css';

const DONE_TEXT = {
  issued: 'Задание выдано классу',
  draft: 'Задание снова в черновике, ученики его не видят',
  archived: 'Задание в архиве, ученики его не видят',
};

/**
 * Главная «Каникулярных заданий» (v3.9.633): что идёт сейчас, что ещё готовится
 * и что позади. Правила разделов, статусов и предупреждений — `home/homeModel.js`.
 */
export default function VacationCampaignList() {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const { canDelete } = useAuth();
  const [campaigns, setCampaigns] = useState(null); // null — ещё не прочитаны
  const [groups, setGroups] = useState([]);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(null);   // { base? } — окно нового задания
  const [toDelete, setToDelete] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [pastOpen, setPastOpen] = useState(null);   // null — решает openPast

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [c, g] = await Promise.all([api.getCampaigns({ strict: true }), api.getTeachingGroups({ allYears: true })]);
      setGroups(g);
      setCampaigns(c);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const sections = useMemo(() => homeSections(campaigns || []), [campaigns]);
  const showPast = pastOpen ?? sections.openPast;

  // Прошедшие считаем, только когда их раскрыли.
  const wanted = useMemo(() => [
    ...sections.now, ...sections.next, ...(showPast ? sections.past.flatMap((y) => y.rows) : []),
  ].map((r) => r.campaign), [sections, showPast]);
  const { byId, retry } = useCampaignSummaries(wanted);

  // Класс после перевода на новый учебный год — это новая запись группы
  // (`prev_group` ведёт на прошлогоднюю). Кампания остаётся на старой, поэтому
  // показываем, где эти ребята учатся сейчас.
  const successorOf = useCallback(
    (groupId) => (groupId ? buildGroupLineage(groups, groupId).descendants.at(-1) || null : null),
    [groups],
  );

  const changeStatus = async (row, status) => {
    setBusyId(row.id);
    try {
      const { campaign, sessionsFailed } = await changeCampaignStatus(api, row.id, status);
      // Раздел «Прошедшие» не должен схлопнуться под рукой.
      setPastOpen(showPast);
      setCampaigns((list) => list.map((c) => (c.id === campaign.id ? campaign : c)));
      if (sessionsFailed) {
        message.warning('Статус сохранён, но часть общих работ не переназначилась — проверьте «Тесты группы» в карточке класса');
      } else message.success(DONE_TEXT[status]);
    } catch {
      message.error('Не удалось изменить статус');
    } finally {
      setBusyId(null);
    }
  };

  const renderRow = (row, compact = false) => (
    <CampaignRow
      key={row.id} row={row} compact={compact}
      successor={successorOf(row.campaign.group)} entry={byId[row.id]}
      canDelete={canDelete} busy={busyId === row.id}
      onStatus={changeStatus} onRetry={retry}
      onCopy={(base) => setCreating({ base })} onDelete={setToDelete}
    />
  );

  return (
    <div className="vh-page">
      <WorkspacePageHeader
        accent="violet"
        icon={<CalendarOutlined />}
        title="Каникулярные задания"
        subtitle="Общее задание классу и личные работы ученикам на каникулы"
        extra={(
          <Space wrap>
            <Button icon={<UserOutlined />} onClick={() => navigate('/app/summer/individual')}>Одному ученику</Button>
            <Button type="primary" icon={<PlusOutlined />} disabled={!campaigns} onClick={() => setCreating({})}>
              Новое задание
            </Button>
          </Space>
        )}
      />

      {failed ? (
        <Alert type="error" showIcon message="Не удалось загрузить задания"
          action={<Button size="small" onClick={load}>Повторить</Button>} />
      ) : !campaigns ? (
        <div style={{ textAlign: 'center', padding: 48 }}><Spin /></div>
      ) : campaigns.length === 0 ? (
        <EmptyState
          title="Заданий пока нет"
          description="Выберите класс и даты каникул — появится черновик, который можно наполнить и выдать."
          cta="Новое задание" ctaIcon={<PlusOutlined />} onCta={() => setCreating({})}
        />
      ) : (
        <>
          {sections.now.length > 0 && (
            <section className="vh-section">
              <h2 className="vh-section__title">Идут сейчас</h2>
              {sections.now.map((r) => renderRow(r))}
            </section>
          )}
          {sections.next.length > 0 && (
            <section className="vh-section">
              <h2 className="vh-section__title">Готовятся</h2>
              {sections.next.map((r) => renderRow(r))}
            </section>
          )}
          {sections.pastCount > 0 && (
            <section className="vh-section">
              <h2 className="vh-section__title">
                <button type="button" className="vh-section__toggle" aria-expanded={showPast} onClick={() => setPastOpen(!showPast)}>
                  {showPast ? <DownOutlined /> : <RightOutlined />} Архив и прошедшие ({sections.pastCount})
                </button>
              </h2>
              {showPast && sections.past.map(({ year, rows }) => (
                <div key={year} className="vh-year">
                  <h3 className="vh-year__title">{year}</h3>
                  <div className="vh-list">{rows.map((r) => renderRow(r, true))}</div>
                </div>
              ))}
            </section>
          )}
        </>
      )}

      <DeleteCampaignModal
        campaign={toDelete}
        onClose={() => setToDelete(null)}
        onDeleted={(id) => {
          setToDelete(null);
          setPastOpen(showPast);
          setCampaigns((list) => list.filter((c) => c.id !== id));
        }}
      />
      {creating && (
        <NewCampaignModal
          start={creating} campaigns={campaigns} groups={groups}
          onClose={() => setCreating(null)}
          onCreated={(rec) => navigate(`/app/summer/campaign/${rec.id}`)}
        />
      )}
    </div>
  );
}
