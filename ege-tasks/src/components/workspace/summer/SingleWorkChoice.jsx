import { Radio } from 'antd';

/** Как сложить подобранное: одной работой на этап или по работе на тему. */
export default function SingleWorkChoice({ value, onChange, staged }) {
  const place = staged ? 'этап' : 'неделю';
  return (
    <Radio.Group value={value} onChange={(e) => onChange(e.target.value)}
      options={[
        { value: true, label: `Одна работа на ${place}` },
        { value: false, label: 'Отдельная работа на каждую тему' },
      ]} />
  );
}
