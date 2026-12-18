import { Button } from 'antd';
import { parseRoot } from '../../../utils/lab/intervalGame';
import { Tex, speak } from './Tex';

export const ROOT_KEYS = ['7', '8', '9', '/', '√', '4', '5', '6', ',', '-', '1', '2', '3', '+', 'bs', '0'];
const keyLabel = (k) => (k === '-' ? '−' : k === 'bs' ? '⌫' : k);

/**
 * Набор чисел с экранной клавиатуры: 3 · −2/5 · 0,4 · √7 · 1+√2.
 * Действия: rootKey (символ), addRoot, removeRoot. single — одно число без
 * списка (ответ проверяется кнопкой «Проверить»); extra — кнопка рядом
 * со списком («Корней нет»).
 */
export default function RootPad({ roots = [], input, revealed, dispatch, single = false, label = 'x', addLabel = 'Добавить корень', emptyHint = 'Здесь появятся записанные корни', extra }) {
  const parsed = input ? parseRoot(input) : null;
  return (
    <div className="ivt-roots">
      {!single && (
        <div className="ivt-roots-list">
          {roots.length ? roots.map((r, i) => (
            <span className="ivt-root-chip" key={`${r.tex}${i}`}>
              <Tex tex={`${label}=${r.tex}`} />
              {!revealed && <Button type="text" size="small" aria-label={`Убрать корень ${speak(r.tex)}`} onClick={() => dispatch({ type: 'removeRoot', i })}>×</Button>}
            </span>
          )) : <span className="ivt-hint">{emptyHint}</span>}
          {extra}
        </div>
      )}
      {!revealed && <>
        <div className="ivt-root-display" aria-live="polite">
          <Tex tex={`${label}=`} />
          {input ? (parsed ? <Tex tex={parsed.tex} /> : <span className="ivt-raw">{input.replace(/-/g, '−')}</span>) : <span className="ivt-caret" />}
        </div>
        <div className="ivt-root-keys">
          {ROOT_KEYS.map(k => (
            <Button key={k} size="large" className="ivt-key" aria-label={k === 'bs' ? 'Стереть' : keyLabel(k)}
              onClick={() => dispatch({ type: 'rootKey', key: k })}>{keyLabel(k)}</Button>
          ))}
          {!single && <Button size="large" type="primary" className="ivt-key is-add" onClick={() => dispatch({ type: 'addRoot' })}>{addLabel}</Button>}
        </div>
      </>}
    </div>
  );
}
