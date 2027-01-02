import { useId, useRef } from 'react';
import { Input } from 'antd';
import { ANSWER_INPUT_HINT, RANGE_KEYS, answerInputKind } from '../../utils/answerInputHelp';

/** Ответ строкой; у неравенств — кнопки скобок и ∞, которых нет на телефоне. */
export default function AnswerInput({ statement, value = '', label, onChange }) {
  const ref = useRef(null);
  const hintId = useId();
  const kind = answerInputKind(statement);

  const insert = key => {
    const input = ref.current?.input;
    const from = input?.selectionStart ?? value.length;
    const to = input?.selectionEnd ?? value.length;
    onChange(value.slice(0, from) + key + value.slice(to));
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(from + key.length, from + key.length);
    });
  };

  return <>
    <Input ref={ref} className="task-answer-input" placeholder="Ответ" inputMode="text" type="text" autoComplete="off"
      maxLength={500} aria-label={label} aria-describedby={kind ? hintId : undefined}
      value={value} onChange={event => onChange(event.target.value)} />
    {kind === 'range' && <div className="answer-keys" role="group" aria-label="Вставить в ответ">
      {RANGE_KEYS.map(key => <button key={key} type="button" onMouseDown={event => event.preventDefault()} onClick={() => insert(key)}>{key}</button>)}
    </div>}
    {kind && <div id={hintId} className="answer-hint">{ANSWER_INPUT_HINT[kind]}</div>}
  </>;
}
