import { useEffect, useMemo, useState } from 'react';
import { Alert, App, Button, Checkbox, Form, Input, Modal, Progress, Select, Space, Typography } from 'antd';
import { api } from '../../../../shared/services/pocketbase';
import { buildPickerItems } from '../../../../utils/lessonWorkPicker';
import { isTestOption, testIdOf } from '../../../../utils/lessonMaterials';
import LessonWorkPickerModal from '../../calendar/LessonWorkPickerModal';
import { titleForStudent } from '../../../../shared/utils/personalTitle';
import { alreadyIssued, issueToStudents } from './issueWork';

const { Text } = Typography;

/**
 * «Работу выбранным ученикам»: одна работа или тест — нескольким сразу, каждому
 * своей выдачей. start = { week, studentIds? } — откуда открыли; null — закрыто.
 */
export default function IssueWorkModal({
  start, campaign, group, periods, students, programs, items, onClose, onDone,
}) {
  const { message } = App.useApp();
  const open = !!start;
  const [catalog, setCatalog] = useState(null);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [picker, setPicker] = useState(false);
  const [pick, setPick] = useState(null);      // { kind, id, title }
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [week, setWeek] = useState(null);
  const [selected, setSelected] = useState([]);
  const [progress, setProgress] = useState(null); // { done, total }
  const [failed, setFailed] = useState([]);

  const loadCatalog = () => {
    setCatalogFailed(false);
    Promise.all([
      api.getWorks({ includeArchived: false, strict: true }), api.getMCTestsLight(), api.getProgramWorkIds(),
    ]).then(([works, tests, programWorkIds]) => setCatalog(buildPickerItems({ works, tests, programWorkIds })))
      .catch(() => setCatalogFailed(true));
  };

  useEffect(() => {
    if (!start) return;
    setPick(null); setTitle(''); setNote(''); setFailed([]); setProgress(null);
    setWeek(start.week ?? null);
    setSelected(start.studentIds || []);
    if (!catalog) loadCatalog();
  }, [start]); // eslint-disable-line react-hooks/exhaustive-deps

  const has = useMemo(() => alreadyIssued({ programs, items, pick }), [programs, items, pick]);
  const free = students.filter((s) => !has.has(s.id));
  const chosen = free.filter((s) => selected.includes(s.id));
  const running = progress != null;

  const onPick = (value) => {
    const found = catalog.find((x) => x.value === value);
    const next = {
      ...(isTestOption(value) ? { kind: 'test', id: testIdOf(value) } : { kind: 'work', id: value }),
      title: titleForStudent(found?.title) || 'Работа',
    };
    setPick(next);
    setTitle(next.title);
    setPicker(false);
  };

  const issue = async () => {
    setFailed([]);
    setProgress({ done: 0, total: chosen.length });
    const res = await issueToStudents(api, {
      students: chosen, campaign, week, pick,
      title: title.trim() || pick.title, note: note.trim(),
      onProgress: (done, total) => setProgress({ done, total }),
    });
    setProgress(null);
    onDone();
    if (res.issued.length) message.success(`Добавлено ученикам: ${res.issued.length}`);
    if (res.failed.length) { setFailed(res.failed); setSelected(res.failed.map((s) => s.id)); return; }
    onClose();
  };

  return (
    <Modal
      open={open} title="Работа выбранным ученикам" width={620} destroyOnHidden
      onCancel={running ? undefined : onClose} closable={!running} maskClosable={!running} keyboard={!picker && !running}
      okText={chosen.length ? `Добавить (${chosen.length})` : 'Добавить'} cancelText="Отмена"
      okButtonProps={{ disabled: !pick || !chosen.length, loading: running }}
      cancelButtonProps={{ disabled: running }}
      onOk={issue}
    >
      <Form layout="vertical" disabled={running}>
        <Form.Item label="Работа или тест">
          <Space wrap>
            {pick && <Text strong>{pick.title}</Text>}
            <Button onClick={() => (catalogFailed ? loadCatalog() : setPicker(true))} loading={!catalog && !catalogFailed}>
              {catalogFailed ? 'Список не загрузился — повторить' : pick ? 'Выбрать другую' : 'Выбрать…'}
            </Button>
          </Space>
        </Form.Item>
        {pick && (
          <Form.Item label="Название для ученика" htmlFor="vb-issue-title">
            <Input id="vb-issue-title" value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} />
          </Form.Item>
        )}
        <Form.Item label="Когда">
          <Select
            value={week ?? 0} onChange={(v) => setWeek(v || null)}
            options={[
              ...periods.map((p) => ({ value: p.week, label: `${p.name} · ${p.label}` })),
              { value: 0, label: 'На всё время каникул' },
            ]}
          />
        </Form.Item>
        <Form.Item label="Пояснение ученику" htmlFor="vb-issue-note">
          <Input.TextArea id="vb-issue-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="Необязательно. Например: № 1–5 — вычисления, № 6–10 — треугольники" />
        </Form.Item>
        <Form.Item
          label={(
            <Space>
              Кому
              <Button type="link" size="small" onClick={() => setSelected(chosen.length === free.length ? [] : free.map((s) => s.id))}>
                {free.length > 0 && chosen.length === free.length ? 'снять всех' : 'выбрать всех'}
              </Button>
            </Space>
          )}
          style={{ marginBottom: 0 }}
        >
          <Checkbox.Group value={chosen.map((s) => s.id)} onChange={setSelected} style={{ display: 'block' }}>
            <div className="vb-pick">
              {students.map((s) => (
                <Checkbox key={s.id} value={s.id} disabled={has.has(s.id)}>
                  {s.name}{has.has(s.id) && <Text type="secondary"> · уже есть</Text>}
                </Checkbox>
              ))}
            </div>
          </Checkbox.Group>
        </Form.Item>
      </Form>
      {running && <Progress percent={Math.round((progress.done / progress.total) * 100)} format={() => `${progress.done}/${progress.total}`} style={{ marginTop: 12 }} />}
      {failed.length > 0 && (
        <Alert type="error" showIcon style={{ marginTop: 12 }}
          message={`Не добавилось: ${failed.map((s) => s.name).join(', ')}. Они остались отмечены — попробуйте ещё раз`} />
      )}
      <LessonWorkPickerModal
        open={picker} onClose={() => setPicker(false)} onPick={onPick}
        items={catalog || []} grade={group?.grade || ''} title="Работа для каникул"
      />
    </Modal>
  );
}
