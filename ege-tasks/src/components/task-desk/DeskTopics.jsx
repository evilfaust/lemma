import { Select } from 'antd';
import { EXAM_TYPE_OPTIONS } from '../../utils/examTypes';
import { shortTopicTitle } from '../../utils/topicLabel';

const number = (n) => (n || 0).toLocaleString('ru-RU');
const nameOf = (topic) => `${shortTopicTitle(topic.title)}${topic.archived ? ' (архив)' : ''}`;
const sum = (map) => [...map.values()].reduce((a, b) => a + b, 0);

/**
 * Темы слева: экзамен, его темы с числом подходящих задач, у выбранной —
 * подтемы. Пока ищут словами, здесь темы всего банка, где что-то нашлось.
 */
export default function DeskTopics({ view, onChange, topics, subtopics, found, wide, compact }) {
  const shown = topics.filter((topic) => (wide || view.exam === 'all' ? found.topics.get(topic.id) || topic.id === view.topic
    : topic.exam === view.exam && (!topic.archived || found.topics.get(topic.id))));
  const pick = (topic, sub = '') => onChange({ ...view, topic, sub, noTopic: false });
  const all = wide || view.exam === 'all' ? sum(found.topics) : found.exams.get(view.exam);
  const subs = view.topic ? subtopics.filter((sub) => sub.topic === view.topic && (found.subs.get(sub.id) || sub.id === view.sub))
    .sort((a, b) => (a.order || 0) - (b.order || 0)) : [];
  const exam = !wide && (
    <Select className="td-exam" aria-label="Экзамен" value={view.exam} popupMatchSelectWidth={false}
      onChange={(value) => onChange({ ...view, exam: value, topic: '', sub: '' })}
      options={[...EXAM_TYPE_OPTIONS, { value: 'all', label: 'Весь банк' }]} />
  );

  if (compact) {
    const option = (value, label, n) => ({ value, label: `${label} · ${number(n)}` });
    return (
      <div className="td-topics is-compact">
        {exam}
        <Select aria-label="Тема" value={view.sub ? `sub:${view.sub}` : view.topic} onChange={(value) => (
          value.startsWith('sub:') ? pick(view.topic, value.slice(4)) : pick(value))}
          options={[option('', 'Все темы', all), ...shown.flatMap((topic) => [
            option(topic.id, [topic.prefix, nameOf(topic)].filter(Boolean).join(' '), found.topics.get(topic.id)),
            ...(topic.id === view.topic ? subs.map((sub) => option(`sub:${sub.id}`, `\u2003${sub.name || sub.title}`, found.subs.get(sub.id))) : []),
          ])]} />
      </div>
    );
  }

  const item = (key, label, n, { current, onClick, prefix = '', className = '' }) => (
    <button key={key} type="button" className={`td-topic ${className}`} aria-current={current} onClick={onClick}>
      {prefix && <i>{prefix}</i>}<span>{label}</span><em>{number(n)}</em>
    </button>
  );
  return (
    <nav className="td-topics" aria-label="Темы">
      {exam}
      {item('', 'Все темы', all, { current: !view.topic, onClick: () => pick('') })}
      {shown.map((topic) => [
        item(topic.id, nameOf(topic), found.topics.get(topic.id), {
          prefix: topic.prefix, current: topic.id === view.topic && !view.sub, onClick: () => pick(topic.id),
        }),
        ...(topic.id === view.topic ? subs.map((sub) => item(sub.id, sub.name || sub.title, found.subs.get(sub.id), {
          className: 'is-sub', current: sub.id === view.sub, onClick: () => pick(topic.id, sub.id),
        })) : []),
      ])}
    </nav>
  );
}
