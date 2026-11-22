import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Alert, App, Button, DatePicker, Empty, Form, Input, Modal, Select, Space, Spin, Tabs, Tag } from 'antd';
import { api } from '../../shared/services/pocketbase';
import DailyLibraryResults from './DailyLibraryResults';
import MathRenderer from '../MathRenderer';
import { dailyError, dailyMoscow, dailyRecordId } from '../../utils/dailyTests';
import { dailyFileUrl, dailyMediaMarkdown } from '../../utils/dailyTestMedia';

const WorkPrintPreview = lazy(() => import('./WorkPrintPreview'));

export default function DailyLibraryTab({ canEdit, search = '' }) {
  const { message } = App.useApp();
  const requestId = useRef(0);
  useEffect(() => () => { requestId.current++; }, []);
  const closeDetail = () => { requestId.current++; setDetail(null); setLoading(false); };
  const [items, setItems] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState(null), [loading, setLoading] = useState(false), [printing, setPrinting] = useState(false);
  const [copy, setCopy] = useState(null), [series, setSeries] = useState([]), [folder, setFolder] = useState('');
  const load = async () => { try { const result = await api.getDailyLibrary(); setItems(result.items); setError(''); } catch (e) { setError(dailyError(e)); } };
  useEffect(() => { let active = true; api.getDailyLibrary().then(r => { if (active) setItems(r.items); }).catch(e => { if (active) setError(dailyError(e)); }); return () => { active = false; }; }, []);
  const show = async work => {
    const id = ++requestId.current; setLoading(true); setDetail({ work });
    try { const r = await api.getDailyLibrary(work.id); if (id === requestId.current) { setDetail(r); setFolder(r.work.folder); } }
    catch (e) { if (id === requestId.current) { message.error(dailyError(e)); setDetail(null); } } finally { if (id === requestId.current) setLoading(false); }
  };
  const create = async work => {
    setBusy(true);
    try { const result = await api.getDailyTests(); setSeries(result.series.filter(s => s.state === 'active' && s.exam_type === work.exam_type));
      setCopy({ id: dailyRecordId(), library: work.id, title: work.title, opens_at: dailyMoscow(), deadline: dailyMoscow().add(1, 'day'), usage: 'homework' });
    } catch (e) { message.error(dailyError(e)); } finally { setBusy(false); }
  };
  const variants = (detail?.snapshot?.variants || []).map(v => ({ number: v.number, tasks: v.tasks.map(t => ({ ...t, id: `daily-${v.number}-${t.key}`,
    statement_md: dailyMediaMarkdown(t.statement_md, detail.file_token), image: t.show_image && t.image ? dailyFileUrl(t.image, detail.file_token) : '',
    image_url: t.show_image && t.image ? dailyFileUrl(t.image, detail.file_token) : '' })) }));
  if (printing && detail) return <Suspense fallback={<Spin />}><WorkPrintPreview work={detail.work} variants={variants} loadStatementImages={false} onClose={() => setPrinting(false)} /></Suspense>;
  const shown = (items || []).filter(w => `${w.title} ${w.folder}`.toLowerCase().includes(search.trim().toLowerCase()));
  return <>
    <Alert type="info" message="Сохранённые составы домашних тестов" description="Все варианты и эталоны хранятся в закрытом снимке. Здесь можно повторно выдать работу, напечатать её и посмотреть связанные результаты." />
    <Button onClick={load} style={{ marginBlock: 12 }}>Обновить домашние работы</Button>
    {error && <Alert type="error" message={error} />}
    {!items && !error ? <Spin /> : !shown.length ? <Empty description="Сохраните опубликованный ЕДТ в мои работы или включите автосохранение в его серии" /> : shown.map(work => <article className="wm-work-card" key={work.id}>
      <div className="wm-work-card-header"><div className="wm-work-card-main"><h3>{work.title}</h3><p>{work.folder || 'Без папки'} · редакция {work.edition}</p>
        <Tag>{work.exam_type === 'base' ? 'База' : 'Профиль'}</Tag><Tag>{work.variants_count} вариантов</Tag></div>
        <Space wrap><Button onClick={() => show(work)}>Состав и результаты</Button>{canEdit && <Button disabled={busy} onClick={() => create(work)}>Новая выдача</Button>}</Space></div>
    </article>)}
    <Modal open={!!detail} title={detail?.work.title} width={1000} onCancel={closeDetail} footer={<Space>
      <Button disabled={!detail?.snapshot} onClick={() => setPrinting(true)}>Печать / PDF</Button><Button onClick={closeDetail}>Закрыть</Button></Space>}>
      {loading ? <Spin /> : detail?.snapshot && <>
        {canEdit && <Space.Compact style={{ width: '100%', marginBottom: 16 }}><Input aria-label="Папка домашней работы" value={folder} maxLength={500} onChange={e => setFolder(e.target.value)} />
          <Button loading={busy} onClick={async () => { setBusy(true); try { await api.manageDailyTests('update_library', { library: detail.work.id, folder }); await load(); message.success('Папка сохранена'); } catch (e) { message.error(dailyError(e)); } finally { setBusy(false); } }}>Сохранить папку</Button></Space.Compact>}
        <Tabs items={[...variants.map(v => ({ key: 'v' + v.number, label: `Вариант ${v.number}`, children: v.tasks.map(t => <section className="edt-task" key={t.key}>
          <b>Задание {t.number}</b><MathRenderer text={t.statement_md} />{t.image_url && <img className="edt-task-image" src={t.image_url} alt="Чертёж" />}<p>Эталон: {t.answer}</p></section>) })),
        { key: 'results', label: 'Результаты', children: <DailyLibraryResults detail={detail} /> }]} />
      </>}
    </Modal>
    <Modal open={!!copy} title="Новая выдача сохранённого теста" confirmLoading={busy} onCancel={() => !busy && setCopy(null)} okText="Создать черновик" okButtonProps={{ disabled: !copy?.series || !copy?.opens_at || !copy?.deadline }} onOk={async () => {
      setBusy(true); try { await api.manageDailyTests('copy_library', { ...copy, opens_at: copy.opens_at.format('YYYY-MM-DDTHH:mm:ssZ'), deadline: copy.deadline.format('YYYY-MM-DDTHH:mm:ssZ') }); setCopy(null); message.success('Черновик создан. Проверьте и опубликуйте его в домашних тестах'); await load(); }
      catch (e) { message.error(dailyError(e)); } finally { setBusy(false); }
    }}><Alert type="info" message="Сначала создаётся черновик. Ученики получат назначение после отдельной публикации." />
      <Form layout="vertical"><Form.Item label="Серия и класс"><Select value={copy?.series} options={series.map(s => ({ value: s.id, label: s.title }))} onChange={series => setCopy(p => ({ ...p, series }))} /></Form.Item>
        <Form.Item label="Использование"><Select value={copy?.usage} onChange={usage => setCopy(p => ({ ...p, usage }))} options={[{ value: 'homework', label: 'Домашняя работа' }, { value: 'classwork', label: 'Контрольная работа' }]} /></Form.Item>
        <Form.Item label="Название"><Input value={copy?.title} maxLength={200} onChange={e => setCopy(p => ({ ...p, title: e.target.value }))} /></Form.Item>
        <Form.Item label="Открытие, МСК"><DatePicker value={copy?.opens_at} showTime onChange={v => setCopy(p => ({ ...p, opens_at: v && dailyMoscow(v) }))} /></Form.Item>
        <Form.Item label="Срок, МСК"><DatePicker value={copy?.deadline} showTime onChange={v => setCopy(p => ({ ...p, deadline: v && dailyMoscow(v) }))} /></Form.Item>
      </Form>
    </Modal>
  </>;
}
