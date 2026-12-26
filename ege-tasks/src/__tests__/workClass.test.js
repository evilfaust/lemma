import { describe, expect, it } from 'vitest';
import { getWorkClass, groupWorkClass, linkWorkClass, matchesWorkClass, matchesWorkSearch, workClassFields, workClassKey, workClassMarker } from '../utils/workClass';

describe('класс работы', () => {
  it('читает класс и уровень старой работы по доступным признакам', () => {
    expect(getWorkClass({ class: 8 })).toBe(8);
    expect(getWorkClass({ title: 'Геометрия · 10-й класс' })).toBe(10);
    expect(getWorkClass({ title: 'Вариант ЕГЭ (база)' })).toBe('base');
    expect(getWorkClass({ expand: { topic: { exam_type: 'ege_base' } } })).toBe('base');
    expect(getWorkClass({ title: 'Задание №8', class: 0 })).toBeUndefined();
  });

  it('явная настройка сохраняется при переименовании и перекрывает старые признаки', () => {
    expect(getWorkClass({ ...workClassFields('base'), title: 'Тренировка' })).toBe('base');
    expect(getWorkClass({ ...workClassFields(11), title: 'ЕГЭ база' })).toBe(11);
    expect(getWorkClass({ ...workClassFields(undefined), title: 'ЕГЭ база' })).toBeUndefined();
  });

  it('показывает разные маркеры и включает уровни ЕГЭ в фильтр 11 класса', () => {
    expect(workClassMarker('base').label).toBe('11 БАЗА');
    expect(new Set([8, 10, 'base'].map(value => workClassMarker(value).color)).size).toBe(3);
    expect(matchesWorkClass(11, 'base')).toBe(true);
    expect(matchesWorkClass('base', 11)).toBe(false);
  });
});

describe('уровень экзамена не у 11 класса', () => {
  it('«10 БАЗА» остаётся десятым классом, а не «11 БАЗА»', () => {
    const base = getWorkClass({ class: 10, exam_level: 'base' });
    expect(workClassMarker(base).label).toBe('10 БАЗА');
    expect(workClassMarker(getWorkClass({ class: 10, exam_level: 'profile' })).label).toBe('10 ПРОФИЛЬ');
    expect(matchesWorkClass(10, base)).toBe(true);
    expect(matchesWorkClass(11, base)).toBe(false);
    expect(matchesWorkSearch('10 база', base, 'Контрольная')).toBe(true);
    // Без класса или у 11-го — по-прежнему.
    expect(getWorkClass({ class: 11, exam_level: 'base' })).toBe('base');
    expect(getWorkClass({ class: 0, exam_level: 'profile' })).toBe('profile');
  });

  it('метка с именем класса — это он и есть: тот же цвет и один пункт отбора', () => {
    const groups = [{ id: 'g10', name: '10 БАЗА', grade: 10, color: 'violet' }, { id: 'g11', name: '11 база', grade: 11, color: 'orange' }];
    const linked = linkWorkClass(getWorkClass({ class: 10, exam_level: 'base' }), groups);
    expect(linked).toEqual(groupWorkClass(groups[0]));
    expect(workClassKey(linkWorkClass('base', groups))).toBe('group:g11');
    expect(matchesWorkClass('group:g11', linkWorkClass('base', groups))).toBe(true);
    expect(linkWorkClass('profile', groups)).toBe('profile');
    expect(linkWorkClass(10, groups)).toBe(10);
    expect(linkWorkClass(undefined, groups)).toBeUndefined();
    const own = groupWorkClass({ id: 'old', name: '10 БАЗА', grade: 10 });
    expect(linkWorkClass(own, groups)).toBe(own);
  });
});

describe('группы и ручные метки', () => {
  it('сохраняет группу по id, подхватывает новое название и цвет и хранит прежний вид для архива', () => {
    const group = { id: 'g10b', name: '10Б', grade: 10, color: 'rose' };
    const marker = getWorkClass(workClassFields(groupWorkClass(group)));
    const renamed = new Map([[group.id, { ...group, name: '10 Б', color: 'cyan' }]]);

    expect(matchesWorkClass('group:g10b', marker)).toBe(true);
    expect(matchesWorkClass('group:g10a', marker)).toBe(false);
    expect(matchesWorkClass(10, marker)).toBe(true);
    expect(workClassMarker(marker, renamed).label).toBe('10 Б');
    expect(workClassMarker(marker, renamed).palette).not.toEqual(workClassMarker(marker).palette);
    expect(workClassMarker(marker).label).toBe('10Б');
  });

  it('находит свою метку независимо от цвета и очищает её явно', () => {
    const fields = workClassFields({ label: '  7 класс · интенсив  ', color: 'violet' });
    const marker = getWorkClass(fields);

    expect(fields.class).toBe(7);
    expect(marker.color).toBe('violet');
    expect(matchesWorkClass('label:7 класс · интенсив', marker)).toBe(true);
    expect(matchesWorkSearch('интенсив дроби 7', marker, 'Дроби')).toBe(true);
    expect(workClassFields(undefined).class_marker).toBeNull();
  });
});

describe('поиск работ', () => {
  it('сочетает класс, название и тему, учитывая регистр, ё и знаки препинания', () => {
    expect(matchesWorkSearch('11 база  УЧЕТ', 'base', 'Самостоятельная', 'Учёт процентов')).toBe(true);
    expect(matchesWorkSearch('8 — логарифм', 8, 'Самостоятельная по логарифмам')).toBe(true);
    expect(matchesWorkSearch('1 логарифм', 11, 'Самостоятельная по логарифмам')).toBe(false);
    expect(matchesWorkSearch('11 профиль', 'base', 'Вариант')).toBe(false);
  });
});
