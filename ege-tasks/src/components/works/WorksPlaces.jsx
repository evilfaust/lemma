import { Button, Select } from 'antd';
import { PlusOutlined, RightOutlined } from '@ant-design/icons';
import { PLACES, UNFILED, folderRows, placeTitle } from '../../utils/worksRows';

/**
 * Разделы и папки «Моих работ». Нажатие на папку открывает её и раскрывает
 * вложенные, повторное — сворачивает. На телефоне — один выпадающий список.
 */
export default function WorksPlaces({ place, onPlace, counts, root, open, onToggleFolder, onCreate, compact }) {
  const sections = ['all', 'fresh', 'results'].filter(key => counts[key] !== null);

  if (compact) {
    const option = (value, label, n, depth = 0) => ({
      value, label: `${'\u2003'.repeat(depth)}${label}${n == null ? '' : ` · ${n}`}`,
    });
    const options = [
      ...sections.map(key => option(key, PLACES[key], counts[key])),
      ...folderRows(root).map(({ folder, depth }) => option(folder.key, folder.name, folder.count, depth)),
      option(UNFILED, 'Без папки', counts[UNFILED]),
      option('archive', PLACES.archive, counts.archive),
    ];
    // Поиск мог не найти в выбранной папке ничего — она всё равно названа.
    if (!options.some(item => item.value === place)) options.unshift(option(place, placeTitle(place)));
    return (
      <Select className="wm-place-select" size="large" aria-label="Раздел или папка"
        value={place} onChange={onPlace} options={options} />
    );
  }

  const section = (key, label) => (
    <button key={key} type="button" className="wm-place" aria-current={place === key} onClick={() => onPlace(key)}>
      <span className="wm-place-name">{label}</span><span className="wm-place-count">{counts[key]}</span>
    </button>
  );
  return (
    <nav className="wm-places" aria-label="Разделы и папки">
      {sections.map(key => section(key, PLACES[key]))}
      <div className="wm-places-title">
        <h2>Папки</h2>
        {onCreate && <Button type="text" size="small" icon={<PlusOutlined />} aria-label="Новая папка" title="Новая папка" onClick={onCreate} />}
      </div>
      {folderRows(root, open).map(({ folder, depth, isOpen, nested }) => (
        <button key={folder.key} type="button" className="wm-place" style={{ paddingLeft: 8 + depth * 16 }}
          aria-label={`${folder.name}, работ: ${folder.count}`} aria-current={place === folder.key}
          aria-expanded={nested ? isOpen : undefined}
          onClick={() => {
            if (nested && (place === folder.key || !isOpen)) onToggleFolder(folder.key);
            onPlace(folder.key);
          }}>
          <span className={`wm-place-arrow${isOpen ? ' is-open' : ''}`}>{nested && <RightOutlined />}</span>
          <span className="wm-place-name">{folder.name}</span><span className="wm-place-count">{folder.count}</span>
        </button>
      ))}
      {section(UNFILED, 'Без папки')}
      <div className="wm-places-gap" />
      {section('archive', PLACES.archive)}
    </nav>
  );
}
