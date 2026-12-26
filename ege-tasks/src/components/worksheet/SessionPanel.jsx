import { useState, useEffect, useCallback, useRef } from 'react';
import { Switch, Input, InputNumber, Button, Typography, Spin, Alert, Divider, Empty, Modal, App, Tag, Tooltip, DatePicker } from 'antd';
import dayjs from 'dayjs';
import {
  CopyOutlined,
  QrcodeOutlined,
  DownloadOutlined,
  LinkOutlined,
  FullscreenOutlined,
  CheckCircleOutlined,
  StopOutlined,
  TrophyOutlined,
  SendOutlined,
} from '@ant-design/icons';
import { QRCodeSVG } from 'qrcode.react';
import { api } from '../../services/pocketbase';
import { useOptionalAuth } from '../../contexts/AuthContext';
import { ensureOpenSession } from '../../utils/openSession';
import ResultWorkspace from '../results/ResultWorkspace';
import AttemptsSetting from './AttemptsSetting';
import RemediationSetting from './RemediationSetting';
import SessionGroupsSelect from './SessionGroupsSelect';
import './SessionPanel.css';
import { isGenericTitle } from '../../utils/studentWorkTitle';

const { Text, Title } = Typography;

/**
 * Выдача работы или теста: ссылка, QR, приём, результаты.
 *
 * 🚨 Открытие панели выдачу НЕ создаёт (v3.9.620): раньше простой просмотр
 * карточки заводил открытую выдачу, и таких пустых набралось больше трёхсот.
 * Выдача появляется по кнопке «Открыть приём» или когда работу добавляют к
 * уроку. Ошибка чтения — тоже не «выдачи нет».
 *
 * version — сменить, чтобы панель перечитала выдачу (работу прикрепили к уроку).
 * onSessionChange — выдачу создали или изменили здесь (для бейджа снаружи).
 */
const SessionPanel = ({ workId, mcTestId, defaultTitle, version = 0, onSessionChange }) => {
  const { message } = App.useApp();
  const canEdit = useOptionalAuth()?.canEdit !== false;
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [studentTitle, setStudentTitle] = useState('Самостоятельная работа');
  const [qrFullscreen, setQrFullscreen] = useState(false);
  const qrRef = useRef();

  // Ссылка всегда ведёт на отдельный студенческий домен
  const buildStudentUrl = useCallback((sessionId) => {
    if (!sessionId) return '';
    const studentDomain = import.meta.env.VITE_STUDENT_URL || `${window.location.origin}/student`;
    return `${studentDomain}/${sessionId}`;
  }, []);

  const request = useRef(0);
  const load = useCallback(async () => {
    if (!workId && !mcTestId) return;
    const current = ++request.current;
    setLoading(true);
    setFailed(false);
    try {
      const existing = mcTestId
        ? (await api.getSessionsByMCTest(mcTestId, { strict: true }))[0] || null
        : await api.getSessionByWork(workId);
      if (current !== request.current) return;
      setSession(existing);
      if (existing) setStudentTitle(existing.student_title || (mcTestId ? 'Тест с выбором ответа' : 'Самостоятельная работа'));
    } catch (err) {
      console.error('Error loading session:', err);
      if (current !== request.current) return;
      setSession(null);
      setFailed(true);
    }
    setLoading(false);
  }, [workId, mcTestId]);

  useEffect(() => { load(); }, [load, version]);

  const openSession = async () => {
    setCreating(true);
    try {
      const title = defaultTitle?.trim() || (mcTestId ? '' : (await api.getWork(workId))?.title);
      const { session: opened } = await ensureOpenSession({
        type: mcTestId ? 'mc_test' : 'work', id: mcTestId || workId, title,
      });
      setSession(opened);
      setStudentTitle(opened.student_title || title || '');
      onSessionChange?.(opened);
      message.success('Приём открыт: ссылка и QR-код готовы');
    } catch (err) {
      console.error('Error creating session:', err);
      message.error('Не удалось открыть приём');
    } finally {
      setCreating(false);
    }
  };

  const studentUrl = session ? buildStudentUrl(session.id) : '';

  const toggleOpen = async (checked) => {
    if (!session) return;
    try {
      const updated = await api.updateSession(session.id, { is_open: checked });
      setSession({ ...session, ...updated });
      onSessionChange?.({ ...session, ...updated });
      message.success(checked ? 'Приём открыт' : 'Приём закрыт');
    } catch {
      message.error('Ошибка обновления сессии');
    }
  };

  const toggleAchievements = async (checked) => {
    if (!session) return;
    try {
      const updated = await api.updateSession(session.id, { achievements_enabled: checked });
      setSession({ ...session, ...updated });
      message.success(checked ? 'Достижения включены' : 'Достижения отключены');
    } catch {
      message.error('Ошибка обновления сессии');
    }
  };

  // Универсальный патч полей сессии
  const patchSession = async (fields, successMsg) => {
    if (!session) return;
    try {
      const updated = await api.updateSession(session.id, fields);
      setSession({ ...session, ...updated });
      if (successMsg) message.success(successMsg);
    } catch (err) {
      message.error(err.message || 'Ошибка обновления сессии');
    }
  };

  const passingScore = Number(session?.passing_score) || 0;
  const passingOn = passingScore >= 1;

  const togglePassing = (checked) => {
    patchSession({ passing_score: checked ? (passingScore >= 1 ? passingScore : 1) : 0 });
  };
  const changePassingScore = (value) => {
    const v = Math.max(1, Math.round(Number(value) || 1));
    patchSession({ passing_score: v });
  };

  const changeDeadline = (value) => {
    // value — dayjs | null. Пусто = без дедлайна.
    patchSession(
      { deadline: value ? value.toISOString() : '' },
      value ? 'Дедлайн установлен' : 'Дедлайн снят',
    );
  };

  const handleStudentTitleChange = useCallback((e) => {
    setStudentTitle(e.target.value);
  }, []);

  const handleStudentTitleBlur = useCallback(async (e) => {
    const title = e.target.value;
    if (!session) return;
    try {
      await api.updateSession(session.id, { student_title: title });
    } catch {
      message.error('Ошибка сохранения заголовка');
    }
  }, [session, message]);

  const copyText = async (text) => {
    if (!text) return false;
    try {
      if (navigator.clipboard?.writeText && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.cssText = 'position:fixed;opacity:0;';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  };

  const copyLink = async () => {
    const ok = await copyText(studentUrl);
    if (ok) message.success('Ссылка скопирована');
    else message.error('Не удалось скопировать');
  };

  const downloadQR = () => {
    const svg = qrRef.current?.querySelector('svg');
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const img = new Image();
    img.onload = () => {
      canvas.width = img.width * 2;
      canvas.height = img.height * 2;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const link = document.createElement('a');
      link.download = 'qr-student.png';
      link.href = canvas.toDataURL('image/png');
      link.click();
    };
    img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgData)));
  };

  if (loading) {
    return <div style={{ textAlign: 'center', padding: 24 }}><Spin /></div>;
  }

  if (failed) {
    return (
      <Alert
        type="error"
        showIcon
        message="Не удалось загрузить выдачу"
        description="Проверьте связь и попробуйте ещё раз. Новая выдача не создана."
        action={<Button size="small" onClick={load}>Повторить</Button>}
      />
    );
  }

  if (!session) {
    return (
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={(
          <>
            <div>{mcTestId ? 'Тест ещё не выдан' : 'Работа ещё не выдана'}</div>
            <Text type="secondary" style={{ fontSize: 13 }}>
              Откройте приём, чтобы получить ссылку и QR-код. Если добавить {mcTestId ? 'тест' : 'работу'} к
              уроку, приём откроется сам.
            </Text>
          </>
        )}
      >
        {canEdit && (
          <Button type="primary" icon={<SendOutlined />} loading={creating} onClick={openSession}>
            Открыть приём
          </Button>
        )}
      </Empty>
    );
  }

  return (
    <div className="session-panel">

      {/* ── Топбар: статус + переключатели ── */}
      <div className="session-panel__topbar">
        <div className="session-panel__topbar-left">
          <Tag
            icon={session.is_open ? <CheckCircleOutlined /> : <StopOutlined />}
            color={session.is_open ? 'success' : 'default'}
            style={{ margin: 0 }}
          >
            {session.is_open ? 'Приём открыт' : 'Приём закрыт'}
          </Tag>
          <Tag icon={<QrcodeOutlined />} color="blue" style={{ margin: 0, fontFamily: 'monospace' }}>
            {session.id}
          </Tag>
        </div>

        <div className="session-panel__topbar-right">
          <span className="session-panel__toggle-label">Приём:</span>
          <Switch
            size="small"
            checked={session.is_open}
            onChange={toggleOpen}
            checkedChildren="Вкл"
            unCheckedChildren="Выкл"
          />
          <span className="session-panel__toggle-label">
            <TrophyOutlined style={{ color: '#faad14' }} /> Достижения:
          </span>
          <Switch
            size="small"
            checked={session.achievements_enabled || false}
            onChange={toggleAchievements}
            checkedChildren="Вкл"
            unCheckedChildren="Выкл"
          />
        </div>
      </div>

      {/* ── Основной блок: поля + QR ── */}
      <div className="session-panel__body">

        {/* Поля */}
        <div className="session-panel__fields">
          <div className="session-panel__field-row">
            <Text type="secondary" className="session-panel__field-label">Заголовок для учеников</Text>
            <div style={{ minWidth: 0 }}>
              <Input
                value={studentTitle}
                onChange={handleStudentTitleChange}
                onBlur={handleStudentTitleBlur}
                onPressEnter={(e) => e.target.blur()}
                placeholder="Название работы"
              />
              {isGenericTitle(studentTitle) && (
                <Text type="secondary" style={{ fontSize: 12 }}>
                  Такой заголовок ученику ничего не скажет — он увидит название работы.
                </Text>
              )}
            </div>
          </div>

          {/* Несколько попыток — общий выключатель (он же в «Результатах» и в уроке) */}
          <div className="session-panel__field-row">
            <Text type="secondary" className="session-panel__field-label">Несколько попыток</Text>
            <AttemptsSetting
              compact
              sessions={[session]}
              onSaved={(list) => list[0] && setSession((prev) => ({ ...prev, ...list[0] }))}
            />
          </div>

          {workId && <div className="session-panel__field-row">
            <Text type="secondary" className="session-panel__field-label">Работа над ошибками</Text>
            <RemediationSetting compact sessions={[session]}
              onSaved={list => list[0] && setSession(prev => ({ ...prev, ...list[0] }))} />
          </div>}

          {/* Проходной балл */}
          <div className="session-panel__field-row">
            <Text type="secondary" className="session-panel__field-label">Проходной балл</Text>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <Switch
                size="small"
                checked={passingOn}
                onChange={togglePassing}
                checkedChildren="Вкл"
                unCheckedChildren="Выкл"
              />
              {passingOn && (
                <InputNumber
                  min={1}
                  step={1}
                  value={passingScore}
                  onChange={changePassingScore}
                  addonAfter="задач"
                  style={{ width: 150 }}
                />
              )}
              {!passingOn && (
                <Text type="secondary" style={{ fontSize: 12 }}>Без зачёта</Text>
              )}
            </div>
          </div>

          {/* Дедлайн сдачи */}
          <div className="session-panel__field-row">
            <Text type="secondary" className="session-panel__field-label">Дедлайн сдачи</Text>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <DatePicker
                showTime={{ format: 'HH:mm' }}
                format="DD.MM.YYYY HH:mm"
                value={session.deadline ? dayjs(session.deadline) : null}
                onChange={changeDeadline}
                placeholder="Без дедлайна"
                style={{ width: 220 }}
              />
              {session.deadline && (
                <Tooltip title="После срока нельзя начать или сдать работу, включая уже начатую попытку.">
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                    <Switch size="small" checked={!!session.strict_deadline}
                      onChange={(checked) => patchSession({ strict_deadline: checked })} />
                    Строгий срок
                  </label>
                </Tooltip>
              )}
              {!session.deadline && (
                <Text type="secondary" style={{ fontSize: 12 }}>Срок не ограничен</Text>
              )}
            </div>
          </div>

          <div className="session-panel__field-row">
            <Text type="secondary" className="session-panel__field-label">Назначить группам</Text>
            <SessionGroupsSelect session={session} onSaved={(updated) => setSession((prev) => ({ ...prev, ...updated }))} />
          </div>

          <div className="session-panel__field-row">
            <Text type="secondary" className="session-panel__field-label">Ссылка для учеников</Text>
            <Input
              value={studentUrl}
              readOnly
              prefix={<LinkOutlined style={{ color: '#bfbfbf' }} />}
              suffix={
                <Tooltip title="Копировать ссылку">
                  <CopyOutlined
                    className="session-panel__copy-icon"
                    onClick={copyLink}
                  />
                </Tooltip>
              }
              className="session-panel__url-input"
            />
          </div>
        </div>

        {/* QR + кнопки сбоку */}
        <div className="session-panel__qr-col">
          <div className="session-panel__qr-wrap" ref={qrRef}>
            <QRCodeSVG value={studentUrl || 'https://example.com'} size={150} level="M" />
          </div>
          <div className="session-panel__qr-actions">
            <Tooltip title="Копировать ссылку" placement="left">
              <Button icon={<CopyOutlined />} onClick={copyLink} className="session-panel__qr-btn" />
            </Tooltip>
            <Tooltip title="На весь экран" placement="left">
              <Button icon={<FullscreenOutlined />} onClick={() => setQrFullscreen(true)} className="session-panel__qr-btn" />
            </Tooltip>
            <Tooltip title="Скачать QR" placement="left">
              <Button icon={<DownloadOutlined />} onClick={downloadQR} className="session-panel__qr-btn" />
            </Tooltip>
          </div>
        </div>

      </div>

      {/* ── Модал: QR на весь экран ── */}
      <Modal
        open={qrFullscreen}
        onCancel={() => setQrFullscreen(false)}
        footer={null}
        width="100vw"
        centered
        closable
        styles={{
          body: {
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '70vh',
            padding: 40,
          },
          mask: { background: 'rgba(0,0,0,0.88)' },
        }}
        style={{ top: 0, maxWidth: '100vw', padding: 0 }}
      >
        <div style={{ background: '#fff', padding: 36, borderRadius: 24, display: 'inline-block' }}>
          <QRCodeSVG
            value={studentUrl || 'https://example.com'}
            size={Math.min(window.innerWidth * 0.55, window.innerHeight * 0.55, 560)}
            level="M"
          />
        </div>
        <div style={{ marginTop: 24, textAlign: 'center' }}>
          <Title level={3} style={{ color: '#fff', marginBottom: 8 }}>{studentTitle}</Title>
          <Text
            style={{ color: 'rgba(255,255,255,0.65)', fontSize: 16, fontFamily: 'monospace', cursor: 'pointer' }}
            onClick={copyLink}
          >
            {studentUrl}
          </Text>
        </div>
        <Button type="primary" icon={<CopyOutlined />} style={{ marginTop: 16 }} onClick={copyLink}>
          Скопировать ссылку
        </Button>
      </Modal>

      {/* ── Результаты ── */}
      <Divider style={{ margin: '4px 0 0' }}>Результаты учеников</Divider>
      <ResultWorkspace
        sessionId={session.id}
        sessionsVersion={`${session.max_attempts}:${session.allow_remediation}`}
        onSessionsChange={(list) => list[0] && setSession((prev) => ({ ...prev, ...list[0] }))}
      />
    </div>
  );
};

export default SessionPanel;
