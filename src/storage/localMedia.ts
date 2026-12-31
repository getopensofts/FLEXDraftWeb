/**
 * Hybrid LOCAL-ONLY media storage:
 * Images, sketches, and cast photos are NEVER uploaded to Cloudflare!
 * - Always cached locally inside IndexedDB on the user's phone/PC for instant display.
 * - On desktop browsers supporting the File System Access API (Chrome/Edge), users can
 *   also pick a dedicated folder on their PC so every image is saved as a real PNG/JPG file.
 * - On iPhone/Android browsers, users can export/import their Media Folder as a .zip anytime.
 */

const MEDIA_DB_NAME = 'flexdrafts-media-db';
const MEDIA_STORE = 'media';
const HANDLE_STORE = 'folder-handles';

let dbPromise: Promise<IDBDatabase> | null = null;

function openMediaDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(MEDIA_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(MEDIA_STORE)) db.createObjectStore(MEDIA_STORE);
        if (!db.objectStoreNames.contains(HANDLE_STORE)) db.createObjectStore(HANDLE_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

interface DirHandleLike {
  name: string;
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<DirHandleLike>;
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<{
    createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>;
    getFile(): Promise<File>;
  }>;
  queryPermission?(opts: { mode: 'readwrite' }): Promise<'granted' | 'prompt' | 'denied'>;
  requestPermission?(opts: { mode: 'readwrite' }): Promise<'granted' | 'prompt' | 'denied'>;
}

async function getSavedFolderHandle(): Promise<DirHandleLike | null> {
  try {
    const db = await openMediaDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(HANDLE_STORE, 'readonly');
      const req = tx.objectStore(HANDLE_STORE).get('root');
      req.onsuccess = () => resolve((req.result as DirHandleLike) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function getConnectedFolderName(): Promise<string | null> {
  const handle = await getSavedFolderHandle();
  return handle?.name ?? null;
}

export async function pickLocalMediaFolder(): Promise<string | null> {
  if (!supportsDirectoryPicker()) return null;
  const picker = (window as unknown as {
    showDirectoryPicker: (opts?: { id?: string; mode?: string }) => Promise<DirHandleLike>;
  }).showDirectoryPicker;
  const handle = await picker({ id: 'flexdraft-media', mode: 'readwrite' });
  const db = await openMediaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(HANDLE_STORE, 'readwrite');
    tx.objectStore(HANDLE_STORE).put(handle, 'root');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return handle.name;
}

async function writeToConnectedFolder(refKey: string, blob: Blob): Promise<void> {
  try {
    const handle = await getSavedFolderHandle();
    if (!handle) return;
    if (handle.queryPermission) {
      const perm = await handle.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted') return;
    }
    const parts = refKey.split('/').filter(Boolean);
    const fileName = parts.pop();
    if (!fileName) return;
    let dir = await handle.getDirectoryHandle('FLEXDraft-Media', { create: true });
    for (const part of parts) {
      dir = await dir.getDirectoryHandle(part, { create: true });
    }
    const fh = await dir.getFileHandle(fileName, { create: true });
    const writable = await fh.createWritable();
    await writable.write(blob);
    await writable.close();
  } catch {
    // Keep IndexedDB copy intact even if disk folder permission wasn't granted yet.
  }
}

export function makeMediaRef(kind: 'storyboard' | 'images', projectId: string, ext = 'png'): string {
  const stamp = Date.now();
  const rand = Math.random().toString(36).slice(2, 8);
  return `${kind}/${projectId}/${kind}_${stamp}_${rand}.${ext}`;
}

export async function saveLocalMediaBlob(refKey: string, blob: Blob): Promise<void> {
  const db = await openMediaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE, 'readwrite');
    tx.objectStore(MEDIA_STORE).put(blob, refKey);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  await writeToConnectedFolder(refKey, blob);
}

export async function getLocalMediaBlob(refKey: string | null | undefined): Promise<Blob | null> {
  if (!refKey) return null;
  try {
    const db = await openMediaDb();
    const cached = await new Promise<Blob | null>((resolve) => {
      const tx = db.transaction(MEDIA_STORE, 'readonly');
      const req = tx.objectStore(MEDIA_STORE).get(refKey);
      req.onsuccess = () => resolve((req.result as Blob) ?? null);
      req.onerror = () => resolve(null);
    });
    if (cached) return cached;

    // Fallback: try reading directly from the user's connected local folder.
    const handle = await getSavedFolderHandle();
    if (!handle) return null;
    if (handle.queryPermission && (await handle.queryPermission({ mode: 'readwrite' })) !== 'granted') {
      return null;
    }
    const parts = refKey.split('/').filter(Boolean);
    const fileName = parts.pop();
    if (!fileName) return null;
    let dir = await handle.getDirectoryHandle('FLEXDraft-Media', { create: false });
    for (const part of parts) {
      dir = await dir.getDirectoryHandle(part, { create: false });
    }
    const fh = await dir.getFileHandle(fileName, { create: false });
    const file = await fh.getFile();
    return file;
  } catch {
    return null;
  }
}

export async function deleteLocalMediaBlob(refKey: string | null | undefined): Promise<void> {
  if (!refKey) return;
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(MEDIA_STORE, 'readwrite');
      tx.objectStore(MEDIA_STORE).delete(refKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function listAllLocalMedia(): Promise<Array<{ key: string; blob: Blob }>> {
  const db = await openMediaDb();
  return new Promise((resolve) => {
    const results: Array<{ key: string; blob: Blob }> = [];
    const tx = db.transaction(MEDIA_STORE, 'readonly');
    const req = tx.objectStore(MEDIA_STORE).openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        if (cursor.value instanceof Blob) {
          results.push({ key: String(cursor.key), blob: cursor.value });
        }
        cursor.continue();
      } else {
        resolve(results);
      }
    };
    req.onerror = () => resolve(results);
  });
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
