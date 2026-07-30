// IndexedDB access for the trash bin. Split from api/trash.ts so the entry
// logic stays testable without a database, and split from hooks/useTrash.ts so
// the storage paths are testable without a React renderer.
//
// Two stores on purpose: the modal lists dozens of entries whose payloads may
// be hundreds of megabytes in total, so metadata has to be readable on its own.
import {
  TRASH_DB_NAME, TRASH_DB_VERSION, TRASH_STORE_ENTRIES, TRASH_STORE_PAYLOADS,
  planEviction, exceedsTrashCap, sumBytes,
  type TrashEntry, type TrashEntryMeta, type TrashPayload, type EvictionOptions,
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

/** Thrown when one entry alone is larger than the configured cap. The caller
 *  turns this into an explicit user decision — the same shape as the existing
 *  DB_DUMP_MAX_ROWS prompt — instead of silently dropping data. */
export class TrashTooLargeError extends Error {
  constructor(public readonly bytes: number, public readonly capMB: number) {
    super(`Trash entry of ${bytes} bytes exceeds the ${capMB} MB cap`);
    this.name = 'TrashTooLargeError';
  }
}

function isQuotaError(err: unknown): boolean {
  return err instanceof Error && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');
}

/** Evicts down to `budgetBytes` using the oldest-first order, then returns. */
async function evictTo(budgetBytes: number): Promise<void> {
  const metas = await listEntries();
  const sorted = [...metas].sort((a, b) => a.deletedAt - b.deletedAt);
  let total = sumBytes(sorted);
  const drop: string[] = [];
  let i = 0;
  while (total > budgetBytes && i < sorted.length) {
    drop.push(sorted[i].id);
    total -= sorted[i].bytes;
    i += 1;
  }
  await deleteEntries(drop);
}

/**
 * Writes one entry and enforces both limits afterwards.
 *
 * `write` is injectable so the quota-retry path is testable; production always
 * uses putEntry.
 */
export async function commitEntry(
  entry: TrashEntry,
  opts: EvictionOptions,
  write: (e: TrashEntry) => Promise<void> = putEntry,
): Promise<void> {
  if (exceedsTrashCap(entry.meta.bytes, opts.maxMB)) {
    throw new TrashTooLargeError(entry.meta.bytes, opts.maxMB);
  }

  // Make room before writing, so the new entry is never the one evicted.
  const before = await listEntries();
  const freeing = planEviction([...before, entry.meta], opts);
  await deleteEntries(freeing.filter((id) => id !== entry.meta.id));

  try {
    await write(entry);
  } catch (err) {
    if (!isQuotaError(err)) throw err;
    // The browser's real quota is below our configured cap. Halve the budget
    // and try once more; a second failure is reported to the caller, which
    // aborts the delete rather than losing the data silently.
    await evictTo(Math.floor((opts.maxMB * 1024 * 1024) / 2));
    await write(entry);
  }
}
