import { Button, Dropdown, Segmented, Tooltip } from 'antd';
import { ToolOutlined } from '@ant-design/icons';
import FieldInsertToolbar from '../shared/FieldInsertToolbar';
import FieldHelp from '../shared/FieldHelp';
import TableModifiersHelp from '../shared/TableModifiersHelp';

const INSERT_ITEMS = ['table', 'image', 'numline', 'plot', 'chart', 'vectors', 'grid', 'planim', 'stereo'];
const TARGETS = [{ value: 'statement_md', label: 'Условие' }, { value: 'solution_md', label: 'Решение' }];

/**
 * Одна панель на оба поля. Куда вставлять, показывает и переключает «Условие ·
 * Решение»: само оно переходит за курсором.
 * @param repairs — пункты «Починить»: [{ key, label, hint, onClick }]
 */
export default function TaskEditorToolbar({ tools, field, onField, repairs, repairing, mode, onMode }) {
  const insert = (md) => tools.insertSnippet(field, md);
  return (
    <div className="task-editor-toolbar" role="toolbar" aria-label="Инструменты">
      <Tooltip title="Куда вставлять. Переключается само, когда ставите курсор в поле">
        <Segmented size="small" value={field} onChange={onField} options={TARGETS} aria-label="Куда вставлять" />
      </Tooltip>
      <span className="task-editor-toolbar-insert">
        <FieldInsertToolbar tools={tools} field={field} items={INSERT_ITEMS} compact />
      </span>
      <span className="task-editor-toolbar-rest">
        <Dropdown
          trigger={['click']}
          menu={{
            items: repairs.map(({ key, label, hint }) => ({
              key,
              label: <><div>{label}</div><div className="task-editor-menu-hint">{hint}</div></>,
            })),
            onClick: ({ key }) => repairs.find((item) => item.key === key)?.onClick(),
          }}
        >
          <Button size="small" type="text" icon={<ToolOutlined />} loading={repairing} aria-label="Починить">Починить ▾</Button>
        </Dropdown>
        <TableModifiersHelp label="Виды таблиц" onInsert={insert} />
        <FieldHelp label="Справка" onInsert={insert} />
        <Tooltip title="«Код» — подсветка LaTeX и markdown, поиск и замена Ctrl+F / Ctrl+H">
          <Segmented size="small" value={mode} onChange={onMode} aria-label="Вид полей"
            options={[{ value: 'plain', label: 'Текст' }, { value: 'code', label: 'Код' }]} />
        </Tooltip>
      </span>
    </div>
  );
}
