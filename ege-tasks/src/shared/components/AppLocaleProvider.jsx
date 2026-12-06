import { ConfigProvider } from 'antd';
import ruRU from 'antd/locale/ru_RU';
import dayjs from 'dayjs';
import 'dayjs/locale/ru';

// Единая локаль до загрузки страниц: неделя начинается с понедельника.
dayjs.locale('ru');

export default function AppLocaleProvider({ children }) {
  return <ConfigProvider locale={ruRU}>{children}</ConfigProvider>;
}
