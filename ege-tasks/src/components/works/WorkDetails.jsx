import { lazy, Suspense } from 'react';
import { Empty, Select, Spin, Tabs } from 'antd';
import WorkLessonLinks from '../worksheet/WorkLessonLinks';
import { dayText, volumeText } from '../../utils/worksRows';
import { getWorkFolderPath, workFolderLabel } from '../../utils/workFolders';

const SessionPanel = lazy(() => import('../worksheet/SessionPanel'));
const ResultWorkspace = lazy(() => import('../results/ResultWorkspace'));
const WorkShowPanel = lazy(() => import('../worksheet/WorkShowPanel'));
const WorkVariantsPreview = lazy(() => import('../worksheet/WorkVariantsPreview'));

/**
 * Раскрытая работа. Просмотр ничего не создаёт: выдача — только кнопкой
 * «Открыть приём» или когда работу добавляют к уроку.
 *
 * view: { tab, pick } — вкладка; pick — сразу спросить, к какому уроку.
 */
export default function WorkDetails({
  work, stats, sessions, view, canEdit, version, sessionId,
  onTab, onSession, onWorkChange, onSessionChange, onSessionOpened, onLessonsChange,
}) {
  // Пока список выдач грузится — последняя из сводки.
  const list = sessions || (stats?.session ? [stats.session] : []);
  const current = list.some(s => s.id === sessionId) ? sessionId : list[0]?.id || null;
  const folder = workFolderLabel(getWorkFolderPath(work));
  const about = [
    `Создана ${dayText(work.created)}`,
    volumeText(stats?.fate),
    Number(work.time_limit) > 0 && `время — ${Number(work.time_limit)} мин`,
    folder && `папка «${folder}»`,
    work.visibility === 'shared' && 'видна коллегам',
  ].filter(Boolean).join(' · ');

  return (
    <div className="wm-details">
      <div className="wm-details-about">{about}</div>
      <WorkLessonLinks workId={work.id} workTitle={work.title} pick={view.pick}
        onWorkChange={onWorkChange} onSessionOpened={onSessionOpened} onLinksChange={onLessonsChange} />
      <Suspense fallback={<div className="wm-wait"><Spin /></div>}>
        <Tabs activeKey={view.tab} onChange={onTab} items={[
          {
            key: 'session', label: 'Выдача',
            children: <SessionPanel workId={work.id} defaultTitle={work.title} version={version} onSessionChange={onSessionChange} />,
          },
          {
            key: 'results', label: `Результаты${stats?.attempts > 0 ? ` · ${stats.attempts}` : ''}`,
            children: current ? (
              <>
                {list.length > 1 && (
                  <div className="wm-details-sessions">
                    <Select size="small" aria-label="Выдача" value={current} onChange={onSession}
                      options={list.map((s, i) => ({
                        value: s.id,
                        label: `Выдача ${list.length - i} — ${new Date(s.created).toLocaleDateString('ru-RU')}${s.is_open ? ' · приём открыт' : ''}`,
                      }))} />
                  </div>
                )}
                <ResultWorkspace key={current} sessionId={current} />
              </>
            ) : <Empty description="Работа ещё не выдана — результатов нет" />,
          },
          { key: 'variants', label: 'Варианты', children: <WorkVariantsPreview workId={work.id} /> },
          { key: 'show', label: 'Показ условий', children: <WorkShowPanel work={work} canEdit={canEdit} onChange={onWorkChange} /> },
        ]} />
      </Suspense>
    </div>
  );
}
