// IndexedDB access for the trash bin. Split from api/trash.ts so the entry
// logic stays testable without a database, and split from hooks/useTrash.ts so
// the storage paths are testable without a React renderer.
//
// Two stores on purpose: the modal lists dozens of entries whose payloads may
// be hundreds of megabytes in total, so metadata has to be readable on its own.
import {
  TRASH_DB_NAME, TRASH_DB_VERSION, TRASH_STORE_ENTRIES, TRASH_STORE_PAYLOADS,
  type TrashEntry, type TrashEntryMeta, type TrashPayload,
} from './trash';

function openTrashDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(TRASH_DB_NAME, TRASH_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(TRASH_STORE_ENTRIES)) {
        const store = db.createObjectStore(TRASH_STORE_ENTRIES, { keyPath: 'id' });
        store.createIndex('deletedAt', 'deletedAt');
      }
      if (!db.objectStoreNames.contains(TRASH_STORE_PAYLOADS)) {
        db.createObjectStore(TRASH_STORE_PAYLOADS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** Writes metadata and payload in one transaction, so a failure never leaves an
 *  entry whose payload is missing. */
export async function putEntry(entry: TrashEntry): Promise<void> {
  const db = await openTrashDb();
  const tx = db.transaction([TRASH_STORE_ENTRIES, TRASH_STORE_PAYLOADS], 'readwrite');
  tx.objectStore(TRASH_STORE_ENTRIES).put(entry.meta);
  tx.objectStore(TRASH_STORE_PAYLOADS).put(entry.payload, entry.meta.id);
  await txDone(tx);
}

/** Newest first. */
export async function listEntries(): Promise<TrashEntryMeta[]> {
  const db = await openTrashDb();
  const tx = db.transaction(TRASH_STORE_ENTRIES, 'readonly');
  const req = tx.objectStore(TRASH_STORE_ENTRIES).getAll();
  const rows = await new Promise<TrashEntryMeta[]>((resolve, reject) => {
    req.onsuccess = () => resolve((req.result as TrashEntryMeta[]) ?? []);
    req.onerror = () => reject(req.error);
  });
  return rows.sort((a, b) => b.deletedAt - a.deletedAt);
}

export async function readPayload(id: string): Promise<TrashPayload | null> {
  const db = await openTrashDb();
  const tx = db.transaction(TRASH_STORE_PAYLOADS, 'readonly');
  const req = tx.objectStore(TRASH_STORE_PAYLOADS).get(id);
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve((req.result as TrashPayload | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteEntries(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await openTrashDb();
  const tx = db.transaction([TRASH_STORE_ENTRIES, TRASH_STORE_PAYLOADS], 'readwrite');
  for (const id of ids) {
    tx.objectStore(TRASH_STORE_ENTRIES).delete(id);
    tx.objectStore(TRASH_STORE_PAYLOADS).delete(id);
  }
  await txDone(tx);
}

export async function clearTrash(): Promise<void> {
  const db = await openTrashDb();
  const tx = db.transaction([TRASH_STORE_ENTRIES, TRASH_STORE_PAYLOADS], 'readwrite');
  tx.objectStore(TRASH_STORE_ENTRIES).clear();
  tx.objectStore(TRASH_STORE_PAYLOADS).clear();
  await txDone(tx);
}

export async function markRestored(id: string, at: number): Promise<void> {
  const db = await openTrashDb();
  const tx = db.transaction(TRASH_STORE_ENTRIES, 'readwrite');
  const store = tx.objectStore(TRASH_STORE_ENTRIES);
  const req = store.get(id);
  const meta = await new Promise<TrashEntryMeta | undefined>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result as TrashEntryMeta | undefined);
    req.onerror = () => reject(req.error);
  });
  if (meta) store.put({ ...meta, restoredAt: at });
  await txDone(tx);
}
