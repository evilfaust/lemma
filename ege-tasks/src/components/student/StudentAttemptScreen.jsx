import { useEffect, useState } from 'react';
import { Button, Modal, Spin, Typography } from 'antd';
import { CheckOutlined, CloudOutlined, SendOutlined, SyncOutlined } from '@ant-design/icons';
import { StudentTestProgress } from './StudentTestLayout';
import StudentDeadlineNotice from './StudentDeadlineNotice';
import { studentWorkTitle } from '../../utils/studentWorkTitle';
import { deadlineLabel } from '../../utils/studentHome';
import { formatTimeLeft, strictTimeLeft } from '../../utils/sessionDeadline';
import './studentAttemptScreen.css';

const { Title, Text } = Typography;
const DAY_MS = 86400000;
const HURRY_MS = 5 * 60000;

const SAVE = {
  saving: { icon: <SyncOutlined spin />, text: 'Сохраняем…' },
  saved: { icon: <CheckOutlined />, text: 'Ответы сохранены' },
  failed: { icon: <CloudOutlined />, text: 'Пока на этом устройстве', hint: 'Сохраним, когда появится связь' },
  // Приём закрыт — сервер больше не примет, обещать нечего.
  stuck: { icon: <CloudOutlined />, text: 'Последние ответы — на этом устройстве' },
};

/** Сохранены ли ответы. Пока ничего не вписано — пусто. */
function SaveState({ state, closed }) {
  const { icon, text, hint } = SAVE[closed && state === 'failed' ? 'stuck' : state] || {};
  return (
    <span className="sat-save-slot" role="status">
      {text && (
        <span className={`sat-save is-${state}`}>
          <i aria-hidden="true">{icon}</i>
          <span><b>{text}</b>{hint && <small>{hint}</small>}</span>
        </span>
      )}
    </span>
  );
}

/** Сколько осталось до строгого срока; у обычного срока счётчика нет. */
function TimeLeft({ session }) {
  const [, tick] = useState(0);
  const left = strictTimeLeft(session);
  const running = left !== null && left > 0;
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(() => tick(n => n + 1), 1000);
    return () => clearInterval(timer);
  }, [running]);
  if (!running) return null;
  return left > DAY_MS
    ? <span className="sat-time">Сдать до: {deadlineLabel(session.deadline)}</span>
    : <span className={`sat-time${left < HURRY_MS ? ' is-hurry' : ''}`} role="timer">Осталось {formatTimeLeft(left)}</span>;
}

/** Общий экран решения: шапка, ход, задания (children), состояние сохранения и сдача. */
export default function StudentAttemptScreen({ studentSession, solving, note = '', children }) {
  const { attempt, variant, tasks, session } = studentSession;
  const { answered, saveState, submitting, submit, timeUp } = solving;
  const [modal, modalContext] = Modal.useModal();
  const closed = session?.is_open === false;

  if (timeUp === 'over') return <StudentDeadlineNotice answered={answered} total={tasks.length} saved={saveState === 'saved'} />;
  if (timeUp === 'sending') {
    return (
      <div className="sat-sending" role="status">
        <Spin size="large" />
        <b>Время вышло</b>
        <span>Отправляем твои ответы — не закрывай страницу.</span>
      </div>
    );
  }
  if (!variant || !tasks.length) {
    return <div className="student-test"><Text type="danger">В этом варианте нет заданий. Скажи учителю.</Text></div>;
  }

  const confirm = () => modal.confirm({
    title: 'Отправить ответы?',
    content: `Вы ответили на ${answered} из ${tasks.length} вопросов.${note}`,
    okText: 'Отправить',
    cancelText: 'Вернуться',
    onOk: () => submit(),
  });

  return (
    <div className="student-test">
      {modalContext}
      <div className="student-test-header">
        <Title level={4} className="student-test-variant-title">Вариант {variant.number}</Title>
        <Text className="student-test-title">{studentWorkTitle(session)}</Text>
        <Text className="student-test-meta">
          {attempt.student_name}
          {attempt?.issueNumber ? ` · Выдача №${attempt.issueNumber}` : ''}
        </Text>
      </div>

      <StudentTestProgress answered={answered} total={tasks.length} />

      {children}

      <div className="submit-bar">
        {closed && <p className="sat-closed" role="alert">Учитель закрыл приём ответов. Отправить работу сейчас нельзя.</p>}
        <div className="sat-line">
          <SaveState state={saveState} closed={closed} />
          <TimeLeft session={session} />
        </div>
        <Button type="primary" size="large" block icon={<SendOutlined />} onClick={confirm} loading={submitting} disabled={closed}>
          Отправить ответы
        </Button>
      </div>
    </div>
  );
}
