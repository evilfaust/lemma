import StudentDeadlineNotice from './StudentDeadlineNotice';
import { useState } from 'react';
import dayjs from 'dayjs';
import { Button, Result } from 'antd';
import { StopOutlined, RocketOutlined, ClockCircleOutlined, FileTextOutlined } from '@ant-design/icons';
import { api } from '../../services/pocketbase';
import { studentWorkTitle } from '../../utils/studentWorkTitle';
import { deadlineLabel } from '../../utils/studentHome';
import { withoutOwnName } from '../../shared/utils/personalTitle';
import StudentAvatar from '../students/StudentAvatar';
import LemMascot from './LemMascot';
import { startMood } from '../../utils/lemMascot';
import './studentEntry.css';

/**
 * Страница подтверждения входа ученика: что за работа, кто решает, срок — и «Начать».
 */
const StudentEntryPage = ({ studentSession }) => {
  const { session, loading, error, startAttempt } = studentSession;
  const [starting, setStarting] = useState(false);

  const student = api.getAuthStudent();
  const studentName = student?.name || 'Студент';

  const handleStart = async () => {
    setStarting(true);
    await startAttempt(studentName);
    setStarting(false);
  };

  if (loading) {
    return (
      <div className="student-entry" role="status" aria-label="Загружаем работу">
        <div className="se-card se-card--skeleton">
          <div className="se-skel se-skel--chip" />
          <div className="se-skel se-skel--title" />
          <div className="se-skel se-skel--line" />
          <div className="se-skel se-skel--row" />
          <div className="se-skel se-skel--btn" />
        </div>
      </div>
    );
  }

  if (error || !session) {
    return (
      <Result
        status="error"
        title="Работа не открылась"
        subTitle={error || 'Работа не найдена. Проверь ссылку.'}
        extra={<Button type="primary" size="large" onClick={studentSession.reload}>Повторить</Button>}
      />
    );
  }

  if (studentSession.deadlineExpired) return <StudentDeadlineNotice />;

  // Приём закрыт только при явном false.
  // Если поле не пришло (undefined/null), не показываем ложное "закрыто".
  if (session.is_open === false) {
    return (
      <Result
        status="error"
        icon={<StopOutlined />}
        title="Приём ответов закрыт"
        subTitle="Учитель закрыл приём работ. Обратитесь к учителю, если считаете, что это ошибка."
      />
    );
  }

  const studentTitle = studentWorkTitle(session, 'Самостоятельная работа');
  const workTitle = withoutOwnName(session.expand?.work?.title, student?.name || studentName);
  const showWorkTitle = workTitle && workTitle.trim() !== studentTitle.trim();
  const isTest = Boolean(session.mc_test || session.trig_mc_test);
  const kind = isTest ? 'Тест с вариантами ответа' : 'Работа от учителя';
  const due = session.deadline ? deadlineLabel(session.deadline) : '';
  const overdue = due && dayjs(session.deadline).isBefore(dayjs());

  return (
    <div className="student-entry">
      <section className="se-card" aria-labelledby="se-title">
        <LemMascot mood={startMood(session.deadline)} size={128} className="se-lem" animate />
        <div className="se-head">
          <span className="se-badge" aria-hidden="true"><FileTextOutlined /></span>
          <span className="se-kind">{kind}</span>
        </div>

        <h1 id="se-title" className="se-title">{studentTitle}</h1>
        {showWorkTitle && <p className="se-sub">{workTitle}</p>}

        <ul className="se-facts">
          <li className="se-fact">
            <span className="se-fact-icon se-fact-icon--avatar">
              <StudentAvatar student={student || { name: studentName }} size={36} />
            </span>
            <span className="se-fact-text">
              <span className="se-fact-label">Решает</span>
              <span className="se-fact-value">{studentName}</span>
            </span>
          </li>
          {due && (
            <li className={`se-fact${overdue ? ' se-fact--late' : ''}`}>
              <span className="se-fact-icon"><ClockCircleOutlined /></span>
              <span className="se-fact-text">
                <span className="se-fact-label">{overdue ? 'Срок прошёл' : 'Сдать до'}</span>
                <span className="se-fact-value">{due}</span>
              </span>
            </li>
          )}
        </ul>

        {session.strict_deadline && due && !overdue && (
          <p className="se-note">После срока приём ответов закроется автоматически.</p>
        )}

        <Button
          type="primary"
          size="large"
          block
          className="se-start"
          onClick={handleStart}
          loading={starting}
          icon={<RocketOutlined />}
        >
          {isTest ? 'Начать тест' : 'Начать работу'}
        </Button>
      </section>
    </div>
  );
};

export default StudentEntryPage;
