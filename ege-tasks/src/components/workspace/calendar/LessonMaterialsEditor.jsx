import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, App, Button, Checkbox, Input, Segmented, Select, Space, Spin, Switch, Tooltip, Typography,
} from 'antd';
import {
  CheckSquareOutlined, DeleteOutlined, EditOutlined, EyeOutlined, EyeInvisibleOutlined, FileTextOutlined,
  LinkOutlined, MessageOutlined, PaperClipOutlined, PlusOutlined, ReadOutlined, BorderOuterOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import MaterialPickerModal from '../MaterialPickerModal';
import LessonWorkPickerModal from './LessonWorkPickerModal';
import AttemptsSetting from '../../worksheet/AttemptsSetting';
import DeliveryModal from '../../worksheet/DeliveryModal';
import { api } from '../../../shared/services/pocketbase';
import {
  ITEM_MODES, itemMode, withMode, defaultItemTitle, requiredOf,
} from '../../../utils/homework';
import { isTestOption, testIdOf, isGeoOption, geoIdOf, parseStudentLink } from '../../../utils/lessonMaterials';
import { buildPickerItems } from '../../../utils/lessonWorkPicker';
import {
  DELIVERIES, deliveryChoices, deliveryOf, defaultDelivery, withDelivery, hasItem, studentPreview,
  studentSection, openTarget, resultSessionIds, deliveryWithoutAsking, pickOpenSession,
} from '../../../utils/lessonItems';
import './lessonMaterials.css';

const dayLabel = (l) => (l?.date_plan ? dayjs(l.date_plan).format('D MMM, dd') : '');
const itemTitle = (m) => m.title || m.text || 'Задание';

const TYPE_META = {
  work: { icon: <FileTextOutlined />, label: 'Работа' },
  mc_test: { icon: <CheckSquareOutlined />, label: 'Тест' },
  geometry_work: { icon: <BorderOuterOutlined />, label: 'Геометрия' },
  material: { icon: <PaperClipOutlined />, label: 'Файл' },
  text: { icon: <MessageOutlined />, label: 'Текст' },
  session: { icon: <LinkOutlined />, label: 'Выдача по ссылке' },
};

const SECTION_TONE = { required: 'is-required', materials: 'is-materials', results: 'is-results' };

const deliveryOptions = (item) => deliveryChoices(item).map((d) => ({ value: d, label: DELIVERIES[d].label }));
const optionRender = (opt) => (
  <div className="lm-opt">
    <div>{DELIVERIES[opt.value]?.label}</div>
    <div className="lm-opt-hint">{DELIVERIES[opt.value]?.hint}</div>
  </div>
);

/**
 * Материалы урока — единый список (v3.9.358). Работа, тест, работа по
 * геометрии, файл и текст добавляются сюда один раз; у строки — как её
 * получит ученик (`deliver`, utils/lessonItems.js), когда (на уроке / ДЗ /
 * ДЗ к след.) и обязательно ли. Подпись под строкой говорит, что увидит
 * ученик, — «добавил, а у ученика пусто» больше не прячется.
 *
 * Пункты держит окно урока (`items`/`setItems`), здесь — правка и всё, что
 * нужно для выдачи: выдачи работ и тестов, работы по геометрии, файлы заметки.
 *
 * 🚨 Здесь ничего не открывается ученикам (v3.9.635): приём и показ условий
 * открывает сохранение урока (`lessonActions.saveLesson`) — «Отмена» ничего
 * не оставляет. `onTextDraft` — набранный, но не добавленный кнопкой текст.
 */
export default function LessonMaterialsEditor({
  items, setItems, loading, lessonId, works, canEdit, onOpenMaterial,
  studentFacing, isCourse, courseDone, group,
  visibleToStudents, onVisibleChange, incoming = [], nextLesson, hasNextHw, neighboursFailed = false,
  worksFailed = false, onReloadWorks, onTextDraft,
}) {
  const { message } = App.useApp();
  const [mcTests, setMcTests] = useState([]);
  const [geoWorks, setGeoWorks] = useState([]);
  const [programWorkIds, setProgramWorkIds] = useState(() => new Set());
  const [workSessions, setWorkSessions] = useState({}); // workId → sessions[]
  const [testSessions, setTestSessions] = useState({}); // testId → sessions[]
  const [noteFiles, setNoteFiles] = useState([]);
  const [picker, setPicker] = useState(false);
  const [filePicker, setFilePicker] = useState(false);
  const [pending, setPending] = useState(null); // выбранная работа: как выдать
  const [busy, setBusy] = useState(null);       // индекс строки, для которой идёт запрос
  const [newText, setNewText] = useState('');
  const [textMode, setTextMode] = useState('hw');
  const [linkOpen, setLinkOpen] = useState(false);
  const [newLink, setNewLink] = useState({ code: '', mode: 'class' });
  const [failed, setFailed] = useState({}); // что не прочиталось: { tests, geo, … }
  const [attempt, setAttempt] = useState(0); // «Повторить»
  const note = useCallback((key, bad) => setFailed((p) => (!!p[key] === bad ? p : { ...p, [key]: bad })), []);

  const worksMap = useMemo(() => new Map((works || []).map((w) => [w.id, w.title])), [works]);
  const testsMap = useMemo(() => new Map(mcTests.map((t) => [t.id, t.title || 'Тест'])), [mcTests]);
  const geoMap = useMemo(() => new Map(geoWorks.map((w) => [w.id, w.title || 'Работа по геометрии'])), [geoWorks]);

  useEffect(() => { onTextDraft?.({ text: newText.trim(), mode: textMode }); }, [newText, textMode, onTextDraft]);

  // Сбой чтения не прячем: пустой список тестов выглядит как «тестов нет».
  useEffect(() => {
    let cancelled = false;
    const read = (key, promise, apply) => promise
      .then((v) => { if (!cancelled) { apply(v); note(key, false); } })
      .catch(() => { if (!cancelled) note(key, true); });
    read('tests', api.getMCTestsLight({ strict: true }), (l) => setMcTests(l || []));
    read('geo', api.getGeometryWorksLight(), (l) => setGeoWorks(l || []));
    api.getProgramWorkIds().then((ids) => { if (!cancelled) setProgramWorkIds(ids); }).catch(() => {});
    return () => { cancelled = true; };
  }, [attempt, note]);

  // Выдачи работ и тестов: какие уже выданы (окно выбора), какую взять для
  // «Решать онлайн», закрыты ли результаты.
  useEffect(() => {
    let cancelled = false;
    if (!(works || []).length) { setWorkSessions({}); return undefined; }
    api.getSessionsByWorks(works.map((w) => w.id), { strict: true })
      .then((sess) => {
        if (cancelled) return;
        const map = {};
        sess.forEach((s) => { (map[s.work] ||= []).push(s); });
        setWorkSessions(map);
        note('workSessions', false);
      })
      .catch(() => { if (!cancelled) note('workSessions', true); });
    return () => { cancelled = true; };
  }, [works, attempt, note]);

  useEffect(() => {
    let cancelled = false;
    if (!mcTests.length) { setTestSessions({}); return undefined; }
    api.getSessionsByMCTests(mcTests.map((t) => t.id), { strict: true })
      .then((sess) => {
        if (cancelled) return;
        const map = {};
        sess.forEach((x) => { (map[x.mc_test] ||= []).push(x); });
        setTestSessions(map);
        note('testSessions', false);
      })
      .catch(() => { if (!cancelled) note('testSessions', true); });
    return () => { cancelled = true; };
  }, [mcTests, attempt, note]);

  useEffect(() => {
    let cancelled = false;
    if (!lessonId) { setNoteFiles([]); return undefined; }
    api.getLessonNote(lessonId)
      .then((n) => {
        if (cancelled) return;
        const links = Array.isArray(n?.links) ? n.links : [];
        setNoteFiles(links.filter((l) => l.type === 'material'));
      })
      .catch(() => { if (!cancelled) setNoteFiles([]); });
    return () => { cancelled = true; };
  }, [lessonId]);

  const missing = [
    worksFailed && 'работы', failed.tests && 'тесты', failed.geo && 'геометрия',
    (failed.workSessions || failed.testSessions) && 'выдачи и результаты',
  ].filter(Boolean);
  const retry = () => { if (worksFailed) onReloadWorks?.(); setAttempt((n) => n + 1); };

  const pickerItems = useMemo(() => buildPickerItems({
    works, tests: mcTests, geoWorks, workSessions, testSessions, programWorkIds,
  }), [works, mcTests, geoWorks, workSessions, testSessions, programWorkIds]);

  const sessionsOf = (item) => (item.type === 'mc_test' ? testSessions[item.id] : workSessions[item.id]) || [];
  const patch = (idx, fn) => setItems((prev) => prev.map((x, i) => (i === idx ? fn(x) : x)));
  const remove = (idx) => setItems((prev) => prev.filter((_, i) => i !== idx));

  // Уже открытую выдачу подставляем сразу; новой пока нет — её заведёт
  // сохранение урока (`lessonActions.saveLesson`), оно же откроет условия.
  const deliver = (item, d) => withDelivery(item, d, { session: item.session || pickOpenSession(sessionsOf(item))?.id });

  const onPickWork = (value) => {
    let type = 'work';
    let id = value;
    let title = worksMap.get(value) || '';
    if (isGeoOption(value)) { type = 'geometry_work'; id = geoIdOf(value); title = geoMap.get(id) || ''; }
    else if (isTestOption(value)) { type = 'mc_test'; id = testIdOf(value); title = testsMap.get(id) || ''; }
    if (hasItem(items, type, id)) { message.info('Эта работа уже в уроке'); return; }
    if (!studentFacing) {
      // Класс уроков не видит — спрашивать «как получат ученики» не о чем, но
      // приём работы нужен: ссылку и QR учитель даёт сам.
      setItems((prev) => [...prev, deliver({ type, id, title }, deliveryWithoutAsking(type, group))]);
      return;
    }
    setPending({ type, id, title, deliver: defaultDelivery(type), mode: 'class', required: undefined });
  };

  const commitPending = () => {
    if (!pending) return;
    const own = { type: pending.type, id: pending.id, title: pending.title };
    const item = deliver(pending.deliver === 'paper' ? own : withMode(own, pending.mode), pending.deliver);
    if (typeof pending.required === 'boolean' && pending.deliver !== 'paper' && pending.deliver !== 'none') {
      item.required = pending.required;
    }
    setItems((prev) => [...prev, item]);
    setPending(null);
  };

  const addText = () => {
    const text = newText.trim();
    if (!text) return;
    setItems((prev) => [...prev, withMode({ type: 'text', text, visible: true }, textMode)]);
    setNewText('');
  };

  // Ссылка ученику / код выдачи вручную: работа узнаётся по выдаче.
  const addLink = async () => {
    const link = parseStudentLink(newLink.code);
    if (!link) { message.warning('Не похоже на ссылку ученику или код выдачи'); return; }
    setBusy('link');
    try {
      let item;
      if (link.type === 'work_view' || link.type === 'geometry_view') {
        const type = link.type === 'geometry_view' ? 'geometry_work' : 'work';
        if (hasItem(items, type, link.id)) { message.info('Эта работа уже в уроке'); return; }
        const w = type === 'geometry_work' ? await api.getGeometryWork(link.id) : await api.getWork(link.id);
        item = deliver({ type, id: link.id, title: (w?.title || '').trim() }, 'show');
      } else {
        const sess = await api.getSession(link.id);
        const title = (sess?.student_title || sess?.expand?.work?.title || '').trim();
        if (sess?.work || sess?.mc_test) {
          const type = sess.work ? 'work' : 'mc_test';
          const id = sess.work || sess.mc_test;
          if (items.some((m) => m.type === type && m.id === id && m.deliver === 'online' && m.session === link.id)) {
            message.info('Эта выдача уже в уроке'); return;
          }
          item = { type, id, title, deliver: 'online', session: link.id };
        } else {
          item = { type: 'session', id: link.id, title: title || defaultItemTitle(newLink.mode), visible: true };
        }
      }
      setItems((prev) => [...prev, withMode(item, newLink.mode)]);
      setNewLink({ code: '', mode: 'class' });
      setLinkOpen(false);
    } catch (e) {
      message.error(`Не удалось добавить ссылку: ${e?.message || 'ошибка'}`);
    } finally {
      setBusy(null);
    }
  };

  const showNoteFile = (m) => setItems((prev) => (hasItem(prev, 'material', m.id) ? prev
    : [...prev, { type: 'material', id: m.id, title: m.title, url: m.url, visible: true, role: 'class' }]));

  // Результаты ученикам: выключатель на все выдачи пункта.
  const toggleResults = async (idx, item, ids, hidden) => {
    setBusy(idx);
    try {
      await api.setSessionsResultsHidden(ids, hidden);
      const upd = (list) => (list || []).map((s) => (ids.includes(s.id) ? { ...s, results_hidden: hidden } : s));
      if (item.type === 'mc_test') setTestSessions((p) => ({ ...p, [item.id]: upd(p[item.id]) }));
      else setWorkSessions((p) => ({ ...p, [item.id]: upd(p[item.id]) }));
      message.success(hidden ? 'Результаты скрыты от учеников' : 'Результаты открыты ученикам');
    } catch (e) {
      message.error(e?.code === 'NO_FIELD' ? e.message : 'Не удалось изменить видимость результатов');
    } finally {
      setBusy(null);
    }
  };

  // «Несколько попыток» у онлайн-выдачи пункта (v3.9.380) — прямо в уроке
  const attemptsSaved = (item, updated) => {
    const byId = new Map((updated || []).map((x) => [x.id, x]));
    const upd = (list) => (list || []).map((x) => (byId.has(x.id) ? { ...x, max_attempts: byId.get(x.id).max_attempts } : x));
    if (item.type === 'mc_test') setTestSessions((p) => ({ ...p, [item.id]: upd(p[item.id]) }));
    else setWorkSessions((p) => ({ ...p, [item.id]: upd(p[item.id]) }));
  };

  const extraNoteFiles = noteFiles.filter((m) => !hasItem(items, 'material', m.id));

  return (
    <div className="lm">
      <div className="lm-head">
        <Typography.Text strong className="lm-title"><PaperClipOutlined /> Материалы урока</Typography.Text>
        {studentFacing && (
          <Space size={6}>
            <Typography.Text style={{ fontSize: 12 }}>Показывать урок ученикам</Typography.Text>
            <Switch size="small" checked={visibleToStudents} onChange={onVisibleChange} disabled={!canEdit} />
          </Space>
        )}
      </div>

      {studentFacing ? (
        <Typography.Paragraph type="secondary" className="lm-note">
          Всё, что нужно к уроку, — здесь. У каждого пункта выберите, как его получат
          ученики: решать онлайн, только условия, писали на бумаге (ученик увидит балл,
          когда вы внесёте результаты), посмотреть файл — или «Только мне».
          {!visibleToStudents && <b> Урок сейчас скрыт от учеников.</b>}
        </Typography.Paragraph>
      ) : (
        <Typography.Paragraph type="secondary" className="lm-note">
          {courseDone
            ? <><ReadOutlined /> Курс завершён — ученики больше не видят его уроки и ДЗ.</>
            : group
              ? <><ReadOutlined /> Ученики этого класса не видят уроки и ДЗ — материалы только для вас. Включить — «Расписание и ДЗ для учеников» в настройках класса (Мои классы → ✏️).</>
              : 'Урок без класса — материалы только для вас.'}
        </Typography.Paragraph>
      )}

      {missing.length > 0 && (
        <Alert type="warning" showIcon style={{ marginBottom: 8 }} message={`Не загрузились: ${missing.join(', ')}`}
          action={<Button size="small" onClick={retry}>Повторить</Button>} />
      )}

      {studentFacing && incoming.length > 0 && (
        <div className="lm-incoming">
          <Typography.Text strong style={{ fontSize: 12 }}>📌 К этому уроку задано</Typography.Text>
          {incoming.map(({ item, from }, i) => (
            <div key={i} style={{ fontSize: 13 }}>
              {itemTitle(item)}{' '}
              <Typography.Text type="secondary" style={{ fontSize: 11 }}>— на уроке {dayLabel(from)}</Typography.Text>
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <div className="lm-empty"><Spin size="small" /></div>
      ) : items.length === 0 ? (
        <div className="lm-empty">Пока пусто — добавьте работу, тест, файл{studentFacing ? ' или текст' : ''}.</div>
      ) : (
        <div className="lm-list">
          {items.map((item, idx) => (
            <MaterialRow
              key={`${item.type}:${item.id || item.text || ''}:${idx}`}
              item={item}
              studentFacing={studentFacing}
              isCourse={isCourse}
              canEdit={canEdit}
              busy={busy === idx}
              sessions={sessionsOf(item)}
              onOpen={() => { const t = openTarget(item); if (t) onOpenMaterial?.(t.id, t.type); }}
              onRemove={() => remove(idx)}
              onDelivery={(d) => patch(idx, (x) => deliver(x, d))}
              onMode={(v) => patch(idx, (x) => withMode(x, v))}
              onRequired={(v) => patch(idx, (x) => ({ ...x, required: v }))}
              onSession={(sid) => patch(idx, (x) => ({ ...x, session: sid }))}
              onToggleResults={(ids, hidden) => toggleResults(idx, item, ids, hidden)}
              onAttemptsSaved={(updated) => attemptsSaved(item, updated)}
            />
          ))}
        </div>
      )}

      {studentFacing && hasNextHw && (
        <Typography.Paragraph className="lm-next">
          {neighboursFailed
            ? <>→ Не удалось проверить, к какому уроку уйдёт «ДЗ к след.»: нет связи.</>
            : nextLesson
            ? <>→ «ДЗ к след.» ученики увидят у урока <b>{dayLabel(nextLesson)}</b>{nextLesson.title ? ` («${nextLesson.title}»)` : ''}.</>
            : <>→ Следующего урока в календаре пока нет — «ДЗ к след.» прикрепится к нему, когда урок появится.</>}
        </Typography.Paragraph>
      )}

      {canEdit && (
        <div className="lm-add">
          <Space wrap size={6}>
            <Button size="small" type="primary" ghost icon={<PlusOutlined />} onClick={() => setPicker(true)}>
              Работа или тест
            </Button>
            <Button size="small" icon={<PaperClipOutlined />} onClick={() => setFilePicker(true)}>Файл</Button>
            {studentFacing && (
              <Button size="small" icon={<LinkOutlined />} onClick={() => setLinkOpen((v) => !v)}>Ссылка ученику</Button>
            )}
          </Space>
          {studentFacing && linkOpen && (
            <Space.Compact style={{ width: '100%', marginTop: 6 }}>
              <Input
                placeholder="Ссылка ученику (/student/…, /r/…, /w/…) или код выдачи"
                value={newLink.code}
                onChange={(e) => setNewLink((s) => ({ ...s, code: e.target.value }))}
                onPressEnter={addLink}
              />
              <Select style={{ width: 120 }} value={newLink.mode} options={ITEM_MODES}
                onChange={(v) => setNewLink((s) => ({ ...s, mode: v }))} />
              <Button icon={<PlusOutlined />} onClick={addLink} disabled={!newLink.code.trim()} loading={busy === 'link'} />
            </Space.Compact>
          )}
          {studentFacing && (
            <Space.Compact style={{ width: '100%', marginTop: 6 }}>
              <Input
                placeholder="Текст ученикам: напр. «повторить формулы сокращённого умножения»"
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                onPressEnter={addText}
              />
              <Select style={{ width: 120 }} value={textMode} onChange={setTextMode} options={ITEM_MODES} />
              <Button icon={<PlusOutlined />} onClick={addText} disabled={!newText.trim()} />
            </Space.Compact>
          )}
        </div>
      )}

      {extraNoteFiles.length > 0 && (
        <div className="lm-notefiles">
          <Typography.Text strong style={{ fontSize: 12 }}><FileTextOutlined /> Файлы заметки урока</Typography.Text>
          {extraNoteFiles.map((m) => (
            <div key={m.id} className="lm-notefile">
              <a href={m.url} target="_blank" rel="noreferrer">{m.title}</a>
              {studentFacing && canEdit && (
                <Button size="small" icon={<EyeOutlined style={{ color: '#52c41a' }} />} onClick={() => showNoteFile(m)}>
                  Показать ученикам
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      <LessonWorkPickerModal
        open={picker}
        onClose={() => setPicker(false)}
        items={pickerItems}
        grade={group?.grade || ''}
        title="Материал урока: выбор работы или теста"
        onPick={onPickWork}
      />

      <MaterialPickerModal
        open={filePicker}
        onClose={() => setFilePicker(false)}
        existingIds={items.filter((m) => m.type === 'material').map((m) => m.id)}
        onPick={(picked) => setItems((prev) => [
          ...prev,
          ...picked.filter((p) => !hasItem(prev, 'material', p.id)),
        ])}
      />

      <DeliveryModal
        pending={pending}
        setPending={setPending}
        busy={false}
        onOk={commitPending}
      />
    </div>
  );
}

/** Строка списка: что за пункт, как выдан, что увидит ученик. */
function MaterialRow({
  item, studentFacing, isCourse, canEdit, busy, sessions,
  onOpen, onRemove, onDelivery, onMode, onRequired, onSession, onToggleResults, onAttemptsSaved,
}) {
  const meta = TYPE_META[item.type] || TYPE_META.work;
  const d = deliveryOf(item, isCourse);
  const section = studentFacing ? studentSection(item, isCourse) : null;
  const choices = deliveryOptions(item);
  const openable = !!openTarget(item);
  const isFile = item.type === 'material';
  const isText = item.type === 'text';
  const visible = !!section;
  const resultIds = resultSessionIds(item, sessions);
  const resultSessions = sessions.filter((s) => resultIds.includes(s.id));
  const resultsHidden = resultSessions.length > 0 && resultSessions.every((s) => s.results_hidden);
  const legacyOnline = item.type === 'session';
  const title = isText ? item.text : (item.title || meta.label);

  return (
    <div className={`lm-row ${section ? SECTION_TONE[section] : 'is-teacher'}`}>
      <div className="lm-row-top">
        <span className="lm-icon">{meta.icon}</span>
        <span className="lm-row-title">
          {isFile && item.url
            ? <a href={item.url} target="_blank" rel="noreferrer">{title}</a>
            : openable
              ? <button type="button" className="lm-link" onClick={onOpen} title="Открыть в редакторе">{title}</button>
              : title}
          <span className="lm-type">{meta.label}</span>
        </span>
        <Space size={2}>
          {openable && (
            <Tooltip title="Открыть: выдача · результаты · работа над ошибками">
              <Button size="small" type="text" icon={<EditOutlined />} onClick={onOpen} />
            </Tooltip>
          )}
          {canEdit && (
            <Tooltip title="Убрать из урока">
              <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={onRemove} />
            </Tooltip>
          )}
        </Space>
      </div>

      {studentFacing && (
        <div className="lm-row-controls">
          {choices.length > 1 ? (
            <Select
              size="small"
              className="lm-deliver"
              value={d}
              options={choices}
              optionRender={optionRender}
              popupMatchSelectWidth={260}
              onChange={onDelivery}
              disabled={!canEdit || busy}
              loading={busy}
              prefix={visible ? <EyeOutlined /> : <EyeInvisibleOutlined />}
            />
          ) : (
            <span className="lm-deliver-fixed">{DELIVERIES[d]?.label || (legacyOnline ? 'Решать онлайн' : '')}</span>
          )}
          {visible && d !== 'paper' && (
            <Segmented size="small" value={itemMode(item)} options={ITEM_MODES} disabled={!canEdit} onChange={onMode} />
          )}
          {visible && d !== 'paper' && (
            <Checkbox checked={requiredOf(item)} disabled={!canEdit} onChange={(e) => onRequired(e.target.checked)}>
              обязательно
            </Checkbox>
          )}
          {d === 'online' && !legacyOnline && sessions.length > 1 && (
            <Select
              size="small"
              className="lm-session"
              value={item.session || undefined}
              placeholder="новая выдача"
              onChange={onSession}
              disabled={!canEdit}
              options={sessions.map((s) => ({
                value: s.id,
                label: `выдача от ${dayjs(s.created).format('DD.MM.YYYY')}${s.is_open ? ' · открыта' : ' · закрыта'}`,
              }))}
            />
          )}
          {(d === 'online' || d === 'paper') && resultSessions.length > 0 && (
            <Space size={4} className="lm-results">
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>результаты ученикам</Typography.Text>
              <Switch
                size="small"
                checked={!resultsHidden}
                checkedChildren="видны"
                unCheckedChildren="скрыты"
                disabled={!canEdit || busy}
                onChange={(on) => onToggleResults(resultIds, !on)}
              />
            </Space>
          )}
          {d === 'online' && resultSessions.length > 0 && (
            <Space size={4} className="lm-results">
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>попытки</Typography.Text>
              <AttemptsSetting compact sessions={resultSessions} onSaved={onAttemptsSaved} disabled={!canEdit || busy} />
            </Space>
          )}
          {d === 'online' && !legacyOnline && !item.session && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>приём откроется, когда сохраните урок</Typography.Text>
          )}
          {d === 'paper' && resultSessions.length === 0 && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              результаты ещё не внесены («Мои работы» → 📷)
            </Typography.Text>
          )}
        </div>
      )}

      {studentFacing && (
        <div className={`lm-preview${visible ? '' : ' is-hidden'}`}>{studentPreview(item, { isCourse, studentFacing })}</div>
      )}
    </div>
  );
}
