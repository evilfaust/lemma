import { useCallback } from 'react';
import { App } from 'antd';
import { api } from '../services/pocketbase';

/**
 * Удаление задачи из банка — с проверкой, где она стоит: необязательные ссылки
 * PocketBase чистит молча, и задача пропала бы из чужих вариантов без вопроса.
 * Возвращает (id) => true, если задачу удалили; false — нельзя, передумали
 * или сбой (что именно — уже сказано на экране).
 */
export default function useDeleteTask() {
  const { message, modal } = App.useApp();
  return useCallback(async (taskId) => {
    const refuse = () => modal.info({
      title: 'Удалить нельзя', okText: 'Понятно',
      content: 'Задачу решали ученики: вместе с ней пропали бы их ответы. Если задача не нужна в работе, уберите её из варианта.',
    });
    try {
      const places = (await api.getTasksUsage([taskId])).get(taskId) || [];
      if (places.includes('ответы учеников')) {
        refuse();
        return false;
      }
      if (!places.length) {
        await api.deleteTask(taskId);
        return true;
      }
      const agreed = await modal.confirm({
        title: 'Удалить задачу отовсюду?',
        content: `Она исчезнет из банка и отовсюду, где стоит: ${places.join(', ')}.`,
        okText: 'Удалить отовсюду', okButtonProps: { danger: true }, cancelText: 'Отмена',
      });
      if (!agreed) return false;
      await api.forceDeleteTask(taskId);
      return true;
    } catch (error) {
      console.error('Error deleting task:', error);
      if (error?.code === 'has_answers') refuse();
      else message.error('Не удалось удалить задачу. Проверьте связь и повторите.');
      return false;
    }
  }, [message, modal]);
}
