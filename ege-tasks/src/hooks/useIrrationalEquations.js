import { useState } from 'react';
import { useApplySheet } from './useApplySheet';
import { generateOralSheet } from '../utils/oral/sheet';
import { IRRATIONAL_GENERATORS, IRRATIONAL_GROUPS } from '../utils/oral/irrationalEquations';

export const IRRATIONAL_TITLE = 'Иррациональные уравнения';
export const IRRATIONAL_GENERATOR = 'irrational_equations';
export const IRRATIONAL_ROUTE = '/app/equations/irrational';

const DEFAULT_CATEGORIES = new Set([...IRRATIONAL_GROUPS[0].keys, 'cubeConstant', 'fourthConstant']);

export const DEFAULT_IRRATIONAL_SETTINGS = {
  variantsCount: 4,
  questionsCount: 12,
  columnsCount: 2,
  showTeacherKey: true,
  fontSize: 's',
  categories: Object.fromEntries(
    Object.keys(IRRATIONAL_GENERATORS).map(key => [key, DEFAULT_CATEGORIES.has(key)]),
  ),
};

export function generateIrrationalVariants(settings) {
  return generateOralSheet({ ...DEFAULT_IRRATIONAL_SETTINGS, ...settings }, IRRATIONAL_GENERATORS);
}

export function useIrrationalEquations() {
  const [title, setTitle] = useState(IRRATIONAL_TITLE);
  const [settings, setSettings] = useState(DEFAULT_IRRATIONAL_SETTINGS);
  const [tasksData, setTasksData] = useState(null);
  const applySheet = useApplySheet({ setTitle, setSettings, setTasksData, defaults: DEFAULT_IRRATIONAL_SETTINGS });

  const updateSetting = (key, value) => setSettings(prev => ({ ...prev, [key]: value }));
  const updateCategory = (key, checked) => setSettings(prev => ({
    ...prev, categories: { ...prev.categories, [key]: checked },
  }));
  const generate = () => setTasksData(generateIrrationalVariants(settings));
  const reset = () => {
    setTitle(IRRATIONAL_TITLE);
    setSettings(DEFAULT_IRRATIONAL_SETTINGS);
    setTasksData(null);
  };

  return {
    title, setTitle, settings, updateSetting, updateCategory,
    tasksData, setTasksData, applySheet, generate, reset,
  };
}
