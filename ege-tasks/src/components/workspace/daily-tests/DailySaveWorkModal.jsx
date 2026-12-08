import { useEffect, useMemo, useState } from 'react';
import { Alert, App, AutoComplete, Button, Checkbox, Form, Input, List, Modal, Space, Spin, Typography } from 'antd';
import { useNavigate } from 'react-router-dom';
import { api } from '../../../shared/services/pocketbase';
import { dailyError } from '../../../utils/dailyTests';
import {
  DAILY_WORK_FOLDER, cardsCheckboxLabel, folderError, newWorkId, normalizeFolder, saveWorkSummary, workFolderOptions,
} from '../../../utils/dailySaveWork';

/**
 * Домашний тест → настоящая работа в «Моих работах»: вариант и порядок задач
 * из снимка. Задачи генераторов и правки, оставшиеся только в тесте,
 * становятся карточками банка только по галочке.
 */
export default function DailySaveWorkModal({ test, onClose }) {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [preview, setPreview] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [folders, setFolders] = useState([DAILY_WORK_FOLDER]);
  const [title, setTitle] = useState(test.title);
  const [folder, setFolder] = useState(DAILY_WORK_FOLDER);
  const [withCards, setWithCards] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(null);
  const workId = useMemo(() => newWorkId(), []);

  useEffect(() => {
    let alive = true;
    api.manageDailyTests('work_preview', { id: test.id })
      .then(result => { if (alive) setPreview(result); })
      .catch(err => { if (alive) setLoadError(dailyError(err)); });
    api.getWorks().then(works => { if (alive) setFolders(workFolderOptions(works)); }).catch(() => {});
    return () => { alive = false; };
  }, [test.id]);

  const folderProblem = folderError(folder);
  const onlyCards = preview && preview.cards > 0 && preview.cards === preview.tasks;
  const canSave = preview && title.trim() && !folderProblem && !(onlyCards && !withCards);

  const save = async () => {
    setSaving(true);
    try {
      const result = await api.manageDailyTests('save_work', {
        id: test.id, work_id: workId, title: title.trim(), folder: normalizeFolder(folder), with_cards: withCards,
      });
      setSaved(result);
      message.success('Работа сохранена');
    } catch (err) { message.error(dailyError(err)); }
    finally { setSaving(false); }
  };

  const footer = saved
    ? [<Button key="close" onClick={onClose}>Закрыть</Button>,
      <Button key="open" type="primary" onClick={() => navigate(`/app/works/${saved.work.id}/edit`)}>Открыть работу</Button>]
    : [<Button key="cancel" onClick={onClose} disabled={saving}>Отмена</Button>,
      <Button key="save" type="primary" loading={saving} disabled={!canSave} onClick={save}>Сохранить работу</Button>];

  return <Modal open title="Сохранить как работу" onCancel={saving ? undefined : onClose} footer={footer} destroyOnHidden>
    {loadError && <Alert type="error" showIcon message={loadError} />}
    {!preview && !loadError && <Spin />}
    {preview && saved && <Alert type="success" showIcon message={`«${saved.work.title}» — в «Моих работах»${saved.work.folder ? `, папка «${saved.work.folder}»` : ''}`}
      description={`${saved.cards ? `Карточек банка: ${saved.cards}. ` : ''}${saved.skipped ? `Без карточек пропущено заданий: ${saved.skipped}. ` : ''}Работу можно выдать, распечатать и прикрепить к уроку.`} />}
    {preview && !saved && <Form layout="vertical">
      <Typography.Paragraph type="secondary">
        Работа получит варианты и порядок заданий теста. Её можно будет выдать, распечатать и прикрепить к уроку.
      </Typography.Paragraph>
      <Form.Item label="Название" required>
        <Input value={title} maxLength={200} onChange={event => setTitle(event.target.value)} />
      </Form.Item>
      <Form.Item label="Папка в «Моих работах»" validateStatus={folderProblem ? 'error' : ''} help={folderProblem || 'Пусто — без папки'}>
        <AutoComplete value={folder} onChange={setFolder} options={folders.map(value => ({ value }))}
          filterOption={(input, option) => option.value.toLowerCase().includes(input.toLowerCase())} allowClear />
      </Form.Item>
      {preview.cards > 0 && <Form.Item>
        <Checkbox checked={withCards} onChange={event => setWithCards(event.target.checked)}>
          {cardsCheckboxLabel(preview)}
        </Checkbox>
        <Typography.Paragraph type="secondary" style={{ margin: '4px 0 0' }}>
          {preview.edited > 0
            ? 'Изменённые задания исправлены только в тесте — исходная карточка банка осталась прежней. Новая карточка сохранит вашу правку.'
            : 'Задания генераторов в банк сами не попадают.'} Отметьте, если хотите сохранить работу целиком.
        </Typography.Paragraph>
      </Form.Item>}
      <Alert type={onlyCards && !withCards ? 'warning' : 'info'} showIcon message={saveWorkSummary(preview, withCards)} />
      {preview.saved?.length > 0 && <Space direction="vertical" style={{ width: '100%', marginTop: 12 }}>
        <Typography.Text type="secondary">Уже сохранено из этого теста:</Typography.Text>
        <List size="small" bordered dataSource={preview.saved} renderItem={work => <List.Item
          actions={[<Button key="open" size="small" type="link" onClick={() => navigate(`/app/works/${work.id}/edit`)}>Открыть</Button>]}>
          {work.title}{work.folder ? ` · ${work.folder}` : ''}
        </List.Item>} />
      </Space>}
    </Form>}
  </Modal>;
}
