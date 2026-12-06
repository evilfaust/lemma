import { FunctionOutlined } from '@ant-design/icons';
import { Link } from 'react-router-dom';
import { IRRATIONAL_GENERATOR, useIrrationalEquations } from '../hooks/useIrrationalEquations';
import {
  IRRATIONAL_EXAM, IRRATIONAL_GROUPS, IRRATIONAL_INSTRUCTION, IRRATIONAL_LABELS,
} from '../utils/oral/irrationalEquations';
import { parseExpectedAnswer } from '../utils/drillAnswer';
import { TrigCategoryGenerator } from './trig/TrigCategoryGenerator';

export default function IrrationalEquationsGenerator() {
  const hook = useIrrationalEquations();
  const tasks = hook.tasksData?.flat() || [];
  const numericAnswers = tasks.length > 0
    && tasks.every(task => parseExpectedAnswer(task.resultLatex)?.kind === 'num');

  return (
    <TrigCategoryGenerator
      hook={hook}
      generator={IRRATIONAL_GENERATOR}
      icon={<FunctionOutlined style={{ fontSize: 14 }} />}
      labels={IRRATIONAL_LABELS}
      groups={IRRATIONAL_GROUPS}
      badges={IRRATIONAL_EXAM}
      instruction={IRRATIONAL_INSTRUCTION}
      inputMode={numericAnswers}
      maxQuestions={30}
      extraSettings={() => (
        <div style={{ fontSize: 12 }}>
          <div>По демоверсиям ЕГЭ-2027: Б17 — база, №17. П7 — профиль, №7.</div>
          <Link to="/app/theory/articles/hn3k7u9ks24qwb3" target="_blank" rel="noopener">
            Теория и примеры решений ↗
          </Link>
        </div>
      )}
    />
  );
}
