import { Button } from 'antd';
import RootPad from './RootPad';
import { Tex, TexText } from './Tex';
import { currentStage, passedFacts } from '../../../utils/lab/stageGame';
import './stageBoard.css';

/** Таблица условия: строки — участники, «?» — клетка, которую спрашивает шаг. */
function StageTable({ table }) {
  return (
    <div className="stg-table-wrap">
      <table className="stg-table">
        <thead><tr><th aria-label="Участник" />{table.cols.map(c => <th key={c}><TexText text={c} /></th>)}</tr></thead>
        <tbody>
          {table.rows.map(r => (
            <tr key={r.name}>
              <th scope="row">{r.name}</th>
              {r.cells.map((c, i) => <td key={i} className={c === '?' ? 'is-ask' : undefined}>{c === '?' ? '?' : c ? <Tex tex={c} /> : ''}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Экран шага для тренажёров «цепочкой шагов» (`utils/lab/stageGame.js`):
 * пройденные шаги — фактами сверху, текущий — по виду (выбор, корни,
 * «подходит / посторонний», число). hints — { ключ шага: (s) => подсказка }.
 */
export default function StageBoard({ s, dispatch, hints = {} }) {
  const facts = passedFacts(s);
  const factList = facts.length ? (
    <dl className="stg-facts">
      {facts.map((f, i) => (
        <div key={i} className="stg-fact">{f.label && <dt>{f.label}</dt>}<dd>{f.text ? <TexText text={f.text} /> : <Tex tex={f.tex} />}</dd></div>
      ))}
    </dl>
  ) : null;
  if (s.done) return factList;
  const st = currentStage(s), live = !s.revealed;
  const hint = live && hints[st.key] ? hints[st.key](s) : null;
  return <>
    {factList}
    {st.table && <StageTable table={st.table} />}
    {hint}
    {st.kind === 'choice' && <>
      {st.lead && <p className="stg-lead"><Tex tex={st.lead} /></p>}
      {st.leadText && <div className="stg-lead"><TexText text={st.leadText} /></div>}
      <div className="stg-options" role="radiogroup" aria-label={st.ariaLabel || 'Варианты'}>
        {st.options.map((o, i) => (
          <button key={i} type="button" role="radio" aria-checked={s.choice === i} disabled={!live}
            className={`sh-card stg-option${s.choice === i ? ' is-on' : ''}${s.revealed && o.ok ? ' is-right' : ''}`}
            onClick={() => dispatch({ type: 'choose', i })}>
            {o.text ? <TexText text={o.text} /> : <Tex tex={o.tex} />}
          </button>
        ))}
      </div>
    </>}
    {st.kind === 'roots' && <>
      <p className="stg-lead"><Tex tex={st.label} /></p>
      {live && (
        <RootPad roots={s.roots} input={s.input} revealed={false} dispatch={dispatch} label={st.varTex || 'x'}
          emptyHint="Здесь появятся корни"
          extra={(
            <Button type={s.noRoots ? 'primary' : 'default'} aria-pressed={s.noRoots} onClick={() => dispatch({ type: 'noRoots' })}>Корней нет</Button>
          )} />
      )}
    </>}
    {st.kind === 'verdict' && (
      <ul className="stg-verdicts" aria-label="Проверка корней">
        {st.items.map((it, i) => (
          <li key={i}>
            <span className="stg-verdict-x"><Tex tex={it.tex} /></span>
            {[[true, 'подходит'], [false, 'посторонний']].map(([ok, label]) => (
              <button key={label} type="button" aria-pressed={s.verdicts[i] === ok} disabled={!live}
                aria-label={`${it.tex.replace(/\\/g, '')} — ${label}`}
                className={`sh-card stg-verdict${s.verdicts[i] === ok ? (ok ? ' is-ok' : ' is-bad') : ''}`}
                onClick={() => dispatch({ type: 'verdict', i, ok })}>{label}</button>
            ))}
          </li>
        ))}
      </ul>
    )}
    {st.kind === 'value' && live && (
      <RootPad single input={s.input} revealed={false} dispatch={dispatch} label={st.label} />
    )}
  </>;
}
