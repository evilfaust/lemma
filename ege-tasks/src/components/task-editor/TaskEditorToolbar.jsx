import { Button, Dropdown, Segmented, Tooltip } from 'antd';
import { FunctionOutlined, RedoOutlined, ToolOutlined, UndoOutlined } from '@ant-design/icons';
import FieldInsertToolbar from '../shared/FieldInsertToolbar';
import FieldHelp from '../shared/FieldHelp';
import TableModifiersHelp from '../shared/TableModifiersHelp';

const INSERT_ITEMS = ['table', 'image', 'numline', 'plot', 'chart', 'vectors', 'grid', 'planim', 'stereo'];
const TARGETS = [{ value: 'statement_md', label: 'Условие' }, { value: 'solution_md', label: 'Решение' }];
const CRITERIA = { value: 'criteria_md', label: 'Критерии' };

/**
 * Одна панель на все поля. Куда вставлять, показывает и переключает «Условие ·
 * Решение» (у второй части — и «Критерии»): само оно переходит за курсором.
 * @param repairs — пункты «Починить»: [{ key, label, hint, onClick }]
 * @param history — useToolUndo: правки инструментов и ИИ
 * @param latexOpen / onLatex — панель «LaTeX» (LatexPanel) под предпросмотром
 */
export default function TaskEditorToolbar({
  tools, field, onField, withCriteria, repairs, repairing, history, onUndo, mode, onMode, latexOpen, onLatex,
}) {
  const insert = (md) => tools.insertSnippet(field, md);
  return (
    <div className="task-editor-toolbar" role="toolbar" aria-label="Инструменты">
      <Tooltip title="Куда вставлять. Переключается само, когда ставите курсор в поле">
        <Segmented size="small" value={field} onChange={onField} options={withCriteria ? [...TARGETS, CRITERIA] : TARGETS} aria-label="Куда вставлять" />
      </Tooltip>
      <span className="task-editor-toolbar-insert">
        <FieldInsertToolbar tools={tools} field={field} items={INSERT_ITEMS} compact />
      </span>
      <span className="task-editor-toolbar-rest">
        <Tooltip title="Как записать систему, угол, вектор, логарифм… Поиск по-русски, щелчок вставляет по курсору">
          <Button size="small" type="text" icon={<FunctionOutlined />} className={latexOpen ? 'is-open' : undefined}
            aria-label="LaTeX" aria-pressed={latexOpen} onClick={onLatex}>LaTeX</Button>
        </Tooltip>
        <Button size="small" type="text" icon={<UndoOutlined />} aria-label="Отменить правку инструмента" disabled={!history.undoLabel || repairing}
          title={history.undoLabel ? `Отменить: ${history.undoLabel}` : 'Отменить последнюю правку инструмента или ИИ'} onClick={onUndo} />
        <Button size="small" type="text" icon={<RedoOutlined />} aria-label="Вернуть правку инструмента" disabled={!history.redoLabel || repairing}
          title={history.redoLabel ? `Вернуть: ${history.redoLabel}` : 'Вернуть отменённое'} onClick={history.redo} />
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
