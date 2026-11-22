import { useEffect, useState } from 'react';
import { Alert, Select, Spin } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import { generatorsForTopic } from '../../../utils/egeBaseGeneratedTasks';
import { dailyError } from '../../../utils/dailyTests';

export default function DailyGeneratorConfig({ work, config, onChange }) {
  const [spec, setSpec] = useState(null), [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false; setSpec(null); setError('');
    if (work) api.getDailyTestTemplate(work).then(value => { if (!cancelled) setSpec(value); }).catch(err => { if (!cancelled) setError(dailyError(err)); });
    return () => { cancelled = true; };
  }, [work]);
  if (!work) return <p>Выберите работу-образец.</p>;
  if (error) return <Alert type="error" message={error} />;
  if (!spec) return <Spin />;
  return <div className="edt-draft-fields">{spec.topics.map(topic => {
    const choices = generatorsForTopic(topic, spec.subtopics);
    return <label key={topic.id}>№{topic.ege_number}<Select aria-label={`Источник задания ${topic.ege_number}`} value={config[topic.ege_number] || 'bank'}
      onChange={value => onChange({ ...config, [topic.ege_number]: value })}
      options={[{ value: 'bank', label: 'Из банка' }, ...choices.map(g => ({ value: g.id, label: g.label }))]} /></label>;
  })}</div>;
}
