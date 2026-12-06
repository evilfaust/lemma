import { useId } from 'react';
import { Col, Input, Typography } from 'antd';

export const DEFAULT_KIM_COVER_TITLE = 'Тренировочная работа по МАТЕМАТИКЕ';

export function KimCoverTitleField({ value, onChange }) {
  const inputId = useId();
  return (
    <Col span={24} style={{ marginTop: 8 }}>
      <div style={{ maxWidth: 420 }}>
        <label htmlFor={inputId} style={{ display: 'block' }}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Заголовок титульной страницы
          </Typography.Text>
        </label>
        <Input
          id={inputId}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={DEFAULT_KIM_COVER_TITLE}
          size="small"
          maxLength={120}
          allowClear
        />
      </div>
    </Col>
  );
}

export default function KimCoverTitle({ title }) {
  return <div className="kim-cover-title">{title?.trim() || DEFAULT_KIM_COVER_TITLE}</div>;
}
