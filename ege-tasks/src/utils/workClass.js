import { autoGroupTone, groupTone, isGroupColor, TONE_HEX } from '../shared/utils/groupColors';

const classColors = [
  'lime', 'red', 'cyan', 'geekblue', 'volcano', 'green', 'magenta', 'orange', 'gold', 'blue', 'purple',
];

function searchWords(text) {
  return String(text ?? '').toLowerCase().replaceAll('ё', 'е').match(/[\p{L}\p{N}]+/gu) || [];
}

export const WORK_CLASS_LABEL_MAX = 100;

export function getWorkClass(work) {
  if (!work) return undefined;
  if (typeof work.class_marker?.label === 'string' && work.class_marker.label.trim()) {
    return work.class_marker;
  }
  const grade = Number(work.class);
  const savedGrade = Number.isInteger(grade) && grade >= 1 && grade <= 11 ? grade : undefined;
  if (work.exam_level === 'base' || work.exam_level === 'profile') return work.exam_level;
  if (work.exam_level === 'school') return savedGrade;
  if (savedGrade && savedGrade !== 11) return savedGrade;

  const title = searchWords(work.title).join(' ');
  const examType = work.expand?.topic?.exam_type;
  if (/(?:^| )(?:егэ|11) баз(?:а|ов\p{L}*)(?: |$)/u.test(title)) return 'base';
  if (/(?:^| )(?:егэ|11) профил\p{L}*(?: |$)/u.test(title)) return 'profile';

  if (examType === 'ege_base') return 'base';
  if (examType === 'ege_profile') return 'profile';

  const gradeInTitle = title.match(/(?:^| )(1[01]|[1-9])(?: й)? кл(?:асс\p{L}*)?(?: |$)/u);
  return savedGrade || (gradeInTitle ? Number(gradeInTitle[1]) : undefined);
}

export function groupWorkClass(group) {
  return {
    groupId: group.id,
    label: group.name,
    grade: Number(group.grade) || 0,
    color: groupTone(group),
  };
}

export function workClassKey(value) {
  if (!value || typeof value !== 'object') return value;
  if (value.groupId) return `group:${value.groupId}`;
  return value.label.trim() ? `label:${value.label.trim().toLowerCase()}` : undefined;
}

export function workClassFields(value) {
  const label = typeof value?.label === 'string' ? value.label.trim().slice(0, WORK_CLASS_LABEL_MAX) : '';
  if (label) {
    const gradeInLabel = value.groupId ? undefined : label.match(/^(1[01]|[1-9])(?:[^\p{L}\p{N}]|$)/u);
    const grade = Number(value.grade || gradeInLabel?.[1]) || 0;
    const color = isGroupColor(value.color) ? value.color : '';
    const classMarker = { label, color, grade, ...(value.groupId ? { groupId: value.groupId } : {}) };
    return { class: grade, exam_level: 'school', class_marker: classMarker };
  }
  return value === 'base' || value === 'profile'
    ? { class: 11, exam_level: value, class_marker: null }
    : { class: typeof value === 'number' ? value : 0, exam_level: 'school', class_marker: null };
}

export function workClassMarker(value, groupsById) {
  if (value && typeof value === 'object') {
    const group = groupsById?.get(value.groupId);
    const label = group?.name || value.label;
    const tone = group ? groupTone(group) : (isGroupColor(value.color) ? value.color : autoGroupTone(label));
    return label ? { label, palette: TONE_HEX[tone] } : null;
  }
  if (value === 'base') return { label: '11 БАЗА', color: 'green' };
  if (value === 'profile') return { label: '11 ПРОФИЛЬ', color: 'magenta' };
  const color = classColors[value - 1];
  return color ? { label: String(value), color } : null;
}

export function matchesWorkClass(filter, value) {
  if (!filter || filter === workClassKey(value)) return true;
  if (typeof filter !== 'number') return false;
  return filter === value?.grade || (filter === 11 && (value === 'base' || value === 'profile'));
}

export function matchesWorkSearch(query, workClass, ...fields) {
  const marker = workClassMarker(workClass);
  const classTerms = workClass === 'base' ? 'ЕГЭ базовый уровень класс кл'
    : workClass === 'profile' ? 'ЕГЭ профильный уровень класс кл'
    : marker ? 'класс кл' : '';
  const words = searchWords([...fields, marker?.label, workClass?.grade || '', classTerms].join(' '));
  return searchWords(query).every(term => words.some(word => (
    /^\d+$/u.test(term) ? word === term : word.includes(term)
  )));
}
