import { useEffect, useMemo, useState } from 'react';
import { Alert, App, Button, Checkbox, Input, Modal, Spin } from 'antd';
import { api } from '../../services/pocketbase';
import { plural } from '../../utils/plural';
import { shortDate } from './DeskTask';

const SHOWN = 30;
const plain = (text) => String(text || '').toLowerCase().replace(/ё/g, 'е');
const count = (n) => `${n} ${plural(n, 'задача', 'задачи', 'задач')}`;

/** Добавить задачи в конец вариантов готовой работы. Состав сданной работы не меняем. */
export default function AddToWorkModal({ tasks, onClose, onAdded }) {
  const { message } = App.useApp();
  const [works, setWorks] = useState(null); // null — читаем, false — не прочитали
  const [query, setQuery] = useState('');
  const [work, setWork] = useState(null);
  const [details, setDetails] = useState(null); // { attempts, variants } | false
  const [chosen, setChosen] = useState([]);
  const [saving, setSaving] = useState(false);

  const readWorks = () => {
    setWorks(null);
    api.getWorks({ strict: true }).then(setWorks, () => setWorks(false));
  };
  useEffect(readWorks, []);

  useEffect(() => {
    if (!work) return undefined;
    let alive = true;
    setDetails(null);
    Promise.all([
      api.getAttemptsCountByWork(work.id), api.getVariantsByWorks([work.id], { strict: true }),
    ]).then(([attempts, list]) => {
      if (!alive) return;
      const variants = [...list].sort((a, b) => a.number - b.number);
      setDetails({ attempts, variants });
      setChosen(variants.length === 1 ? [variants[0].id] : []);
    }, () => { if (alive) setDetails(false); });
    return () => { alive = false; };
  }, [work]);

  const found = useMemo(() => {
    const words = plain(query).split(/\s+/).filter(Boolean);
    return (works || []).filter(({ title }) => words.every((word) => plain(title).includes(word)));
  }, [works, query]);
  const repeats = (variant) => tasks.filter(({ id }) => (variant.tasks || []).includes(id)).length;

  const save = async () => {
    setSaving(true);
    try {
      const added = await api.addTasksToWork(work.id, chosen, tasks.map(({ id }) => id));
      if (added) message.success(`«${work.title}»: добавлено ${count(added)}`);
      else message.info('Эти задачи там уже есть');
      onAdded(added);
    } catch (error) {
      console.error('Error adding tasks to work:', error);
      if (error?.code === 'has_attempts') setDetails((prev) => ({ ...prev, attempts: 1 }));
      else message.error('Не удалось добавить задачи. Проверьте связь и попробуйте ещё раз');
    } finally {
      setSaving(false);
    }
  };

  const ready = work && details && !details.attempts;
  return (
    <Modal open title={`В готовую работу: ${count(tasks.length)}`} onCancel={() => { if (!saving) onClose(); }}
      onOk={save} okText="Добавить" cancelText="Отмена" confirmLoading={saving} okButtonProps={{ disabled: !ready || !chosen.length }}>
      {!work ? (
        <>
          <Input.Search allowClear autoFocus aria-label="Название работы" placeholder="Название работы" value={query} onChange={(event) => setQuery(event.target.value)} />
          <div className="td-works">
            {works === null && <Spin />}
            {works === false && <p className="td-muted">Не удалось прочитать работы. <Button type="link" size="small" onClick={readWorks}>Повторить</Button></p>}
            {works && !found.length && <p className="td-muted">Такой работы нет.</p>}
            {found.slice(0, SHOWN).map((item) => (
              <button key={item.id} type="button" onClick={() => setWork(item)}>
                <span>{item.title || 'Без названия'}</span><time>{shortDate(item.created)}</time>
              </button>
            ))}
            {found.length > SHOWN && <p className="td-muted">и ещё {found.length - SHOWN}, уточните название</p>}
          </div>
        </>
      ) : (
        <div className="td-variants">
          <p><b>{work.title || 'Без названия'}</b> <Button type="link" size="small" disabled={saving} onClick={() => setWork(null)}>другая работа</Button></p>
          {details === null && <Spin />}
          {details === false && <p className="td-muted">Не удалось прочитать работу. <Button type="link" size="small" onClick={() => setWork({ ...work })}>Повторить</Button></p>}
          {details?.attempts > 0 && (
            <Alert type="warning" showIcon message="Эту работу уже начали решать"
              description={<>Её состав менять нельзя, иначе собьются результаты. <a href={`/app/works/${work.id}/edit`} target="_blank" rel="noreferrer">Откройте работу</a>, сделайте копию и добавьте задачи в неё.</>} />
          )}
          {ready && !details.variants.length && <p className="td-muted">В работе нет ни одного варианта.</p>}
          {ready && details.variants.length > 0 && (
            <>
              <p className="td-muted">Задачи встанут в конец варианта.</p>
              <Checkbox.Group value={chosen} disabled={saving} onChange={setChosen}
                options={details.variants.map((variant) => ({
                  value: variant.id,
                  label: `Вариант ${variant.number}, ${count((variant.tasks || []).length)}${repeats(variant) ? `, из отмеченных уже есть ${repeats(variant)}` : ''}`,
                }))} />
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
