import { Card, Result, Tabs, Tag, Typography } from 'antd';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
  getVisibleTaskGeneratorTopics, ORAL_GENERATOR_TOPIC, TASK_GENERATOR_CATALOG, TASK_GENERATORS,
} from '../utils/taskGeneratorCatalog';
import './TaskGeneratorCatalog.css';

const { Title, Paragraph } = Typography;
const { path, label } = TASK_GENERATOR_CATALOG;

function GeneratorLinks({ entries }) {
  return (
    <div className="task-generator-grid">
      {entries.map(entry => {
        const exam = entry.examNumber && `ЕГЭ база №${entry.examNumber}`;
        return (
          <Link
            className="task-generator-card"
            key={entry.path}
            to={entry.path}
            aria-label={exam ? `${entry.label}, ${exam}` : undefined}
          >
            <span>{entry.label}</span>
            {exam && <Tag color="blue">{exam}</Tag>}
          </Link>
        );
      })}
    </div>
  );
}

export default function TaskGeneratorCatalog() {
  const { hasSection } = useAuth();
  const [params, setParams] = useSearchParams();
  const topics = getVisibleTaskGeneratorTopics(hasSection);
  const active = topics.find(topic => topic.key === params.get('topic')) ?? topics[0];

  if (!active) return <Result status="403" title="Генератор задач недоступен" />;

  const oral = topics.find(topic => topic.key === ORAL_GENERATOR_TOPIC.key);
  const mixed = TASK_GENERATORS.ORAL_MIXED;
  const activeTab = active.tabs?.find(tab => tab.key === params.get('type')) ?? active.tabs?.[0];

  return (
    <div className="task-generator-catalog">
      <Title level={1}>{label}</Title>
      <Paragraph type="secondary">Выберите тему и тип заданий для тренировки или рабочего листа.</Paragraph>

      <div className="task-generator-shortcuts">
        {oral && (
          <Link to={`?topic=${oral.key}`} aria-current={active.key === oral.key ? 'page' : undefined}>
            {oral.label}
          </Link>
        )}
        {hasSection(mixed.section) && <Link to={mixed.path}>{mixed.label}</Link>}
      </div>

      <nav className="task-generator-grid task-generator-topics" aria-label="Темы генератора">
        {topics.filter(topic => topic !== oral).map(topic => (
          <Link
            className="task-generator-card"
            to={`${path}?topic=${topic.key}`}
            aria-current={active.key === topic.key ? 'page' : undefined}
            key={topic.key}
          >
            {topic.label}
          </Link>
        ))}
      </nav>

      <Card className="task-generator-results" title={active.label}>
        {activeTab ? (
          <Tabs
            activeKey={activeTab.key}
            onChange={type => setParams({ topic: active.key, type })}
            items={active.tabs.map(tab => ({
              key: tab.key,
              label: tab.label,
              children: <GeneratorLinks entries={tab.entries} />,
            }))}
          />
        ) : <GeneratorLinks entries={active.entries} />}
      </Card>
    </div>
  );
}
