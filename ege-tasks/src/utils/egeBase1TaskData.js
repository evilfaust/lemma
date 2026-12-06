export const randomInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
export const decimal = value => String(value).replace('.', ',');

export function everydayTask(type, parameters, answer, statement_md) {
  return { statement_md, answer: decimal(answer), modelKey: JSON.stringify([type, parameters]) };
}
