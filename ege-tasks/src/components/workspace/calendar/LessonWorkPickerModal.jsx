import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Checkbox, Empty, Input, Modal, Spin } from 'antd';
import {
  ClockCircleOutlined, PushpinOutlined, FolderOutlined, FileTextOutlined,
  ExperimentOutlined, AimOutlined, SunOutlined, SearchOutlined, RightOutlined, DownOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import useIsMobile from '../../../hooks/useIsMobile';
import {
  pickerSections, filterPickerItems, sectionOfValue, folderPathOfSection, folderSection, NO_FOLDER,
} from '../../../utils/lessonWorkPicker';
import { workFolderLabel } from '../../../utils/workFolders';
import './lessonWorkPicker.css';

const SECTION_KEY = 'lessonPicker.section';

const readSection = () => {
  try { return localStorage.getItem(SECTION_KEY) || 'recent'; } catch { return 'recent'; }
};
const saveSection = (s) => {
  try { localStorage.setItem(SECTION_KEY, s); } catch { /* noop */ }
};

const sectionIcon = (s) => {
  if (s.key === 'recent') return <ClockCircleOutlined />;
  if (s.key === 'pinned') return <PushpinOutlined />;
  if (s.path) return <FolderOutlined />;
  if (s.key === NO_FOLDER) return <FileTextOutlined />;
  if (s.key === 'tests') return <ExperimentOutlined />;
  if (s.key === 'geo') return <AimOutlined />;
  return <SunOutlined />;
};

const KIND_LABEL = { test: 'тест', geo: 'геометрия' };

/**
 * Окно выбора работы для урока: поиск, разделы (недавние, закреплённые,
 * папки, тесты, геометрия, каникулярные программы), фильтр по классу урока.
 * Логика — `utils/lessonWorkPicker.js`; здесь только раскладка.
 *
 * @param items  — пункты `buildPickerItems`
 * @param grade  — класс урока (номер), пусто — без фильтра
 * @param value  — выбранный пункт: окно откроется в его разделе
 * @param onPick — (value) => void; окно закрывается само
 */
export default function LessonWorkPickerModal({
  open, onClose, onPick, items, grade = '', value, loading = false, title = 'Выбор работы для урока',
}) {
  const isMobile = useIsMobile();
  const [query, setQuery] = useState('');
  const [section, setSection] = useState('recent');
  const [onlyGrade, setOnlyGrade] = useState(true);
  const [expandedFolders, setExpandedFolders] = useState(() => new Set());
  const [showSections, setShowSections] = useState(false);
  const searchRef = useRef(null);
  const sectionsToggleRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setOnlyGrade(true);
    const initialSection = sectionOfValue(items, value) || readSection();
    const path = folderPathOfSection(initialSection);
    setSection(initialSection);
    setExpandedFolders(new Set(path.map((_, index) => folderSection(path.slice(0, index + 1)))));
    setShowSections(false);
    // фокус — после анимации открытия
    const t = setTimeout(() => searchRef.current?.focus(), 80);
    return () => clearTimeout(t);
    // items намеренно не в зависимостях: раздел выбирается один раз при открытии
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const activeGrade = grade && onlyGrade ? String(grade) : '';
  const sections = useMemo(() => pickerSections(items, { grade: activeGrade }), [items, activeGrade]);
  // Раздел мог исчезнуть (сняли фильтр класса, пусто) — показываем недавние
  const activeSection = sections.find((s) => s.key === section) || sections[0];
  const current = activeSection.key;
  const { items: list, hiddenByGrade } = useMemo(
    () => filterPickerItems(items, { section: current, query, grade: activeGrade }),
    [items, current, query, activeGrade],
  );
  const searching = !!query.trim();

  const chooseSection = (s) => {
    setSection(s.key);
    saveSection(s.key);
    setQuery('');
    setShowSections(false);
    sectionsToggleRef.current?.focus();
    if (s.hasChildren) setExpandedFolders((prev) => new Set(prev).add(s.key));
  };
  const toggleFolder = (key) => setExpandedFolders((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });
  const pick = (v) => { onPick(v); onClose(); };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      title={title}
      footer={null}
      width={isMobile ? '100%' : 860}
      style={isMobile ? { top: 0, maxWidth: '100vw', padding: 0 } : undefined}
      destroyOnHidden
      className="lwp-modal"
    >
      <div className="lwp-top">
        <Input
          ref={searchRef}
          allowClear
          prefix={<SearchOutlined />}
          placeholder="Найти работу: слова в любом порядке, папка, тема…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onPressEnter={() => { if (list[0]) pick(list[0].value); }}
        />
        {grade ? (
          <Checkbox checked={onlyGrade} onChange={(e) => setOnlyGrade(e.target.checked)}>
            только {grade} класс
          </Checkbox>
        ) : null}
      </div>

      <div className="lwp-body">
        <div className="lwp-sidebar">
          {isMobile && (
            <button ref={sectionsToggleRef} type="button" className="lwp-section lwp-sections-toggle" aria-expanded={showSections}
              onClick={() => setShowSections((prev) => !prev)}>
              <span className="lwp-section-icon">{sectionIcon(activeSection)}</span>
              <span className="lwp-section-label">
                {activeSection.path ? workFolderLabel(activeSection.path) : activeSection.label}
              </span>
              <span className="lwp-section-count">{activeSection.count}</span>
              <DownOutlined aria-hidden />
            </button>
          )}
          {(!isMobile || showSections) && (
            <nav className="lwp-sections" aria-label="Разделы">
              {sections.filter((s) => !s.ancestors || s.ancestors.every((key) => expandedFolders.has(key))).map((s) => {
                const expanded = expandedFolders.has(s.key);
                const selected = !searching && s.key === current;
                const pathLabel = s.path && workFolderLabel(s.path);
                return (
                  <div key={s.key} className="lwp-section-row"
                    style={s.path ? { '--folder-depth': s.ancestors.length } : undefined}>
                    {s.hasChildren && (
                      <button type="button" className="lwp-folder-toggle" aria-expanded={expanded}
                        aria-label={`${expanded ? 'Свернуть' : 'Раскрыть'} папку «${pathLabel}»`}
                        onClick={() => toggleFolder(s.key)}>
                        {expanded ? <DownOutlined aria-hidden /> : <RightOutlined aria-hidden />}
                      </button>
                    )}
                    <button
                      type="button"
                      className={`lwp-section${selected ? ' is-active' : ''}`}
                      aria-current={selected ? 'true' : undefined}
                      title={pathLabel}
                      onClick={() => chooseSection(s)}
                    >
                      <span className="lwp-section-icon">{sectionIcon(s)}</span>
                      <span className="lwp-section-label">{s.label}</span>
                      <span className="lwp-section-count">{s.count}</span>
                    </button>
                  </div>
                );
              })}
            </nav>
          )}
        </div>
        <div className="lwp-list" role="listbox" aria-label="Работы">
          {searching && (
            <div className="lwp-list-caption">Найдено: {list.length} — по всем разделам</div>
          )}
          {loading && !list.length ? (
            <div className="lwp-empty"><Spin /></div>
          ) : list.length ? list.map((it) => (
            <button
              key={it.value}
              type="button"
              role="option"
              aria-selected={it.value === value}
              className={`lwp-item${it.value === value ? ' is-selected' : ''}`}
              onClick={() => pick(it.value)}
            >
              <span className="lwp-item-title">{it.title}</span>
              <span className="lwp-item-meta">
                {it.date ? <span>{dayjs(it.date).format('DD.MM.YYYY')}</span> : null}
                {KIND_LABEL[it.kind] && <span className="lwp-chip">{KIND_LABEL[it.kind]}</span>}
                {it.pinned && <span className="lwp-chip"><PushpinOutlined /> закреплена</span>}
                {it.folder && (searching || current !== folderSection(it.folder_path)) && (
                  <span className="lwp-chip"><FolderOutlined /> {workFolderLabel(it.folder_path)}</span>
                )}
                {it.program && searching && <span className="lwp-chip">каникулы</span>}
                {it.grade && !activeGrade && <span className="lwp-chip">{it.grade} кл</span>}
                {it.issued > 0 && (
                  <span className="lwp-chip lwp-chip--issued">
                    выдана{it.issued > 1 ? ` ×${it.issued}` : ''}
                  </span>
                )}
              </span>
            </button>
          )) : (
            <div className="lwp-empty">
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={searching ? 'Ничего не найдено' : 'Здесь пусто'} />
            </div>
          )}
          {hiddenByGrade > 0 && (
            <div className="lwp-more">
              <Button type="link" size="small" onClick={() => setOnlyGrade(false)}>
                Ещё {hiddenByGrade} — для других классов, показать
              </Button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
