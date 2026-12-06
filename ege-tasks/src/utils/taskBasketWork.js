export const MAX_BASKET_VARIANTS = 6;

export function groupBasketTasks(items) {
  const roots = new Map(items.filter(item => !item.sourceId).map(item => [item.id, [item]]));
  const groups = [];
  for (const item of items) {
    const parent = roots.get(item.sourceId);
    if (parent) parent.push(item);
    else groups.push(roots.get(item.id) || [item]);
  }
  return groups;
}

export function suggestBasketRows(groups, count) {
  return groups.map(group => Array.from({ length: count }, (_, index) => group[index]?.id ?? null));
}

export function setBasketCell(rows, rowIndex, columnIndex, id) {
  const previous = rows[rowIndex][columnIndex];
  return rows.map((row, i) => row.map((taskId, j) => {
    if (i === rowIndex && j === columnIndex) return id;
    if (id && taskId === id) return previous;
    return taskId;
  }));
}

export function basketWorkVariants(rows, count) {
  return Array.from({ length: count }, (_, index) => ({
    number: index + 1,
    tasks: rows.flatMap(row => row[index] ? [{ id: row[index] }] : []),
  }));
}
