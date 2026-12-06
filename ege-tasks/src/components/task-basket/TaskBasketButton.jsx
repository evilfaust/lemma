import { Button } from 'antd';
import { CheckOutlined, PlusOutlined } from '@ant-design/icons';
import useTaskBasket from '../../hooks/useTaskBasket';

export default function TaskBasketButton({ task, similarTo, size, label }) {
  const basket = useTaskBasket();
  if (!basket.add || !task?.id || task.isDraft) return null;
  const added = basket.items.some(item => item.id === task.id);
  const text = added ? 'В подборке' : 'В подборку';

  return (
    <Button
      size={size}
      icon={added ? <CheckOutlined /> : <PlusOutlined />}
      type={added ? 'default' : 'dashed'}
      aria-pressed={added}
      aria-label={label ? `${text}: ${label}` : text}
      onClick={event => {
        event.stopPropagation();
        if (added) basket.remove([task.id]);
        else basket.add([task], similarTo);
      }}
    >
      {text}
    </Button>
  );
}
