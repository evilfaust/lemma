import { useState, useEffect, useRef, useMemo } from 'react';
import {
  Row, Col, Spin, Empty, Pagination, Skeleton, Card, Space, Button,
  Select, Checkbox, App, Drawer, Divider,
  Tag, Typography, Radio, Tooltip,
} from 'antd';
import {
  CloseOutlined,
  DeleteOutlined,
  PlusOutlined,
  SearchOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import TaskFilters from './TaskFilters';
import TaskCard from './TaskCard';
import TaskSearchModal from './bank/TaskSearchModal';
import TaskEditModal from './TaskEditModal';
import TaskBasketBar from './task-basket/TaskBasketBar';
import useDeleteTask from '../hooks/useDeleteTask';
import useTaskBasket from '../hooks/useTaskBasket';
import BulkToGeometry from './geometry/BulkToGeometry';
import { api } from '../services/pocketbase';
import { useReferenceData } from '../contexts/ReferenceDataContext';
import { useAuth } from '../contexts/AuthContext';
import { TOPIC_SELECT, topicOptionLabel } from './shared/topicSelect';
import { splitByUsage } from '../utils/taskEditor';

const { Text, Title } = Typography;

const LISTED = 8; // столько задач называем по коду, остальные — числом

/** Что случится с отмеченными: свободные, стоящие в работах, решённые учениками. */
function BulkDeleteSummary({ free, used, answered, onWithUsed }) {
  return (
    <>
      {free.length > 0 && <p>Нигде не стоят, будут удалены: {free.length}.</p>}
      {used.length > 0 && (
        <>
          <p>Стоят в работах и на листах: {used.length}.</p>
          <ul style={{ paddingLeft: 18, margin: '0 0 12px' }}>
            {used.slice(0, LISTED).map(({ task, places }) => <li key={task.id}>{task.code || 'без кода'}: {places.join(', ')}</li>)}
            {used.length > LISTED && <li>и ещё {used.length - LISTED}</li>}
          </ul>
          {onWithUsed
            ? <Checkbox onChange={(e) => onWithUsed(e.target.checked)}>Удалить и их: исчезнут отовсюду, где стоят</Checkbox>
            : <p>Они исчезнут отовсюду, где стоят.</p>}
        </>
      )}
      {answered.length > 0 && <p style={{ marginTop: 12 }}>Решали ученики, останутся: {answered.length}.</p>}
      <p style={{ marginTop: 12 }}>Удаление нельзя отменить.</p>
    </>
  );
}

const TaskList = ({
  initialFilters = null,
  initialFiltersToken = 0,
  onOpenWorkEditor = null,
}) => {
  const { topics, tags, years, sources, subtopics, loading: initialLoading } = useReferenceData();
  const { canEdit, canDelete, hasSection, aiEnabled } = useAuth();
  const { message, modal } = App.useApp();
  const [tasks, setTasks] = useState([]);
  const [totalTasks, setTotalTasks] = useState(0);
  const [loading, setLoading] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [filters, setFilters] = useState({});
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // Открыта на правку: карточка списка или задача из поиска по смыслу.
  const [editing, setEditing] = useState(null);
  const deleteFromBank = useDeleteTask();
  const [selection, setSelection] = useState(new Map());
  const basket = useTaskBasket();

  // Bulk edit state
  const [bulkTags, setBulkTags] = useState([]);
  const [bulkTagMode, setBulkTagMode] = useState('add'); // add | replace
  const [bulkDifficulty, setBulkDifficulty] = useState(null);
  const [bulkSource, setBulkSource] = useState(null);
  const [bulkSubtopics, setBulkSubtopics] = useState([]);
  const [bulkTopic, setBulkTopic] = useState(null);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const filtersRef = useRef({});
  // Страница, которую прочитали последней, и чтение, которого ещё ждём.
  const pageRef = useRef({ items: [], page: 1, perPage: 20, total: 0 });
  const reloadRef = useRef(null);

  useEffect(() => {
    if (!initialFiltersToken) {
      loadTasks({}, { page: 1, perPage: pageSize });
    }
  }, [initialFiltersToken]);

  // Автоотмена запросов в SDK выключена глобально (pb.autoCancellation(false)),
  // поэтому ответ на старый поиск может прийти позже свежего — применяем
  // результат только последнего запроса.
  const loadSeqRef = useRef(0);

  const loadTasks = async (newFilters = {}, options = {}) => {
    const {
      page = currentPage,
      perPage = pageSize,
      clearSelection = true,
    } = options;

    const seq = ++loadSeqRef.current;
    setLoading(true);
    try {
      const pageData = await api.getTasksPage({
        page,
        perPage,
        filters: newFilters,
        strict: true, // сбой связи — не «Задачи не найдены»
      });
      if (seq !== loadSeqRef.current) return; // пришёл ответ на устаревший запрос

      if (page > 1 && pageData.items.length === 0 && pageData.totalItems > 0) {
        const lastPage = Math.ceil(pageData.totalItems / perPage);
        setCurrentPage(lastPage);
        await loadTasks(newFilters, { page: lastPage, perPage, clearSelection });
        return;
      }

      pageRef.current = {
        items: pageData.items || [], page: pageData.page || page, perPage: pageData.perPage || perPage, total: pageData.totalItems || 0,
      };
      setTasks(pageData.items || []);
      setTotalTasks(pageData.totalItems || 0);
      setCurrentPage(pageData.page || page);
      setPageSize(pageData.perPage || perPage);

      if (clearSelection) {
        resetBulkState();
      }

      filtersRef.current = newFilters;
    } catch (error) {
      if (seq !== loadSeqRef.current) return;
      console.error('Error loading tasks:', error);
      message.error('Ошибка при загрузке задач');
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  };

  const resetBulkState = () => {
    setSelection(new Map());
    setBulkTags([]);
    setBulkTagMode('add');
    setBulkDifficulty(null);
    setBulkSource(null);
    setBulkSubtopics([]);
    setBulkTopic(null);
  };

  const handleFilterChange = (newFilters) => {
    setFilters(newFilters);
    setCurrentPage(1);
    loadTasks(newFilters, { page: 1, perPage: pageSize });
  };

  const handlePageChange = (page, size) => {
    setCurrentPage(page);
    setPageSize(size);
    loadTasks(filtersRef.current, { page, perPage: size, clearSelection: false });
  };

  const handleTaskUpdate = () => {
    reloadRef.current = loadTasks(filtersRef.current, {
      page: currentPage,
      perPage: pageSize,
      clearSelection: false,
    });
  };

  const handleCreateTask = () => setCreateModalVisible(true);

  // Сбой показывает само окно правки.
  const handleTaskSave = async (taskId, taskData) => {
    if (taskId === null) {
      await api.createTask(taskData);
      message.success('Задача успешно создана');
    } else {
      await api.updateTask(taskId, taskData);
      message.success('Задача успешно обновлена');
    }
    handleTaskUpdate();
  };

  const handleTaskDelete = async (taskId) => {
    if (!await deleteFromBank(taskId)) return false;
    handleTaskUpdate();
    return true;
  };

  // Место открытой задачи во всём списке: соседнюю берём по нему и тогда, когда
  // правка убрала задачу из отбора (сменили тему) — на её месте уже следующая.
  const editingAt = tasks.findIndex(({ id }) => id === editing?.id);
  const placeRef = useRef(-1);
  if (!editing) placeRef.current = -1;
  else if (editingAt >= 0) placeRef.current = (currentPage - 1) * pageSize + editingAt;

  const openNeighbour = async (step) => {
    await reloadRef.current; // после сохранения список перечитывается
    const place = placeRef.current;
    let list = pageRef.current;
    const at = list.items.findIndex(({ id }) => id === editing.id);
    const target = at >= 0 ? (list.page - 1) * list.perPage + at + step : place + Math.min(step, 0);
    const page = Math.floor(target / list.perPage) + 1;
    if (target >= 0 && target < list.total && page !== list.page) {
      await loadTasks(filtersRef.current, { page, perPage: list.perPage, clearSelection: false });
      list = pageRef.current;
    }
    // Соседней нет: сохранили последнюю или страница не прочиталась.
    setEditing((page === list.page && list.items[target - (page - 1) * list.perPage]) || null);
  };
  const editingNav = placeRef.current >= 0 && totalTasks > 1 ? {
    label: `${placeRef.current + 1} из ${totalTasks}`,
    prev: placeRef.current > 0 ? () => openNeighbour(-1) : null,
    next: placeRef.current < totalTasks - 1 ? () => openNeighbour(1) : null,
  } : undefined;

  const paginatedTasks = tasks;

  // Справочники для массовых операций (различение одноимённых подтем разных тем)
  const topicById = useMemo(() => {
    const m = {};
    (topics || []).forEach((t) => { m[t.id] = t; });
    return m;
  }, [topics]);
  const subtopicById = useMemo(() => {
    const m = {};
    (subtopics || []).forEach((s) => { m[s.id] = s; });
    return m;
  }, [subtopics]);
  const pageAllSelected = paginatedTasks.length > 0 && paginatedTasks.every((t) => selection.has(t.id));
  const pageSomeSelected = paginatedTasks.some((t) => selection.has(t.id));
  const selCount = selection.size;

  const handleSelectTask = ({ id, code }, checked) => {
    setSelection((prev) => {
      const next = new Map(prev);
      if (checked) next.set(id, { id, code });
      else next.delete(id);
      return next;
    });
  };

  const handleSelectPage = (checked) => {
    setSelection((prev) => {
      const next = new Map(prev);
      if (checked) paginatedTasks.forEach(({ id, code }) => next.set(id, { id, code }));
      else paginatedTasks.forEach((t) => next.delete(t.id));
      return next;
    });
  };

  const handleClearSelection = () => {
    setSelection(new Map());
    setDrawerOpen(false);
  };

  // ── Массовые операции ────────────────────────────────────────────────────

  // Выделение живёт через страницы, поэтому меняем все отмеченные задачи, а не
  // только показанные. Не получилось — задача остаётся отмеченной.
  const runBulkOp = async (label, patch, reset) => {
    if (selCount === 0) { message.warning('Выберите задачи'); return; }
    setBulkLoading(true);
    message.loading({ content: `${label}…`, key: 'bulk', duration: 0 });
    const failed = new Map();
    for (const [id, task] of selection) {
      try {
        await api.updateTask(id, patch);
      } catch {
        failed.set(id, task); // причину уже записал updateTask
      }
    }
    const done = selection.size - failed.size;
    if (!failed.size) {
      message.success({ content: `Изменено задач: ${done}`, key: 'bulk', duration: 2 });
      reset();
    } else {
      message.error({
        content: done
          ? `Изменено ${done} из ${selection.size}. Остальные остались отмеченными, попробуйте ещё раз`
          : 'Не удалось изменить задачи. Они остались отмеченными, попробуйте ещё раз',
        key: 'bulk', duration: 6,
      });
    }
    setSelection(failed);
    await loadTasks(filtersRef.current, { page: currentPage, perPage: pageSize, clearSelection: false });
    setBulkLoading(false);
  };

  const applyBulkTags = () => {
    if (!bulkTags.length) { message.warning('Выберите теги'); return; }
    // «tags+» дописывает теги на сервере: у задач с других страниц прежних тегов здесь нет.
    runBulkOp('Обновляем теги', { [bulkTagMode === 'replace' ? 'tags' : 'tags+']: bulkTags }, () => setBulkTags([]));
  };

  const applyBulkDifficulty = () => {
    if (!bulkDifficulty) { message.warning('Выберите сложность'); return; }
    runBulkOp('Обновляем сложность', { difficulty: bulkDifficulty }, () => setBulkDifficulty(null));
  };

  const applyBulkSource = () => {
    if (!bulkSource) { message.warning('Выберите источник'); return; }
    runBulkOp('Обновляем источник', { source: bulkSource }, () => setBulkSource(null));
  };

  // Единая операция: переносит выбранные задачи в тему (+ опц. подтемы).
  // Подтемы в UI отфильтрованы строго под выбранную тему → тема и подтема
  // всегда согласованы, рассинхрон невозможен.
  const applyBulkMove = () => {
    if (!bulkTopic) { message.warning('Выберите тему'); return; }
    const topicTitle = topicById[bulkTopic]?.title || 'тему';
    const subLabel = bulkSubtopics.length
      ? ` → ${bulkSubtopics.map((id) => subtopicById[id]?.name || subtopicById[id]?.title || id).join(', ')}`
      : '';
    runBulkOp(`Переносим в «${topicTitle}»${subLabel}`, { topic: bulkTopic, subtopic: bulkSubtopics }, () => {
      setBulkTopic(null);
      setBulkSubtopics([]);
    });
  };

  // База сама не остановит: удалённая задача молча пропадает из работ. Поэтому
  // сначала смотрим, где стоят отмеченные, и лишь потом спрашиваем.
  const handleBulkDelete = async () => {
    if (selCount === 0) { message.warning('Выберите задачи'); return; }
    setBulkLoading(true);
    let plan;
    try {
      plan = splitByUsage([...selection.values()], await api.getTasksUsage([...selection.keys()]));
    } catch (error) {
      console.error('Error checking tasks usage:', error);
      message.error('Не удалось проверить, где стоят задачи. Ничего не удалено, попробуйте ещё раз.');
      return;
    } finally {
      setBulkLoading(false);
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
        <BulkDeleteSummary
          free={free} used={used} answered={answered}
          onWithUsed={free.length ? (checked) => { withUsed = checked; } : null}
        />
      ),
      okText: free.length ? 'Удалить' : 'Удалить отовсюду',
      okButtonProps: { danger: true },
      cancelText: 'Отмена',
      onOk: () => runBulkDelete(free, withUsed ? used.map(({ task }) => task) : []),
    });
  };

  const runBulkDelete = async (free, used) => {
    setBulkLoading(true);
    message.loading({ content: 'Удаляем задачи…', key: 'bulk', duration: 0 });
    const left = new Map(selection);
    let failed = 0;
    for (const [tasksToDelete, remove] of [[free, 'deleteTask'], [used, 'forceDeleteTask']]) {
      for (const { id } of tasksToDelete) {
        try {
          await api[remove](id);
          left.delete(id);
        } catch {
          failed += 1; // причину уже записал сам метод; задача остаётся отмеченной
        }
      }
    }
    const done = selection.size - left.size;
    const kept = left.size - failed;
    const rest = [kept && `оставлено: ${kept}`, failed && `не удалось: ${failed}`].filter(Boolean).join(', ');
    message[failed ? 'warning' : 'success']({
      content: `Удалено: ${done}${rest ? `, ${rest}` : ''}`, key: 'bulk', duration: rest ? 5 : 2,
    });
    setSelection(left);
    await loadTasks(filtersRef.current, { page: currentPage, perPage: pageSize, clearSelection: false });
    setBulkLoading(false);
  };

  if (initialLoading) {
    return (
      <div style={{ textAlign: 'center', padding: '50px 0' }}>
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div>
      <TaskFilters
        topics={topics}
        tags={tags}
        years={years}
        sources={sources}
        subtopics={subtopics}
        onFilterChange={handleFilterChange}
        totalCount={totalTasks}
        onCreateTask={handleCreateTask}
        initialFilters={initialFilters}
        initialFiltersToken={initialFiltersToken}
      />

      {/* ── Панель выделения ─────────────────────────────────────────────── */}
      <Card
        size="small"
        style={{
          marginBottom: 16,
          background: selCount > 0 ? '#f0f5ff' : '#fafafa',
          borderColor: selCount > 0 ? '#adc6ff' : undefined,
          transition: 'background 0.2s, border-color 0.2s',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          {/* Левая часть */}
          <Space wrap>
            {aiEnabled && (
              <Button size="small" icon={<SearchOutlined />} onClick={() => setSearchOpen(true)}>
                Поиск по смыслу
              </Button>
            )}
            <Checkbox
              checked={pageAllSelected}
              indeterminate={pageSomeSelected && !pageAllSelected}
              onChange={(e) => handleSelectPage(e.target.checked)}
              disabled={paginatedTasks.length === 0}
            >
              Выбрать все на странице
            </Checkbox>

            {selCount > 0 ? (
              <>
                <Tag color="blue" style={{ fontSize: 13, padding: '2px 8px' }}>
                  Выбрано: {selCount}
                </Tag>
                <Tooltip title="Снять выделение">
                  <Button
                    size="small"
                    icon={<CloseOutlined />}
                    onClick={handleClearSelection}
                  >
                    Снять
                  </Button>
                </Tooltip>
              </>
            ) : (
              <Text type="secondary" style={{ fontSize: 13 }}>
                Выберите задачи для массовых действий
              </Text>
            )}
          </Space>

          {/* Правая часть — действия (только при выборе; viewer не видит мутаций) */}
          {selCount > 0 && (
            <Space>
              {canEdit && basket.add && (
                <Button
                  icon={<PlusOutlined />}
                  onClick={() => {
                    basket.add([...selection.values()]);
                    handleClearSelection();
                  }}
                >
                  В подборку ({selCount})
                </Button>
              )}
              {canEdit && (
                <Button
                  icon={<SettingOutlined />}
                  onClick={() => setDrawerOpen(true)}
                >
                  Изменить атрибуты
                </Button>
              )}
              {canDelete && (
                <Tooltip title={`Удалить ${selCount} задач(и)`}>
                  <Button
                    danger
                    icon={<DeleteOutlined />}
                    onClick={handleBulkDelete}
                    loading={bulkLoading}
                  >
                    Удалить
                  </Button>
                </Tooltip>
              )}
            </Space>
          )}
        </div>
      </Card>

      {/* ── Список задач ─────────────────────────────────────────────────── */}
      {loading ? (
        <Row gutter={[16, 16]}>
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Col xs={24} sm={24} md={12} lg={8} key={i}>
              <Card>
                <Skeleton active paragraph={{ rows: 4 }} />
              </Card>
            </Col>
          ))}
        </Row>
      ) : tasks.length === 0 ? (
        <Empty description="Задачи не найдены" style={{ marginTop: 50 }} />
      ) : (
        <>
          <Row gutter={[16, 16]}>
            {paginatedTasks.map((task) => (
              <Col xs={24} sm={24} md={12} lg={8} key={task.id}>
                <TaskCard
                  task={task}
                  onUpdate={handleTaskUpdate}
                  onEdit={() => setEditing(task)}
                  selected={selection.has(task.id)}
                  onSelect={(_, checked) => handleSelectTask(task, checked)}
                />
              </Col>
            ))}
          </Row>

          <div style={{ marginTop: 24, textAlign: 'center' }}>
            <Pagination
              current={currentPage}
              pageSize={pageSize}
              total={totalTasks}
              onChange={handlePageChange}
              showSizeChanger
              showTotal={(total) => `Всего задач: ${total}`}
              pageSizeOptions={[10, 20, 50, 100]}
            />
          </div>
        </>
      )}

      {/* ── Drawer массовых действий ─────────────────────────────────────── */}
      <Drawer
        title={(
          <Space>
            <SettingOutlined />
            <span>Изменить атрибуты</span>
            <Tag color="blue">{selCount}</Tag>
          </Space>
        )}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        width={360}
        mask={false}
        extra={(
          <Button
            size="small"
            icon={<CloseOutlined />}
            onClick={handleClearSelection}
          >
            Снять выделение
          </Button>
        )}
      >
        {/* Теги */}
        <Title level={5} style={{ marginTop: 0 }}>Теги</Title>
        <Space direction="vertical" style={{ width: '100%' }} size={8}>
          <Select
            mode="multiple"
            placeholder="Выберите теги…"
            value={bulkTags}
            onChange={setBulkTags}
            style={{ width: '100%' }}
            options={(tags || []).map((t) => ({ label: t.title, value: t.id }))}
            disabled={bulkLoading}
          />
          <Radio.Group
            value={bulkTagMode}
            onChange={(e) => setBulkTagMode(e.target.value)}
            disabled={bulkLoading}
            size="small"
            optionType="button"
            buttonStyle="solid"
            options={[
              { label: 'Добавить', value: 'add' },
              { label: 'Заменить', value: 'replace' },
            ]}
          />
          <Button
            type="primary"
            block
            onClick={applyBulkTags}
            loading={bulkLoading}
            disabled={!bulkTags.length}
          >
            {bulkTagMode === 'replace' ? 'Заменить теги' : 'Добавить теги'}
          </Button>
        </Space>

        <Divider />

        {/* Сложность */}
        <Title level={5}>Сложность</Title>
        <Space direction="vertical" style={{ width: '100%' }} size={8}>
          <Select
            placeholder="Выберите сложность…"
            value={bulkDifficulty}
            onChange={setBulkDifficulty}
            style={{ width: '100%' }}
            options={[
              { label: '1 — Базовый', value: '1' },
              { label: '2 — Средний', value: '2' },
              { label: '3 — Повышенный', value: '3' },
              { label: '4 — Высокий', value: '4' },
              { label: '5 — Олимпиадный', value: '5' },
            ]}
            disabled={bulkLoading}
            allowClear
          />
          <Button
            block
            onClick={applyBulkDifficulty}
            loading={bulkLoading}
            disabled={!bulkDifficulty}
          >
            Применить сложность
          </Button>
        </Space>

        <Divider />

        {/* Источник */}
        <Title level={5}>Источник</Title>
        <Space direction="vertical" style={{ width: '100%' }} size={8}>
          <Select
            placeholder="Выберите источник…"
            value={bulkSource}
            onChange={setBulkSource}
            style={{ width: '100%' }}
            options={(sources || []).map((s) => ({ label: s, value: s }))}
            disabled={bulkLoading}
            showSearch
            allowClear
          />
          <Button
            block
            onClick={applyBulkSource}
            loading={bulkLoading}
            disabled={!bulkSource}
          >
            Применить источник
          </Button>
        </Space>

        <Divider />

        {/* Перенос в тему/подтему — одной операцией */}
        <Title level={5}>Перенести в тему/подтему</Title>
        <Space direction="vertical" style={{ width: '100%' }} size={8}>
          <Select
            placeholder="1. Выберите тему…"
            value={bulkTopic}
            onChange={(v) => { setBulkTopic(v); setBulkSubtopics([]); }}
            style={{ width: '100%' }}
            options={(topics || []).map((t) => ({
              label: topicOptionLabel(t),
              value: t.id,
            }))}
            disabled={bulkLoading}
            showSearch
            optionFilterProp="label"
            allowClear
            {...TOPIC_SELECT}
          />
          <Select
            mode="multiple"
            placeholder={bulkTopic ? '2. Подтемы (необязательно)…' : 'Сначала выберите тему'}
            value={bulkSubtopics}
            onChange={setBulkSubtopics}
            style={{ width: '100%' }}
            options={(subtopics || [])
              .filter((st) => st.topic === bulkTopic)
              .map((st) => ({ label: st.name || st.title, value: st.id }))}
            disabled={bulkLoading || !bulkTopic}
            showSearch
            optionFilterProp="label"
            {...TOPIC_SELECT}
          />
          <Button
            block
            type="primary"
            onClick={applyBulkMove}
            loading={bulkLoading}
            disabled={!bulkTopic}
          >
            Перенести {selCount ? `${selCount} задач(и)` : 'задачи'}
          </Button>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Тема обязательна. Подтемы доступны только из выбранной темы — тема и подтема
            всегда согласованы. Без подтем задачи переносятся в тему, подтемы очищаются.
          </Text>
        </Space>

        {hasSection('geometry') && (
          <>
            <Divider />
            {/* Перенос в раздел «Геометрия» — копии (опционально с удалением исходных) */}
            <BulkToGeometry
              taskIds={[...selection.keys()]}
              canDelete={canDelete}
              busy={bulkLoading}
              onDone={(res) => {
                if (!res.created.length && !res.deleted.length) return;
                setSelection(new Map());
                loadTasks(filtersRef.current, { page: currentPage, perPage: pageSize });
              }}
            />
          </>
        )}

        <Divider style={{ borderColor: '#ff4d4f' }} />

        {/* Опасная зона */}
        <Title level={5} type="danger">Удаление</Title>
        <Button
          danger
          block
          icon={<DeleteOutlined />}
          onClick={handleBulkDelete}
          loading={bulkLoading}
        >
          Удалить {selCount} задач(и)
        </Button>
      </Drawer>

      {canEdit && <TaskBasketBar topics={topics} onOpenWorkEditor={onOpenWorkEditor} />}

      {searchOpen && (
        <TaskSearchModal
          onClose={() => setSearchOpen(false)}
          allowBasket={canEdit}
          onEditTask={canEdit ? (task) => {
            setEditing(task);
            setSearchOpen(false);
          } : null}
        />
      )}
      {/* ── Окно задачи: правка и создание ─────────────────────────────── */}
      <TaskEditModal
        task={editing}
        visible={createModalVisible || !!editing}
        onClose={() => { setCreateModalVisible(false); setEditing(null); }}
        onSave={handleTaskSave}
        onDelete={handleTaskDelete}
        onCopied={handleTaskUpdate}
        nav={editingNav}
        allTags={tags || []}
        allSources={sources || []}
        allYears={years || []}
        allSubtopics={subtopics || []}
        allTopics={topics || []}
      />
    </div>
  );
};

export default TaskList;
