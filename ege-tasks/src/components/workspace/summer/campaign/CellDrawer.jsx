import { App, Button, Drawer, Popconfirm, Select, Space, Typography } from 'antd';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { api } from '../../../../shared/services/pocketbase';
import { Chip } from '../../ui';
import { isOwnWork, loadRemovalPlan, runRemoval } from '../programRemoval';
import { STATE_LABEL, STATE_TONE } from './workStateText';

const { Text } = Typography;

const buildStudentUrl = (sessionId) => {
  const base = import.meta.env.VITE_STUDENT_URL || `${window.location.origin}/student`;
  return `${base}/${sessionId}`;
};

/** Клетка таблицы целиком: работы ученика в этапе, результат, перенос, удаление. */
export default function CellDrawer({ row, column, periods, onClose, onChanged, onAdd, onPractice, onEditTasks, onOpenStudent, onEditBlock }) {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const works = row && column ? row.cells[column.key]?.works || [] : [];

  const move = async (item, week) => {
    try {
      await api.updateProgramItem(item.id, { params: { ...(item.params || {}), week } });
      onChanged();
      message.success('Перенесено');
    } catch { message.error('Не удалось перенести'); }
  };

  // Как в программе ученика: общую работу учителя не трогаем, удаляем только
  // выдачу этого ученика (programRemoval.js).
  const remove = async (item) => {
    try {
      const plan = await loadRemovalPlan(api, [item]);
      await api.deleteProgramItem(item.id);
      await runRemoval(api, plan);
      onChanged();
      message.success('Работа убрана');
    } catch { message.error('Не удалось убрать работу'); }
  };

  return (
    <Drawer
      open={!!row && !!column} onClose={onClose} width={480}
      title={row && column ? `${row.student.name} · ${column.name}` : ''}
      footer={(
        <Space wrap>
          <Button type="primary" onClick={onPractice}>Подобрать задачи</Button>
          <Button onClick={onAdd}>Добавить готовую работу</Button>
          <Button onClick={onOpenStudent}>Программа ученика</Button>
        </Space>
      )}
    >
      {column?.label && <Text type="secondary">{column.label}</Text>}
      {!works.length && <p><Text type="secondary">Работ в этой клетке нет.</Text></p>}
      {works.map((w) => {
        const workId = w.shared ? w.block.work_id : w.item.params?.workId;
        const description = w.shared ? w.block.description : w.item.params?.description;
        return (
          <div key={w.key} className="vb-drawer-work">
            <div className="vb-drawer-work__title">{w.title}</div>
            <div className="vb-drawer-work__meta">
              <Chip tone={STATE_TONE[w.state]}>{STATE_LABEL[w.state]}</Chip>
              {w.state === 'done' && w.fact.total > 0 && (
                <span>{w.fact.score} из {w.fact.total} · {Math.round(w.fact.quality * 100)}%</span>
              )}
              {w.fact?.at && <span>{dayjs(w.fact.at).format('D MMMM, HH:mm')}</span>}
              {w.fact?.tries > 1 && <span>попыток: {w.fact.tries}</span>}
              {w.shared && <span>общая для класса</span>}
            </div>
            {description?.trim() && <p style={{ margin: '0 0 8px' }}><Text type="secondary">{description}</Text></p>}
            <Space wrap size={6}>
              {(workId || w.item) && (
                <Button size="small" type="primary" ghost onClick={() => onEditTasks(w.shared ? { block: w.block } : { item: w.item })}>
                  {workId ? 'Название и задачи' : 'Название и пояснение'}
                </Button>
              )}
              {workId && w.fact && <Button size="small" onClick={() => navigate(`/app/works/${workId}/results`)}>Результаты</Button>}
              {w.session && <Button size="small" href={buildStudentUrl(w.session)} target="_blank">Как у ученика</Button>}
              {w.shared ? (
                <Button size="small" onClick={() => onEditBlock(w.block)}>Этап, ссылка, файлы</Button>
              ) : (
                <>
                  <Select
                    size="small" style={{ minWidth: 150 }} aria-label="Перенести в другой этап"
                    value={column.week == null ? 0 : column.week}
                    onChange={(v) => move(w.item, v || null)}
                    options={[...periods.map((p) => ({ value: p.week, label: p.name })), { value: 0, label: 'На всё время' }]}
                  />
                  <Popconfirm
                    title="Убрать работу у этого ученика?" okText="Убрать" okType="danger" cancelText="Отмена"
                    description={isOwnWork(w.item)
                      ? 'Выдача и результаты ученика удалятся вместе с работой.'
                      : 'Выдача и результаты ученика удалятся. Сама работа останется в «Моих работах».'}
                    onConfirm={() => remove(w.item)}
                  >
                    <Button size="small" danger>Убрать</Button>
                  </Popconfirm>
                </>
              )}
            </Space>
          </div>
        );
      })}
    </Drawer>
  );
}
