import { useRef } from 'react';
import { Input } from 'antd';
import { cellValues, joinCells } from '../../utils/answerCells';

/** Ответ на соответствие: по цифре под каждой буквой, фокус идёт сам. */
function AnswerCells({ letters, cells, label, disabled, onChange }) {
  const inputs = useRef([]);
  const focus = index => inputs.current[Math.max(0, Math.min(index, letters.length - 1))]?.focus();
  const put = (index, digits) => {
    const next = [...cells];
    [...digits].slice(0, letters.length - index).forEach((digit, i) => { next[index + i] = digit; });
    onChange(joinCells(next));
    focus(index + digits.length);
  };
  const clear = index => onChange(joinCells(cells.map((digit, i) => (i === index ? '' : digit))));
  return <div className="answer-cells" role="group" aria-label={label}>
    {letters.map((letter, index) => <label className="answer-cell" key={letter}>
      <span>{letter}</span>
      <input ref={node => { inputs.current[index] = node; }} className="task-answer-input" type="text" inputMode="numeric" autoComplete="off"
        aria-label={`${label}, ${letter}`} value={cells[index]} disabled={disabled}
        onFocus={event => event.target.select()}
        onPaste={event => {
          event.preventDefault();
          const digits = event.clipboardData.getData('text').replace(/\D/g, '');
          if (digits) put(index, digits);
        }}
        onChange={event => {
          // Телефон может дописать цифру к прежней, а не заменить её.
          let digits = event.target.value.replace(/\D/g, '');
          if (digits.length > 1) digits = digits.replace(cells[index], '');
          if (digits) put(index, digits); else if (!event.target.value) clear(index);
        }}
        onKeyDown={event => {
          if (event.key === 'Backspace' && !cells[index] && index) { event.preventDefault(); clear(index - 1); focus(index - 1); }
          if (event.key === 'ArrowLeft') { event.preventDefault(); focus(index - 1); }
          if (event.key === 'ArrowRight') { event.preventDefault(); focus(index + 1); }
        }} />
    </label>)}
  </div>;
}

/** Краткий ответ: клетки А–Г, если их просит условие (cells из answerCells), иначе строка. */
export default function AnswerField({ cells, value = '', label, disabled, onChange }) {
  const digits = cells && cellValues(value, cells.letters.length);
  if (digits) return <AnswerCells letters={cells.letters} cells={digits} label={label} disabled={disabled} onChange={onChange} />;
  return <Input className="task-answer-input" aria-label={label} value={value} maxLength={500} disabled={disabled}
    placeholder={disabled ? '' : 'Введите ответ'} autoComplete="off" onChange={event => onChange(event.target.value)} />;
}
