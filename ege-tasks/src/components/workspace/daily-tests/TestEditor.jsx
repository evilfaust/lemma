import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Alert, Button, Modal, Spin } from 'antd';
import { api } from '../../../shared/services/pocketbase';
import useLeaveGuard from '../../../hooks/useLeaveGuard';
import { dailyError } from '../../../utils/dailyTests';
import { shownTitle } from '../../../utils/dailyDesk';
import './dailyTests.css';

const DailyTestVariantEditor = lazy(() => import('./DailyTestVariantEditor'));

/** Редактор вариантов черновика отдельным экраном: свои задачи, несколько вариантов, порядок. */
export default function TestEditor({ testId, onDone }) {
  const [data, setData] = useState(null), [error, setError] = useState('');
  const [touched, setTouched] = useState(false), [saving, setSaving] = useState(false);
  const guard = useLeaveGuard(touched, { query: true });
  const load = useCallback(async () => {
    setError('');
    try {
      const result = await api.getDailyTestPreview(testId);
      if (result.test.state !== 'draft') throw new Error('Тест уже опубликован: менять можно только черновик');
      setData({ ...result, test: { ...result.test, title: shownTitle(result.test) } });
    } catch (err) { setError(dailyError(err)); }
  }, [testId]);
  useEffect(() => { load(); }, [load]);
  const touch = event => { if (event.target.closest?.('button, input, textarea, [role=combobox], [draggable=true]')) setTouched(true); };
  return <div>
    <button type="button" className="hw-back" disabled={saving} onClick={onDone}>‹ К задачам теста</button>
    {error ? <Alert type="error" showIcon message="Не удалось открыть редактор" description={error} action={<Button onClick={load}>Повторить</Button>} />
      : !data ? <div className="hw-wait"><Spin /></div>
        : <Suspense fallback={<div className="hw-wait"><Spin /></div>}><div onPointerDownCapture={touch} onKeyDownCapture={touch}>
          <DailyTestVariantEditor key={testId} data={data} onSavingChange={setSaving} onSaved={() => { guard.allow(); setTouched(false); onDone(); }} /></div></Suspense>}
    <Modal open={guard.pending} title="Уйти без сохранения?" okText="Уйти" cancelText="Остаться" okButtonProps={{ danger: true }} onOk={guard.leave} onCancel={guard.stay}>
      Изменения в вариантах не сохранены. Сохраняет их кнопка внизу редактора.
    </Modal>
  </div>;
}
