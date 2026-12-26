import { useState } from 'react';
import { Input, Select, Space } from 'antd';
import GroupColorPicker from '../workspace/ui/GroupColorPicker';
import '../workspace/ui/workspace-ui.css';
import {
  groupWorkClass, linkWorkClass, WORK_CLASS_LABEL_MAX, workClassKey, workClassMarker,
} from '../../utils/workClass';

const MANUAL = 'manual';

export const workClassRules = [{
  validator: (_, value) => value && typeof value === 'object' && !value.label.trim()
    ? Promise.reject(new Error('Введите название метки'))
    : Promise.resolve(),
}];

export function WorkClassEditor({ initialValue, groups, onChange }) {
  const [value, setValue] = useState(initialValue);
  return (
    <WorkClassField value={value} groups={groups} onChange={next => {
      setValue(next);
      onChange(next);
    }} />
  );
}

export default function WorkClassField({ id, value: ownValue, onChange, groups }) {
  const [typing, setTyping] = useState(false);
  // Метка с именем класса открывается как этот класс, а не как «Своя метка» —
  // кроме случая, когда её набирают прямо сейчас.
  const value = typing ? ownValue : linkWorkClass(ownValue, groups);
  const groupOptions = groups.map(group => ({
    value: `group:${group.id}`,
    label: group.name,
    marker: groupWorkClass(group),
  }));
  const manual = Boolean(value && typeof value === 'object' && !value.groupId);
  const selected = manual ? MANUAL : workClassKey(value);
  const savedMarker = workClassMarker(value);
  const savedOption = selected && !manual && !groupOptions.some(option => option.value === selected)
    ? [{ value: selected, label: typeof value === 'number' ? `${value} класс` : savedMarker?.label, marker: value }]
    : [];
  const options = [...groupOptions, ...savedOption, { value: MANUAL, label: 'Своя метка…' }];

  return (
    <Space direction="vertical" size={8} style={{ width: '100%' }}>
      <Select
        id={id}
        aria-label="Класс или группа работы"
        value={selected}
        options={options}
        allowClear
        placeholder="Без класса"
        style={{ width: '100%' }}
        onChange={(key, option) => {
          setTyping(key === MANUAL);
          if (key === MANUAL) onChange?.({ label: '', color: '' });
          else onChange?.(option?.marker);
        }}
      />
      {manual && (
        <>
          <Input
            aria-label="Своя метка"
            placeholder="Например, 7 класс · интенсив"
            maxLength={WORK_CLASS_LABEL_MAX}
            value={value.label}
            onChange={event => onChange?.({ ...value, label: event.target.value })}
          />
          <GroupColorPicker
            value={value.color}
            autoKey={value.label.trim()}
            onChange={color => onChange?.({ ...value, color })}
          />
        </>
      )}
    </Space>
  );
}
