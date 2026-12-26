import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { App } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import { useAuth } from '../../../contexts/AuthContext';
import { materialPath } from '../../../utils/lessonMaterials';
import CloseLessonModal from '../today/CloseLessonModal';
import CreateEventModal from '../calendar/CreateEventModal';
import LessonModal from '../calendar/LessonModal';
import LessonSheet from '../calendar/LessonSheet';
import { saveLesson } from '../calendar/lessonActions';

/**
 * Окна урока карточки класса: карточка, полная правка, «Закрыть урок» и новый
 * урок. dialog — { kind: 'sheet' | 'edit' | 'close' | 'create', lesson } | null.
 */
export default function GroupLessonDialogs({ dialog, setDialog, group, onPatch, onChanged }) {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const { canEdit, teacher } = useAuth();
  const [groups, setGroups] = useState([group]);
  const [works, setWorks] = useState([]);
  const [saving, setSaving] = useState(false);
  const loaded = useRef(false);
  const kind = dialog?.kind;
  const of = (k) => (kind === k ? dialog.lesson : null);
  const close = () => setDialog(null);

  // Классы и работы нужны только формам — грузим при первом открытии формы.
  useEffect(() => {
    if (loaded.current || (kind !== 'edit' && kind !== 'create')) return;
    loaded.current = true;
    api.getTeachingGroups()
      .then((list) => setGroups(list.some((g) => g.id === group.id) ? list : [group, ...list])).catch(() => {});
    api.getWorks().then(setWorks).catch(() => { loaded.current = false; });
  }, [kind, group]);

  const patch = (updated) => {
    onPatch(updated);
    setDialog((d) => (d?.kind === 'sheet' && d.lesson.id === updated.id ? { ...d, lesson: { ...d.lesson, ...updated } } : d));
  };

  const save = async (data) => {
    setSaving(true);
    try {
      await saveLesson(dialog.lesson.id, data);
      close();
      onChanged();
    } catch {
      message.error('Не удалось сохранить урок');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    try {
      await api.deleteLesson(dialog.lesson.id);
      close();
      onChanged();
    } catch {
      message.error('Не удалось удалить урок');
    }
  };

  const openNote = async (l) => {
    try {
      const note = await api.getOrCreateLessonNote(l);
      navigate(`/app/notes?note=${note.id}`);
    } catch {
      message.error('Не удалось открыть заметку');
    }
  };

  return (
    <>
      <CloseLessonModal lesson={of('close')} onClose={() => { close(); onChanged(); }} onSaved={patch}
        onOpenCard={(lesson) => setDialog({ kind: 'sheet', lesson })} />
      <LessonSheet lesson={of('sheet')} onClose={() => { close(); onChanged(); }} onChange={patch}
        onEdit={(lesson) => setDialog({ kind: 'edit', lesson })} canEdit={canEdit} myTeacherId={teacher?.id} />
      <LessonModal open={kind === 'edit'} initial={of('edit')} groups={groups} works={works} saving={saving} canEdit={canEdit}
        onSave={save} onDelete={remove} onOpenNote={openNote}
        onOpenMaterial={(id, type) => navigate(materialPath(id, type))} onCancel={close} />
      <CreateEventModal open={kind === 'create'} type="lesson" day={dialog?.day} pair={null} groupId={group.id}
        groups={groups} works={works} onClose={() => setDialog((d) => (d?.kind === 'create' ? null : d))}
        onCreated={(lesson, opts) => {
          onChanged();
          if (opts?.open && lesson) setDialog({ kind: 'edit', lesson });
        }} />
    </>
  );
}
