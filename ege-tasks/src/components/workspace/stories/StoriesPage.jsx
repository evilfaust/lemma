import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Alert, App, Button, Input, Select, Space, Spin, Switch, Table, Tabs, theme } from 'antd';
import { useSearchParams } from 'react-router-dom';
import { PlayCircleOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { api } from '../../../shared/services/pocketbase';
import { EmptyState, SectionCard, WorkspacePageHeader } from '../ui';
import { STORY_STATUS, storyDate, storyError, storyIsOpen } from '../../../utils/stories';
import { StoryImage } from '../../stories/StoryAssets';
import { useAuth } from '../../../contexts/AuthContext';
import './stories.css';

const StoryEditor = lazy(() => import('./StoryEditor'));
const StoryReview = lazy(() => import('./StoryReview'));
const StoryParticipants = lazy(() => import('./StoryParticipants'));
const ArtifactManager = lazy(() => import('./ArtifactManager'));
const formatDate = value => Number.isFinite(storyDate(value)) ? new Date(storyDate(value)).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', dateStyle: 'short', timeStyle: 'short' }) : 'Не задан';
const initialData = { settings: { enabled: false, groups: [], revision: 0 }, groups: [], stories: [], submissions: [], awards: [] };
export default function StoriesPage() {
  const { token } = theme.useToken();
  const { message, modal } = App.useApp();
  const [data, setData] = useState(initialData), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState('');
  // ?tab=replies — ссылка с «Сегодня»: сразу к ответам на проверке.
  const [params] = useSearchParams();
  const [tab, setTab] = useState(params.get('tab') === 'replies' ? 'replies' : 'stories'), [editor, setEditor] = useState(null), [review, setReview] = useState(null), [previewGroup, setPreviewGroup] = useState('');
  const [storyFilter, setStoryFilter] = useState(''), [pendingOnly, setPendingOnly] = useState(true);
  // Superadmin по умолчанию видит только свои и уже настроенные группы;
  // группы коллег — по явному переключателю во вкладке «Доступ».
  const { isSuperAdmin } = useAuth(), [allGroups, setAllGroups] = useState(false);
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await api.getStoryManagement('', { allGroups })); }
    catch (e) { setError(storyError(e)); throw e; }
    finally { setLoading(false); }
  }, [allGroups]);
  useEffect(() => { load().catch(() => {}); }, [load]);
  async function settingChange(next) {
    if (busy) return;
    setBusy(true); setError('');
    try { const settings = await api.saveStorySettings({ ...data.settings, ...next }); setData(old => ({ ...old, settings })); }
    catch (e) { setError(storyError(e)); } finally { setBusy(false); }
  }
  const toggleGroup = (id, checked) => settingChange({ groups: checked ? [...new Set([...data.settings.groups, id])] : data.settings.groups.filter(g => g !== id) });
  const finish = async () => { await load(); setEditor(null); setReview(null); };
  async function publish(story) {
    setBusy(true); setError('');
    try { await api.manageStory('publish', story); message.success('Сторис опубликована выбранным получателям'); await load(); }
    catch (e) { setError(storyError(e)); } finally { setBusy(false); }
  }
  // Копия открывается в редакторе: учитель меняет группы и срок и публикует.
  async function duplicate(story) {
    setBusy(true); setError('');
    try { const copy = await api.manageStory('duplicate', story); message.success('Создан черновик-копия'); await load(); setEditor(copy); }
    catch (e) { setError(storyError(e)); } finally { setBusy(false); }
  }
  function removeStory(story) {
    modal.confirm({ title: 'Удалить сторис?', content: story.state === 'draft' ? 'Черновик и его медиа будут удалены.' : 'На сторис ещё никто не ответил. Она исчезнет у учеников и из списка.', okText: 'Удалить', okButtonProps: { danger: true }, cancelText: 'Отмена', onOk: async () => {
      try { await api.manageStory('delete', story); message.success('Сторис удалена'); await load(); } catch (e) { message.error(storyError(e)); throw e; }
    } });
  }
  async function addNewcomers(story) {
    setBusy(true); setError('');
    try { const result = await api.manageStory('add_recipients', story); message.success(`Получателей теперь: ${result.recipients_count}`); await load(); }
    catch (e) { setError(storyError(e)); } finally { setBusy(false); }
  }
  function fixAnswer(story) {
    let value = story.expected_answer || '';
    const automatic = data.submissions.filter(s => s.story === story.id && s.kind === 'answer').length;
    modal.confirm({ title: 'Исправить верный ответ', okText: 'Исправить и перепроверить', cancelText: 'Отмена',
      content: <div className="stories-fix-answer"><p>Автоматически проверенные ответы будут перепроверены по новому эталону, баллы пересчитаются. Ответы, которые вы проверяли вручную, не изменятся.</p><p className="stories-muted">Коротких ответов на эту сторис: {automatic}.</p><Input aria-label="Новый верный ответ" defaultValue={value} maxLength={100} onChange={e => { value = e.target.value; }} /></div>,
      onOk: async () => {
        try { const result = await api.manageStory('fix_answer', story, { expected_answer: value }); message.success(result.rechecked ? `Перепроверено ответов: ${result.rechecked}` : 'Эталон исправлен, оценки не изменились'); await load(); }
        catch (e) { message.error(storyError(e)); throw e; }
      } });
  }
  async function showAudience(story) {
    try {
      const data = await api.getStoryAudience(story.id);
      modal.info({ title: `${story.title}: кто открыл`, width: 520, okText: 'Закрыть',
        content: <div className="stories-audience"><p>Открыли {data.viewed} из {data.recipients} · ответили {data.replied}</p>
          <ul>{data.items.map(item => <li key={item.id} className={item.viewed_at ? '' : 'is-missing'}><span>{item.name}</span><span className="stories-muted">{item.replied ? 'ответил' : item.viewed_at ? 'открыл' : 'не открывал'}</span></li>)}</ul></div> });
    } catch (e) { message.error(storyError(e)); }
  }
  function closeStory(story) {
    modal.confirm({ title: 'Завершить сторис?', content: 'Просмотр и новые отправки закроются. Принятые ответы и награды сохранятся.', okText: 'Завершить', cancelText: 'Отмена', onOk: async () => {
      try { await api.manageStory('close', story); await load(); } catch (e) { message.error(storyError(e)); throw e; }
    } });
  }
  const storyById = new Map(data.stories.map(story => [story.id, story]));
  const groupsOf = new Map((data.participants || []).map(p => [p.id, p.groups.map(g => g.name).join(', ')]));
  const replyCount = id => data.submissions.filter(s => s.story === id).length;
  // После проверки — сразу следующий ответ «на проверке» (в рамках фильтра сторис).
  function reviewed(result, current) {
    const next = data.submissions.find(s => s.status === 'pending' && s.id !== current.id && (!storyFilter || s.story === storyFilter));
    setData(old => ({ ...old, submissions: old.submissions.map(s => s.id === result.id ? { ...s, ...result } : s) }));
    setReview(next || null);
    if (!next) message.success('Ответов на проверке больше нет');
    load().catch(() => {});
  }
  const pending = data.submissions.filter(s => s.status === 'pending');
  const visibleReplies = data.submissions.filter(s => (!storyFilter || s.story === storyFilter) && (!pendingOnly || s.status === 'pending'));
  const previewStory = data.stories.find(s => storyIsOpen(s) && s.groups.includes(previewGroup));
  const showRing = data.settings.enabled && data.settings.groups.includes(previewGroup) && Boolean(previewStory);
  const palette = { '--stories-surface': token.colorBgContainer, '--stories-border': token.colorBorderSecondary, '--stories-ink': token.colorText, '--stories-muted': token.colorTextSecondary, '--stories-soft': token.colorFillAlter, '--stories-accent': token.colorPrimary, '--stories-accent-soft': token.colorPrimaryBg };
  return <div className="stories-page" style={palette}>
    <WorkspacePageHeader icon={<PlayCircleOutlined />} accent="blue" title="Сторис" subtitle="Пилот для выбранных групп. По умолчанию показ выключен."
      extra={<Space wrap><Button icon={<ReloadOutlined />} onClick={() => load().catch(() => {})} loading={loading}>Обновить</Button><Button type="primary" icon={<PlusOutlined />} onClick={() => setEditor({})}>Создать сторис</Button></Space>} />
    {error && <Alert showIcon type="error" message={error} style={{ marginBottom: 16 }} />}
    {!data.settings.enabled && <Alert type="info" showIcon message="Ученикам ничего не показывается" description="Можно готовить черновики. Для пилота разрешите тестовую группу во вкладке «Доступ», включите показ и опубликуйте сторис." style={{ marginBottom: 16 }} />}
    <Tabs activeKey={tab} onChange={setTab} items={[
      { key: 'stories', label: 'Публикации', children: <SectionCard title="Публикации" meta={`${data.stories.length}`}>
        {loading && !data.stories.length ? <Spin /> : !data.stories.length ? <EmptyState title="Первая сторис" description="Загрузите фото или короткое видео с задачей. Доступ получат только выбранные группы." /> : <div className="stories-publications">{data.stories.map(story => <article key={story.id} className="stories-publication">
          <div className="stories-publication-cover"><StoryImage record={story} field={story.poster ? 'poster' : 'media'} alt="Обложка сторис" /></div><div className="stories-publication-copy"><span className="stories-status">{story.state === 'draft' ? 'Черновик' : storyIsOpen(story) ? 'Опубликовано' : 'Завершено'}</span><h3>{story.title}</h3><p>{story.groups.map(id => data.groups.find(g => g.id === id)?.name || 'Группа').join(', ') || 'Получатели не выбраны'}</p><small>{story.media_kind === 'video' ? `Видео · ${story.duration} с` : 'Фото'} · до {formatDate(story.expires_at)} МСК{story.recipients_count ? ` · ${story.recipients_count} получателей` : ''}</small></div>
          <div className="stories-publication-actions"><Button onClick={() => { setStoryFilter(story.id); setPendingOnly(false); setTab('replies'); }}>Ответы · {replyCount(story.id)}</Button>{story.state !== 'draft' && <Button onClick={() => showAudience(story)}>Открыли · {story.views_count || 0} из {story.recipients_count || 0}</Button>}<Button onClick={() => setEditor(story)}>Редактировать</Button>{story.state === 'draft' && <Button type="primary" disabled={busy || !data.settings.enabled} onClick={() => publish(story)}>Опубликовать</Button>}{story.new_recipients > 0 && <Button disabled={busy} onClick={() => addNewcomers(story)}>Добавить новых учеников · {story.new_recipients}</Button>}{story.state !== 'draft' && story.expected_answer && <Button disabled={busy} onClick={() => fixAnswer(story)}>Исправить ответ</Button>}{story.state === 'published' && <Button disabled={busy} onClick={() => closeStory(story)}>Завершить</Button>}<Button disabled={busy} onClick={() => duplicate(story)}>Копировать</Button>{(story.state === 'draft' || !replyCount(story.id)) && <Button danger disabled={busy} onClick={() => removeStory(story)}>Удалить</Button>}</div>
        </article>)}</div>}
      </SectionCard> },
      { key: 'replies', label: `Ответы${pending.length ? ` · ${pending.length}` : ''}`, children: <SectionCard title="Проверка ответов" extra={<div className="stories-reply-filters"><Select aria-label="Фильтр публикации" value={storyFilter} onChange={setStoryFilter} options={[{ value: '', label: 'Все сторис' }, ...data.stories.map(s => ({ value: s.id, label: s.title }))]} /><Space><Switch checked={pendingOnly} onChange={setPendingOnly} aria-label="Только на проверке" /><span>На проверке</span></Space></div>}>
        <Table rowKey="id" loading={loading} dataSource={visibleReplies} scroll={{ x: 600 }} locale={{ emptyText: 'Ответов по выбранному фильтру пока нет' }} columns={[
          { title: 'Ученик', render: (_, row) => <><b>{row.student_name}</b>{groupsOf.get(row.student) && <div className="stories-muted">{groupsOf.get(row.student)}</div>}</> }, { title: 'Сторис', render: (_, row) => storyById.get(row.story)?.title },
          { title: 'Отправлено', render: (_, row) => `${row.kind === 'answer' ? 'Ответ' : 'Решение'} · ${formatDate(row.submitted_at)}` },
          { title: 'Статус', render: (_, row) => <>{STORY_STATUS[row.status]}{row.kind === 'answer' && storyById.get(row.story)?.expected_answer && !row.reviewed_by_teacher ? <div className="stories-muted">автопроверка</div> : null}</> }, { title: '', render: (_, row) => <Button onClick={() => setReview(row)}>Проверить</Button> },
        ]} />
      </SectionCard> },
      { key: 'participants', label: 'Участники и рейтинг', children: <Suspense fallback={<Spin />}><StoryParticipants participants={data.participants} artifacts={data.artifacts} onSaved={load} /></Suspense> },
      { key: 'awards', label: 'Награды', children: <><Suspense fallback={<Spin />}><ArtifactManager artifacts={data.artifacts} unlocks={data.artifact_unlocks} onSaved={load} /></Suspense><SectionCard title="Начисленные баллы"><Table rowKey="id" dataSource={data.awards.filter(award => !award.special)} scroll={{ x: 550 }} locale={{ emptyText: 'Начислений пока нет' }} columns={[{ title: 'Ученик', dataIndex: 'student_name' }, { title: 'Начисление', render: (_, row) => 'Баллы за сторис' }, { title: 'Сторис', dataIndex: 'story_title' }, { title: 'Баллы', dataIndex: 'points' }, { title: 'Пояснение', dataIndex: 'note' }]} /></SectionCard></> },
      { key: 'access', label: 'Доступ', children: <div className="stories-access-grid"><SectionCard title="Доступ учеников"><div className="stories-access-master"><div><h3>Показывать сторис ученикам</h3><p>Только в разрешённых ниже группах</p></div><Switch aria-label="Показывать сторис ученикам" checked={data.settings.enabled} disabled={busy || loading} onChange={enabled => settingChange({ enabled })} /></div>
        {isSuperAdmin && <div className="stories-access-group"><div><h3>Группы коллег</h3><p>Показать все группы школы. Без переключателя — только ваши и уже включённые.</p></div><Switch aria-label="Показать группы коллег" checked={allGroups} disabled={loading} onChange={setAllGroups} /></div>}
        {data.groups.length ? data.groups.map(group => <div key={group.id} className="stories-access-group"><div><h3>{group.name}</h3><p>{group.year ? group.year + ' · ' : ''}{group.count} уч.{group.own === false ? ' · группа коллеги' : ''}</p></div><Switch aria-label={`Доступ: ${group.name}`} checked={data.settings.groups.includes(group.id)} disabled={busy || loading} onChange={checked => toggleGroup(group.id, checked)} /></div>) : <EmptyState title="Нет доступных групп" description="Добавьте тестовую группу в разделе «Классы и группы»." />}
        <p className="stories-access-note">Новые группы, включая группы следующего учебного года, автоматически не включаются. Ответы и полученные награды сохраняются при отключении.</p>
      </SectionCard><SectionCard title="Проверить видимость"><Select aria-label="Группа для предпросмотра" value={previewGroup || undefined} placeholder="Выберите группу" onChange={setPreviewGroup} options={data.groups.map(g => ({ value: g.id, label: g.name }))} style={{ width: '100%' }} /><div className="stories-home-preview"><div className="stories-home-preview-head"><b>lemma</b>{showRing && <span className="stories-demo-ring"><StoryImage record={previewStory} field={previewStory.poster ? 'poster' : 'media'} alt="Доступная сторис" /></span>}</div><h3>Привет, ученик</h3><p>{!previewGroup ? 'Выберите группу для проверки.' : !data.settings.enabled || !data.settings.groups.includes(previewGroup) ? 'Сторис выключены для этой группы.' : !previewStory ? 'Доступ разрешён. Активных сторис этой группе пока нет.' : 'Участники публикации увидят кружок сторис справа вверху.'}</p></div><p className="stories-muted">Состав фиксируется в момент публикации. Ранее не назначенный ученик не получает доступ автоматически.</p></SectionCard></div> },
    ]} />
    {editor && <Suspense fallback={<Spin />}><StoryEditor key={editor.id || 'new'} initial={editor.id ? editor : null} groups={data.groups} settings={data.settings} replies={editor.id ? replyCount(editor.id) : 0} onClose={() => setEditor(null)} onSaved={finish} /></Suspense>}
    {review && <Suspense fallback={<Spin />}><StoryReview key={`${review.id}-${review.revision}`} submission={review} story={storyById.get(review.story)} groups={groupsOf.get(review.student) || ''}
      related={data.submissions.filter(s => s.story === review.story && s.student === review.student && s.id !== review.id)} pendingLeft={data.submissions.filter(s => s.status === 'pending' && s.id !== review.id && (!storyFilter || s.story === storyFilter)).length}
      onClose={() => setReview(null)} onSaved={result => reviewed(result, review)} /></Suspense>}
  </div>;
}
