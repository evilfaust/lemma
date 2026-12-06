/** Номера берутся из всего варианта, даже если часть ответов отсутствует. */
export function studentAnswersInTaskOrder(answers, taskIds) {
  const numberById = new Map(taskIds.map((id, index) => [id, index + 1]));
  let nextNumber = taskIds.length + 1;
  return answers
    .map(answer => ({
      ...answer,
      taskNumber: numberById.get(answer.task) ?? nextNumber++,
    }))
    .sort((a, b) => a.taskNumber - b.taskNumber);
}
