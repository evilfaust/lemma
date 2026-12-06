export function getWorkFolderPath(work) {
  if (!work.folder) return [];

  const path = work.folder_path;
  if (Array.isArray(path) && path[0] === work.folder
    && path.every(name => typeof name === 'string' && name.trim())) {
    return path;
  }

  return [work.folder];
}

export const workFolderKey = path => JSON.stringify(path);
export const workFolderLabel = path => path.join(' › ');

export function isInWorkFolder(path, parent) {
  return path.length >= parent.length && parent.every((name, index) => name === path[index]);
}

export function indexWorkFolders(works, paths = []) {
  const folders = new Map();
  const root = { children: [], works: [] };

  function addPath(path, count) {
    let parent = root;
    for (let depth = 1; depth <= path.length; depth++) {
      const parts = path.slice(0, depth);
      const key = workFolderKey(parts);
      let folder = folders.get(key);
      if (!folder) {
        folder = { key, path: parts, name: path[depth - 1], children: [], works: [], count: 0 };
        folders.set(key, folder);
        parent.children.push(folder);
      }
      folder.count += count;
      parent = folder;
    }
    return parent;
  }

  for (const path of paths) addPath(path, 0);
  for (const work of works) {
    addPath(getWorkFolderPath(work), 1).works.push(work);
  }

  const byName = (a, b) => a.name.localeCompare(b.name, 'ru');
  root.children.sort(byName);
  for (const folder of folders.values()) folder.children.sort(byName);

  return { folders, root };
}
