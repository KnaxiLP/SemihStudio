// Angehängte Dateien bleiben auf dem Gerät, auf dem sie angehängt wurden (IndexedDB im Browser bzw. in der App).
// Auf den Server kommt nur ein Eintrag „diese Datei gibt es, sie liegt auf dem Handy von …“ (orders.js).
import { registerPlugin } from '@capacitor/core';
import { platform } from './platform.js';

const DB_NAME = 'semihstudio-files';
const STORE = 'files';

/** Größte Datei, die angehängt werden kann. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
/** Android: Dateien werden zum Öffnen an eine andere App übergeben – sehr große schafft die Übergabe nicht. */
const MAX_ANDROID_OPEN_BYTES = 25 * 1024 * 1024;

let dbPromise = null;
function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new Error('Dieses Gerät kann keine Dateien speichern.'));
        return;
      }
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

async function run(mode, action) {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(STORE, mode);
    const request = action(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Abgebrochen'));
  });
}

/** Datei unter der ID ihres Eintrags speichern. uid = Konto, das sie angehängt hat. */
export async function saveLocalFile(id, file, uid) {
  if (file.size > MAX_FILE_BYTES) throw new Error('Die Datei ist zu groß (höchstens 50 MB).');
  await run('readwrite', (store) =>
    store.put({ id, blob: file, name: file.name, type: file.type, size: file.size, uid, created: Date.now() }),
  );
  // Browser: darum bitten, die Dateien nicht bei Speicherknappheit wegzuräumen
  navigator.storage?.persist?.().catch(() => {});
}

/** { id, blob, name, type, size, uid } oder undefined */
export const getLocalFile = (id) => run('readonly', (store) => store.get(id));

export const deleteLocalFile = (id) => run('readwrite', (store) => store.delete(id));

/** IDs aller Dateien auf diesem Gerät */
export async function localFileIds() {
  try {
    return new Set(await run('readonly', (store) => store.getAllKeys()));
  } catch {
    return new Set();
  }
}

/** Wie viele Dateien liegen auf diesem Gerät, und wie groß sind sie zusammen? */
export async function localFilesUsage() {
  try {
    const all = await run('readonly', (store) => store.getAll());
    return { count: all.length, bytes: all.reduce((sum, f) => sum + (f.size || 0), 0) };
  } catch {
    return { count: 0, bytes: 0 };
  }
}

/** Alle Dateien eines Kontos von diesem Gerät löschen (z. B. beim Löschen des Kontos). */
export async function deleteLocalFilesOf(uid) {
  try {
    const all = await run('readonly', (store) => store.getAll());
    const ids = all.filter((f) => f.uid === uid).map((f) => f.id);
    if (ids.length) await run('readwrite', (store) => ids.forEach((id) => store.delete(id)));
  } catch {
    /* nichts zu löschen */
  }
}

export const isImage = (type) => /^image\/(png|jpe?g|gif|webp|avif|bmp)$/i.test(type || '');

// ---------------------------------------------------------------- Öffnen / Speichern
const FileOpen = platform.id === 'android' ? registerPlugin('FileOpen') : null;

function toBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * Datei öffnen bzw. speichern.
 * - Android: „Öffnen mit …“ (andere App) oder „Teilen“ (share = true)
 * - Website / Windows: Download bzw. „Speichern unter“
 */
export async function openBlob(blob, name, type, { share = false } = {}) {
  if (FileOpen) {
    if (blob.size > MAX_ANDROID_OPEN_BYTES) throw new Error('Die Datei ist zu groß, um sie hier zu öffnen.');
    await FileOpen.open({
      name,
      mime: type || blob.type || 'application/octet-stream',
      data: await toBase64(blob),
      action: share ? 'share' : 'view',
    });
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export const canShare = () => !!FileOpen;
