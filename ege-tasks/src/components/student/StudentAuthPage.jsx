import { useState } from 'react';
import dayjs from 'dayjs';
import { Form, Input, Button, App } from 'antd';
import {
  UserOutlined, LockOutlined, IdcardOutlined, LoginOutlined, UserAddOutlined,
  FileTextOutlined, CheckSquareOutlined, HomeOutlined, ClockCircleOutlined,
} from '@ant-design/icons';
import { api } from '../../services/pocketbase';
import { useBlockAppReload } from '../../student/pwa/useAppUpdate';
import { studentWorkTitle } from '../../utils/studentWorkTitle';
import { deadlineLabel } from '../../utils/studentHome';
import LemMascot from './LemMascot';
import './studentAuth.css';

/** Что за экран входа: тест/работа по ссылке, кабинет или особая страница. */
function headOf({ session, sessionTitle, cabinet }) {
  if (cabinet) return { kind: null, title: sessionTitle || 'Кабинет ученика', icon: HomeOutlined };
  if (!session) return { kind: null, title: sessionTitle || 'Тест', icon: FileTextOutlined };
  const isTest = Boolean(session.mc_test || session.trig_mc_test);
  return {
    kind: isTest ? 'Тест с вариантами ответа' : 'Работа от учителя',
    title: sessionTitle || studentWorkTitle(session, isTest ? 'Тест' : 'Самостоятельная работа'),
    icon: isTest ? CheckSquareOutlined : FileTextOutlined,
  };
}

/**
 * Вход и регистрация ученика (редизайн v3.9.565 — язык экрана «Начать работу»).
 * `session` — выдача по ссылке (вид работы и срок над формой), `cabinet` — вход
 * с главной кабинета (v3.9.317), а не перед тестом. `inline` — над экраном нет
 * фиксированной верхней панели (лаборатория, набор пособий): без отступа под неё.
 */
const StudentAuthPage = ({ onAuthSuccess, sessionTitle, session = null, initialTab = 'login', cabinet = false, inline = false }) => {
  const { message } = App.useApp();
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState(initialTab === 'register' ? 'register' : 'login');
  const [error, setError] = useState('');
  useBlockAppReload(); // не терять набранный логин при обновлении
  const [loginForm] = Form.useForm();
  const [registerForm] = Form.useForm();

  const head = headOf({ session, sessionTitle, cabinet });
  const HeadIcon = head.icon;
  const due = session?.deadline ? deadlineLabel(session.deadline) : '';
  const overdue = due && dayjs(session.deadline).isBefore(dayjs());
  const isLogin = mode === 'login';

  const switchMode = (next) => {
    if (next === mode) return;
    setMode(next);
    setError('');
  };

  const handleLogin = async (values) => {
    setLoading(true);
    setError('');
    try {
      const authData = await api.loginStudent(values.username.trim(), values.password);
      message.success(`Добро пожаловать, ${authData.record.name}!`);
      onAuthSuccess(authData.record);
    } catch (err) {
      console.error('Login error:', err);
      setError('Неверный логин или пароль. Проверь раскладку и регистр букв.');
    }
    setLoading(false);
  };

  const handleRegister = async (values) => {
    setLoading(true);
    setError('');
    const username = values.username.trim();
    const name = values.name.trim();
    try {
      await api.registerStudent({
        username,
        password: values.password,
        passwordConfirm: values.password,
        name,
      });
      const authData = await api.loginStudent(username, values.password);
      message.success(`Добро пожаловать, ${name}!`);
      onAuthSuccess(authData.record);
    } catch (err) {
      console.error('Register error:', err);
      setError(err.data?.data?.username?.message?.includes('already exists')
        ? 'Этот логин уже занят — придумай другой.'
        : 'Не получилось зарегистрироваться. Проверь данные и попробуй ещё раз.');
    }
    setLoading(false);
  };

  return (
    <div className={`student-auth-v2${inline ? ' student-auth-v2--inline' : ''}`}>
      <section className="sa-card" aria-labelledby="sa-title">
        <LemMascot pose="greeting" size={112} className="sa-lem" animate />

        {head.kind && (
          <div className="sa-head">
            <span className="sa-badge" aria-hidden="true"><HeadIcon /></span>
            <span className="sa-kind">{head.kind}</span>
          </div>
        )}

        <h1 id="sa-title" className="sa-title">{head.title}</h1>
        <p className="sa-sub">
          {isLogin
            ? (cabinet ? 'Логин и пароль даёт учитель.' : 'Войди, чтобы начать. Логин и пароль даёт учитель.')
            : 'Нет логина от учителя? Создай свой — результаты и достижения сохранятся.'}
        </p>

        {due && (
          <div className={`sa-fact${overdue ? ' sa-fact--late' : ''}`}>
            <span className="sa-fact-icon"><ClockCircleOutlined /></span>
            <span className="sa-fact-text">
              <span className="sa-fact-label">{overdue ? 'Срок прошёл' : 'Сдать до'}</span>
              <span className="sa-fact-value">{due}</span>
            </span>
          </div>
        )}

        <div className="sa-switch" role="tablist" aria-label="Вход или регистрация">
          <button
            type="button"
            role="tab"
            aria-selected={isLogin}
            className={`sa-switch-btn${isLogin ? ' is-active' : ''}`}
            onClick={() => switchMode('login')}
          >
            Вход
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!isLogin}
            className={`sa-switch-btn${!isLogin ? ' is-active' : ''}`}
            onClick={() => switchMode('register')}
          >
            Регистрация
          </button>
        </div>

        {isLogin ? (
          <Form
            key="login"
            form={loginForm}
            className="sa-form"
            layout="vertical"
            onFinish={handleLogin}
            onValuesChange={() => error && setError('')}
            requiredMark={false}
            autoComplete="off"
          >
            <Form.Item
              name="username"
              label="Логин"
              rules={[{ required: true, whitespace: true, message: 'Введи логин' }]}
            >
              <Input
                prefix={<UserOutlined />}
                placeholder="Например, ivanov.p"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
              />
            </Form.Item>
            <Form.Item
              name="password"
              label="Пароль"
              rules={[{ required: true, message: 'Введи пароль' }]}
            >
              <Input.Password prefix={<LockOutlined />} placeholder="Пароль" />
            </Form.Item>

            {error && <div className="sa-error" role="alert">{error}</div>}

            <Button
              type="primary"
              htmlType="submit"
              block
              size="large"
              className="sa-submit"
              icon={<LoginOutlined />}
              loading={loading}
            >
              Войти
            </Button>
          </Form>
        ) : (
          <Form
            key="register"
            form={registerForm}
            className="sa-form"
            layout="vertical"
            onFinish={handleRegister}
            onValuesChange={() => error && setError('')}
            requiredMark={false}
            autoComplete="off"
          >
            <Form.Item
              name="name"
              label="Фамилия и имя"
              rules={[
                { required: true, whitespace: true, message: 'Введи фамилию и имя' },
                { min: 5, message: 'Минимум 5 символов' },
              ]}
            >
              <Input prefix={<IdcardOutlined />} placeholder="Иванов Иван" autoFocus />
            </Form.Item>
            <Form.Item
              name="username"
              label="Логин"
              extra="Латинские буквы, цифры и _"
              rules={[
                { required: true, message: 'Придумай логин' },
                { min: 3, message: 'Минимум 3 символа' },
                { pattern: /^\s*[a-zA-Z0-9_]+\s*$/, message: 'Только латинские буквы, цифры и _' },
              ]}
            >
              <Input
                prefix={<UserOutlined />}
                placeholder="ivan123"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
            </Form.Item>
            <Form.Item
              name="password"
              label="Пароль"
              rules={[
                { required: true, message: 'Придумай пароль' },
                { min: 4, message: 'Минимум 4 символа' },
              ]}
            >
              <Input.Password prefix={<LockOutlined />} placeholder="Не короче 4 символов" />
            </Form.Item>

            {error && <div className="sa-error" role="alert">{error}</div>}

            <Button
              type="primary"
              htmlType="submit"
              block
              size="large"
              className="sa-submit"
              icon={<UserAddOutlined />}
              loading={loading}
            >
              Зарегистрироваться
            </Button>
          </Form>
        )}
      </section>
    </div>
  );
};

export default StudentAuthPage;
