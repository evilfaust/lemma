import { useMemo, useRef, useState } from 'react';
import { Alert, App, DatePicker, Form, Input, Modal, Select } from 'antd';
import dayjs from 'dayjs';
import { api } from '../../../../shared/services/pocketbase';
import { currentAcademicYear } from '../../../../utils/academicYear';
import { campaignStages, periodLabel } from '../../../../shared/utils/vacationStages';
import { createCampaignFrom } from './campaignActions';
import { campaignDates, moveStages, overlapping, suggestTitle } from './homeModel';

const iso = (d) => d.format('YYYY-MM-DD');

/** Что уйдёт в новое задание из выбранного за основу. */
function baseText(base, stages) {
  if (stages === null) return null;
  const parts = [];
  if (stages.length) {
    parts.push(`этапы: ${stages.map((s) => `«${s.title}» ${periodLabel(s.startDate, s.endDate)}`).join(', ')}`);
  } else if (campaignStages(base).length) parts.push('этапы — после выбора дат');
  const blocks = base.template_config?.blocks || [];
  if (blocks.length) parts.push(`общее задание: ${blocks.map((b) => `«${b.title}»`).join(', ')}`);
  return `${parts.length ? `Возьмём ${parts.join('; ')}. ` : ''}Личные работы учеников не копируются.`;
}

/**
 * Новое задание: класс, каникулы, срок. Название подставляется само, пока его не
 * правили. Окно монтируется на каждое открытие (`start.base` — «такое же»).
 */
export default function NewCampaignModal({ start, campaigns, groups, onClose, onCreated }) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  // Поля, которые учитель правил сам: подсказки их больше не трогают.
  const touched = useRef(new Set());

  const initial = useMemo(() => {
    const base = start.base;
    if (!base) return {};
    const d = campaignDates(base);
    const range = d.phase === 'after' ? undefined : [dayjs(d.start), dayjs(d.end)];
    return {
      base: base.id, instructions: base.instructions, range, deadline: range?.[1],
      title: range ? suggestTitle({ startDate: d.start, endDate: d.end }) : '',
    };
  }, [start]);

  const baseId = Form.useWatch('base', form);
  const groupId = Form.useWatch('group', form);
  const range = Form.useWatch('range', form);
  const base = campaigns.find((c) => c.id === baseId) || null;
  const dates = range?.[0] && range?.[1] ? { startDate: iso(range[0]), endDate: iso(range[1]) } : null;
  const stages = base && dates ? moveStages(base, dates) : [];
  const same = dates ? overlapping(campaigns, { groupId, ...dates }) : [];

  const groupOptions = useMemo(() => {
    const year = currentAcademicYear();
    const option = (g) => ({ value: g.id, label: g.name });
    const current = groups.filter((g) => !g.year || g.year === year);
    const old = groups.filter((g) => g.year && g.year !== year);
    return [
      ...(current.length ? [{ label: year, options: current.map(option) }] : []),
      ...(old.length ? [{ label: 'Прошлые годы', options: old.map((g) => ({ value: g.id, label: `${g.name} · ${g.year}` })) }] : []),
    ];
  }, [groups]);

  const onValuesChange = (changed, all) => {
    ['title', 'deadline', 'instructions'].forEach((k) => { if (k in changed) touched.current.add(k); });
    const patch = {};
    if ('base' in changed && !touched.current.has('instructions')) {
      patch.instructions = campaigns.find((c) => c.id === changed.base)?.instructions || '';
    }
    if ('range' in changed && !touched.current.has('deadline')) patch.deadline = all.range?.[1] || null;
    if (('range' in changed || 'group' in changed) && !touched.current.has('title')) {
      patch.title = suggestTitle({
        groupName: groups.find((g) => g.id === all.group)?.name,
        startDate: all.range?.[0]?.toDate(), endDate: all.range?.[1]?.toDate(),
      });
    }
    if (Object.keys(patch).length) form.setFieldsValue(patch);
  };

  const submit = async () => {
    const v = await form.validateFields().catch(() => null);
    if (!v || stages === null) return;
    setSaving(true);
    try {
      const rec = await createCampaignFrom(api, {
        title: v.title.trim(), group: v.group, instructions: v.instructions,
        startDate: iso(v.range[0]), endDate: iso(v.range[1]),
        deadline: v.deadline ? iso(v.deadline) : null, base,
      });
      message.success('Черновик создан. Ученики увидят задание, когда вы его выдадите');
      onCreated(rec);
    } catch {
      message.error('Не удалось создать задание');
      setSaving(false);
    }
  };

  return (
    <Modal
      open title={start.base ? 'Такое же задание для другого класса' : 'Новое каникулярное задание'}
      okText="Создать черновик" cancelText="Отмена"
      onOk={submit} onCancel={saving ? undefined : onClose} confirmLoading={saving}
      okButtonProps={{ disabled: stages === null }}
    >
      <Form form={form} layout="vertical" style={{ marginTop: 16 }} initialValues={initial} onValuesChange={onValuesChange}>
        <Form.Item name="group" label="Класс" rules={[{ required: true, message: 'Выберите класс' }]}>
          <Select showSearch optionFilterProp="label" placeholder="Кому задание" options={groupOptions} />
        </Form.Item>
        <Form.Item name="range" label="Каникулы" rules={[{ required: true, message: 'Укажите даты каникул' }]}>
          <DatePicker.RangePicker style={{ width: '100%' }} format="D MMMM YYYY" />
        </Form.Item>
        {same.length > 0 && (
          <Alert type="warning" showIcon style={{ marginBottom: 16 }}
            message={`У класса на эти дни уже есть ${same.map((c) => `«${c.title}»`).join(', ')}. Ученик увидит только одно задание — новое`} />
        )}
        <Form.Item name="deadline" label="Сдать до">
          <DatePicker style={{ width: '100%' }} format="D MMMM YYYY" placeholder="Без срока" />
        </Form.Item>
        <Form.Item name="title" label="Название" rules={[{ required: true, whitespace: true, message: 'Укажите название' }]}>
          <Input maxLength={300} placeholder="Подставится по классу и датам" />
        </Form.Item>
        <Form.Item name="instructions" label="Инструкция для учеников">
          <Input.TextArea autoSize={{ minRows: 2, maxRows: 8 }} maxLength={2000} placeholder="Ученик увидит её в начале задания" />
        </Form.Item>
        {campaigns.length > 0 && (
          <Form.Item
            name="base" label="Взять за основу"
            extra={base && (stages === null
              ? <span style={{ color: 'var(--c-rose)' }}>Этапы этого задания не помещаются в выбранные даты. Выберите даты длиннее или уберите основу</span>
              : baseText(base, stages))}
          >
            <Select allowClear showSearch optionFilterProp="label" placeholder="Пустое задание"
              options={campaigns.map((c) => ({ value: c.id, label: c.title || '(без названия)' }))} />
          </Form.Item>
        )}
      </Form>
    </Modal>
  );
}
