import { Tag } from 'antd';
import { workClassMarker } from '../../utils/workClass';

export default function WorkClassTag({ value, groupsById }) {
  const marker = workClassMarker(value, groupsById);
  if (!marker) return null;
  const { palette } = marker;
  return (
    <Tag
      className="wm-class-tag"
      color={marker.color}
      title={typeof value === 'number' ? `${value} класс` : marker.label}
      style={palette ? { color: palette.ink, backgroundColor: palette.soft, borderColor: palette.base } : undefined}
    >
      {marker.label}
    </Tag>
  );
}
