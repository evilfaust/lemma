import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert, App, Button, Card, Checkbox, Col, Dropdown, Empty, Input, Modal, Radio, Row,
  Select, Slider, Space, Tooltip, Typography, Upload,
} from 'antd';
import {
  ArrowDownOutlined, ArrowUpOutlined, CopyOutlined, DeleteOutlined, FileAddOutlined,
  IdcardOutlined, MoreOutlined, PlusOutlined, PrinterOutlined, SaveOutlined,
  UnorderedListOutlined, UploadOutlined,
} from '@ant-design/icons';
import { api } from '../../../shared/services/pocketbase';
import { useAuth } from '../../../contexts/AuthContext';
import { WorkspacePageHeader } from '../../workspace/ui';
import TicketContent, { logoSrcOf, ticketVars } from './TicketContent';
import TicketsPrint from './TicketsPrint';
import { readLogoFile } from './logoFile';
import {
  DEFAULT_TICKET_SETTINGS, ORG_FIELDS, TICKETS_GENERATOR, TICKET_PAD_MM,
  makeTicket, moveItem, normalizeTicketSettings, orgHeaderOf, parseTicketsText,
  ticketSetFromRecord, ticketSetPayload, ticketsWord, withOrgDefaults,
} from '../../../utils/examTickets';
import './tickets.css';

const { Text } = Typography;
const { TextArea } = Input;

/** Шапка организации «по умолчанию» — в этом браузере (новые наборы берут её). */
const ORG_KEY = 'tickets.orgHeader';

function readOrgHeader() {
  try {
    const raw = localStorage.getItem(ORG_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function newSet() {
  const org = readOrgHeader();
  return {
    id: null,
    title: 'Билеты',
    settings: withOrgDefaults(org),
    tickets: [],
    logoData: org?.logoData || null,
  };
}

const PARSE_MODE_LABEL = {
  heads: 'по заголовкам «Билет № …»',
  paragraphs: 'по абзацам (пустая строка между билетами)',
  lines: 'по строкам (одна строка — один билет)',
};

/* ── Вставка списком ─────────────────────────────────────────────────────── */

function BulkModal({ open, hasTickets, onClose, onApply }) {
  const [text, setText] = useState('');
  const [mode, setMode] = useState('replace');
  const parsed = useMemo(() => parseTicketsText(text), [text]);

  useEffect(() => { if (open) { setText(''); setMode(hasTickets ? 'append' : 'replace'); } }, [open, hasTickets]);

  return (
    <Modal
      open={open}
      title="Вставить билеты списком"
      width={720}
      onCancel={onClose}
      okText={parsed.texts.length ? `Добавить ${parsed.texts.length} ${ticketsWord(parsed.texts.length)}` : 'Добавить'}
      okButtonProps={{ disabled: !parsed.texts.length }}
      onOk={() => onApply(parsed.texts, mode)}
      destroyOnHidden
    >
      <Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>
        Одна строка — один билет. Если в билете несколько вопросов, разделяйте
        билеты пустой строкой или пишите перед каждым «Билет № N». Формулы —
        в долларах: <code>$S = \frac{'{a+b}'}{'{2}'}h$</code>.
      </Text>
      <TextArea
        value={text}
        onChange={e => setText(e.target.value)}
        autoSize={{ minRows: 10, maxRows: 22 }}
        placeholder={'Сформулируйте и докажите теорему о площади ромба.\nСформулируйте и докажите теорему о площади параллелограмма.\n…'}
      />
      <div style={{ marginTop: 10, display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <Text type="secondary">
          {parsed.texts.length
            ? `Распознано: ${parsed.texts.length} ${ticketsWord(parsed.texts.length)}, ${PARSE_MODE_LABEL[parsed.mode]}`
            : 'Вставьте текст билетов'}
        </Text>
        {hasTickets && (
          <Radio.Group size="small" value={mode} onChange={e => setMode(e.target.value)}>
            <Radio.Button value="append">Добавить в конец</Radio.Button>
            <Radio.Button value="replace">Заменить все</Radio.Button>
          </Radio.Group>
        )}
      </div>
      {parsed.texts.length > 0 && (
        <ol className="tk-bulk-preview" style={{ marginTop: 10, maxHeight: 180, overflow: 'auto', paddingLeft: 24 }}>
          {parsed.texts.map((t, i) => (
            <li key={i}><Text ellipsis style={{ maxWidth: 600 }}>{t.split('\n')[0]}</Text></li>
          ))}
        </ol>
      )}
    </Modal>
  );
}

/* ── Предпросмотр одного билета ───────────────────────────────────────────── */

const TICKET_WIDTH_PX = 210 * (96 / 25.4);

function TicketPreview({ ticket, no, settings, logoSrc }) {
  const wrapRef = useRef(null);
  const [zoom, setZoom] = useState(0.7);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const update = () => setZoom(Math.min(1, (el.clientWidth - 20) / TICKET_WIDTH_PX));
    update();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const side = settings.pagePadMm + TICKET_PAD_MM.side;
  const rootClass = `tk-root${settings.fontFamily === 'serif' ? ' tk-root--serif' : ''}`;
  return (
    <div ref={wrapRef} className="tk-preview-wrap">
      <div className={rootClass} style={ticketVars(settings)}>
        <div
          className="tk-preview-ticket"
          style={{ zoom, padding: `${TICKET_PAD_MM.top + 2}mm ${side}mm ${TICKET_PAD_MM.bottom + 4}mm` }}
        >
          <TicketContent ticket={ticket} no={no} settings={settings} logoSrc={logoSrc} />
        </div>
      </div>
    </div>
  );
}

/* ── Экран ────────────────────────────────────────────────────────────────── */

/**
 * Экзаменационные билеты (лаборатория, /app/lab/tickets): шапка организации с
 * логотипом, список билетов и печать на A4 полосами одной высоты с линией
 * отреза. Набор хранится в `generator_sheets` (`generator = 'exam_tickets'`),
 * поэтому виден и в «Моих работах → Листы генераторов» (открывается `?sheet=`).
 */
export default function ExamTicketsPage() {
  const { message, modal } = App.useApp();
  const { canEdit, canDelete } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [list, setList] = useState([]);
  const [listLoading, setListLoading] = useState(false);
  const [set, setSet] = useState(newSet);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState('edit');
  const [activeId, setActiveId] = useState(null);
  const [bulkOpen, setBulkOpen] = useState(false);

  const { settings, tickets, logoData } = set;
  const logoSrc = logoSrcOf(settings, logoData);

  const update = useCallback((fn) => {
    setSet(prev => fn(prev));
    setDirty(true);
  }, []);

  const patchSettings = useCallback((delta) => {
    update(prev => ({ ...prev, settings: normalizeTicketSettings({ ...prev.settings, ...delta }) }));
  }, [update]);

  const setTickets = useCallback((fn) => {
    update(prev => ({ ...prev, tickets: fn(prev.tickets) }));
  }, [update]);

  // ── Список сохранённых наборов ──
  const loadList = useCallback(async () => {
    setListLoading(true);
    try {
      setList(await api.getGeneratorSheets({ generator: TICKETS_GENERATOR }));
    } finally {
      setListLoading(false);
    }
  }, []);

  useEffect(() => { loadList(); }, [loadList]);

  const confirmLeave = useCallback((go) => {
    if (!dirty) { go(); return; }
    modal.confirm({
      title: 'Есть несохранённые изменения',
      content: 'Если продолжить, правки текущего набора пропадут.',
      okText: 'Продолжить',
      cancelText: 'Отмена',
      onOk: go,
    });
  }, [dirty, modal]);

  const openSet = useCallback(async (id) => {
    try {
      const rec = await api.getGeneratorSheet(id);
      const next = ticketSetFromRecord(rec);
      setSet(next);
      setActiveId(next.tickets[0]?.id ?? null);
      setDirty(false);
      setView('edit');
    } catch (error) {
      message.error(`Не удалось открыть набор: ${error?.message || 'ошибка'}`);
    }
  }, [message]);

  // Открытие по ссылке из «Моих работ»: ?sheet=<id>, параметр стираем.
  useEffect(() => {
    const id = searchParams.get('sheet');
    if (!id) return;
    openSet(id);
    const next = new URLSearchParams(searchParams);
    next.delete('sheet');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, openSet]);

  useEffect(() => {
    if (!dirty) return undefined;
    const onUnload = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [dirty]);

  const save = async (asCopy = false) => {
    setSaving(true);
    try {
      const payload = ticketSetPayload({
        title: asCopy ? `${set.title} (копия)` : set.title,
        settings,
        tickets,
        logoData,
      });
      let rec;
      if (set.id && !asCopy) {
        rec = await api.updateGeneratorSheet(set.id, payload);
      } else {
        rec = await api.createGeneratorSheet(payload);
      }
      setSet(prev => ({ ...prev, id: rec.id, title: rec.title }));
      setDirty(false);
      message.success(asCopy ? 'Сохранено копией' : 'Набор сохранён');
      loadList();
    } catch (error) {
      message.error(`Не удалось сохранить: ${error?.message || 'ошибка'}`);
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    if (!set.id) return;
    modal.confirm({
      title: `Удалить набор «${set.title}»?`,
      content: 'Билеты этого набора пропадут — восстановить будет нечем.',
      okText: 'Удалить',
      okButtonProps: { danger: true },
      cancelText: 'Отмена',
      onOk: async () => {
        await api.deleteGeneratorSheet(set.id);
        setSet(newSet());
        setDirty(false);
        message.success('Набор удалён');
        loadList();
      },
    });
  };

  // ── Шапка организации ──
  const rememberOrg = () => {
    try {
      localStorage.setItem(ORG_KEY, JSON.stringify(orgHeaderOf(settings, logoData)));
      message.success('Шапка организации запомнена: новые наборы начнутся с неё');
    } catch {
      message.error('Не удалось запомнить: в браузере нет места для логотипа');
    }
  };

  const restoreVzmakh = () => {
    const delta = {};
    for (const key of ORG_FIELDS) delta[key] = DEFAULT_TICKET_SETTINGS[key];
    update(prev => ({
      ...prev,
      settings: normalizeTicketSettings({ ...prev.settings, ...delta, label: DEFAULT_TICKET_SETTINGS.label }),
    }));
  };

  const uploadLogo = async (file) => {
    try {
      const data = await readLogoFile(file);
      update(prev => ({
        ...prev,
        logoData: data,
        settings: normalizeTicketSettings({ ...prev.settings, logo: 'custom' }),
      }));
    } catch (error) {
      message.error(error?.message || 'Не удалось загрузить логотип');
    }
    return Upload.LIST_IGNORE;
  };

  // ── Билеты ──
  const addTicket = () => {
    const t = makeTicket('');
    setTickets(prev => [...prev, t]);
    setActiveId(t.id);
  };

  const applyBulk = (texts, mode) => {
    const fresh = texts.map(makeTicket);
    setTickets(prev => (mode === 'replace' ? fresh : [...prev, ...fresh]));
    setActiveId(fresh[0]?.id ?? null);
    setBulkOpen(false);
  };

  const removeTicket = (id) => setTickets(prev => prev.filter(t => t.id !== id));
  const duplicateTicket = (idx) => setTickets((prev) => {
    const copy = makeTicket(prev[idx].text);
    const next = [...prev];
    next.splice(idx + 1, 0, copy);
    return next;
  });
  const editTicket = (id, text) => setTickets(prev => prev.map(t => (t.id === id ? { ...t, text } : t)));

  const activeIndex = Math.max(0, tickets.findIndex(t => t.id === activeId));
  const previewTicket = tickets[activeIndex] || { id: 'sample', text: 'Сформулируйте и докажите теорему о площади трапеции.' };

  const filled = tickets.filter(t => t.text.trim());

  if (view === 'print') {
    return (
      <TicketsPrint
        title={set.title}
        settings={settings}
        tickets={filled}
        logoSrc={logoSrc}
        onBack={() => setView('edit')}
        onPatch={patchSettings}
      />
    );
  }

  const moreItems = [
    { key: 'copy', icon: <CopyOutlined />, label: 'Сохранить копией', disabled: !canEdit || !set.id },
    { key: 'delete', icon: <DeleteOutlined />, label: 'Удалить набор', danger: true, disabled: !canDelete || !set.id },
  ];

  return (
    <div className="tk-page">
      <WorkspacePageHeader
        icon={<IdcardOutlined />}
        accent="violet"
        title="Экзаменационные билеты"
        subtitle="Шапка с логотипом, список билетов и печать полосами одной высоты с линией отреза"
        extra={(
          <Space wrap>
            <Select
              style={{ width: 260 }}
              placeholder="Сохранённые наборы"
              loading={listLoading}
              value={set.id || undefined}
              onChange={id => confirmLeave(() => openSet(id))}
              options={list.map(s => ({
                value: s.id,
                label: `${s.title}${s.questions_count ? ` · ${s.questions_count}` : ''}`,
              }))}
              notFoundContent="Пока нет сохранённых наборов"
              showSearch
              optionFilterProp="label"
            />
            <Button icon={<FileAddOutlined />} onClick={() => confirmLeave(() => { setSet(newSet()); setDirty(false); })}>
              Новый
            </Button>
          </Space>
        )}
      />

      <Card size="small" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <Input
            style={{ flex: '1 1 260px', maxWidth: 480 }}
            value={set.title}
            onChange={e => update(prev => ({ ...prev, title: e.target.value }))}
            placeholder="Название набора: «Геометрия 8 — зима 2026»"
          />
          <Button type="primary" icon={<SaveOutlined />} loading={saving} disabled={!canEdit} onClick={() => save(false)}>
            Сохранить
          </Button>
          <Dropdown
            menu={{ items: moreItems, onClick: ({ key }) => (key === 'copy' ? save(true) : remove()) }}
            trigger={['click']}
          >
            <Button icon={<MoreOutlined />} />
          </Dropdown>
          {dirty && <Text type="warning">не сохранено</Text>}
          <div style={{ flex: 1 }} />
          <Button
            type="primary"
            icon={<PrinterOutlined />}
            disabled={!filled.length}
            onClick={() => setView('print')}
          >
            Печать ({filled.length})
          </Button>
        </div>
      </Card>

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={12}>
          <Card size="small" title="Шапка билета" style={{ marginBottom: 16 }}>
            <div className="tk-field">
              <span className="tk-field-label">Над логотипом</span>
              <TextArea
                value={settings.orgTop}
                onChange={e => patchSettings({ orgTop: e.target.value })}
                autoSize={{ minRows: 2, maxRows: 6 }}
              />
              <span className="tk-field-hint">Каждая строка — по центру. **жирный**, *курсив*, «# » в начале — крупнее.</span>
            </div>

            <div className="tk-field">
              <span className="tk-field-label">Логотип организации</span>
              <Space wrap align="center">
                <Radio.Group
                  value={settings.logo}
                  onChange={e => patchSettings({ logo: e.target.value })}
                  optionType="button"
                  size="small"
                  options={[
                    { value: 'default', label: '«Взмах»' },
                    { value: 'custom', label: 'Свой', disabled: !logoData },
                    { value: 'none', label: 'Без логотипа' },
                  ]}
                />
                <Upload accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg" showUploadList={false} beforeUpload={uploadLogo}>
                  <Button size="small" icon={<UploadOutlined />}>Загрузить свой…</Button>
                </Upload>
              </Space>
              {logoSrc && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 8, flexWrap: 'wrap' }}>
                  <span className="tk-logo-preview"><img src={logoSrc} alt="Логотип" /></span>
                  <div style={{ flex: '1 1 200px' }}>
                    <Text type="secondary" style={{ fontSize: 12 }}>Высота: {settings.logoMm} мм</Text>
                    <Slider min={6} max={30} value={settings.logoMm} onChange={v => patchSettings({ logoMm: v })} />
                  </div>
                </div>
              )}
              <span className="tk-field-hint">PNG, JPG, WebP или SVG. Для ч/б принтера лучше чёрный логотип.</span>
            </div>

            <div className="tk-field">
              <Checkbox checked={settings.showRule} onChange={e => patchSettings({ showRule: e.target.checked })}>
                Линия под логотипом
              </Checkbox>
            </div>

            <div className="tk-field">
              <span className="tk-field-label">Подзаголовок: предмет, класс, сессия</span>
              <TextArea
                value={settings.subtitle}
                onChange={e => patchSettings({ subtitle: e.target.value })}
                autoSize={{ minRows: 1, maxRows: 4 }}
              />
            </div>

            <div className="tk-field">
              <span className="tk-field-label">Под подзаголовком</span>
              <TextArea
                value={settings.orgBottom}
                onChange={e => patchSettings({ orgBottom: e.target.value })}
                autoSize={{ minRows: 1, maxRows: 4 }}
              />
            </div>

            <div className="tk-field">
              <span className="tk-field-label">Заголовок билета</span>
              <Input
                value={settings.label}
                onChange={e => patchSettings({ label: e.target.value })}
                style={{ maxWidth: 320 }}
              />
              <span className="tk-field-hint">{'{n}'} — номер билета: «Билет № {'{n}'}», «Экзаменационный билет {'{n}'}».</span>
            </div>

            <Space wrap>
              <Tooltip title="Строки организации и логотип станут шапкой новых наборов в этом браузере">
                <Button size="small" onClick={rememberOrg}>Запомнить шапку организации</Button>
              </Tooltip>
              <Button size="small" type="text" onClick={restoreVzmakh}>Вернуть шапку «Взмаха»</Button>
            </Space>
          </Card>

          <Card
            size="small"
            title={`Билеты (${tickets.length})`}
            extra={(
              <Space>
                <Button size="small" icon={<UnorderedListOutlined />} onClick={() => setBulkOpen(true)}>
                  Вставить списком
                </Button>
                <Button size="small" icon={<PlusOutlined />} onClick={addTicket}>Билет</Button>
              </Space>
            )}
          >
            {!tickets.length ? (
              <Empty
                description="Билетов пока нет — вставьте список вопросов или добавьте билет"
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              >
                <Button type="primary" icon={<UnorderedListOutlined />} onClick={() => setBulkOpen(true)}>
                  Вставить списком
                </Button>
              </Empty>
            ) : tickets.map((t, i) => (
              <div
                key={t.id}
                className={`tk-editor-ticket${i === activeIndex ? ' tk-editor-ticket--active' : ''}`}
              >
                <Tooltip title="Показать в предпросмотре">
                  <div className="tk-editor-no" onClick={() => setActiveId(t.id)}>№ {i + 1}</div>
                </Tooltip>
                <div className="tk-editor-body">
                  <TextArea
                    value={t.text}
                    onChange={e => editTicket(t.id, e.target.value)}
                    onFocus={() => setActiveId(t.id)}
                    autoSize={{ minRows: 2, maxRows: 14 }}
                    placeholder="Текст билета. Несколько вопросов — списком «1. …», «2. …»; формулы — $…$"
                  />
                </div>
                <div className="tk-editor-actions">
                  <Button size="small" type="text" icon={<ArrowUpOutlined />} disabled={i === 0}
                    onClick={() => setTickets(prev => moveItem(prev, i, i - 1))} />
                  <Button size="small" type="text" icon={<ArrowDownOutlined />} disabled={i === tickets.length - 1}
                    onClick={() => setTickets(prev => moveItem(prev, i, i + 1))} />
                  <Tooltip title="Дублировать">
                    <Button size="small" type="text" icon={<CopyOutlined />} onClick={() => duplicateTicket(i)} />
                  </Tooltip>
                  <Tooltip title="Удалить">
                    <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => removeTicket(t.id)} />
                  </Tooltip>
                </div>
              </div>
            ))}
          </Card>
        </Col>

        <Col xs={24} xl={12}>
          <div style={{ position: 'sticky', top: 16 }}>
            <Card size="small" title={`Предпросмотр: билет № ${activeIndex + 1}`}>
              <TicketPreview ticket={previewTicket} no={activeIndex + 1} settings={settings} logoSrc={logoSrc} />
              <Alert
                type="info"
                showIcon
                style={{ marginTop: 12 }}
                message="На печати все билеты одной высоты"
                description="Высоту задаёт самый длинный билет: на лист A4 кладётся столько билетов, сколько он позволяет, между ними — линия отреза. Кегль, число на листе и комплекты — на экране «Печать»."
              />
              {tickets.length > filled.length && (
                <Text type="secondary" style={{ display: 'block', marginTop: 8, fontSize: 12 }}>
                  Пустые билеты на печать не идут: {tickets.length - filled.length}.
                </Text>
              )}
            </Card>
          </div>
        </Col>
      </Row>

      <BulkModal
        open={bulkOpen}
        hasTickets={tickets.length > 0}
        onClose={() => setBulkOpen(false)}
        onApply={applyBulk}
      />
    </div>
  );
}
