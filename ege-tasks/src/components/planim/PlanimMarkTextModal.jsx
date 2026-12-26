import { useEffect, useState } from 'react';
import { Button, Input, Modal, Space } from 'antd';
import { measureDrawingLabel, drawingLabelSvg } from '../../utils/drawingLabel';

const KIND_TITLE = {
  text: 'Надпись',
  measure: 'Подпись отрезка',
  angle: 'Подпись угла',
  metric: 'Площадь или периметр',
};

const QUICK = ['°', 'α', 'β', 'γ', 'φ', '√', '∥', '⊥', '?', '\\frac{}{}', '_{}', '^{}'];

/**
 * Подпись на чертеже: новая надпись или правка готовой (надпись, «длина»,
 * подпись угла).
 *
 * @param target — { kind: 'text'|'measure'|'angle', text, create?, moved? } или null
 * @param onApply — (text) => void; пустой текст значит «убрать подпись»
 * @param onDelete — убрать шаг целиком (у правки)
 * @param onLive — подпись станет настоящей величиной и будет следить за чертежом
 *   (target.live — уже такая)
 * @param onReset — вернуть подписи место по умолчанию (у «длины» и угла, сдвинутых мышью)
 */
export default function PlanimMarkTextModal({
  target, onApply, onDelete, onReset, onLive, onClose,
}) {
  const [value, setValue] = useState('');
  useEffect(() => { setValue(target?.text || ''); }, [target]);

  const kind = target?.kind || 'text';
  const create = !!target?.create;
  // Пустая подпись у угла — просто дуга без текста; у надписи и «длины» —
  // такого шага нет, поэтому пустое поле при правке означает «удалить».
  const emptyRemoves = !create && kind !== 'angle';
  const apply = () => {
    if (create && !value.trim()) return;
    onApply(value);
  };

  return (
    <Modal
      title={create ? 'Новая надпись' : KIND_TITLE[kind]}
      open={!!target}
      onOk={apply}
      onCancel={onClose}
      okText={create ? 'Поставить' : 'Готово'}
      cancelText="Отмена"
      okButtonProps={{ disabled: create && !value.trim() }}
      width={420}
      destroyOnHidden
      footer={(_, { OkBtn, CancelBtn }) => (
        <Space wrap style={{ width: '100%', justifyContent: 'space-between' }}>
          <Space wrap>
            {!create && onDelete && <Button danger onClick={onDelete}>Удалить</Button>}
            {!create && target?.moved && onReset && (
              <Button onClick={onReset}>Место по умолчанию</Button>
            )}
            {!create && onLive && !target?.live && ['measure', 'angle'].includes(kind) && (
              <Button onClick={onLive}>Настоящая величина</Button>
            )}
          </Space>
          <Space>
            <CancelBtn />
            <OkBtn />
          </Space>
        </Space>
      )}
    >
      <Input
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onPressEnter={apply}
        maxLength={120}
        placeholder={kind === 'angle' ? '60, α, \\frac{\\pi}{3}, ?' : '6, x, a/2, \\sqrt{3}, a_1, a ∥ b'}
        aria-label="Текст подписи"
        style={{ fontFamily: "'Times New Roman', serif", fontSize: 18 }}
        onFocus={(e) => e.target.select()}
      />
      <Space size={4} wrap style={{ marginTop: 8 }}>
        {QUICK.map((ch) => (
          <Button key={ch} size="small" onClick={() => setValue((v) => `${v}${ch}`)}>{ch}</Button>
        ))}
      </Space>
      <div className="stereo-cmd-help" style={{ marginTop: 8 }}>
        {value.trim()
          ? <>На чертеже: <LabelPreview text={value} /></>
          : emptyRemoves
            ? 'Пустая подпись — шаг удалится'
            : 'Формулой, как в условии: \\frac{a}{2} или a/2 — дробь, \\sqrt{3} или sqrt(3) — корень, a_1, \\alpha или «альфа»; число у угла получит знак градуса.'}
      </div>
      {target?.live && (
        <div className="stereo-cmd-help" style={{ marginTop: 4 }}>
          Число считается по чертежу и меняется вместе с ним. Впишете своё — станет обычной подписью.
        </div>
      )}
      <div className="stereo-cmd-help" style={{ marginTop: 4 }}>
        Подпись на чертеже можно перетащить мышью.
      </div>
    </Modal>
  );
}

/** Подпись так, как она встанет на чертёж (формулой). */
function LabelPreview({ text }) {
  const m = measureDrawingLabel(text, 18);
  const w = Math.ceil(m.width) + 8;
  const h = Math.ceil(m.ascent + m.descent) + 6;
  return (
    <svg
      className="planim-label-preview"
      width={w}
      height={h}
      style={{ verticalAlign: 'middle' }}
      dangerouslySetInnerHTML={{ __html: drawingLabelSvg(text, w / 2, 3 + m.ascent, { size: 18 }) }}
    />
  );
}
