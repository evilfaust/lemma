import { useState } from 'react';
import { App } from 'antd';
import { api } from '../services/pocketbase';
import useDeleteTask from './useDeleteTask';

/**
 * Хук для управления заменой и редактированием задач в вариантах.
 * Инкапсулирует состояния модальных окон и обработчики.
 *
 * @param {Array} variants - массив вариантов
 * @param {Function} setVariants - сеттер вариантов
 * @param {Function} [patchVariants] - куда писать правку или удаление задачи в
 *   самом банке: у редактора работы она идёт и в историю «Отменить»
 * @returns {Object} обработчики и состояния для модалок замены/редактирования
 */
export const useTaskEditing = (variants, setVariants, patchVariants = setVariants) => {
  const { message } = App.useApp();
  const deleteFromBank = useDeleteTask();
  // Замена задачи
  const [replaceModalVisible, setReplaceModalVisible] = useState(false);
  const [taskToReplace, setTaskToReplace] = useState(null);

  // Редактирование задачи
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [taskToEdit, setTaskToEdit] = useState(null);

  /**
   * Открыть модалку замены задачи
   */
  const handleReplaceTask = (variantIndex, taskIndex, task) => {
    setTaskToReplace({ variantIndex, taskIndex, task });
    setReplaceModalVisible(true);
  };

  /**
   * Подтвердить замену задачи
   */
  const handleConfirmReplace = (newTask) => {
    const { variantIndex, taskIndex } = taskToReplace;
    setVariants(variants.map((v, i) => (i !== variantIndex ? v : {
      ...v, tasks: v.tasks.map((t, j) => (j === taskIndex ? newTask : t)),
    })));
    setReplaceModalVisible(false);
    message.success('Задача успешно заменена');
  };

  /**
   * Отменить замену задачи
   */
  const handleCancelReplace = () => {
    setReplaceModalVisible(false);
    setTaskToReplace(null);
  };

  /**
   * Открыть модалку редактирования задачи
   */
  const handleEditTask = (task) => {
    setTaskToEdit(task);
    setEditModalVisible(true);
  };

  /**
   * Сохранить изменения задачи в БД и обновить варианты
   */
  const handleSaveEdit = async (taskId, values) => {
    try {
      const savedTask = await api.updateTask(taskId, values);
      patchVariants(prev => prev.map(variant => ({
        ...variant,
        tasks: variant.tasks.map(t => (t.id === taskId ? { ...t, ...savedTask } : t)),
      })));
      setEditModalVisible(false);
      setTaskToEdit(null);
      message.success('Задача успешно обновлена');
    } catch (error) {
      message.error('Ошибка при сохранении задачи');
      throw error;
    }
  };

  /** Удалить задачу из банка и из всех вариантов (false — не удалили). */
  const handleDeleteEdit = async (taskId) => {
    if (!await deleteFromBank(taskId)) return false;
    patchVariants(prev => prev.map(variant => ({
      ...variant,
      tasks: variant.tasks.filter(t => t.id !== taskId),
    })));
    setEditModalVisible(false);
    setTaskToEdit(null);
    return true;
  };

  return {
    // Замена
    replaceModalVisible,
    taskToReplace,
    handleReplaceTask,
    handleConfirmReplace,
    handleCancelReplace,

    // Редактирование
    editModalVisible,
    taskToEdit,
    handleEditTask,
    handleSaveEdit,
    handleDeleteEdit,
    handleCancelEdit: () => {
      setEditModalVisible(false);
      setTaskToEdit(null);
    },
  };
};
