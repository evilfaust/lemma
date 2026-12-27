import { useState } from 'react';
import { App } from 'antd';
import { api } from '../services/pocketbase';
import useDeleteTask from './useDeleteTask';
import { taskNav, variantTaskList } from '../utils/taskEditor';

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
   * Сохранить изменения задачи в БД и обновить варианты. Сбой показывает само
   * окно правки. Закрывается тоже оно: после «Сохранить и дальше» открыто.
   */
  const handleSaveEdit = async (taskId, values) => {
    const savedTask = await api.updateTask(taskId, values);
    patchVariants(prev => prev.map(variant => ({
      ...variant,
      tasks: variant.tasks.map(t => (t.id === taskId ? { ...t, ...savedTask } : t)),
    })));
    message.success('Задача успешно обновлена');
  };

  /** Копия с правками встаёт на место исходной: в банке та не изменилась. */
  const handleCopied = (copy) => {
    setVariants(prev => prev.map(variant => ({
      ...variant,
      tasks: variant.tasks.map(t => (t.id === taskToEdit.id ? { ...t, ...copy } : t)),
    })));
  };

  /**
   * Соседи открытой задачи — по всем вариантам подряд.
   * @param open — чем открывать, если перед окном задачу готовят
   * @param drafts — задачи генераторов (isDraft) тоже правят в этом окне
   */
  const editNav = (open = handleEditTask, { drafts = false } = {}) => {
    const list = variantTaskList(variants).filter(({ task }) => drafts || !task.isDraft);
    return taskNav(list, taskToEdit?.id, (item) => open(item.task), (at) => list[at].place);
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
    handleCopied,
    editNav,
    handleDeleteEdit,
    handleCancelEdit: () => {
      setEditModalVisible(false);
      setTaskToEdit(null);
    },
  };
};
