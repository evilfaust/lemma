import { useId, useState } from 'react';
import { Button, Col, Input, Space, Typography } from 'antd';
import HeadEditable from '../tdf/HeadEditable';
import './KimCoverHeading.css';

const DEFAULT_TITLE = 'Тренировочная работа по МАТЕМАТИКЕ';
const LABELS = { title: 'заголовок', class: 'класс', date: 'дату', variant: 'вариант', level: 'уровень' };

/** Поле в настройках и щелчок на листе меняют одну и ту же правку. */
export function KimCoverTitleField({ head }) {
  const id = useId();
  const [draft, setDraft] = useState(null);
  return (
    <Col span={24} style={{ marginTop: 8 }}>
      <div style={{ maxWidth: 420 }}>
        <label htmlFor={id} style={{ display: 'block' }}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>Заголовок титульной страницы</Typography.Text>
        </label>
        <Input
          id={id}
          value={draft ?? head.coverEdits.title ?? DEFAULT_TITLE}
          onChange={event => {
            const value = event.target.value;
            setDraft(value);
            head.onCoverCommit('title', value.trim() ? value : DEFAULT_TITLE, undefined, DEFAULT_TITLE);
          }}
          onBlur={() => setDraft(null)}
          placeholder={DEFAULT_TITLE}
          size="small"
          maxLength={120}
          allowClear
        />
      </div>
    </Col>
  );
}

/** Пять строк титула используют одну разметку и для предпросмотра, и для печати. */
export default function KimCoverHeading({ variant, kimMeta, level, preview = false, toolsOnly = false }) {
  const defaults = {
    title: kimMeta.coverTitle?.trim() || DEFAULT_TITLE,
    class: `${kimMeta.classNum} класс`,
    date: kimMeta.displayDate || '',
    variant: `Вариант ${kimMeta.variantNumberOverride || variant.number}`,
    level,
  };
  const edits = kimMeta.coverEdits || {};
  const keyOf = field => field === 'variant' ? `variant:${variant.number}` : field;
  const valueOf = field => edits[keyOf(field)] ?? defaults[field];
  const editable = preview && !!kimMeta.onCoverCommit;
  const fields = Object.keys(defaults);
  const hidden = fields.filter(field => !valueOf(field) && defaults[field]);
  const edited = fields.some(field => typeof edits[keyOf(field)] === 'string');

  if (toolsOnly) return editable ? (
    <Space size={4} wrap className="kim-cover-head-tools no-print">
      <Typography.Text type="secondary">Щёлкните по тексту титула, чтобы изменить. Пустая строка не печатается.</Typography.Text>
      {hidden.length > 0 && <span>Вернуть:</span>}
      {hidden.map(field => (
        <Button key={field} type="link" size="small" onClick={() => kimMeta.onCoverRestore(field, variant.number)}>
          {LABELS[field]}
        </Button>
      ))}
      {edited && <Button size="small" onClick={() => kimMeta.onCoverReset(variant.number)}>Сбросить титул</Button>}
    </Space>
  ) : null;

  return (
    <>
      {fields.map(field => {
        const value = valueOf(field);
        if (!value) return null;
        return (
          <div className={`kim-cover-${field}`} key={field}>
            {editable ? (
              <>
                <span className="kim-cover-editor">
                  <HeadEditable
                    value={value}
                    label={`Изменить ${LABELS[field]}`}
                    printValueClassName="kim-cover-print-value"
                    edited={typeof edits[keyOf(field)] === 'string'}
                    onCommit={text => kimMeta.onCoverCommit(field, text, variant.number, defaults[field])}
                  />
                </span>
              </>
            ) : value}
          </div>
        );
      })}
    </>
  );
}
