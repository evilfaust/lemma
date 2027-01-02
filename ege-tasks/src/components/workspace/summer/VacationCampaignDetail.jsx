import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Alert, App, Button, Card, Checkbox, Collapse, DatePicker, Form, Input, InputNumber, Modal, Popconfirm,
  Progress, Segmented, Select, Space, Spin, Tag, Typography,
} from 'antd';
import {
  ArrowLeftOutlined, CalendarOutlined, CheckCircleOutlined, DeleteOutlined, EditOutlined,
  LinkOutlined, PaperClipOutlined, PlusOutlined, SendOutlined, ThunderboltOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { api } from '../../../shared/services/pocketbase';
import { WorkspacePageHeader, Chip, GroupChip } from '../ui';
import { groupSelectLabel } from './groupLabel';
import { buildGroupLineage } from '../../../utils/yearRollover';
import MaterialPickerModal from '../MaterialPickerModal';
import { useReferenceData } from '../../../contexts/ReferenceDataContext';
import { loadExternalWeaknessData, loadStudentPractice } from '../../../hooks/useStudentWeaknessProfile';
import { campaignStages, periodNumber, personalPeriods } from '../../../shared/utils/vacationStages';
import { blocksByPeriod, campaignRange, classSessionPatches, programPeriods } from '../../../shared/utils/vacationProgram';
import { assembleSummerProgram } from './buildProgram';
import { loadPersonalFolder } from './personalWork';
import SingleWorkChoice from './SingleWorkChoice';
import { runBulkBuild, studentsToBuild } from './campaignBulk';
import { computeCampaignProgress } from './campaignProgress';
import { buildBoard } from './campaign/boardModel';
import { ensureProgram, openForStudents } from './campaign/issueWork';
import ReadinessModal from './campaign/ReadinessModal';
import PracticeModal from './PracticeModal';
import WorkTasksDrawer from './WorkTasksDrawer';
import CampaignBoard from './campaign/CampaignBoard';
import CellDrawer from './campaign/CellDrawer';
import IssueWorkModal from './campaign/IssueWorkModal';
import StagesModal from './campaign/StagesModal';

const { Text, Paragraph } = Typography;

// ─── helpers ─────────────────────────────────────────────────────────────────

const STATUS_COLOR = { draft: 'default', issued: 'blue', archived: 'default' };
const STATUS_LABEL = { draft: 'Черновик', issued: 'Выдано', archived: 'Архив' };

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

// ─── Модал редактирования кампании ───────────────────────────────────────────

function EditCampaignModal({ open, campaign, groups, onClose, onSave }) {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const staged = campaignStages(campaign).length > 0;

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
      const ok = await onSave({
        ...values,
        deadline: values.deadline ? values.deadline.toISOString() : null,
        range: values.range ? values.range.map((d) => d.format('YYYY-MM-DD')) : null,
      });
      if (ok !== false) onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} title="Настройки задания" okText="Сохранить"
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
        {staged ? (
          <Form.Item label="Каникулы">
            <Text type="secondary">Даты берутся из этапов — кнопка «Этапы» над таблицей</Text>
          </Form.Item>
        ) : (
          <Form.Item name="range" label="Каникулы" extra="По этим датам идут недели задания">
            <DatePicker.RangePicker style={{ width: '100%' }} format="D MMMM YYYY" allowClear={false} />
          </Form.Item>
        )}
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
// v3.9.550: блок ставится в этап или неделю каникул (или «на всё время»), к нему можно
// прикрепить работу или тест из генератора. Выдача классу создаётся сама при
// сохранении — раньше её надо было заранее завести в другом разделе, а блок
// с работой без выдачи ученик не видел вовсе.

const NEW_SESSION = '__new__';

function BlockModal({ open, block, defaultWeek, periods, groupId, draft, onClose, onSave }) {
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
      week:        periods.find((p) => p.week === periodNumber(block ? block.week : defaultWeek))?.week || 0,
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
    <Modal open={open} title={block?.id ? 'Общее задание класса' : 'Новое общее задание'}
      okText="Сохранить" cancelText="Отмена" confirmLoading={saving}
      onOk={handleOk} onCancel={onClose} destroyOnHidden width={580}
    >
      <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
        <Form.Item name="title" label="Название" rules={[{ required: true, message: 'Укажите название' }]}>
          <Input placeholder="Вычислительные навыки" maxLength={300} />
        </Form.Item>
        <Form.Item name="week" label="Когда" extra="Ученик увидит задание внутри этого срока">
          <Select options={[
            { value: 0, label: 'На всё время каникул' },
            ...periods.map((p) => ({ value: p.week, label: `${p.name} · ${p.label}` })),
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
            <Form.Item name="session_id" label="Выдача" extra={groupId ? (draft ? 'Новая выдача назначится классу, когда вы выдадите задание' : 'Новая выдача назначается классу') : 'Класс у задания не выбран — выдача без класса'}>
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

function BlockCard({ block, onEdit, onTasks, onDelete }) {
  const hasItem = block.work_id || block.mc_test_id;
  return (
    <Card
      size="small"
      style={{ marginBottom: 8 }}
      styles={{ body: { padding: '10px 14px' } }}
      extra={
        <Space size={4}>
          {block.work_id && <Button size="small" onClick={onTasks}>Название и задачи</Button>}
          <Button size="small" type="text" icon={<EditOutlined />} aria-label="Настроить задание" onClick={onEdit} />
          <Popconfirm title="Удалить общее задание?" description="Выдача и результаты учеников останутся." okText="Да" cancelText="Нет" onConfirm={onDelete}>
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

function BlockGroup({ title, blocks, onEdit, onTasks, onDelete }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <Text type="secondary" style={{ display: 'block', fontSize: 12, marginBottom: 6 }}>{title}</Text>
      {blocks.map((b) => (
        <BlockCard key={b.id} block={b} onEdit={() => onEdit(b)} onTasks={() => onTasks(b)} onDelete={() => onDelete(b.id)} />
      ))}
    </div>
  );
}

// ─── Сводка прогресса класса ──────────────────────────────────────────────────

// Кто отстаёт, видно в таблице и её фильтре — здесь только итог по классу.
function ProgressSummary({ progress, reviewedCount }) {
  const { totals } = progress;
  const cells = [
    { label: 'Приступили', value: `${totals.startedStudents} из ${totals.withProgram}` },
    { label: 'Сдано работ', value: `${totals.done} из ${totals.works}` },
    { label: 'Решаемость', value: totals.quality == null ? '—' : `${Math.round(totals.quality * 100)}%` },
    { label: 'Проверено', value: `${reviewedCount} из ${totals.withProgram}` },
  ];
  return (
    <div className="vb-summary">
      {cells.map(({ label, value }) => (
        <span key={label} className="vb-summary__cell">{label}<b>{value}</b></span>
      ))}
    </div>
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

function BulkBuildModal({ open, targets, range, periods, sharedBlocks, group, campaign, onClose, onDone }) {
  const { topics, egeBaseTopics } = useReferenceData();
  const [blocks, setBlocks] = useState(BULK_DEFAULTS);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(null); // { done, total, name }
  const [result, setResult] = useState(null);
  const [chosen, setChosen] = useState([]); // этапы, куда раскладывать
  const [single, setSingle] = useState(true); // одна работа на этап
  const [noSimilar, setNoSimilar] = useState(false);
  const stopRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setProgress(null); setResult(null); setNoSimilar(false); stopRef.current = false;
    setChosen(personalPeriods(periods, sharedBlocks).map((p) => p.week));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const staged = periods.some((p) => p.stage);
  // В порядке показа: первые темы — в первый этап.
  const weekNumbers = periods.map((p) => p.week).filter((w) => !staged || chosen.includes(w));

  const start = async () => {
    setRunning(true);
    setResult(null);
    stopRef.current = false;
    const topicsById = new Map((topics || []).map((t) => [t.id, t]));
    const year = Number(String(range.startDate).slice(0, 4)) || new Date().getFullYear();
    const config = { startDate: range.startDate, endDate: range.endDate, blocks, single };
    const pools = new Map(); // задачи тем — одни на класс
    const periodNames = new Map(periods.map((p) => [p.week, p.name]));
    try {
      // Внешние результаты «Решу» — одни на класс: грузим один раз.
      const [external, folder] = await Promise.all([loadExternalWeaknessData().catch(() => null), loadPersonalFolder(campaign)]);
      setProgress({ done: 0, total: targets.length, name: targets[0]?.name });
      const res = await runBulkBuild({
        students: targets,
        shouldStop: () => stopRef.current,
        onProgress: ({ done, total }) => setProgress({ done, total, name: targets[done]?.name }),
        build: async (student) => {
          const { profile, history } = await loadStudentPractice({ student, external, egeBaseTopics });
          const { items, kept, similarFailed } = await assembleSummerProgram({
            student, profile, history, config, group, year, topicsById, campaignId: campaign.id, onlyIfEmpty: true, weekNumbers,
            commonBlocks: sharedBlocks, pools, periodNames, folder,
          });
          if (similarFailed) setNoSimilar(true);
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
      title="Собрать по слабым темам"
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
          <Button type="primary" icon={<ThunderboltOutlined />} disabled={!targets.length || !weekNumbers.length || (!blocks.algebra.enabled && !blocks.geometry.enabled)} onClick={start}>
            Собрать ({targets.length})
          </Button>
        </Space>
      )}
    >
      {!running && !result && (
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <Text type="secondary">
            Каждому ученику — задачи по его слабым темам: сначала похожие на те, где он ошибся.
            Решённое раньше и задачи общей работы не повторяются. Темы раскладываются поровну
            по {staged ? 'выбранным этапам' : `неделям каникул (${periods.length})`}.
            Ученики, у которых в программе уже есть работы, не затрагиваются.
          </Text>
          {staged && (
            <Checkbox.Group value={chosen} onChange={setChosen}
              options={periods.map((p) => ({ value: p.week, label: `${p.name} · ${p.label}` }))} />
          )}
          <BulkBlockRow label="Алгебра" value={blocks.algebra} onChange={(v) => setBlocks((b) => ({ ...b, algebra: v }))} />
          <BulkBlockRow label="Геометрия" value={blocks.geometry} onChange={(v) => setBlocks((b) => ({ ...b, geometry: v }))} />
          <SingleWorkChoice value={single} onChange={setSingle} staged={staged} />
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
          {noSimilar && <Text type="warning">Сервис похожих задач не ответил — задачи подобраны по подтемам ошибок.</Text>}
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
  const [blockModal, setBlockModal] = useState({ open: false, block: null, week: null });
  const [stagesOpen, setStagesOpen] = useState(false);
  const [issueStart, setIssueStart] = useState(null);  // { week, studentIds? } — окно «Работа выбранным»
  const [openCell, setOpenCell] = useState(null);      // { studentId, columnKey }
  const [tasksOf, setTasksOf] = useState(null);        // { target, student, cell } — правим работу на месте
  const [practice, setPractice] = useState(null);      // { student, week } — подбор задач по ошибкам
  const [checking, setChecking] = useState(false);     // окно «Проверить» / «Выдать классу»
  const [opening, setOpening] = useState(false);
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
  const templateQueue = useRef(Promise.resolve());

  // Блоки общего задания (из template_config)
  const [blocks, setBlocks] = useState([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [camp, grps] = await Promise.all([api.getCampaign(campaignId), api.getTeachingGroups({ allYears: true })]);
      setCampaign(camp);
      templateRef.current = camp.template_config || {};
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
      message.error('Не удалось загрузить задание');
    } finally {
      setLoading(false);
    }
  }, [campaignId, message]);

  useEffect(() => { load(); }, [load]);

  const range = useMemo(() => campaignRange(campaign), [campaign]);
  // Этапы, а без них — недели каникул.
  const periods = useMemo(() => programPeriods(null, campaign), [campaign]);
  const staged = periods.some((p) => p.stage);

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

  // Блоки, даты и этапы лежат в одном json: записи идут по очереди, каждая —
  // поверх ответа предыдущей, иначе одна стёрла бы другую.
  const saveTemplate = useCallback((patch, data = {}) => {
    const run = templateQueue.current.catch(() => {}).then(async () => {
      const next = { ...templateRef.current, ...patch };
      const updated = await api.updateCampaign(campaignId, { ...data, template_config: next });
      templateRef.current = updated?.template_config || next;
      return updated;
    });
    templateQueue.current = run;
    return run;
  }, [campaignId]);

  // Автосохранение блоков с debounce 800ms
  const saveBlocks = useCallback((nextBlocks) => {
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try {
        await saveTemplate({ blocks: nextBlocks });
      } catch {
        message.error('Ошибка сохранения');
      }
    }, 800);
  }, [saveTemplate, message]);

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

  // Сразу и с ошибкой наружу: за блоком уже стоит другая работа.
  const saveBlockNow = async (saved) => {
    clearTimeout(saveTimer.current);
    const next = blocks.map((b) => (b.id === saved.id ? saved : b));
    await saveTemplate({ blocks: next });
    setBlocks(next);
  };

  // → false, если не сохранилось: окно остаётся открытым со всем набранным.
  const handleCampaignSave = async ({ range: dates, stages, ...data }) => {
    clearTimeout(saveTimer.current); // блоки уйдут этой же записью
    const from = campaign.status;
    let updated;
    try {
      updated = await saveTemplate({
        blocks,
        ...(dates?.[0] && dates?.[1] ? { startDate: dates[0], endDate: dates[1] } : {}),
        ...(stages ? { stages } : {}),
      }, data);
    } catch {
      message.error('Ошибка сохранения');
      saveBlocks(blocks);
      return false;
    }
    setCampaign(updated);
    message.success(from !== 'issued' && updated.status === 'issued' ? 'Задание выдано классу' : 'Сохранено');
    await syncClassSessions(from, updated);
    return true;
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
    try {
      if (await handleCampaignSave({ status: 'issued' })) setChecking(false);
    } finally { setIssuing(false); }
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

  // Состав программ известен достоверно — только тогда можно собирать и менять этапы.
  const factReady = !programsFailed && !factFailed && ((!programIds && !blockSessionKey) || !!factData);
  const bulkReady = factReady && !factLoading;
  const withoutProgram = useMemo(() => students.filter((s) => !programs[s.id]), [students, programs]);

  const blockGroups = useMemo(() => blocksByPeriod(blocks, periods), [blocks, periods]);
  const board = useMemo(() => buildBoard({
    students, programs, items: factData?.items || [], attempts: factData?.attempts || [], blocks, campaign, now: new Date(),
  }), [students, programs, factData, blocks, campaign]);

  // Где уже лежат работы: этап с работами не удалить, а первые этапы
  // предлагаются по занятым неделям.
  const placed = useMemo(() => {
    const numbers = (list, get) => list.map((x) => periodNumber(get(x))).filter(Boolean);
    const shared = numbers(blocks, (b) => b.week);
    const personal = numbers(factData?.items || [], (it) => it.params?.week);
    const counts = new Map();
    [...shared, ...personal].forEach((n) => counts.set(n, (counts.get(n) || 0) + 1));
    return { shared, personal, counts };
  }, [blocks, factData]);

  // После выдачи, переноса или удаления: программы и факт заново.
  const reload = async () => {
    try {
      setPrograms(await api.getCampaignPrograms(campaignId, { strict: true }));
    } catch { setProgramsFailed(true); }
    setReloadKey((k) => k + 1);
  };

  const readinessData = useMemo(
    () => ({ campaign, students, programs, items: factData?.items || [], blocks }),
    [campaign, students, programs, factData, blocks],
  );

  const openStudent = (id) => navigate(`/app/summer/${id}?campaign=${campaignId}`);

  const addPrograms = async () => {
    setOpening(true);
    const res = await openForStudents(api, { students: withoutProgram, campaign });
    await reload();
    setOpening(false);
    if (res.failed.length) message.error(`Не получилось: ${res.failed.map((s) => s.name).join(', ')}`);
    else message.success('Программы созданы');
  };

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

  const cellRow = openCell && board.rows.find((r) => r.student.id === openCell.studentId);
  const cellColumn = openCell && board.columns.find((c) => c.key === openCell.columnKey);
  const editBlockTasks = (block) => setTasksOf({ target: { block } });
  const editBlock = (block) => { setOpenCell(null); setBlockModal({ open: true, block, week: null }); };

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
            {group && <GroupChip id={group.id} name={group.name} />}
            {successor && (
              <Text type="secondary" style={{ fontSize: 12 }}>
                класс продолжается как <GroupChip id={successor.id} name={successor.name} />
              </Text>
            )}
            <Tag color={STATUS_COLOR[campaign.status] || 'default'}>
              {STATUS_LABEL[campaign.status] || campaign.status}
            </Tag>
            <Text type="secondary">
              Каникулы {dayjs(range.startDate).format('D MMM')} – {dayjs(range.endDate).format('D MMM')}
              {campaign.deadline && ` · сдать до ${dayjs(campaign.deadline).format('D MMMM')}`}
            </Text>
          </Space>
        }
        extra={
          <Space>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/app/summer')}>Назад</Button>
            <Button icon={<EditOutlined />} onClick={() => setEditOpen(true)}>Настройки</Button>
            <Button type={campaign.status === 'issued' ? 'default' : 'primary'} icon={campaign.status === 'issued' ? <CheckCircleOutlined /> : <SendOutlined />}
              disabled={!factReady} loading={issuing} onClick={() => setChecking(true)}>
              {campaign.status === 'issued' ? 'Проверить' : 'Выдать классу'}
            </Button>
          </Space>
        }
      />

      {campaign.status === 'draft' && (
        <Alert type="warning" showIcon style={{ marginBottom: 16 }}
          message="Черновик: ученики этого задания пока не видят" />
      )}
      {campaign.status === 'archived' && dayjs(range.endDate).endOf('day').isAfter(dayjs()) && (
        <Alert type="warning" showIcon style={{ marginBottom: 16 }}
          message="Задание в архиве: ученики его не видят, хотя каникулы ещё не кончились" />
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

      {/* ── Ученики по этапам ── */}
      <Card
        size="small"
        style={{ marginBottom: 16 }}
        title={staged ? 'Ученики по этапам' : 'Ученики по неделям'}
        extra={(
          <Space wrap>
            {students.length > 0 && !programsFailed && (
              <Button
                size="small" icon={<ThunderboltOutlined />}
                disabled={!bulkReady || !bulkTargets.length}
                title={factFailed ? 'Не удалось прочитать программы учеников' : bulkReady && !bulkTargets.length ? 'У всех учеников в программе уже есть работы' : undefined}
                onClick={() => setBulkOpen(true)}
              >
                Собрать по слабым темам{bulkReady && bulkTargets.length ? ` (${bulkTargets.length})` : ''}
              </Button>
            )}
            <Button size="small" icon={<CalendarOutlined />} disabled={!bulkReady} onClick={() => setStagesOpen(true)}>
              {staged ? 'Этапы' : 'Разбить на этапы'}
            </Button>
            {students.length > 0 && !programsFailed && (
              <Button size="small" type="primary" icon={<PlusOutlined />} disabled={!factReady}
                onClick={() => setIssueStart({ week: personalPeriods(periods, blocks).find((p) => p.stage)?.week ?? null })}>
                Выдать работу
              </Button>
            )}
          </Space>
        )}
      >
        {programsFailed || factFailed ? (
          <Text type="secondary">Таблица появится, когда работы и результаты прочитаются.</Text>
        ) : students.length === 0 ? (
          campaign.group ? (
            <Text type="secondary">В группе нет учеников (или все без аккаунта).</Text>
          ) : (
            <Text type="secondary">
              Группа не выбрана.{' '}
              <Button type="link" size="small" onClick={() => setEditOpen(true)}>Указать группу</Button>
            </Text>
          )
        ) : !factReady ? (
          <div style={{ textAlign: 'center', padding: 32 }}><Spin /></div>
        ) : (
          <>
            <ProgressSummary progress={progress} reviewedCount={reviewedCount} />
            {withoutProgram.length > 0 && (
              <Alert
                type="info" showIcon style={{ marginBottom: 12 }}
                message={`Без программы: ${withoutProgram.length} — ${campaign.status === 'draft' ? 'после выдачи' : 'сейчас'} они не увидят даже общее задание`}
                action={<Button size="small" loading={opening} onClick={addPrograms}>Открыть задание</Button>}
              />
            )}
            <CampaignBoard
              board={board} progress={progress}
              onOpenCell={setOpenCell} onOpenStudent={openStudent}
              onAddShared={(week) => setBlockModal({ open: true, block: null, week })}
              onAddPersonal={setIssueStart}
              onToggleReviewed={handleToggleReviewed}
            />
          </>
        )}
      </Card>

      {/* ── Общее задание для класса ── */}
      <Card
        size="small"
        style={{ marginBottom: 16 }}
        title="Общее задание класса"
        extra={(
          <Button size="small" icon={<PlusOutlined />}
            onClick={() => setBlockModal({ open: true, block: null, week: null })}>
            Добавить
          </Button>
        )}
      >
        {blocks.length === 0 ? (
          <Text type="secondary" style={{ fontSize: 13 }}>
            Одинаковое для всех: работа, тест из генератора, ссылка или файлы.
          </Text>
        ) : (
          <>
            {blockGroups.top.length > 0 && <BlockGroup title="На всё время каникул" blocks={blockGroups.top} onEdit={editBlock} onTasks={editBlockTasks} onDelete={handleBlockDelete} />}
            {periods.filter((p) => blockGroups.byWeek.has(p.week)).map((p) => (
              <BlockGroup key={p.week} title={`${p.name} · ${p.label}`} blocks={blockGroups.byWeek.get(p.week)}
                onEdit={editBlock} onTasks={editBlockTasks} onDelete={handleBlockDelete} />
            ))}
          </>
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
        defaultWeek={blockModal.week}
        periods={periods}
        groupId={campaign.group || null}
        draft={campaign.status === 'draft'}
        onClose={() => setBlockModal({ open: false, block: null, week: null })}
        onSave={handleBlockSave}
      />

      <BulkBuildModal
        open={bulkOpen}
        targets={bulkTargets}
        range={range}
        periods={periods}
        sharedBlocks={blocks}
        group={group || null}
        campaign={campaign}
        onClose={() => setBulkOpen(false)}
        onDone={reload}
      />

      <StagesModal
        open={stagesOpen} campaign={campaign} range={range}
        counts={placed.counts} shared={placed.shared} personal={placed.personal}
        onClose={() => setStagesOpen(false)}
        onSave={(stages) => handleCampaignSave({ stages })}
      />

      <IssueWorkModal
        start={issueStart} campaign={campaign} group={group || null} periods={periods}
        students={students} programs={programs} items={factData?.items || []}
        onClose={() => setIssueStart(null)} onDone={reload}
      />

      <CellDrawer
        row={cellRow || null} column={cellColumn || null} periods={periods}
        onClose={() => setOpenCell(null)} onChanged={reload}
        onAdd={() => { setIssueStart({ week: cellColumn.week, studentIds: [cellRow.student.id] }); setOpenCell(null); }}
        onPractice={() => { setPractice({ student: cellRow.student, week: cellColumn.week }); setOpenCell(null); }}
        onEditTasks={(target) => { setTasksOf({ target, student: cellRow.student, cell: openCell }); setOpenCell(null); }}
        onOpenStudent={() => openStudent(cellRow.student.id)}
        onEditBlock={editBlock}
      />

      <ReadinessModal
        open={checking} data={readinessData} issuing={issuing}
        onIssue={campaign.status === 'issued' ? null : handleIssue}
        onAddPrograms={addPrograms} onClose={() => setChecking(false)}
      />

      <WorkTasksDrawer
        target={tasksOf?.target || null} student={tasksOf?.student} campaign={campaign} back={`/app/summer/campaign/${campaignId}`}
        onBlock={saveBlockNow} onChanged={reload}
        onClose={() => { setOpenCell(tasksOf?.cell || null); setTasksOf(null); }}
      />

      <PracticeModal
        open={!!practice} student={practice?.student} week={practice?.week} group={group} campaign={campaign} periods={periods} blocks={blocks}
        items={(factData?.items || []).filter((it) => it.program === programs[practice?.student?.id]?.id)}
        getProgram={async () => (await ensureProgram(api, { student: practice.student, campaign })).program}
        onClose={() => setPractice(null)} onDone={reload}
      />
    </div>
  );
}
