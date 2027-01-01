import { useCallback, useEffect, useState } from 'react';
import { api } from '../../../shared/services/pocketbase';

/**
 * Классы учителя и то, какие тренажёры им включены — общее у главной раздела
 * и страницы тренажёра. groups === null — ещё не загружены (или не удалось,
 * тогда есть error). busy — «тренажёр:класс», который сейчас переключается.
 */
export function useTrainerClasses() {
  const [groups, setGroups] = useState(null), [enabled, setEnabled] = useState([]);
  const [error, setError] = useState(''), [busy, setBusy] = useState('');
  const load = useCallback(async () => {
    setError('');
    try {
      const [gs, res] = await Promise.all([api.getTeachingGroups(), api.getLabTrainerClasses()]);
      setGroups(gs.filter(g => g.kind !== 'course'));
      setEnabled(res.classes);
    } catch (e) {
      setError(e.status === 404 ? 'Тренажёры ещё не подключены на сервере: нужна миграция и хук lab_trainer (см. LAB_INTERVAL_EXPERIMENT.md).' : e.message || 'Не удалось загрузить классы');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const isOn = (trainer, groupId) => enabled.some(c => c.trainer === trainer && c.group === groupId);
  const toggle = async (trainer, group, on) => {
    setBusy(`${trainer}:${group.id}`);
    try {
      await api.setLabTrainerClass(trainer, group.id, on);
      setEnabled(list => {
        const rest = list.filter(c => !(c.trainer === trainer && c.group === group.id));
        return on ? [...rest, { group: group.id, trainer, name: group.name, year: group.year }] : rest;
      });
    } catch (e) { setError(e.message || 'Не удалось переключить тренажёр'); }
    finally { setBusy(''); }
  };
  return { groups, enabled, error, setError, busy, load, toggle, isOn };
}
