import { Modal, Tabs } from 'antd';
import {
  TOOLS, TOOL_GROUPS, toolHint, COMMAND_HELP, KEY_HELP, LESSON_HELP, DSL_HELP,
} from '../../utils/stereo';

/**
 * Справка редактора стереочертежей (кнопка «?» и клавиша «?»). Текст — из
 * utils/stereo/help.js; клик по команде подставляет её в строку команд.
 */
export default function StereoHelpModal({ open, onClose, onInsert }) {
  const Rows = ({ rows, left }) => (
    <dl className="stereo-help__list">
      {rows.map((r) => (
        <div key={left(r).key || r.what} className="stereo-help__row">
          <dt>{left(r).node}</dt>
          <dd>{r.what}</dd>
        </div>
      ))}
    </dl>
  );

  const cmdNode = (cmd) => (onInsert ? (
    <button
      type="button"
      className="stereo-help__cmd"
      title="Вставить в строку команд"
      onClick={() => { onInsert(cmd); onClose(); }}
    >
      {cmd}
    </button>
  ) : <code className="stereo-help__cmd">{cmd}</code>);

  const items = [
    {
      key: 'tools',
      label: 'Инструменты',
      children: (
        <>
          <p className="stereo-help__lead">
            Полоса слева от чертежа: частые инструменты всегда на виду, остальные — в группах
            (кнопка группы берёт последний выбранный в ней). Буква или цифра — горячая клавиша.
          </p>
          {[['main', 'Всегда на виду'], ...TOOL_GROUPS.map((g) => [g, g]), ['end', 'Внизу полосы']].map(([group, title]) => (
            <section key={group}>
              <h4 className="stereo-help__h">{title}</h4>
              <dl className="stereo-help__list">
                {TOOLS.filter((t) => t.group === group).map((t) => (
                  <div key={t.key} className="stereo-help__row">
                    <dt>
                      <span className="stereo-help__glyph">{t.glyph}</span>
                      {t.name || t.label}
                      <kbd>{t.hot}</kbd>
                    </dt>
                    <dd>{t.key === 'rotate' ? 'Тянуть — вращать, колёсико — масштаб; точки на рёбрах можно перетаскивать' : toolHint(t.key, [])}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </>
      ),
    },
    {
      key: 'commands',
      label: 'Команды',
      children: (
        <>
          <p className="stereo-help__lead">
            Пишутся в строке под чертежом, Enter — выполнить. Имена точек —
            латиницей (русские А, В, С… тоже понимаются), A1 = A₁.
            {onInsert && ' Клик по команде — вставить её в строку.'}
          </p>
          {COMMAND_HELP.map((sec) => (
            <section key={sec.title}>
              <h4 className="stereo-help__h">{sec.title}</h4>
              <Rows rows={sec.items} left={(r) => ({ key: r.cmd, node: cmdNode(r.cmd) })} />
            </section>
          ))}
        </>
      ),
    },
    {
      key: 'keys',
      label: 'Мышь и клавиши',
      children: KEY_HELP.map((sec) => (
        <section key={sec.title}>
          <h4 className="stereo-help__h">{sec.title}</h4>
          <Rows rows={sec.items} left={(r) => ({ key: r.keys, node: <b>{r.keys}</b> })} />
        </section>
      )),
    },
    {
      key: 'lesson',
      label: 'Урок и эфир',
      children: <Rows rows={LESSON_HELP} left={(r) => ({ key: r.keys, node: <b>{r.keys}</b> })} />,
    },
    {
      key: 'dsl',
      label: 'Блок ```stereo',
      children: (
        <>
          <p className="stereo-help__lead">
            Чертёж текстом — в условии задачи или в теории (кнопка «Текст» отдаёт
            готовый блок). Внутри — те же команды, по одной на строку, и ещё:
          </p>
          <Rows rows={DSL_HELP} left={(r) => ({ key: r.line, node: <code className="stereo-help__cmd">{r.line}</code> })} />
          <p className="stereo-help__lead" style={{ marginTop: 12 }}>
            <b>В ячейку таблицы</b> — одной строкой, команды через «;»:{' '}
            <code className="stereo-help__cmd">`stereo: куб 4; M на AA1 1:2; сечение MB1D1; вид 30 20`</code>.
            В окне стереоредактора (задача, теория) — переключатель «В строку (для таблиц)».
          </p>
        </>
      ),
    },
  ];

  return (
    <Modal
      title="Справка: стереочертежи"
      open={open}
      onCancel={onClose}
      footer={null}
      width={760}
      destroyOnHidden
    >
      <Tabs items={items} defaultActiveKey="commands" size="small" className="stereo-help" />
    </Modal>
  );
}
