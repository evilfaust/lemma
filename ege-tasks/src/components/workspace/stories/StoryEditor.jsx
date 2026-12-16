import { useEffect, useRef, useState } from 'react';
import { Alert, App, Button, Checkbox, Drawer, Form, Input, InputNumber, Select, Space, Spin, Slider, Segmented } from 'antd';
import { CloseOutlined, PauseOutlined } from '@ant-design/icons';
import { api } from '../../../shared/services/pocketbase';
import { moscowInput, prepareStoryMedia, storyMediaStyle, storyError } from '../../../utils/stories';
import { StoryImage, useStoryAsset } from '../../stories/StoryAssets';

function SavedMedia({ story, layout }) {
  const { url, error } = useStoryAsset(story);
  if (error) return <Alert message={error} type="error" />;
  if (!url) return <Spin />;
  return story.media_kind === 'video' ? <video style={storyMediaStyle(layout)} src={url} controls playsInline muted /> : <img style={storyMediaStyle(layout)} src={url} alt="Предпросмотр сторис" />;
}
export default function StoryEditor({ initial, groups, settings, replies = 0, onClose, onSaved }) {
  const { modal } = App.useApp();
  const [saved, setSaved] = useState(initial || null);
  const [values, setValues] = useState(() => ({ media_layout: initial?.media_layout || { fit: 'cover', scale: 1, x: 50, y: 50 }, title: initial?.title || '', caption: initial?.caption || '', groups: initial?.groups || [],
    expires: moscowInput(initial?.expires_at), answer_enabled: initial?.answer_enabled ?? true, solution_enabled: initial?.solution_enabled ?? true,
    expected_answer: initial?.expected_answer || '', reward_key: initial?.reward_key || 'orbit', award_mode: initial?.award_mode || 'either', points: initial?.points || 10, sound_enabled: initial?.sound_enabled ?? true,
    answer_points: initial?.scoring_mode === 'cumulative' ? initial.answer_points : 10, solution_points: initial?.scoring_mode === 'cumulative' ? initial.solution_points : 20 }));
  const [prepared, setPrepared] = useState(null), [preview, setPreview] = useState('');
  const [preparing, setPreparing] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [dirty, setDirty] = useState(false);
  const sequence = useRef(0);
  const published = saved && saved.state !== 'draft';
  const set = (key, value) => { setValues(old => ({ ...old, [key]: value })); setDirty(true); };
  useEffect(() => { if (!prepared) { setPreview(''); return undefined; } const url = URL.createObjectURL(prepared.file); setPreview(url); return () => URL.revokeObjectURL(url); }, [prepared]);
  useEffect(() => () => { sequence.current++; }, []);
  async function selectFile(file) {
    const current = ++sequence.current; setPreparing(true); setError('');
    try { const result = await prepareStoryMedia(file); if (sequence.current === current) { setPrepared(result); setDirty(true); } }
    catch (e) { if (sequence.current === current) setError(storyError(e)); }
    finally { if (sequence.current === current) setPreparing(false); }
  }
  const allowedGroups = values.groups.filter(id => settings.enabled && settings.groups.includes(id));
  const audience = groups.filter(g => allowedGroups.includes(g.id)).reduce((sum, group) => sum + group.count, 0);
  const close = () => {
    if (busy || preparing) return;
    if (dirty) modal.confirm({ title: 'Закрыть без сохранения?', content: 'Правки сторис ещё не сохранены.', okText: 'Закрыть', cancelText: 'Остаться', onOk: onClose }); else onClose();
  };
  async function save(publish) {
    if (busy || preparing) return;
    setBusy(true); setError('');
    try {
      if (!values.title.trim() || !values.expires) throw new Error('Укажите название и срок');
      if (!published && [values.answer_points, values.solution_points].some(value => !Number.isInteger(value) || value < 1 || value > 100)) throw new Error('Баллы за ответ и решение — целые числа от 1 до 100');
      if (!saved && !prepared) throw new Error('Добавьте фото или короткое видео');
      const { expires, ...fields } = values;
      const content = published ? { title: fields.title, caption: fields.caption, sound_enabled: fields.sound_enabled, media_layout: fields.media_layout } : { ...fields, scoring_mode: 'cumulative' };
      const draft = await api.saveStory({ ...content, id: saved?.id || '', revision: saved?.revision || 0,
        expires_at: saved && expires === moscowInput(saved.expires_at) ? saved.expires_at : new Date(expires + ':00+03:00').toISOString(), duration: prepared?.duration ?? saved?.duration ?? 0 }, prepared?.file, prepared?.poster);
      setSaved(draft); setPrepared(null); setDirty(false);
      if (publish) await api.manageStory('publish', draft);
      await onSaved();
    } catch (e) { setError(storyError(e)); }
    finally { setBusy(false); }
  }
  return <Drawer open title={published ? 'Редактирование публикации' : saved ? 'Черновик сторис' : 'Новая сторис'} width={850} onClose={close} maskClosable={!busy && !preparing} keyboard={!busy} rootClassName="stories-editor-drawer"
    footer={<div className="stories-editor-footer"><Button onClick={() => save(false)} disabled={preparing} loading={busy}>{published ? 'Сохранить изменения' : 'Сохранить черновик'}</Button>{!published && <Button type="primary" onClick={() => save(true)} loading={busy} disabled={preparing || !audience || allowedGroups.length !== values.groups.length}>Сохранить и опубликовать</Button>}</div>}>
    {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />}
    {published && <Alert type="info" message="Можно изменить название, подпись, медиа, звук и срок." description="Получатели, способы отправки, верный ответ и баллы зафиксированы при публикации. Сохранение не отправляет сторис повторно и не открывает завершённую." style={{ marginBottom: 16 }} />}
    <div className="stories-editor-grid"><Form layout="vertical" disabled={busy || preparing}>
      <Form.Item label="Название"><Input value={values.title} maxLength={200} onChange={e => set('title', e.target.value)} /></Form.Item>
      <Form.Item label="Фото или видео" extra="JPG, PNG, WebP, MP4 или WebM · до 20 МБ · видео до 60 секунд">
        <input type="file" aria-label="Фото или видео сторис" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" disabled={busy || preparing} onChange={e => { if (e.target.files[0]) selectFile(e.target.files[0]); e.target.value = ''; }} />
        {preparing && <Spin size="small" />} {prepared && <span>{prepared.file.name}</span>}
        {published && prepared && <Alert type="warning" showIcon style={{ marginTop: 8 }} message="Задание поменяется у всех получателей" description={replies ? `На эту сторис уже ответили: ${replies}. Их ответы и баллы останутся прежними, но относятся к старому медиа.` : 'Ответов пока нет, но сторис уже видна ученикам.'} />}
      </Form.Item>
      <Form.Item label="Размер медиа" extra="«Заполнить экран» обрезает края, а подпись и кнопки лежат поверх нижней части кадра. «Целиком» ставит кадр между шапкой и кнопками — для задач и чертежей.">
        <Segmented aria-label="Режим размера медиа" value={values.media_layout.fit} options={[{ value: 'cover', label: 'Заполнить экран' }, { value: 'contain', label: 'Целиком' }]} onChange={fit => set('media_layout', { ...values.media_layout, fit })} />
      </Form.Item>
      <Form.Item label={`Масштаб · ${Math.round(values.media_layout.scale * 100)}%`}><Slider ariaLabelForHandle="Масштаб медиа" min={100} max={200} value={Math.round(values.media_layout.scale * 100)} onChange={scale => set('media_layout', { ...values.media_layout, scale: scale / 100 })} /></Form.Item>
      <Form.Item label="Положение по горизонтали"><Slider ariaLabelForHandle="Положение по горизонтали" min={0} max={100} value={values.media_layout.x} onChange={x => set('media_layout', { ...values.media_layout, x })} /></Form.Item>
      <Form.Item label="Положение по вертикали"><Slider ariaLabelForHandle="Положение по вертикали" min={0} max={100} value={values.media_layout.y} onChange={y => set('media_layout', { ...values.media_layout, y })} /><Button onClick={() => set('media_layout', { fit: 'cover', scale: 1, x: 50, y: 50 })}>Сбросить кадр</Button></Form.Item>
      <Form.Item label="Подпись для ученика"><Input.TextArea value={values.caption} maxLength={2000} autoSize={{ minRows: 2, maxRows: 6 }} onChange={e => set('caption', e.target.value)} /></Form.Item>
      <Form.Item label="Кому показать" extra={!settings.enabled ? 'Сторис выключены. Сохраните черновик, затем настройте доступ групп.' : 'Новые ученики не добавляются в опубликованную сторис автоматически.'}>
        <Select disabled={Boolean(published) || busy || preparing} mode="multiple" aria-label="Группы публикации" value={values.groups} onChange={ids => set('groups', ids)} placeholder="Выберите группы" options={groups.map(g => ({ value: g.id, label: `${g.name} · ${g.count} уч.${!settings.groups.includes(g.id) ? ' · доступ выключен' : ''}`, disabled: !settings.enabled || !settings.groups.includes(g.id) }))} />
      </Form.Item>
      <Form.Item label="Доступна до · московское время"><Input type="datetime-local" value={values.expires} onChange={e => set('expires', e.target.value)} /></Form.Item>
      <Form.Item label="Принимать"><Space direction="vertical"><Checkbox disabled={Boolean(published) || busy || preparing} checked={values.answer_enabled} onChange={e => set('answer_enabled', e.target.checked)}>Короткий ответ</Checkbox><Checkbox disabled={Boolean(published) || busy || preparing} checked={values.solution_enabled} onChange={e => set('solution_enabled', e.target.checked)}>Фотографии решения с комментарием</Checkbox></Space></Form.Item>
      {values.answer_enabled && <Form.Item label="Верный короткий ответ · необязательно" extra="Если заполнено — автоматическая проверка, две попытки. Иначе ответ проверяет учитель. Запятая и точка равнозначны."><Input disabled={Boolean(published) || busy || preparing} value={values.expected_answer} maxLength={100} onChange={e => set('expected_answer', e.target.value)} /></Form.Item>}
      <Form.Item label="Звук"><Checkbox checked={values.sound_enabled} onChange={e => set('sound_enabled', e.target.checked)}>Разрешить исходную аудиодорожку</Checkbox><p className="stories-muted">Просмотр начинается без звука. Ученик включает его сам.</p></Form.Item>
      {published && initial.scoring_mode !== 'cumulative' ? <Alert type="info" message={`Прежние условия: ${values.points} баллов`} description={values.award_mode === 'solution' ? 'Только за подтверждённое решение' : 'За верный ответ или решение'} /> : <>
        <Form.Item label="Баллы за верный ответ" htmlFor="story-answer-points"><InputNumber disabled={Boolean(published) || busy || preparing} id="story-answer-points" value={values.answer_points} min={1} max={100} precision={0} onChange={value => set('answer_points', value)} /></Form.Item>
        <Form.Item label="Дополнительно за принятое решение" htmlFor="story-solution-points" extra={`За полное верное решение сразу — ${(values.answer_points || 0) + (values.solution_points || 0)} баллов, даже без отдельного ответа. Повторные отправки баллы не умножают.`}><InputNumber disabled={Boolean(published) || busy || preparing} id="story-solution-points" value={values.solution_points} min={1} max={100} precision={0} onChange={value => set('solution_points', value)} /></Form.Item>
        <p className="stories-muted">Баллы открывают артефакты из вкладки «Награды». Начисление за решение происходит после проверки учителем.</p>
      </>}
    </Form><aside className="stories-editor-preview"><span className="stories-muted">Предпросмотр медиа</span><div className={`stories-preview-media${values.media_layout.fit === 'contain' ? ' stories-preview-media--framed' : ''}`}>
      {/* preview отстаёт от prepared на рендер (чистится эффектом) — после сохранения prepared уже null */}
      {prepared && preview ? (prepared.media_kind === 'video' ? <video style={storyMediaStyle(values.media_layout)} src={preview} controls playsInline muted /> : <img style={storyMediaStyle(values.media_layout)} src={preview} alt="Новая сторис" />) : saved ? <SavedMedia story={saved} layout={values.media_layout} /> : <span>Добавьте фотографию или видео</span>}
      <div className="stories-preview-top" aria-hidden="true"><span /><b>Сторис</b><span><PauseOutlined />　<CloseOutlined /></span></div><div className="stories-preview-bottom" aria-hidden="true"><p>{values.caption || values.title}</p><span>Ответ　·　Решение</span></div>
    </div><p className="stories-muted">{values.media_layout.fit === 'contain' ? 'Ученик видит кадр целиком между шапкой и кнопками.' : 'Тёмные полосы — шапка и кнопки ученика. Держите задание в светлой части: сдвиньте кадр ползунками или выберите «Целиком».'}</p><p>{values.caption}</p><p className="stories-muted">{published && initial.scoring_mode !== 'cumulative' ? `${values.points} баллов` : `Ответ: ${values.answer_points} баллов · решение: ещё ${values.solution_points}`}</p><p className="stories-muted">{published ? `Получателей: ${saved.recipients_count || 0}. Состав сохранится после редактирования.` : `Групп получателей: ${allowedGroups.length}. Точный состав фиксируется сервером при публикации без дублей.`}</p>
      {saved?.poster && <div className="stories-cover-preview"><StoryImage record={saved} field="poster" alt="Обложка" /></div>}
    </aside></div>
  </Drawer>;
}
