import { CheckCircleOutlined, ClockCircleOutlined, CloseCircleOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { REPLY_KIND, groupStoryReplies, replyNextStep, replyStatusLabel } from '../../utils/storyReplies';
import './storyReplies.css';

const ICON = { correct: CheckCircleOutlined, incorrect: CloseCircleOutlined, clarify: QuestionCircleOutlined, pending: ClockCircleOutlined };

// Список ответов ученика, сгруппированный по сторис: статус, комментарий
// учителя и что можно сделать дальше. Эталон и решение не показываются.
export default function StoryReplyList({ items }) {
  return <div className="story-reply-list">{groupStoryReplies(items).map(group => <section key={group.story} className="story-reply-group" aria-label={`Сторис «${group.title}»`}>
    <header><h3>{group.title}</h3><span>{group.teacher_name}{group.open ? ' · идёт приём' : ' · завершена'}</span></header>
    {group.items.map(item => {
      const Icon = ICON[item.status] || ClockCircleOutlined;
      return <article key={item.id} className={`story-reply story-reply--${item.status}`}>
        <div className="story-reply-status"><Icon aria-hidden="true" /><b>{REPLY_KIND[item.kind]}: {replyStatusLabel(item)}</b></div>
        {item.kind === 'answer' && item.answer && <p className="story-reply-own">Твой ответ: {item.answer}</p>}
        {item.kind === 'solution' && <p className="story-reply-own">Фото решения: {item.photos_count}</p>}
        {item.feedback && <blockquote className="story-reply-feedback"><small>Комментарий учителя</small>{item.feedback}</blockquote>}
        {replyNextStep(item) && <p className="story-reply-next">{replyNextStep(item)}</p>}
      </article>;
    })}
  </section>)}</div>;
}
