// Сборка задания №11/№13 из генератора стереометрии: условие + чертёж
// условия блоком ```stereo (ч/б), ответ — обычной записью «2,25».
// Модуль тяжёлый (движок стереометрии) — подключается динамическим импортом.
import { DEFAULT_CAMERA } from './stereo/camera';
import { stereoBlockMarkdown } from './stereo/dsl';
import { generateExamTask } from './stereo/examTasks';

/** «$2{,}25$» → «2,25»; не число — null. */
export function plainAnswer(latex) {
  const text = String(latex ?? '').replace(/\$/g, '').replace(/\{,\}/g, ',').trim();
  return /^-?\d+(,\d+)?$/.test(text) ? text : null;
}

/** Задание записи `STEREO_EXAM_ENTRIES` или null (не нашлось нужной формы). */
export function makeStereoExamTask(entry) {
  for (let attempt = 0; attempt < 80; attempt++) {
    const task = generateExamTask({ type: entry.type, seed: 1 + Math.floor(Math.random() * 2 ** 30) });
    if (!task?.scene || (entry.match && !task.statement.includes(entry.match))) continue;
    const answer = plainAnswer(task.answer);
    if (answer === null) continue;
    return {
      statement_md: `${task.statement}\n\n${stereoBlockMarkdown(task.scene, DEFAULT_CAMERA).trim()}`,
      answer,
      modelKey: task.statement,
    };
  }
  return null;
}
