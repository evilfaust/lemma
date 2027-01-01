import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Checkbox, Input, Modal } from 'antd';
import { api } from '../../shared/services/pocketbase';
import { parseStereoBlock, stereoSvgFromSpec } from '../../utils/stereo/dsl';
import { checkDraft, draftStereo } from '../../utils/stereo/draft';

/**
 * Чертёж по условию задачи: учитель вставляет условие, ИИ пишет блок ```stereo,
 * движок проверяет запись и сверяет числа с условием, учитель правит текст
 * и открывает чертёж в редакторе.
 */
export default function StereoDraftModal({ open, onClose, statement: given = '', onLoad }) {
  const [statement, setStatement] = useState(given);
  const [section, setSection] = useState(false);
  const [block, setBlock] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null); // { type, text }
  const turn = useRef(0);

  useEffect(() => {
    if (!open) { turn.current += 1; setBusy(false); return; }
    setStatement(given || '');
    setBlock('');
    setProblem(null);
  }, [open, given]);

  const draw = async () => {
    const mine = ++turn.current;
    setBusy(true);
    setProblem(null);
    try {
      const r = await draftStereo({ statement, section, request: api.draftStereoBlock });
      if (mine !== turn.current) return;
      if (r.refuse) setProblem({ type: 'info', text: `Чертёж не получился: ${r.refuse}` });
      else setBlock(r.block);
    } catch (e) {
      if (mine !== turn.current) return;
      setProblem({
        type: 'error',
        text: e.name === 'TimeoutError' ? 'Ответа нет слишком долго — попробуйте ещё раз' : e.message,
      });
    } finally {
      if (mine === turn.current) setBusy(false);
    }
  };

  const check = useMemo(() => (block.trim() ? checkDraft(block, statement) : null), [block, statement]);
  const preview = useMemo(() => (block.trim() ? stereoSvgFromSpec(block, { maxWidth: 360 }) : ''), [block]);

  const load = () => {
    const { scene, camera } = parseStereoBlock(block);
    onLoad(scene, camera);
    onClose();
  };

  return (
    <Modal
      title="Чертёж по условию"
      open={open}
      onCancel={onClose}
      width={820}
      destroyOnHidden
      footer={[
        <Button key="x" onClick={onClose}>Отмена</Button>,
        <Button key="d" type={check ? 'default' : 'primary'} loading={busy} disabled={!statement.trim()} onClick={draw}>
          {check ? 'Начертить заново' : 'Начертить'}
        </Button>,
        check && (
          <Button key="o" type="primary" disabled={busy} onClick={load}>Открыть в редакторе</Button>
        ),
      ]}
    >
      <Input.TextArea
        aria-label="Условие задачи"
        value={statement}
        onChange={(e) => setStatement(e.target.value)}
        autoSize={{ minRows: 4, maxRows: 10 }}
        placeholder="Вставьте условие задачи целиком"
      />
      <Checkbox checked={section} onChange={(e) => setSection(e.target.checked)} style={{ margin: '8px 0 12px' }}>
        Начертить и сечение из условия
      </Checkbox>
      {problem && <Alert style={{ marginBottom: 12 }} type={problem.type} showIcon message={problem.text} />}
      {check && (
        <div className="stereo-text">
          <div>
            <Input.TextArea
              aria-label="Текст чертежа"
              value={block}
              disabled={busy}
              onChange={(e) => setBlock(e.target.value)}
              autoSize={{ minRows: 7, maxRows: 16 }}
              className="stereo-text__code"
            />
            {check.errors.length > 0 && (
              <Alert
                style={{ marginTop: 8 }}
                type="warning"
                showIcon
                message="Эти строки не начерчены — исправьте или уберите"
                description={check.errors.slice(0, 5).map((t) => <div key={t}>{t}</div>)}
              />
            )}
            {check.mismatches.length > 0 && (
              <Alert
                style={{ marginTop: 8 }}
                type="warning"
                showIcon
                message="Не сходится с условием"
                description={check.mismatches.slice(0, 5).map((t) => <div key={t}>{t}</div>)}
              />
            )}
            <div className="stereo-cmd-help" style={{ marginTop: 6 }}>
              Чертёж составил ИИ: сверьте его с условием. Текущие построения
              будут заменены (отменить — Ctrl+Z).
            </div>
          </div>
          {/* eslint-disable-next-line react/no-danger */}
          <div className="stereo-text__preview" dangerouslySetInnerHTML={{ __html: preview }} />
        </div>
      )}
    </Modal>
  );
}
