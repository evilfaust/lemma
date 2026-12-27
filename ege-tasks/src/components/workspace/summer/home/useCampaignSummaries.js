import { useCallback, useEffect, useRef, useState } from 'react';
import { loadCampaignSummary } from '../campaignSummary';

const AT_ONCE = 3; // на задание — до пяти запросов, все разом PocketBase не нужны

/**
 * Сводки заданий по мере надобности: страница показывается сразу, цифры
 * подтягиваются. → { byId: { [id]: { status: 'ready'|'failed', data } }, retry(id) }
 */
export default function useCampaignSummaries(campaigns) {
  const [byId, setById] = useState({});
  const alive = useRef(false);
  const asked = useRef(new Set());
  const queue = useRef([]);
  const running = useRef(0);

  const pump = useCallback(() => {
    while (running.current < AT_ONCE && queue.current.length) {
      const campaign = queue.current.shift();
      running.current += 1;
      loadCampaignSummary(campaign)
        .then((data) => ({ status: 'ready', data }), () => ({ status: 'failed', data: null }))
        .then((entry) => {
          running.current -= 1;
          if (!alive.current) return;
          setById((prev) => ({ ...prev, [campaign.id]: entry }));
          pump();
        });
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  useEffect(() => {
    for (const c of campaigns) {
      if (asked.current.has(c.id)) continue;
      asked.current.add(c.id);
      queue.current.push(c);
    }
    pump();
  }, [campaigns, pump]);

  const retry = useCallback((campaign) => {
    setById(({ [campaign.id]: _, ...rest }) => rest);
    queue.current.push(campaign);
    pump();
  }, [pump]);

  return { byId, retry };
}
