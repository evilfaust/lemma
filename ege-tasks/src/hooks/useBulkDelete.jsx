import { useState } from 'react';
import { App } from 'antd';
import { api } from '../services/pocketbase';
import BulkDeleteSummary from '../components/task-bulk/BulkDeleteSummary';
import { splitByUsage } from '../utils/taskEditor';

/**
 * Удаление нескольких задач. База сама не остановит: удалённая задача молча
 * пропадает из работ, поэтому сначала смотрим, где они стоят, потом спрашиваем;
 * решённые учениками не удаляются никогда.
 * @param onDeleted — (id удалённых)
 * @returns {{ ask: (задачи [{ id, code }]) => Promise, busy: boolean }}
 */
export default function useBulkDelete(onDeleted) {
  const { message, modal } = App.useApp();
  const [busy, setBusy] = useState(false);

  const remove = async (free, used) => {
    setBusy(true);
    const gone = [];
    let failed = 0;
    for (const [list, method] of [[free, 'deleteTask'], [used, 'forceDeleteTask']]) {
      for (const { id } of list) {
        try {
          await api[method](id);
          gone.push(id);
        } catch {
          failed += 1; // причину уже записал сам метод
        }
      }
    }
    setBusy(false);
    onDeleted(gone);
    message[failed ? 'warning' : 'success'](`Удалено: ${gone.length}${failed ? `, не удалось: ${failed}` : ''}`, failed ? 5 : 2);
  };

  const ask = async (tasks) => {
    setBusy(true);
    let plan;
    try {
      plan = splitByUsage(tasks, await api.getTasksUsage(tasks.map(({ id }) => id)));
    } catch (error) {
      console.error('Error checking tasks usage:', error);
      message.error('Не удалось проверить, где стоят задачи. Ничего не удалено, попробуйте ещё раз.');
      return;
    } finally {
      setBusy(false);
    }
    const { free, used, answered } = plan;
    if (!free.length && !used.length) {
      modal.info({
        title: 'Удалить нельзя', okText: 'Понятно',
        content: 'Все отмеченные задачи решали ученики: вместе с задачами пропали бы их ответы.',
      });
      return;
    }
    let withUsed = !free.length;
    modal.confirm({
      title: free.length ? 'Удалить отмеченные задачи?' : 'Удалить задачи отовсюду?',
      width: 520,
      content: (
        <BulkDeleteSummary free={free} used={used} answered={answered}
          onWithUsed={free.length ? (checked) => { withUsed = checked; } : null} />
      ),
      okText: free.length ? 'Удалить' : 'Удалить отовсюду',
      okButtonProps: { danger: true },
      cancelText: 'Отмена',
      onOk: () => remove(free, withUsed ? used.map(({ task }) => task) : []),
    });
  };

  return { ask, busy };
}
