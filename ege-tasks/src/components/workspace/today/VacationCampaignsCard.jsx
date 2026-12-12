import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import 'dayjs/locale/ru';
import { api } from '../../../shared/services/pocketbase';
import { useAuth } from '../../../contexts/AuthContext';
import { Chip, groupHex, SectionCard } from '../ui';
import { activeCampaigns, campaignRange, parseDate } from '../../../shared/utils/vacationProgram';
import { loadCampaignSummary } from '../summer/campaignSummary';
import { PACE } from '../summer/campaignProgress';

const fmt = (d) => dayjs(d).locale('ru').format('D MMM');

/**
 * «Каникулярные задания» на «Сегодня» (v3.9.551): выданные кампании, у
 * которых каникулы вот-вот начнутся, идут или только что кончились, — сдано
 * из скольких, кто отстаёт и кто не приступал. Нет таких кампаний — блока нет.
 */
export default function VacationCampaignsCard({ now = new Date() }) {
  const { hasSection } = useAuth();
  const navigate = useNavigate();
  const allowed = hasSection('summer');
  const [rows, setRows] = useState(null);

  useEffect(() => {
    if (!allowed) return undefined;
    let cancelled = false;
    (async () => {
      const list = activeCampaigns(await api.getCampaigns().catch(() => []), new Date());
      if (!list.length) { if (!cancelled) setRows([]); return; }
      const summaries = await Promise.all(list.map((c) => loadCampaignSummary(c).catch(() => null)));
      if (!cancelled) setRows(list.map((campaign, i) => ({ campaign, summary: summaries[i] })));
    })();
    return () => { cancelled = true; };
  }, [allowed]);

  if (!allowed || !rows?.length) return null;

  return (
    <SectionCard
      icon={<CalendarOutlined />}
      iconColor="var(--c-violet)"
      title="Каникулярные задания"
      actionLabel="Все →"
      onAction={() => navigate('/app/summer')}
      bodyClass="td-summer-body"
    >
      {rows.map(({ campaign, summary }) => (
        <CampaignRow
          key={campaign.id}
          campaign={campaign}
          summary={summary}
          now={now}
          onOpen={() => navigate(`/app/summer/campaign/${campaign.id}`)}
        />
      ))}
    </SectionCard>
  );
}

function CampaignRow({ campaign, summary, now, onOpen }) {
  const group = campaign.expand?.group;
  const hex = groupHex(group || campaign.group);
  const { startDate, endDate } = campaignRange(campaign);
  const start = parseDate(startDate);
  const totals = summary?.totals;
  const pct = totals?.works ? Math.round((totals.done / totals.works) * 100) : 0;
  // До начала каникул «отстают» и «не приступили» ещё ни о чём не говорят.
  const begun = !start || now >= start;
  const behind = begun ? totals?.pace?.[PACE.BEHIND] || 0 : 0;
  const notStarted = begun ? totals?.notStarted?.length || 0 : 0;
  // «Без программы» — только когда программы вообще собирали.
  const noPlan = totals?.withProgram ? totals.students - totals.withProgram : 0;

  let meta;
  if (!summary) meta = 'не удалось посчитать прогресс';
  else if (!totals.works) meta = 'работ пока нет — соберите программы или общее задание';
  else if (start && now < start) meta = `начнутся ${fmt(start)} · работ: ${totals.works}`;
  else meta = `сдано ${totals.done} из ${totals.works}`;

  return (
    <div
      className="td-summer"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === 'Enter') onOpen(); }}
    >
      <div className="td-summer__head">
        {group?.name && <Chip style={{ color: hex.base, background: hex.soft }}>{group.name}</Chip>}
        <span className="td-summer__title">{campaign.title}</span>
        {totals?.works > 0 && <span className="td-summer__pct" style={{ color: hex.base }}>{pct}%</span>}
      </div>
      {totals?.works > 0 && (
        <div className="td-summer__bar">
          <div className="td-summer__fill" style={{ width: `${pct}%`, background: hex.base }} />
        </div>
      )}
      <div className="td-summer__meta">
        {fmt(startDate)} – {fmt(endDate)} · {meta}
        {behind > 0 && <> · <span style={{ color: 'var(--c-rose)' }}>отстают {behind}</span></>}
        {notStarted > 0 && <> · <span style={{ color: '#B45309' }}>не приступили {notStarted}</span></>}
        {noPlan > 0 && <> · без программы {noPlan}</>}
      </div>
    </div>
  );
}
