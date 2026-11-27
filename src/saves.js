const maxSaveBytes = 8 * 1024 * 1024;
const maxFiles = 256;
const format = 'dos-arcade-save-v1';

export async function openSaveStore(game) {
  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open('dos-arcade', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('saves');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Close other DOS Arcade tabs and try again.'));
  });
  database.onversionchange = () => database.close();
  const key = `${game.id}/${game.save.version}`;

  function access(mode, operation) {
    return new Promise((resolve, reject) => {
      const transaction = database.transaction('saves', mode);
      const store = transaction.objectStore('saves');
      let result;
      let failure;
      const request = store.get(key);
      request.onsuccess = () => {
        try {
          result = operation(request.result ?? null, store);
        } catch (error) {
          failure = error;
          transaction.abort();
        }
      };
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Browser storage could not finish the operation.'));
    });
  }

  return {
    read: () => access('readonly', current => current),
    write: (files, expectedRevision) => access('readwrite', (current, store) => {
      const revision = current?.revision ?? 0;
      if (revision !== expectedRevision) throw new Error('A different tab updated this save. Stop and reopen the game to load the latest copy.');
      const next = { revision: revision + 1, savedAt: new Date().toISOString(), files };
      store.put(next, key);
      return next;
    }),
  };
}

function allowedPath(game, path) {
  return typeof path === 'string' && path.length <= 128 &&
    path.split('/').every(part => /^[A-Z0-9_-][A-Z0-9_.-]*$/.test(part)) &&
    new RegExp(game.save.pattern).test(path);
}

export async function readGameFiles(ci, game) {
  const matches = [];
  let total = 0;
  function walk(nodes, parent = '') {
    for (const child of nodes) {
      const path = `${parent}${child.name}`;
      if (child.nodes) walk(child.nodes, `${path}/`);
      else if (allowedPath(game, path.toUpperCase())) {
        total += child.size;
        matches.push(path);
      }
    }
  }
  walk((await ci.fsTree()).nodes ?? []);
  if (total > maxSaveBytes || matches.length > maxFiles) throw new Error('These save files exceed the player’s storage limit.');
  const files = [];
  for (const path of matches.sort()) {
    const contents = await ci.fsReadFile(path);
    files.push({ path: path.toUpperCase(), contents });
  }
  return files;
}

export function makeBackup(game, record) {
  return JSON.stringify({ format, game: game.id, version: game.save.version, files: record.files.map(({ path, contents }) => {
    let binary = '';
    for (let i = 0; i < contents.length; i += 8192) binary += String.fromCharCode(...contents.subarray(i, i + 8192));
    return { path, data: btoa(binary) };
  }) });
}

export async function parseBackup(game, file) {
  if (file.size > Math.ceil(maxSaveBytes * 4 / 3) + 65536) throw new Error('The backup is too large.');
  let backup;
  try {
    backup = JSON.parse(await file.text());
  } catch {
    throw new Error('Choose a DOS Arcade backup file.');
  }
  if (backup?.format !== format || backup.game !== game.id || backup.version !== game.save.version) {
    throw new Error('This backup belongs to a different game or edition.');
  }
  if (!Array.isArray(backup.files) || !backup.files.length || backup.files.length > maxFiles) throw new Error('Invalid backup file list.');
  const paths = new Set();
  let bytes = 0;
  return backup.files.map(entry => {
    const path = entry?.path;
    if (!allowedPath(game, path) || paths.has(path) || typeof entry.data !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(entry.data) || entry.data.length % 4) {
      throw new Error('The backup contains an invalid or unsupported save file.');
    }
    paths.add(path);
    const data = atob(entry.data);
    bytes += data.length;
    if (bytes > maxSaveBytes) throw new Error('The backup is too large.');
    return { path, contents: Uint8Array.from(data, character => character.charCodeAt(0)) };
  });
}
