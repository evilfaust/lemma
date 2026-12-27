import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Alert, App, Button, Card, Checkbox, Collapse, DatePicker, Form, Input, InputNumber, Modal, Popconfirm,
  Progress, Segmented, Select, Space, Spin, Switch, Table, Tag, Tooltip, Typography,
} from 'antd';
import {
  ArrowLeftOutlined, CheckOutlined, DeleteOutlined, EditOutlined,
  LinkOutlined, PaperClipOutlined, PlusOutlined, SendOutlined, ThunderboltOutlined, UserOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { api } from '../../../shared/services/pocketbase';
import { WorkspacePageHeader, Chip, GroupChip } from '../ui';
import { groupSelectLabel } from './groupLabel';
import { buildGroupLineage } from '../../../utils/yearRollover';
import MaterialPickerModal from '../MaterialPickerModal';
import { useReferenceData } from '../../../contexts/ReferenceDataContext';
import { loadExternalWeaknessData, loadWeaknessProfile } from '../../../hooks/useStudentWeaknessProfile';
import { summerWeeks } from '../../../shared/utils/summerWeeks';
import { blocksByWeek, campaignRange, classSessionPatches } from '../../../shared/utils/vacationProgram';
import { assembleSummerProgram } from './buildProgram';
import { runBulkBuild, studentsToBuild } from './campaignBulk';
import {
  computeCampaignProgress, lastActivityLabel, PACE, PACE_LABEL, PACE_TONE,
} from './campaignProgress';

const { Text, Paragraph } = Typography;

// ─── helpers ─────────────────────────────────────────────────────────────────

const STATUS_COLOR = { draft: 'default', issued: 'blue', archived: 'default' };
const STATUS_LABEL = { draft: 'Черновик', issued: 'Выдано', archived: 'Архив' };
const PROG_STATUS_TAG = {
  issued: <Tag color="blue">Выдана</Tag>,
  done:   <Tag color="green">Готово</Tag>,
  draft:  <Tag color="default">Черновик</Tag>,
};

// Видит ли ученик программу, решает статус кампании, а не самой программы.
function programTag(prog, campaign) {
  if (prog.status === 'draft' || prog.status === 'issued') {
    return PROG_STATUS_TAG[campaign?.status === 'draft' ? 'draft' : 'issued'];
  }
  return PROG_STATUS_TAG[prog.status] || <Tag>{prog.status}</Tag>;
}

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

// ─── Модал редактирования кампании ───────────────────────────────────────────

function EditCampaignModal({ open, campaign, groups, onClose, onSave }) {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && campaign) {
      form.setFieldsValue({
        title:        campaign.title,
        season:       campaign.season,
        group:        campaign.group,
        year:         campaign.year,
        deadline:     campaign.deadline ? dayjs(campaign.deadline) : null,
        range:        (() => { const r = campaignRange(campaign); return [dayjs(r.startDate), dayjs(r.endDate)]; })(),
        status:       campaign.status,
        instructions: campaign.instructions,
      });
    }
  }, [open, campaign, form]);

  const handleOk = async () => {
    const values = await form.validateFields();
    setSaving(true);
    try {
      await onSave({
        ...values,
        deadline: values.deadline ? values.deadline.toISOString() : null,
        range: values.range ? values.range.map((d) => d.format('YYYY-MM-DD')) : null,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} title="Редактировать кампанию" okText="Сохранить"
      cancelText="Отмена" onOk={handleOk} onCancel={onClose}
      confirmLoading={saving} destroyOnHidden
    >
      <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
        <Form.Item name="title" label="Название" rules={[{ required: true }]}>
          <Input maxLength={300} />
        </Form.Item>
        <Form.Item name="season" label="Сезон / повод">
          <Input maxLength={80} placeholder="Лето, Зима, Майские праздники…" />
        </Form.Item>
        <Form.Item name="group" label="Группа">
          <Select allowClear placeholder="Выберите группу"
            options={groups.map((g) => ({ value: g.id, label: groupSelectLabel(g) }))}
          />
        </Form.Item>
        <Form.Item name="year" label="Год">
          <Select options={[0, 1, 2].map((d) => { const y = new Date().getFullYear() + d; return { value: y, label: String(y) }; })} />
        </Form.Item>
        <Form.Item name="deadline" label="Дедлайн">
          <DatePicker style={{ width: '100%' }} format="D MMMM YYYY" />
        </Form.Item>
        <Form.Item
          name="range"
          label="Каникулы"
          extra="По этим датам идут недели общего задания и программ, собранных «Собрать всем»"
        >
          <DatePicker.RangePicker style={{ width: '100%' }} format="D MMMM YYYY" allowClear={false} />
        </Form.Item>
        <Form.Item name="status" label="Статус">
          <Select options={[
            { value: 'draft',    label: 'Черновик' },
            { value: 'issued',   label: 'Выдано' },
            { value: 'archived', label: 'Архив' },
          ]} />
        </Form.Item>
        <Form.Item name="instructions" label="Общая инструкция для учеников">
          <Input.TextArea rows={3} maxLength={2000} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

// ─── Модал редактирования блока общего задания ────────────────────────────────
//
// v3.9.550: блок ставится на неделю каникул (или «на всё время»), к нему можно
// прикрепить работу или тест из генератора. Выдача классу создаётся сама при
// сохранении — раньше её надо было заранее завести в другом разделе, а блок
// с работой без выдачи ученик не видел вовсе.

const NEW_SESSION = '__new__';

function BlockModal({ open, block, weeks, groupId, draft, onClose, onSave }) {
  const [form] = Form.useForm();
  const [works, setWorks] = useState([]);
  const [tests, setTests] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [loadingWorks, setLoadingWorks] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [files, setFiles] = useState([]);
  const [saving, setSaving] = useState(false);
  const { message } = App.useApp();
  const source = Form.useWatch('source', form);

  const loadSessions = async (kind, id) => {
    if (!id) { setSessions([]); return; }
    try {
      const list = kind === 'test' ? await api.getSessionsByMCTest(id) : await api.getSessionsByWork(id);
      setSessions(list);
    } catch { setSessions([]); }
  };

  useEffect(() => {
    if (!open) return;
    const kind = block?.mc_test_id ? 'test' : 'work';
    form.setFieldsValue({
      title:       block?.title || '',
      description: block?.description || '',
      week:        Number.isInteger(block?.week) ? block.week : 0,
      source:      kind,
      work_id:     block?.work_id || null,
      mc_test_id:  block?.mc_test_id || null,
      session_id:  block?.session_id || NEW_SESSION,
      url:         block?.url || '',
      url_label:   block?.url_label || '',
    });
    setFiles(block?.files || []);
    setSessions([]);

    setLoadingWorks(true);
    Promise.all([api.getWorks({ includeArchived: false }), api.getMCTestsLight()])
      .then(([w, t]) => { setWorks(w); setTests(t); })
      .catch(() => message.error('Не удалось загрузить работы'))
      .finally(() => setLoadingWorks(false));

    if (block?.mc_test_id) loadSessions('test', block.mc_test_id);
    else if (block?.work_id) loadSessions('work', block.work_id);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleItemChange = (kind, id) => {
    form.setFieldValue('session_id', NEW_SESSION);
    loadSessions(kind, id);
  };

  const handleSourceChange = () => {
    form.setFieldsValue({ work_id: null, mc_test_id: null, session_id: NEW_SESSION });
    setSessions([]);
  };

  const handleOk = async () => {
    const values = await form.validateFields();
    const isTest = values.source === 'test';
    const itemId = isTest ? values.mc_test_id : values.work_id;
    const itemTitle = isTest
      ? tests.find((t) => t.id === itemId)?.title || ''
      : works.find((w) => w.id === itemId)?.title || '';
    setSaving(true);
    try {
      let sessionId = null;
      // Выдачу создала сама кампания — её назначение классу следует за статусом.
      let classSession = false;
      if (itemId) {
        const sameItem = isTest ? block?.mc_test_id === itemId : block?.work_id === itemId;
        if (values.session_id && values.session_id !== NEW_SESSION) {
          sessionId = values.session_id;
          classSession = sessionId === block?.session_id && !!block?.class_session;
        } else if (sameItem && block?.session_id) {
          sessionId = block.session_id;
          classSession = !!block.class_session;
        } else {
          // Выдача классу: одна на всех, видна в «Тестах группы» и журнале.
          // В черновике класс не назначаем — ученики увидели бы тест раньше времени.
          const extra = {
            is_open: true,
            student_title: values.title || itemTitle,
            groups: groupId && !draft ? [groupId] : [],
          };
          const created = isTest
            ? await api.createMCTestSession(itemId, extra)
            : await api.createSession({ work: itemId, ...extra });
          sessionId = created.id;
          classSession = true;
        }
      }
      onSave({
        id:          block?.id || uid(),
        title:       values.title,
        description: values.description || '',
        week:        values.week ? Number(values.week) : null,
        work_id:     !isTest ? itemId || null : null,
        work_title:  itemTitle,
        mc_test_id:  isTest ? itemId || null : null,
        session_id:  sessionId,
        class_session: classSession,
        url:         values.url || '',
        url_label:   values.url_label || '',
        files,
      });
      onClose();
    } catch {
      message.error('Не удалось создать выдачу');
    } finally {
      setSaving(false);
    }
  };

  const handleFilePick = (picked) => {
    const newFiles = picked.filter((p) => !files.some((f) => f.id === p.id));
    setFiles((prev) => [...prev, ...newFiles.map((f) => ({ id: f.id, title: f.name || f.title || 'файл', url: f.url || '' }))]);
  };

  const sessionOptions = [
    { value: NEW_SESSION, label: 'Новая выдача классу (создастся при сохранении)' },
    ...sessions.map((s) => ({
      value: s.id,
      label: `${s.student_title || 'Выдача'} · ${dayjs(s.created).format('D MMM')}${s.is_open === false ? ' · закрыта' : ''}`,
    })),
  ];

  return (
    <Modal open={open} title={block?.id ? 'Редактировать блок' : 'Новый блок задания'}
      okText="Сохранить" cancelText="Отмена" confirmLoading={saving}
      onOk={handleOk} onCancel={onClose} destroyOnHidden width={580}
    >
      <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
        <Form.Item name="title" label="Название блока" rules={[{ required: true, message: 'Укажите название' }]}>
          <Input placeholder="Вычислительные навыки" maxLength={300} />
        </Form.Item>
        <Form.Item name="week" label="Когда" extra="Ученик увидит блок внутри этой недели">
          <Select options={[
            { value: 0, label: 'На всё время каникул' },
            ...weeks.map((w) => ({ value: w.week, label: `Неделя ${w.week} · ${w.label}` })),
          ]} />
        </Form.Item>
        <Form.Item name="description" label="Описание / инструкция">
          <Input.TextArea rows={3} placeholder="Что нужно сделать, рекомендации…" maxLength={2000} />
        </Form.Item>
        <Form.Item name="source" label="Решать онлайн">
          <Segmented
            onChange={handleSourceChange}
            options={[
              { value: 'work', label: 'Работа' },
              { value: 'test', label: 'Тест из генератора' },
            ]}
          />
        </Form.Item>
        {source === 'test' ? (
          <Form.Item name="mc_test_id" label="Тест">
            <Select
              allowClear showSearch loading={loadingWorks} optionFilterProp="label"
              placeholder="Тест A/B/C/D или «Вписать ответ» из генераторов"
              onChange={(id) => handleItemChange('test', id)}
              options={tests.map((t) => ({ value: t.id, label: t.title || '(без названия)' }))}
            />
          </Form.Item>
        ) : (
          <Form.Item name="work_id" label="Работа">
            <Select
              allowClear showSearch loading={loadingWorks} optionFilterProp="label"
              placeholder="Выберите работу из «Моих работ»"
              onChange={(id) => handleItemChange('work', id)}
              options={works.map((w) => ({ value: w.id, label: w.title || '(без названия)' }))}
            />
          </Form.Item>
        )}
        <Form.Item noStyle shouldUpdate={(p, c) => p.work_id !== c.work_id || p.mc_test_id !== c.mc_test_id}>
          {({ getFieldValue }) => ((source === 'test' ? getFieldValue('mc_test_id') : getFieldValue('work_id')) ? (
            <Form.Item name="session_id" label="Выдача" extra={groupId ? (draft ? 'Новая выдача назначится классу, когда вы выдадите кампанию' : 'Новая выдача назначается классу кампании') : 'Класс у кампании не выбран — выдача без класса'}>
              <Select options={sessionOptions} />
            </Form.Item>
          ) : null)}
        </Form.Item>
        <Form.Item label="Ссылка">
          <Space.Compact style={{ width: '100%' }}>
            <Form.Item name="url_label" noStyle>
              <Input style={{ width: '35%' }} placeholder="Название" maxLength={80} />
            </Form.Item>
            <Form.Item name="url" noStyle>
              <Input style={{ width: '65%' }} placeholder="https://…" maxLength={500} />
            </Form.Item>
          </Space.Compact>
        </Form.Item>

        {/* Файлы */}
        <Form.Item label="Файлы из библиотеки">
          <Space direction="vertical" style={{ width: '100%' }} size={4}>
            {files.map((f) => (
              <Space key={f.id}>
                <PaperClipOutlined style={{ color: '#999' }} />
                <Text>{f.title}</Text>
                <Button type="link" size="small" danger
                  onClick={() => setFiles((prev) => prev.filter((x) => x.id !== f.id))}>
                  убрать
                </Button>
              </Space>
            ))}
            <Button size="small" icon={<PaperClipOutlined />} onClick={() => setPickerOpen(true)}>
              Добавить из библиотеки
            </Button>
          </Space>
        </Form.Item>
      </Form>

      <MaterialPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={handleFilePick}
        multiple
      />
    </Modal>
  );
}

// ─── Карточка одного блока общего задания ─────────────────────────────────────

function BlockCard({ block, onEdit, onDelete }) {
  const hasItem = block.work_id || block.mc_test_id;
  return (
    <Card
      size="small"
      style={{ marginBottom: 8 }}
      styles={{ body: { padding: '10px 14px' } }}
      extra={
        <Space size={4}>
          <Button size="small" type="text" icon={<EditOutlined />} onClick={onEdit} />
          <Popconfirm title="Удалить блок?" description="Выдача и результаты учеников останутся." okText="Да" cancelText="Нет" onConfirm={onDelete}>
            <Button size="small" type="text" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      }
      title={<Text strong>{block.title}</Text>}
    >
      {block.description && (
        <Paragraph type="secondary" style={{ margin: '0 0 8px', fontSize: 13 }}>
          {block.description}
        </Paragraph>
      )}
      <Space wrap size={6}>
        {hasItem && (
          <Tag icon={<EditOutlined />} color={block.session_id ? 'blue' : 'red'} style={{ cursor: 'default' }}>
            {block.mc_test_id ? 'Тест' : 'Работа'}: {block.work_title || '—'}
            {!block.session_id && ' · нет выдачи, ученик не увидит'}
          </Tag>
        )}
        {block.url && (
          <a href={block.url} target="_blank" rel="noopener noreferrer">
            <Tag icon={<LinkOutlined />}>{block.url_label || block.url}</Tag>
          </a>
        )}
        {(block.files || []).map((f) => (
          <Tag key={f.id} icon={<PaperClipOutlined />}>{f.title}</Tag>
        ))}
      </Space>
    </Card>
  );
}

// ─── Сводка прогресса класса ──────────────────────────────────────────────────

// Порядок чипов: сначала то, что требует реакции учителя.
const PACE_ORDER = [PACE.NOT_STARTED, PACE.BEHIND, PACE.ON_TRACK, PACE.DONE];

function ProgressSummary({ progress, reviewedCount, loading, onOpenStudent }) {
  const { totals } = progress;
  const pct = totals.works ? Math.round((totals.done / totals.works) * 100) : 0;
  const dash = loading ? '…' : null;

  const cells = [
    { label: 'Учеников', value: totals.students },
    { label: 'Есть программа', value: totals.withProgram },
    { label: 'Приступили', value: dash ?? `${totals.startedStudents} из ${totals.withProgram}`, color: '#1677ff' },
    { label: 'Сдано работ', value: dash ?? `${totals.done} из ${totals.works}`, color: '#52c41a' },
    {
      label: 'Решаемость',
      value: dash ?? (totals.quality == null ? '—' : `${Math.round(totals.quality * 100)}%`),
    },
    { label: 'Проверено', value: reviewedCount },
  ];

  return (
    <Card size="small" style={{ marginBottom: 16 }}>
      <Space size={32} wrap style={{ width: '100%' }}>
        {cells.map(({ label, value, color }) => (
          <span key={label}>
            <Text type="secondary" style={{ fontSize: 12 }}>{label}</Text><br />
            <Text strong style={{ fontSize: 20, color }}>{value}</Text>
          </span>
        ))}
        <div style={{ flex: 1, minWidth: 180 }}>
          <Progress
            percent={pct}
            size="small"
            status={loading ? 'active' : 'normal'}
            format={() => `${totals.done}/${totals.works} работ сдано`}
          />
        </div>
      </Space>

      {!loading && (totals.works > 0 || totals.notStarted.length > 0) && (
        <Space size={8} wrap style={{ marginTop: 12 }}>
          {PACE_ORDER.filter((p) => totals.pace[p] > 0).map((p) => (
            <Chip key={p} tone={PACE_TONE[p]}>{PACE_LABEL[p]}: {totals.pace[p]}</Chip>
          ))}
          {totals.notStarted.length > 0 && (
            <>
              <Text type="secondary" style={{ fontSize: 12, marginLeft: 8 }}>Не приступили:</Text>
              {totals.notStarted.slice(0, 8).map((s) => (
                <Button key={s.id} size="small" type="link" style={{ padding: '0 4px', height: 22 }}
                  onClick={() => onOpenStudent(s.id)}>
                  {s.name}
                </Button>
              ))}
              {totals.notStarted.length > 8 && (
                <Text type="secondary" style={{ fontSize: 12 }}>ещё {totals.notStarted.length - 8}</Text>
              )}
            </>
          )}
        </Space>
      )}

      {!loading && totals.works === 0 && (
        <Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 8 }}>
          Прогресс считается по выданным работам. В планах учеников их пока нет —
          файлы, ссылки и устный счёт факта выполнения не оставляют.
        </Text>
      )}
    </Card>
  );
}

// ─── «Собрать всем по слабым темам» (v3.9.550) ───────────────────────────────
//
// Раньше программу собирали по одному ученику: открыть, «Собрать», назад — на
// класс из 25 человек 25 заходов. Здесь те же настройки, что у ученика, и
// проход по всем, у кого программы нет или она пустая.

const BULK_DEFAULTS = {
  algebra: { enabled: true, perTopic: 4, maxTopics: 6 },
  geometry: { enabled: true, perTopic: 4, maxTopics: 4 },
};

function BulkBlockRow({ label, value, onChange }) {
  return (
    <Space wrap>
      <Checkbox checked={value.enabled} onChange={(e) => onChange({ ...value, enabled: e.target.checked })}>
        {label}
      </Checkbox>
      <InputNumber size="small" min={1} max={20} value={value.perTopic} disabled={!value.enabled}
        onChange={(v) => onChange({ ...value, perTopic: v || 1 })} addonAfter="задач/тему" style={{ width: 150 }} />
      <InputNumber size="small" min={1} max={20} value={value.maxTopics} disabled={!value.enabled}
        onChange={(v) => onChange({ ...value, maxTopics: v || 1 })} addonAfter="макс. тем" style={{ width: 140 }} />
    </Space>
  );
}

function BulkBuildModal({ open, targets, range, group, campaignId, onClose, onDone }) {
  const { topics, egeBaseTopics } = useReferenceData();
  const [blocks, setBlocks] = useState(BULK_DEFAULTS);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(null); // { done, total, name }
  const [result, setResult] = useState(null);
  const stopRef = useRef(false);

  useEffect(() => {
    if (open) { setProgress(null); setResult(null); stopRef.current = false; }
  }, [open]);

  const weeks = summerWeeks(range.startDate, range.endDate).length;

  const start = async () => {
    setRunning(true);
    setResult(null);
    stopRef.current = false;
    const topicsById = new Map((topics || []).map((t) => [t.id, t]));
    const year = Number(String(range.startDate).slice(0, 4)) || new Date().getFullYear();
    const config = { startDate: range.startDate, endDate: range.endDate, blocks };
    try {
      // Внешние результаты «Решу» — одни на класс: грузим один раз.
      const external = await loadExternalWeaknessData().catch(() => null);
      setProgress({ done: 0, total: targets.length, name: targets[0]?.name });
      const res = await runBulkBuild({
        students: targets,
        shouldStop: () => stopRef.current,
        onProgress: ({ done, total }) => setProgress({ done, total, name: targets[done]?.name }),
        build: async (student) => {
          const profile = await loadWeaknessProfile({ student, external, egeBaseTopics });
          const { items, kept } = await assembleSummerProgram({
            student, profile, config, group, year, topicsById, campaignId, onlyIfEmpty: true,
          });
          return { items: items.length, skipped: kept === 'has-items' };
        },
      });
      setResult(res);
    } finally {
      setRunning(false);
      onDone();
    }
  };

  return (
    <Modal
      open={open}
      title="Собрать программы всем по слабым темам"
      onCancel={running ? undefined : onClose}
      closable={!running}
      maskClosable={!running}
      destroyOnHidden
      footer={running ? (
        <Button danger onClick={() => { stopRef.current = true; }}>Остановить после текущего</Button>
      ) : result ? (
        <Button type="primary" onClick={onClose}>Готово</Button>
      ) : (
        <Space>
          <Button onClick={onClose}>Отмена</Button>
          <Button type="primary" icon={<ThunderboltOutlined />} disabled={!targets.length || (!blocks.algebra.enabled && !blocks.geometry.enabled)} onClick={start}>
            Собрать ({targets.length})
          </Button>
        </Space>
      )}
    >
      {!running && !result && (
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <Text type="secondary">
            Каждому ученику — работы по его слабым темам алгебры и геометрии, разложенные по {weeks} нед.
            каникул ({dayjs(range.startDate).format('D MMMM')} – {dayjs(range.endDate).format('D MMMM')}).
            Ученики, у которых в программе уже есть работы, не затрагиваются.
          </Text>
          <BulkBlockRow label="Алгебра" value={blocks.algebra} onChange={(v) => setBlocks((b) => ({ ...b, algebra: v }))} />
          <BulkBlockRow label="Геометрия" value={blocks.geometry} onChange={(v) => setBlocks((b) => ({ ...b, geometry: v }))} />
          <Text>
            Соберём: {targets.length ? targets.map((s) => s.name).join(', ') : 'всем уже собрано'}
          </Text>
        </Space>
      )}
      {(running || result) && progress && (
        <Space direction="vertical" style={{ width: '100%' }}>
          <Progress percent={progress.total ? Math.round((progress.done / progress.total) * 100) : 0}
            status={running ? 'active' : 'normal'}
            format={() => `${progress.done}/${progress.total}`} />
          {running && progress.name && <Text type="secondary">Собираю: {progress.name}…</Text>}
        </Space>
      )}
      {result && (
        <Space direction="vertical" size={4} style={{ marginTop: 12 }}>
          <Text>Собрано программ: <b>{result.built}</b></Text>
          {result.empty > 0 && (
            <Text type="secondary">
              Без слабых тем или без данных: {result.empty} — у них только общее задание класса,
              работы можно добавить вручную.
            </Text>
          )}
          {result.skipped > 0 && (
            <Text type="secondary">Уже были с работами, не тронуты: {result.skipped}</Text>
          )}
          {result.failed.length > 0 && (
            <Text type="danger">Не получилось: {result.failed.map((f) => f.student.name).join(', ')}</Text>
          )}
          {result.stopped && <Text type="warning">Остановлено — остальным можно собрать позже.</Text>}
        </Space>
      )}
    </Modal>
  );
}

// ─── Главный компонент ────────────────────────────────────────────────────────

export default function VacationCampaignDetail() {
  const { campaignId } = useParams();
  const navigate = useNavigate();
  const { message } = App.useApp();

  const [campaign, setCampaign]   = useState(null);
  const [groups, setGroups]       = useState([]);
  const [students, setStudents]   = useState([]);
  const [programs, setPrograms]   = useState({});
  const [loading, setLoading]     = useState(true);
  const [editOpen, setEditOpen]   = useState(false);
  const [bulkOpen, setBulkOpen]   = useState(false);
  const [blockModal, setBlockModal] = useState({ open: false, block: null });
  const [factData, setFactData] = useState(null);        // { items, attempts } — факт по выдачам
  const [factLoading, setFactLoading] = useState(false);
  // Сбой чтения ≠ «программ нет»: собирать по таким данным нельзя.
  const [programsFailed, setProgramsFailed] = useState(false);
  const [factFailed, setFactFailed] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const saveTimer = useRef(null);
  // Последний template_config: блоки и даты каникул живут в одном json-поле,
  // сохранение одного не должно стирать другое.
  const templateRef = useRef({});

  // Блоки общего задания (из template_config)
  const [blocks, setBlocks] = useState([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [camp, grps] = await Promise.all([api.getCampaign(campaignId), api.getTeachingGroups({ allYears: true })]);
      setCampaign(camp);
      setGroups(grps);
      setBlocks(camp.template_config?.blocks || []);

      const groupId = camp.group;
      let failed = false;
      const [st, progs] = await Promise.all([
        groupId ? api.getStudentsByGroup(groupId) : Promise.resolve([]),
        api.getCampaignPrograms(campaignId, { strict: true }).catch(() => { failed = true; return {}; }),
      ]);
      setProgramsFailed(failed);
      // Ростер = состав класса ∪ те, у кого в этой кампании уже есть программа.
      // Второе слагаемое — страховка: ученик мог уехать из класса (перевод на
      // новый год, переход к другому учителю), но его задание с проверкой никуда
      // не делось и должно оставаться на странице.
      const byId = new Map(st.filter((x) => !x.external).map((x) => [x.id, x]));
      for (const prog of Object.values(progs)) {
        const stu = prog.expand?.student;
        if (stu && !stu.external && !byId.has(stu.id)) byId.set(stu.id, stu);
      }
      setStudents([...byId.values()].sort(
        (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ru'),
      ));
      setPrograms(progs);
    } catch {
      message.error('Не удалось загрузить кампанию');
    } finally {
      setLoading(false);
    }
  }, [campaignId, message]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { templateRef.current = campaign?.template_config || {}; }, [campaign]);

  const range = useMemo(() => campaignRange(campaign), [campaign]);
  const weeks = useMemo(() => summerWeeks(range.startDate, range.endDate), [range]);

  // Факт выполнения грузим вторым этапом — страница не ждёт его, чтобы отрисоваться.
  const programIds = useMemo(
    () => Object.values(programs).map((p) => p.id).sort().join(','),
    [programs],
  );
  // Выдачи общих блоков: одна на класс, попытки делятся по ученику.
  const blockSessionKey = useMemo(
    () => [...new Set(blocks.map((b) => b.session_id).filter(Boolean))].sort().join(','),
    [blocks],
  );
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setFactFailed(false);
    if (!programIds && !blockSessionKey) { setFactData(null); return undefined; }
    let cancelled = false;
    (async () => {
      setFactLoading(true);
      try {
        const items = programIds ? await api.getCampaignProgramItems(programIds.split(','), { strict: true }) : [];
        const sessionIds = [...new Set([
          ...items.map((i) => i.session),
          ...(blockSessionKey ? blockSessionKey.split(',') : []),
        ].filter(Boolean))];
        const attempts = sessionIds.length
          ? await api.getAttemptsBySessions(sessionIds, {
            fields: 'id,session,status,score,total,submitted_at,created,student', strict: true,
          })
          : [];
        if (!cancelled) setFactData({ items, attempts });
      } catch {
        if (!cancelled) { setFactData(null); setFactFailed(true); }
      } finally {
        if (!cancelled) setFactLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [programIds, blockSessionKey, reloadKey]);

  // Автосохранение блоков с debounce 800ms
  const saveBlocks = useCallback((nextBlocks) => {
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try {
        const next = { ...templateRef.current, blocks: nextBlocks };
        await api.updateCampaign(campaignId, { template_config: next });
        templateRef.current = next;
      } catch {
        message.error('Ошибка сохранения');
      }
    }, 800);
  }, [campaignId, message]);

  const handleBlockSave = (saved) => {
    setBlocks((prev) => {
      const idx = prev.findIndex((b) => b.id === saved.id);
      const next = idx >= 0
        ? prev.map((b, i) => (i === idx ? saved : b))
        : [...prev, saved];
      saveBlocks(next);
      return next;
    });
  };

  const handleBlockDelete = (id) => {
    setBlocks((prev) => {
      const next = prev.filter((b) => b.id !== id);
      saveBlocks(next);
      return next;
    });
  };

  const handleCampaignSave = async ({ range: dates, ...data }) => {
    try {
      const template = { ...templateRef.current, blocks };
      if (dates?.[0] && dates?.[1]) { template.startDate = dates[0]; template.endDate = dates[1]; }
      const updated = await api.updateCampaign(campaignId, { ...data, template_config: template });
      templateRef.current = updated.template_config || template;
      const from = campaign.status;
      setCampaign(updated);
      message.success(from === 'draft' && updated.status === 'issued' ? 'Кампания выдана классу' : 'Сохранено');
      await syncClassSessions(from, updated);
    } catch {
      message.error('Ошибка сохранения');
    }
  };

  // Выдачи общих блоков: у выданной кампании назначены классу, у черновика — нет.
  const syncClassSessions = async (from, updated) => {
    const patches = classSessionPatches(blocks, { from, to: updated.status, groupId: updated.group });
    const res = await Promise.allSettled(patches.map(({ id, groups: g }) => api.updateSession(id, { groups: g })));
    if (res.some((r) => r.status === 'rejected')) {
      message.warning('Статус сохранён, но часть общих работ не переназначилась — проверьте «Тесты группы» в карточке класса');
    }
  };

  const handleIssue = async () => {
    setIssuing(true);
    try { await handleCampaignSave({ status: 'issued' }); } finally { setIssuing(false); }
  };

  const handleToggleReviewed = async (studentId) => {
    const prog = programs[studentId];
    if (!prog) return;
    try {
      const updated = await api.markReviewed(prog.id, !prog.reviewed_at);
      setPrograms((prev) => ({ ...prev, [studentId]: { ...prog, ...updated } }));
    } catch {
      message.error('Ошибка');
    }
  };

  // Прогресс = факт по выдачам (attempts), а не статус программы: его никто не двигает.
  const progress = useMemo(() => computeCampaignProgress({
    students,
    programs,
    items: factData?.items || [],
    attempts: factData?.attempts || [],
    campaign,
    blocks,
    blockConfig: range,
    now: new Date(),
  }), [students, programs, factData, campaign, blocks, range]);

  // Кому «Собрать всем»: нет программы или она пустая (по пунктам из факта).
  const bulkTargets = useMemo(() => {
    const counts = new Map();
    for (const it of factData?.items || []) counts.set(it.program, (counts.get(it.program) || 0) + 1);
    return studentsToBuild(students, programs, counts);
  }, [students, programs, factData]);

  // Состав программ известен достоверно — только тогда можно собирать.
  const bulkReady = !programsFailed && !factLoading && !factFailed && (!programIds || !!factData);
  const factHidden = factLoading || factFailed;
  const withoutProgram = useMemo(() => students.filter((s) => !programs[s.id]).length, [students, programs]);

  const blockGroups = useMemo(() => blocksByWeek(blocks, weeks.length), [blocks, weeks]);

  const reviewedCount = useMemo(
    () => students.filter((s) => !!programs[s.id]?.reviewed_at).length,
    [students, programs],
  );

  const group = useMemo(() => groups.find((g) => g.id === campaign?.group), [groups, campaign]);
  // Куда уехал класс после перевода на новый учебный год: кампания остаётся на
  // прошлогодней группе, а искать её учитель идёт в новый класс.
  const successor = useMemo(
    () => (campaign?.group ? buildGroupLineage(groups, campaign.group).descendants.at(-1) : null),
    [groups, campaign],
  );

  const rosterColumns = [
    {
      title: 'Ученик',
      dataIndex: 'name',
      fixed: 'left',
      width: 200,
      render: (name) => <Text strong>{name}</Text>,
    },
    {
      title: 'Программа',
      key: 'status',
      width: 110,
      render: (_, s) => {
        const prog = programs[s.id];
        if (!prog) return <Text type="secondary">Нет</Text>;
        return programTag(prog, campaign);
      },
    },
    {
      title: 'Выполнено',
      key: 'progress',
      width: 170,
      sorter: (a, b) => {
        const ratio = (id) => {
          const p = progress.byStudent[id];
          return p?.works ? p.done / p.works : -1;
        };
        return ratio(a.id) - ratio(b.id);
      },
      render: (_, s) => {
        if (factHidden) return <Text type="secondary">{factFailed ? '—' : '…'}</Text>;
        const p = progress.byStudent[s.id];
        if (!p || !p.works) return <Text type="secondary">—</Text>;
        return (
          <Tooltip title={p.inProgress ? `${p.inProgress} начато, но не сдано` : null}>
            <Progress
              percent={Math.round((p.done / p.works) * 100)}
              size="small"
              status={p.pace === PACE.BEHIND ? 'exception' : (p.done >= p.works ? 'success' : 'normal')}
              format={() => `${p.done}/${p.works}${p.inProgress ? ` +${p.inProgress}` : ''}`}
            />
          </Tooltip>
        );
      },
    },
    {
      title: 'Темп',
      key: 'pace',
      width: 130,
      sorter: (a, b) => {
        const rank = { [PACE.NOT_STARTED]: 0, [PACE.BEHIND]: 1, [PACE.ON_TRACK]: 2, [PACE.DONE]: 3, [PACE.NO_PLAN]: 4 };
        return (rank[progress.byStudent[a.id]?.pace] ?? 9) - (rank[progress.byStudent[b.id]?.pace] ?? 9);
      },
      render: (_, s) => {
        if (factHidden) return <Text type="secondary">{factFailed ? '—' : '…'}</Text>;
        const p = progress.byStudent[s.id];
        if (!p || p.pace === PACE.NO_PLAN) return <Text type="secondary">—</Text>;
        const hint = p.expected == null
          ? 'Даты плана не заданы — темп относительно плана не считается'
          : `Ожидалось к сегодня: ${p.expected} из ${p.works}`;
        return (
          <Tooltip title={hint}>
            <span>
              <Chip tone={PACE_TONE[p.pace]}>
                {PACE_LABEL[p.pace]}{p.behindBy > 0 ? ` на ${p.behindBy}` : ''}
              </Chip>
            </span>
          </Tooltip>
        );
      },
    },
    {
      title: 'Решаемость',
      key: 'quality',
      width: 110,
      sorter: (a, b) => (progress.byStudent[a.id]?.quality ?? -1) - (progress.byStudent[b.id]?.quality ?? -1),
      render: (_, s) => {
        if (factHidden) return <Text type="secondary">{factFailed ? '—' : '…'}</Text>;
        const p = progress.byStudent[s.id];
        if (!p || p.quality == null) return <Text type="secondary">—</Text>;
        return (
          <Tooltip title={`Верно ${p.correct} из ${p.answered} задач (лучшая попытка каждой работы)`}>
            <Text strong>{Math.round(p.quality * 100)}%</Text>
          </Tooltip>
        );
      },
    },
    {
      title: 'Активность',
      key: 'activity',
      width: 120,
      sorter: (a, b) => (progress.byStudent[a.id]?.lastActivity?.getTime() || 0)
        - (progress.byStudent[b.id]?.lastActivity?.getTime() || 0),
      render: (_, s) => {
        if (factHidden) return <Text type="secondary">{factFailed ? '—' : '…'}</Text>;
        const p = progress.byStudent[s.id];
        const label = lastActivityLabel(p?.lastActivity);
        if (!label) return <Text type="secondary">—</Text>;
        return (
          <Tooltip title={dayjs(p.lastActivity).format('D MMMM YYYY, HH:mm')}>
            <Text type="secondary">{label}</Text>
          </Tooltip>
        );
      },
    },
    {
      title: 'Проверено',
      key: 'reviewed',
      width: 100,
      render: (_, s) => {
        const prog = programs[s.id];
        if (!prog) return null;
        return (
          <Switch
            size="small"
            checked={!!prog.reviewed_at}
            onChange={() => handleToggleReviewed(s.id)}
            checkedChildren={<CheckOutlined />}
          />
        );
      },
    },
    {
      title: '',
      key: 'action',
      width: 120,
      render: (_, s) => {
        const prog = programs[s.id];
        if (prog) {
          return (
            <Button size="small" icon={<EditOutlined />}
              onClick={() => navigate(`/app/summer/${s.id}?campaign=${campaignId}`)}>
              Открыть
            </Button>
          );
        }
        return (
          <Button size="small" icon={<PlusOutlined />} type="dashed"
            onClick={() => navigate(`/app/summer/${s.id}?campaign=${campaignId}`)}>
            Создать
          </Button>
        );
      },
    },
  ];

  if (loading) return <div style={{ textAlign: 'center', padding: 64 }}><Spin /></div>;
  if (!campaign) return null;


  return (
    <div>
      <WorkspacePageHeader
        accent="violet"
        title={campaign.title || '(без названия)'}
        subtitle={
          <Space size={8}>
            {campaign.season && <Chip tone="violet">{campaign.season}</Chip>}
            {campaign.year && <Text type="secondary">{campaign.year}</Text>}
            {group && <GroupChip id={group.id}>{group.name}</GroupChip>}
            {successor && (
              <Text type="secondary" style={{ fontSize: 12 }}>
                класс продолжается как <GroupChip id={successor.id}>{successor.name}</GroupChip>
              </Text>
            )}
            <Tag color={STATUS_COLOR[campaign.status] || 'default'}>
              {STATUS_LABEL[campaign.status] || campaign.status}
            </Tag>
            <Text type="secondary">
              Каникулы {dayjs(range.startDate).format('D MMM')} – {dayjs(range.endDate).format('D MMM')}
            </Text>
          </Space>
        }
        extra={
          <Space>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/app/summer')}>Назад</Button>
            <Button icon={<EditOutlined />} onClick={() => setEditOpen(true)}>Настройки</Button>
            {campaign.status === 'draft' && (
              <Popconfirm
                title="Выдать кампанию классу?"
                description={(
                  <div style={{ maxWidth: 300 }}>
                    Ученики сразу увидят общее задание и свои программы.
                    {!programsFailed && withoutProgram > 0 && ` Без программы пока ${withoutProgram} — у них задание не появится.`}
                  </div>
                )}
                okText="Выдать" cancelText="Отмена" onConfirm={handleIssue}
              >
                <Button type="primary" icon={<SendOutlined />} loading={issuing}>Выдать классу</Button>
              </Popconfirm>
            )}
          </Space>
        }
      />

      {campaign.status === 'draft' && (
        <Alert type="warning" showIcon style={{ marginBottom: 16 }}
          message="Черновик: ученики этого задания пока не видят" />
      )}
      {(programsFailed || factFailed) && (
        <Alert type="error" showIcon style={{ marginBottom: 16 }}
          message={programsFailed ? 'Не удалось прочитать программы учеников' : 'Не удалось прочитать работы и результаты учеников'}
          action={<Button size="small" onClick={() => { if (programsFailed) load(); else setReloadKey((k) => k + 1); }}>Повторить</Button>} />
      )}

      {/* ── Общая инструкция ── */}
      {campaign.instructions && (
        <Collapse size="small" style={{ marginBottom: 16 }}
          items={[{
            key: '1',
            label: 'Общая инструкция для учеников',
            children: <Paragraph style={{ margin: 0 }}>{campaign.instructions}</Paragraph>,
          }]}
        />
      )}

      {/* ── Общее задание для класса ── */}
      <Card
        size="small"
        style={{ marginBottom: 16 }}
        title={
          <Space>
            <span>📋 Общее задание для класса</span>
            <Text type="secondary" style={{ fontWeight: 400, fontSize: 12 }}>
              — одинаковое для всех, по неделям каникул
            </Text>
          </Space>
        }
        extra={
          <Button
            size="small"
            icon={<PlusOutlined />}
            onClick={() => setBlockModal({ open: true, block: null })}
          >
            Добавить блок
          </Button>
        }
      >
        {blocks.length === 0 ? (
          <Text type="secondary" style={{ fontSize: 13 }}>
            Нет общих блоков. Добавьте работу, тест из генератора, ссылку или файлы — на всё время
            или на конкретную неделю. Это видно всем ученикам класса.
          </Text>
        ) : (
          <>
            {blockGroups.top.length > 0 && weeks.length > 0 && blockGroups.byWeek.size > 0 && (
              <Text type="secondary" style={{ display: 'block', fontSize: 12, marginBottom: 6 }}>На всё время каникул</Text>
            )}
            {blockGroups.top.map((b) => (
              <BlockCard
                key={b.id}
                block={b}
                onEdit={() => setBlockModal({ open: true, block: b })}
                onDelete={() => handleBlockDelete(b.id)}
              />
            ))}
            {weeks.filter((w) => blockGroups.byWeek.has(w.week)).map((w) => (
              <div key={w.week}>
                <Text type="secondary" style={{ display: 'block', fontSize: 12, margin: '10px 0 6px' }}>
                  Неделя {w.week} · {w.label}
                </Text>
                {blockGroups.byWeek.get(w.week).map((b) => (
                  <BlockCard
                    key={b.id}
                    block={b}
                    onEdit={() => setBlockModal({ open: true, block: b })}
                    onDelete={() => handleBlockDelete(b.id)}
                  />
                ))}
              </div>
            ))}
          </>
        )}
      </Card>

      {/* ── Прогресс класса ── */}
      {students.length > 0 && !programsFailed && !factFailed && (
        <ProgressSummary
          progress={progress}
          reviewedCount={reviewedCount}
          loading={factLoading}
          onOpenStudent={(sid) => navigate(`/app/summer/${sid}?campaign=${campaignId}`)}
        />
      )}

      {/* ── Индивидуальные задания (ростер) ── */}
      <Card
        size="small"
        title={
          <Space>
            <UserOutlined />
            <span>Индивидуальные задания</span>
            {campaign.deadline && (
              <Text type="secondary" style={{ fontWeight: 400 }}>
                · Дедлайн: {dayjs(campaign.deadline).format('D MMMM YYYY')}
              </Text>
            )}
          </Space>
        }
        extra={
          students.length > 0 && !programsFailed && (
            <Button
              size="small" icon={<ThunderboltOutlined />}
              disabled={!bulkReady || !bulkTargets.length}
              title={factFailed ? 'Не удалось прочитать программы учеников' : bulkReady && !bulkTargets.length ? 'У всех учеников в программе уже есть работы' : undefined}
              onClick={() => setBulkOpen(true)}
            >
              Собрать всем по слабым темам{bulkReady && bulkTargets.length ? ` (${bulkTargets.length})` : ''}
            </Button>
          )
        }
      >
        {!campaign.group ? (
          <Text type="secondary">
            Группа не выбрана.{' '}
            <Button type="link" size="small" onClick={() => setEditOpen(true)}>Указать группу</Button>
          </Text>
        ) : programsFailed ? (
          <Text type="secondary">Список появится, когда программы прочитаются.</Text>
        ) : students.length === 0 ? (
          <Text type="secondary">В группе нет учеников (или все без аккаунта).</Text>
        ) : (
          <Table
            dataSource={students}
            columns={rosterColumns}
            rowKey="id"
            pagination={false}
            size="small"
            scroll={{ x: 1080 }}
          />
        )}
      </Card>

      {/* ── Модалы ── */}
      <EditCampaignModal
        open={editOpen}
        campaign={campaign}
        groups={groups}
        onClose={() => setEditOpen(false)}
        onSave={handleCampaignSave}
      />

      <BlockModal
        open={blockModal.open}
        block={blockModal.block}
        weeks={weeks}
        groupId={campaign.group || null}
        draft={campaign.status === 'draft'}
        onClose={() => setBlockModal({ open: false, block: null })}
        onSave={handleBlockSave}
      />

      <BulkBuildModal
        open={bulkOpen}
        targets={bulkTargets}
        range={range}
        group={group || null}
        campaignId={campaignId}
        onClose={() => setBulkOpen(false)}
        onDone={async () => {
          try {
            setPrograms(await api.getCampaignPrograms(campaignId, { strict: true }));
          } catch { setProgramsFailed(true); }
          setReloadKey((k) => k + 1);
        }}
      />
    </div>
  );
}
