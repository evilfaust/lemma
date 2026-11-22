import { useState } from 'react';
import { Alert, App } from 'antd';
import EgeVariantGenerator from '../../EgeVariantGenerator';
import { api } from '../../../shared/services/pocketbase';
import { dailyEditorPayload, dailyEditorVariants } from '../../../utils/dailyTestEditor';
import { dailyError } from '../../../utils/dailyTests';

export default function DailyTestVariantEditor({ data, onSaved, onSavingChange }) {
  const { message } = App.useApp();
  const [saving, setSaving] = useState(false), [error, setError] = useState('');
  const [variants] = useState(() => dailyEditorVariants(data.snapshot, data.file_token));
  const save = async (next, origin) => {
    if (saving) return;
    setSaving(true); onSavingChange?.(true); setError('');
    try {
      await api.manageDailyTests('save_draft_content', { id: data.test.id, expected_revision: data.snapshot.content_revision || 0,
        origin_work: origin?.source_work ?? data.test.source_work ?? '', variants: dailyEditorPayload(next, task => api.getTaskImageUrl(task)) });
      message.success('Варианты сохранены в черновике ЕДТ'); onSaved();
    } catch (err) { setError(dailyError(err)); } finally { setSaving(false); onSavingChange?.(false); }
  };
  return <>
    {error && <Alert showIcon type="error" message={error} />}
    <EgeVariantGenerator draftSession={{ title: data.test.title, sourceWork: data.test.source_work ? { id: data.test.source_work, title: data.snapshot.source_title } : null, variants, variantsCount: variants.length || data.test.requested_variants || 1, saving, onSave: save }} />
  </>;
}
