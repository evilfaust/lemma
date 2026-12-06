export const randomInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

export const table = (headers, rows) => [
  headers,
  headers.map(() => '---'),
  ...rows,
].map(row => `| ${row.join(' | ')} |`).join('\n');

export function modelKey(type, parameters, rows) {
  // Названия и порядок предложений не меняют математическую задачу.
  return JSON.stringify([type, parameters, rows.map(row => JSON.stringify(row)).sort()]);
}

export const decimal = value => String(value).replace('.', ',');
