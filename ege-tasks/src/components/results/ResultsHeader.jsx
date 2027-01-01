import { Button } from 'antd';
import { GroupChip } from '../workspace/ui/Chip';
import { isFinishedAttempt } from '../../utils/resultsExport';
import { plural } from '../../utils/todayDesk';
import { remediationPlan, remediationProgress } from '../../utils/remediationSetup';
import { sourceOf } from '../../utils/workResults';
import { dayText } from '../../utils/worksRows';
import ResultsMenu from './ResultsMenu';

const SOURCE = { scan: 'бланки', online: 'онлайн', both: 'бланки и онлайн' };

function volume({ variants, tasks, taskCount }) {
  if (!taskCount) return '';
  const numbers = variants.filter((v) => v != null);
  const count = `${taskCount} ${plural(taskCount, 'задание', 'задания', 'заданий')}`;
  if (numbers.length < 2) return count;
  const label = `${numbers.length} ${plural(numbers.length, 'вариант', 'варианта', 'вариантов')}`;
  const even = numbers.every((v) => (tasks.get(v)?.size || taskCount) === taskCount);
  return `${label}${even ? ` по ${taskCount} ${plural(taskCount, 'заданию', 'задания', 'заданий')}` : ''}`;
}

/** Шапка результатов: название (на своей странице), класс и урок, Excel и «Действия». */
export default function ResultsHeader({ title, extra, narrow, results, attempts, lessons, hermes, onExport, onRemediation, resultsVisible, ...menu }) {
  const groups = [...new Map(lessons.map(({ lesson }) => [lesson.group, lesson.expand?.group])).entries()].filter(([, g]) => g?.name);
  const when = lessons.length === 1 ? `урок ${dayText(lessons[0].lesson.date_plan)}`
    : lessons.length ? `${lessons.length} ${plural(lessons.length, 'урок', 'урока', 'уроков')}` : '';
  const about = [when, SOURCE[sourceOf(attempts)], volume(results)].filter(Boolean).join(' · ');
  const plan = remediationPlan(menu.sessions);
  const { done, total } = remediationProgress(results.rows);
  return (
    <div className="wr-hd">
      <div className="wr-hd-t">
        {title && <h1>{title}</h1>}
        <div className="wr-meta">
          {groups.map(([id, group]) => <GroupChip key={id} id={group} name={group.name} dot={false} />)}
          {about}
        </div>
      </div>
      <div className="wr-hd-r">
        {extra}
        {menu.canEdit && plan.eligible.length > 0 && (
          <Button className={`wr-rno-b${plan.available ? ' is-on' : ''}`} onClick={onRemediation}>
            Работа над ошибками{plan.available && total > 0 ? `: ${done.length} из ${total}` : ''}
          </Button>
        )}
        {hermes}
        <Button disabled={!attempts.some(isFinishedAttempt)} onClick={onExport}>Excel</Button>
        <ResultsMenu narrow={narrow} visible={resultsVisible} {...menu} />
      </div>
    </div>
  );
}
