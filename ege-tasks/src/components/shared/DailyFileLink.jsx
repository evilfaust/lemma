import { App, Button } from 'antd';
import { api } from '../../shared/services/pocketbase';
import { dailyFileUrl } from '../../utils/dailyTestMedia';
import { dailyError } from '../../utils/dailyTests';

export default function DailyFileLink({ file }) {
  const { message } = App.useApp();
  return <Button type="link" onClick={async () => {
    // Новая вкладка создаётся в пользовательском событии до ожидания токена.
    const tab = window.open('about:blank', '_blank');
    if (tab) tab.opener = null;
    try {
      const token = await api.getDailyTestFileToken();
      if (tab) tab.location.replace(dailyFileUrl(file.url, token));
    } catch (err) { tab?.close(); message.error(dailyError(err)); }
  }}>{file.name}</Button>;
}
