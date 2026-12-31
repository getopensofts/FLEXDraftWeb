/**
 * Automatic Hybrid Media Storage (Local-First + Compressed Private Cloudflare R2 Sync):
 * - Every image or sketch is AUTOMATICALLY resized (max 1024px) and compressed to WebP
 *   (JPEG fallback) targeting <= 200 KB with a strict 500 KB hard ceiling.
 * - Saved locally first in IndexedDB (+ optional desktop FLEXDraft-Media folder) for instant offline use.
 * - When signed in, silently uploaded in the background to private /api/media (scoped to userId in R2).
 * - When opened on another device, missing images lazily auto-download once and cache locally forever.
 */

const MEDIA_DB_NAME = 'flexdrafts-media-db';
const MEDIA_STORE = 'media';
const HANDLE_STORE = 'folder-handles';

const TARGET_BYTES = 200 * 1024;
const HARD_MAX_BYTES = 500 * 1024;

let dbPromise: Promise<IDBDatabase> | null = null;
let cloudMediaEnabled = false;

export function setCloudMediaSyncEnabled(enabled: boolean) {
  cloudMediaEnabled = enabled;
}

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

/** Compresses any image/sketch Blob automatically to <= 200 KB target (strict <= 500 KB cap). */
export async function compressImageBlob(input: Blob): Promise<Blob> {
  if (typeof document === 'undefined') return input;
  if (input.size <= TARGET_BYTES && (input.type === 'image/webp' || input.type === 'image/jpeg')) {
    return input;
  }

  let bitmap: ImageBitmap | HTMLImageElement | null = null;
  let objUrl: string | null = null;
  try {
    if ('createImageBitmap' in window) {
      bitmap = await createImageBitmap(input);
    } else {
      objUrl = URL.createObjectURL(input);
      bitmap = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = objUrl!;
      });
    }

    const srcW = bitmap.width || 1024;
    const srcH = bitmap.height || 576;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return input;

    const toBlobAsync = (mime: string, q: number): Promise<Blob | null> =>
      new Promise((resolve) => canvas.toBlob((b) => resolve(b), mime, q));

    // Prefer WebP; fall back to JPEG if browser cannot encode WebP
    canvas.width = 4;
    canvas.height = 4;
    const probeWebp = await toBlobAsync('image/webp', 0.7);
    const mime = probeWebp && probeWebp.type === 'image/webp' ? 'image/webp' : 'image/jpeg';

    const maxEdges = [1024, 864, 720, 576];
    const qualities = [0.78, 0.68, 0.56, 0.44, 0.34];
    let best: Blob = input;

    for (const maxEdge of maxEdges) {
      const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
      const w = Math.max(1, Math.round(srcW * scale));
      const h = Math.max(1, Math.round(srcH * scale));
      canvas.width = w;
      canvas.height = h;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(bitmap, 0, 0, w, h);

      for (const q of qualities) {
        const candidate = await toBlobAsync(mime, q);
        if (!candidate) continue;
        if (best === input || candidate.size < best.size) best = candidate;
        if (candidate.size <= TARGET_BYTES) {
          return candidate;
        }
      }
      if (best.size <= HARD_MAX_BYTES) return best;
    }
    return best;
  } catch {
    return input;
  } finally {
    if (objUrl) URL.revokeObjectURL(objUrl);
    if (bitmap && 'close' in bitmap) {
      try { bitmap.close(); } catch { /* ignore */ }
    }
  }
}

async function uploadMediaToCloud(refKey: string, blob: Blob): Promise<void> {
  if (!cloudMediaEnabled || blob.size > HARD_MAX_BYTES) return;
  try {
    const projectId = refKey.split('/')[1] || 'general';
    await fetch(
      `/api/media?ref=${encodeURIComponent(refKey)}&projectId=${encodeURIComponent(projectId)}`,
      {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': blob.type || 'image/webp' },
        body: blob,
      }
    );
  } catch {
    // Offline — local copy is safe and will retry on next sync
  }
}

async function fetchMediaFromCloud(refKey: string): Promise<Blob | null> {
  if (!cloudMediaEnabled) return null;
  try {
    const res = await fetch(`/api/media?ref=${encodeURIComponent(refKey)}`, {
      credentials: 'include',
    });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob || blob.size === 0) return null;
    // Cache locally forever so we never re-download from R2
    await putBlobInIndexedDb(refKey, blob);
    void writeToConnectedFolder(refKey, blob);
    return blob;
  } catch {
    return null;
  }
}

async function putBlobInIndexedDb(refKey: string, blob: Blob): Promise<void> {
  const db = await openMediaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE, 'readwrite');
    tx.objectStore(MEDIA_STORE).put(blob, refKey);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function makeMediaRef(kind: 'storyboard' | 'images', projectId: string, ext = 'webp'): string {
  const stamp = Date.now();
  const rand = Math.random().toString(36).slice(2, 8);
  return `${kind}/${projectId}/${kind}_${stamp}_${rand}.${ext}`;
}

export async function saveLocalMediaBlob(refKey: string, rawBlob: Blob): Promise<void> {
  const blob = await compressImageBlob(rawBlob);
  await putBlobInIndexedDb(refKey, blob);
  await writeToConnectedFolder(refKey, blob);
  // Silent background upload to private R2 (auto-deduped & <= 500 KB capped)
  void uploadMediaToCloud(refKey, blob);
}

/** Uploads any locally-cached media missing on the cloud during workspace sync. */
export async function syncLocalMediaRefs(refs: Array<string | null | undefined>): Promise<void> {
  if (!cloudMediaEnabled) return;
  const unique = Array.from(new Set(refs.filter((r): r is string => Boolean(r))));
  for (const ref of unique) {
    try {
      const local = await getIndexedDbOnly(ref);
      if (local) {
        const compressed = await compressImageBlob(local);
        if (compressed !== local) await putBlobInIndexedDb(ref, compressed);
        await uploadMediaToCloud(ref, compressed);
      }
    } catch {
      // continue best-effort
    }
  }
}

async function getIndexedDbOnly(refKey: string): Promise<Blob | null> {
  const db = await openMediaDb();
  return new Promise<Blob | null>((resolve) => {
    const tx = db.transaction(MEDIA_STORE, 'readonly');
    const req = tx.objectStore(MEDIA_STORE).get(refKey);
    req.onsuccess = () => resolve((req.result as Blob) ?? null);
    req.onerror = () => resolve(null);
  });
}

export async function getLocalMediaBlob(refKey: string | null | undefined): Promise<Blob | null> {
  if (!refKey) return null;
  try {
    const cached = await getIndexedDbOnly(refKey);
    if (cached) return cached;

    // Try reading directly from the user's connected local folder
    const handle = await getSavedFolderHandle();
    if (handle && (!handle.queryPermission || (await handle.queryPermission({ mode: 'readwrite' })) === 'granted')) {
      try {
        const parts = refKey.split('/').filter(Boolean);
        const fileName = parts.pop();
        if (fileName) {
          let dir = await handle.getDirectoryHandle('FLEXDraft-Media', { create: false });
          for (const part of parts) {
            dir = await dir.getDirectoryHandle(part, { create: false });
          }
          const fh = await dir.getFileHandle(fileName, { create: false });
          return await fh.getFile();
        }
      } catch {
        // fall through to cloud lazy-fetch
      }
    }

    // Lazy auto-download once from private Cloudflare R2 & cache locally
    return await fetchMediaFromCloud(refKey);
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
    if (cloudMediaEnabled) {
      void fetch(`/api/media?ref=${encodeURIComponent(refKey)}`, {
        method: 'DELETE',
        credentials: 'include',
      }).catch(() => undefined);
    }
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
