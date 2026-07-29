# Papierkorb für gelöschte Objekte und History-Daten — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gelöschte ioBroker-Objekte und gelöschte sql.0-History-Rows werden in einer IndexedDB zwischengespeichert und lassen sich aus einem `TrashModal` per Zeile wiederherstellen.

**Architecture:** Abgefangen wird in den React-Query-Mutation-Hooks (`useObjectMutations`, `useEnumMutations`) und in `emit()` von `useDbBackup`. Die Logik liegt IO-frei in `src/api/trash.ts`, der IndexedDB-Zugriff in `src/api/trashStore.ts`, die React-Anbindung in `src/hooks/useTrash.ts`. History-Payloads verwenden unverändert das bestehende `Dump`-Format aus `src/api/dbBackup.ts`, damit `prepareRestore`/`runRestore` ohne Änderung wiederverwendbar sind.

**Tech Stack:** React 18, TypeScript (strict, `noUnusedLocals`/`noUnusedParameters`), TanStack React Query v5, IndexedDB (rohe Browser-API, kein Wrapper — wie schon in `src/api/iobroker.ts`), Vitest + jsdom, `fake-indexeddb` (neu), Tailwind, lucide-react.

**Spec:** [docs/superpowers/specs/2026-07-29-trash-restore-design.md](../specs/2026-07-29-trash-restore-design.md)

---

## Abweichung von der Spec

Die Spec nennt zwei neue Module (`src/api/trash.ts`, `src/hooks/useTrash.ts`). Der Plan zieht den IndexedDB-Zugriff in ein drittes Modul `src/api/trashStore.ts`. Grund: so lässt sich der Storage-Pfad mit `fake-indexeddb` ohne React-Renderer testen, und `useTrash.ts` bleibt eine dünne React-Query-Schicht. Verantwortlichkeiten:

| Datei | Verantwortung | Kennt IndexedDB? | Kennt React? |
|---|---|---|---|
| `src/api/trash.ts` | Typen, Entry-Bau, Größenschätzung, Verdrängungsplanung | nein | nein |
| `src/api/trashStore.ts` | Lesen/Schreiben/Löschen in der IndexedDB, Quota-Retry | ja | nein |
| `src/hooks/useTrash.ts` | React Query, Settings aus `AppSettings`, Restore-Orchestrierung | nein | ja |

---

## Task 1: `src/api/trash.ts` — Typen und Größenschätzung

**Files:**
- Create: `src/api/trash.ts`
- Test: `src/api/trash.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/api/trash.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { estimateObjectsBytes, estimateHistoryBytes, exceedsTrashCap, TRASH_BYTES_PER_ROW } from './trash'
import type { IoBrokerObject } from '../types/iobroker'

const OBJ: IoBrokerObject = {
  _id: 'test.0.a',
  type: 'state',
  common: { name: 'A', role: 'value', type: 'number', read: true, write: false },
  native: {},
} as IoBrokerObject

describe('estimateObjectsBytes', () => {
  it('grows with the number of objects', () => {
    const one = estimateObjectsBytes({ 'test.0.a': OBJ })
    const two = estimateObjectsBytes({ 'test.0.a': OBJ, 'test.0.b': OBJ })
    expect(one).toBeGreaterThan(0)
    expect(two).toBeGreaterThan(one)
  })

  it('returns 0 for an empty map', () => {
    expect(estimateObjectsBytes({})).toBe(0)
  })
})

describe('estimateHistoryBytes', () => {
  // Never stringifies the rows: a dump may hold millions of them and the
  // estimate runs before every delete.
  it('is a constant per row', () => {
    expect(estimateHistoryBytes(1000)).toBe(1000 * TRASH_BYTES_PER_ROW)
    expect(estimateHistoryBytes(0)).toBe(0)
  })
})

describe('exceedsTrashCap', () => {
  it('compares against maxMB in binary megabytes', () => {
    expect(exceedsTrashCap(199 * 1024 * 1024, 200)).toBe(false)
    expect(exceedsTrashCap(201 * 1024 * 1024, 200)).toBe(true)
  })

  it('treats a cap of 0 as "nothing fits"', () => {
    expect(exceedsTrashCap(1, 0)).toBe(true)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/api/trash.test.ts`
Expected: FAIL — `Failed to resolve import "./trash"`.

- [ ] **Step 3: Write minimal implementation**

Create `src/api/trash.ts`:

```ts
// Trash bin for deleted objects and deleted sql.0 history rows. This module is
// deliberately IO-free: entry shape, size estimation and eviction are the parts
// that must be correct, so they are testable without IndexedDB.
import type { IoBrokerObject } from '../types/iobroker';
import type { Dump } from './dbBackup';

export const TRASH_DB_NAME = 'iobroker-explorer-trash';
export const TRASH_DB_VERSION = 1;
export const TRASH_STORE_ENTRIES = 'entries';
export const TRASH_STORE_PAYLOADS = 'payloads';

/** Rough per-row cost of a serialized DumpRow ([ts, val, ack, from, q]).
 *  Used instead of stringifying, because a dump can hold millions of rows and
 *  the estimate runs before every delete. */
export const TRASH_BYTES_PER_ROW = 64;

export type TrashKind = 'objects' | 'history';

export type TrashSource =
  | 'row' | 'multi' | 'edit-modal' | 'subtree' | 'enum'
  | 'delete-all' | 'purge' | 'dedupe' | 'orphan-delete';

export interface TrashEntryMeta {
  id: string;
  kind: TrashKind;
  deletedAt: number;
  /** Human-readable subject, e.g. "javascript.0.test (47 Objekte)". */
  label: string;
  source: TrashSource;
  /** Objects for kind 'objects', ts_* rows for kind 'history'. */
  itemCount: number;
  /** Estimated payload size, the basis for the MB cap. */
  bytes: number;
  restoredAt?: number;
}

export interface TrashObjectsPayload {
  kind: 'objects';
  objects: Record<string, IoBrokerObject>;
}

export interface TrashHistoryPayload {
  kind: 'history';
  dump: Dump;
}

export type TrashPayload = TrashObjectsPayload | TrashHistoryPayload;

export interface TrashEntry {
  meta: TrashEntryMeta;
  payload: TrashPayload;
}

export function estimateObjectsBytes(objects: Record<string, IoBrokerObject>): number {
  const ids = Object.keys(objects);
  if (ids.length === 0) return 0;
  return JSON.stringify(objects).length;
}

export function estimateHistoryBytes(rowCount: number): number {
  return rowCount * TRASH_BYTES_PER_ROW;
}

export function exceedsTrashCap(bytes: number, maxMB: number): boolean {
  return bytes > maxMB * 1024 * 1024;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/api/trash.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add src/api/trash.ts src/api/trash.test.ts
git commit -m "feat(trash): entry types and size estimation"
```

---

## Task 2: `src/api/trash.ts` — Entry-Bau

**Files:**
- Modify: `src/api/trash.ts`
- Test: `src/api/trash.test.ts`

- [ ] **Step 1: Write the failing test**

Append to `src/api/trash.test.ts`:

```ts
import { buildObjectsEntry, buildHistoryEntry } from './trash'
import type { Dump } from './dbBackup'

const DUMP: Dump = {
  format: 'iobroker-object-explorer/db-dump',
  version: 1,
  trigger: 'purge',
  truncated: false,
  createdAt: 1000,
  source: { db: 'iobroker', host: 'h' },
  series: [
    { kind: 'named', id: 'test.0.a', table: 'ts_number', type: 'number', rows: [[1, 1, 1, 1, null], [2, 2, 1, 1, null]] },
    { kind: 'named', id: 'test.0.a', table: 'ts_bool', type: 'boolean', rows: [[3, true, 1, 1, null]] },
  ],
} as Dump

describe('buildObjectsEntry', () => {
  it('labels a single object with its id', () => {
    const entry = buildObjectsEntry({
      objects: { 'test.0.a': OBJ }, source: 'row', now: 5000, id: 'fixed-1',
    })
    expect(entry.meta).toMatchObject({
      id: 'fixed-1', kind: 'objects', source: 'row', deletedAt: 5000, itemCount: 1, label: 'test.0.a',
    })
    expect(entry.meta.bytes).toBeGreaterThan(0)
    expect(entry.payload).toEqual({ kind: 'objects', objects: { 'test.0.a': OBJ } })
  })

  it('labels a multi-object entry with a subject and a count', () => {
    const entry = buildObjectsEntry({
      objects: { 'a.0.x': OBJ, 'a.0.y': OBJ }, source: 'subtree', subject: 'a.0', now: 5000, id: 'fixed-2',
    })
    expect(entry.meta.itemCount).toBe(2)
    expect(entry.meta.label).toBe('a.0 (2)')
  })

  it('falls back to a bare count when no subject is given', () => {
    const entry = buildObjectsEntry({
      objects: { 'a.0.x': OBJ, 'a.0.y': OBJ }, source: 'multi', now: 5000, id: 'fixed-3',
    })
    expect(entry.meta.label).toBe('2 IDs')
  })
})

describe('buildHistoryEntry', () => {
  it('sums the rows across all series and uses the row estimate', () => {
    const entry = buildHistoryEntry({ dump: DUMP, source: 'purge', subject: 'test.0.a', now: 5000, id: 'fixed-4' })
    expect(entry.meta).toMatchObject({
      id: 'fixed-4', kind: 'history', source: 'purge', deletedAt: 5000, itemCount: 3, label: 'test.0.a',
    })
    expect(entry.meta.bytes).toBe(3 * TRASH_BYTES_PER_ROW)
    expect(entry.payload).toEqual({ kind: 'history', dump: DUMP })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/api/trash.test.ts`
Expected: FAIL — `buildObjectsEntry is not a function`.

- [ ] **Step 3: Write minimal implementation**

Append to `src/api/trash.ts`:

```ts
export interface BuildObjectsEntryInput {
  objects: Record<string, IoBrokerObject>;
  source: TrashSource;
  /** Shown in the label for multi-object entries, e.g. the subtree root. */
  subject?: string;
  /** Injected in tests; defaults to Date.now(). */
  now?: number;
  /** Injected in tests; defaults to a random uuid. */
  id?: string;
}

export interface BuildHistoryEntryInput {
  dump: Dump;
  source: TrashSource;
  subject: string;
  now?: number;
  id?: string;
}

function newId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export function buildObjectsEntry(input: BuildObjectsEntryInput): TrashEntry {
  const ids = Object.keys(input.objects);
  const label = ids.length === 1
    ? ids[0]
    : input.subject
      ? `${input.subject} (${ids.length})`
      : `${ids.length} IDs`;
  return {
    meta: {
      id: input.id ?? newId(),
      kind: 'objects',
      deletedAt: input.now ?? Date.now(),
      label,
      source: input.source,
      itemCount: ids.length,
      bytes: estimateObjectsBytes(input.objects),
    },
    payload: { kind: 'objects', objects: input.objects },
  };
}

export function buildHistoryEntry(input: BuildHistoryEntryInput): TrashEntry {
  const rows = input.dump.series.reduce((n, s) => n + s.rows.length, 0);
  return {
    meta: {
      id: input.id ?? newId(),
      kind: 'history',
      deletedAt: input.now ?? Date.now(),
      label: input.subject,
      source: input.source,
      itemCount: rows,
      bytes: estimateHistoryBytes(rows),
    },
    payload: { kind: 'history', dump: input.dump },
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/api/trash.test.ts`
Expected: PASS, 9 tests.

- [ ] **Step 5: Commit**

```bash
git add src/api/trash.ts src/api/trash.test.ts
git commit -m "feat(trash): build entries for objects and history dumps"
```

---

## Task 3: `src/api/trash.ts` — Verdrängung

**Files:**
- Modify: `src/api/trash.ts`
- Test: `src/api/trash.test.ts`

- [ ] **Step 1: Write the failing test**

Append to `src/api/trash.test.ts`:

```ts
import { planEviction, sumBytes } from './trash'
import type { TrashEntryMeta } from './trash'

const MB = 1024 * 1024
const DAY = 24 * 60 * 60 * 1000

function meta(id: string, deletedAt: number, bytes: number): TrashEntryMeta {
  return { id, kind: 'objects', deletedAt, label: id, source: 'row', itemCount: 1, bytes }
}

describe('sumBytes', () => {
  it('adds up the byte fields', () => {
    expect(sumBytes([meta('a', 0, 10), meta('b', 0, 32)])).toBe(42)
    expect(sumBytes([])).toBe(0)
  })
})

describe('planEviction', () => {
  const NOW = 100 * DAY

  it('drops nothing when both limits hold', () => {
    const metas = [meta('a', NOW - DAY, 1 * MB), meta('b', NOW - 2 * DAY, 1 * MB)]
    expect(planEviction(metas, { now: NOW, retentionDays: 30, maxMB: 200 })).toEqual([])
  })

  it('drops entries past the retention age', () => {
    const metas = [meta('old', NOW - 31 * DAY, 1 * MB), meta('new', NOW - 29 * DAY, 1 * MB)]
    expect(planEviction(metas, { now: NOW, retentionDays: 30, maxMB: 200 })).toEqual(['old'])
  })

  it('drops the oldest entries until the size cap holds', () => {
    const metas = [
      meta('oldest', NOW - 3 * DAY, 80 * MB),
      meta('middle', NOW - 2 * DAY, 80 * MB),
      meta('newest', NOW - 1 * DAY, 80 * MB),
    ]
    // 240 MB total, cap 200 → dropping the oldest brings it to 160.
    expect(planEviction(metas, { now: NOW, retentionDays: 30, maxMB: 200 })).toEqual(['oldest'])
  })

  it('applies age first, then size', () => {
    const metas = [
      meta('expired', NOW - 40 * DAY, 10 * MB),
      meta('oldest', NOW - 3 * DAY, 80 * MB),
      meta('newest', NOW - 1 * DAY, 80 * MB),
    ]
    // After the age pass 160 MB remain, which fits — only the expired one goes.
    expect(planEviction(metas, { now: NOW, retentionDays: 30, maxMB: 200 })).toEqual(['expired'])
  })

  it('drops a single entry that exceeds the cap on its own', () => {
    const metas = [meta('huge', NOW, 300 * MB)]
    expect(planEviction(metas, { now: NOW, retentionDays: 30, maxMB: 200 })).toEqual(['huge'])
  })

  it('returns an empty list for an empty store', () => {
    expect(planEviction([], { now: NOW, retentionDays: 30, maxMB: 200 })).toEqual([])
  })

  it('treats retentionDays 0 as "keep nothing"', () => {
    const metas = [meta('a', NOW, 1 * MB)]
    expect(planEviction(metas, { now: NOW, retentionDays: 0, maxMB: 200 })).toEqual(['a'])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/api/trash.test.ts`
Expected: FAIL — `planEviction is not a function`.

- [ ] **Step 3: Write minimal implementation**

Append to `src/api/trash.ts`:

```ts
export interface EvictionOptions {
  now: number;
  retentionDays: number;
  maxMB: number;
}

export function sumBytes(metas: readonly TrashEntryMeta[]): number {
  return metas.reduce((n, m) => n + m.bytes, 0);
}

/** Returns the ids to drop: first everything past the retention age, then the
 *  oldest remaining entries until the total fits under the size cap. */
export function planEviction(metas: readonly TrashEntryMeta[], opts: EvictionOptions): string[] {
  const cutoff = opts.now - opts.retentionDays * 24 * 60 * 60 * 1000;
  const drop: string[] = [];
  const kept: TrashEntryMeta[] = [];
  for (const m of metas) {
    if (m.deletedAt <= cutoff) drop.push(m.id);
    else kept.push(m);
  }

  kept.sort((a, b) => a.deletedAt - b.deletedAt);
  let total = sumBytes(kept);
  const cap = opts.maxMB * 1024 * 1024;
  let i = 0;
  while (total > cap && i < kept.length) {
    drop.push(kept[i].id);
    total -= kept[i].bytes;
    i += 1;
  }
  return drop;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/api/trash.test.ts`
Expected: PASS, 17 tests.

- [ ] **Step 5: Run the whole suite and the type check**

Run: `npm test && npx tsc --noEmit -p tsconfig.app.json`
Expected: all tests pass, no TS output.

- [ ] **Step 6: Commit**

```bash
git add src/api/trash.ts src/api/trash.test.ts
git commit -m "feat(trash): eviction planning by age and size cap"
```

---

## Task 4: `src/api/trashStore.ts` — IndexedDB-Zugriff

**Files:**
- Create: `src/api/trashStore.ts`
- Test: `src/api/trashStore.test.ts`
- Modify: `package.json` (devDependency `fake-indexeddb`)

- [ ] **Step 1: Install the test double for IndexedDB**

jsdom ships no IndexedDB. `fake-indexeddb` provides a spec-compliant in-memory implementation.

Run: `npm install -D fake-indexeddb`
Expected: `package.json` gains `"fake-indexeddb"` under `devDependencies`.

- [ ] **Step 2: Write the failing test**

Create `src/api/trashStore.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { putEntry, listEntries, readPayload, deleteEntries, clearTrash, markRestored } from './trashStore'
import { buildObjectsEntry } from './trash'
import type { IoBrokerObject } from '../types/iobroker'

const OBJ = { _id: 'test.0.a', type: 'state', common: { name: 'A' }, native: {} } as IoBrokerObject

function entry(id: string, deletedAt: number) {
  return buildObjectsEntry({ objects: { [`test.0.${id}`]: OBJ }, source: 'row', now: deletedAt, id })
}

describe('trashStore', () => {
  beforeEach(() => {
    // Fresh database per test — fake-indexeddb keeps state across tests otherwise.
    globalThis.indexedDB = new IDBFactory()
  })

  it('writes an entry and lists its metadata', async () => {
    await putEntry(entry('a', 1000))
    const metas = await listEntries()
    expect(metas).toHaveLength(1)
    expect(metas[0]).toMatchObject({ id: 'a', kind: 'objects', label: 'test.0.a' })
  })

  it('lists newest first', async () => {
    await putEntry(entry('old', 1000))
    await putEntry(entry('new', 2000))
    expect((await listEntries()).map((m) => m.id)).toEqual(['new', 'old'])
  })

  it('does not return the payload in the listing', async () => {
    await putEntry(entry('a', 1000))
    expect(await listEntries()).not.toHaveProperty('0.payload')
  })

  it('reads a payload by id', async () => {
    await putEntry(entry('a', 1000))
    const payload = await readPayload('a')
    expect(payload).toEqual({ kind: 'objects', objects: { 'test.0.a': OBJ } })
  })

  it('returns null for an unknown payload id', async () => {
    expect(await readPayload('nope')).toBeNull()
  })

  it('deletes entry and payload together', async () => {
    await putEntry(entry('a', 1000))
    await putEntry(entry('b', 2000))
    await deleteEntries(['a'])
    expect((await listEntries()).map((m) => m.id)).toEqual(['b'])
    expect(await readPayload('a')).toBeNull()
  })

  it('clears everything', async () => {
    await putEntry(entry('a', 1000))
    await putEntry(entry('b', 2000))
    await clearTrash()
    expect(await listEntries()).toEqual([])
    expect(await readPayload('b')).toBeNull()
  })

  it('marks an entry as restored without touching its payload', async () => {
    await putEntry(entry('a', 1000))
    await markRestored('a', 9999)
    expect((await listEntries())[0].restoredAt).toBe(9999)
    expect(await readPayload('a')).not.toBeNull()
  })
})
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/api/trashStore.test.ts`
Expected: FAIL — `Failed to resolve import "./trashStore"`.

- [ ] **Step 4: Write minimal implementation**

Create `src/api/trashStore.ts`:

```ts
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
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/api/trashStore.test.ts`
Expected: PASS, 8 tests.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/api/trashStore.ts src/api/trashStore.test.ts
git commit -m "feat(trash): IndexedDB store for entries and payloads"
```

---

## Task 5: `src/api/trashStore.ts` — Verdrängung beim Schreiben, Quota-Retry

**Files:**
- Modify: `src/api/trashStore.ts`
- Test: `src/api/trashStore.test.ts`

- [ ] **Step 1: Write the failing test**

Append to `src/api/trashStore.test.ts`:

```ts
import { commitEntry, TrashTooLargeError } from './trashStore'

const MB = 1024 * 1024
const DAY = 24 * 60 * 60 * 1000

function bigEntry(id: string, deletedAt: number, bytes: number) {
  const e = entry(id, deletedAt)
  return { ...e, meta: { ...e.meta, bytes } }
}

describe('commitEntry', () => {
  const OPTS = { now: 100 * DAY, retentionDays: 30, maxMB: 200 }

  it('stores the entry and evicts what no longer fits', async () => {
    await putEntry(bigEntry('oldest', 100 * DAY - 3 * DAY, 150 * MB))
    await commitEntry(bigEntry('fresh', 100 * DAY, 100 * MB), OPTS)
    expect((await listEntries()).map((m) => m.id)).toEqual(['fresh'])
    expect(await readPayload('oldest')).toBeNull()
  })

  it('drops expired entries even when the new one is tiny', async () => {
    await putEntry(bigEntry('expired', 100 * DAY - 40 * DAY, 1 * MB))
    await commitEntry(bigEntry('fresh', 100 * DAY, 1 * MB), OPTS)
    expect((await listEntries()).map((m) => m.id)).toEqual(['fresh'])
  })

  it('rejects an entry that exceeds the cap on its own, and stores nothing', async () => {
    await expect(commitEntry(bigEntry('huge', 100 * DAY, 300 * MB), OPTS))
      .rejects.toBeInstanceOf(TrashTooLargeError)
    expect(await listEntries()).toEqual([])
  })

  // The write is injected rather than faking IDB internals: what matters is that
  // a quota failure triggers an aggressive eviction and exactly one more attempt.
  it('retries once after a quota error, then succeeds', async () => {
    await putEntry(bigEntry('a', 100 * DAY - 3 * DAY, 10 * MB))
    await putEntry(bigEntry('b', 100 * DAY - 2 * DAY, 10 * MB))

    let attempts = 0
    const write = async () => {
      attempts += 1
      if (attempts === 1) {
        const err = new Error('quota') as Error & { name: string }
        err.name = 'QuotaExceededError'
        throw err
      }
    }
    await commitEntry(bigEntry('c', 100 * DAY, 1 * MB), OPTS, write)
    expect(attempts).toBe(2)
  })

  it('gives up after the second quota failure', async () => {
    const write = async () => {
      const err = new Error('quota') as Error & { name: string }
      err.name = 'QuotaExceededError'
      throw err
    }
    await expect(commitEntry(bigEntry('c', 100 * DAY, 1 * MB), OPTS, write)).rejects.toThrow('quota')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/api/trashStore.test.ts`
Expected: FAIL — `commitEntry is not a function`.

- [ ] **Step 3: Write minimal implementation**

Append to `src/api/trashStore.ts` (and extend the import from `./trash`):

```ts
import { planEviction, exceedsTrashCap, sumBytes, type EvictionOptions } from './trash';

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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/api/trashStore.test.ts`
Expected: PASS, 13 tests.

- [ ] **Step 5: Lint and type check**

Run: `npm run lint && npx tsc --noEmit -p tsconfig.app.json`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/api/trashStore.ts src/api/trashStore.test.ts
git commit -m "feat(trash): enforce size cap and retry once on quota errors"
```

---

## Task 6: Settings in `AppSettings`

**Files:**
- Modify: `src/context/UIContext.tsx:88-160`, `src/context/UIContext.tsx:243`

- [ ] **Step 1: Add the three fields to the interface**

In `src/context/UIContext.tsx`, directly after the `dbBackupBeforeDelete` field (around line 96), insert:

```ts
  /** When on, deleted objects and deleted history rows are kept in an IndexedDB
   *  trash bin so they can be restored from the TrashModal. On by default. */
  trashEnabled: boolean;
  /** Trash entries older than this are dropped on app start and after every
   *  write. */
  trashRetentionDays: number;
  /** Upper bound for the summed payload size of all trash entries. */
  trashMaxMB: number;
```

- [ ] **Step 2: Add the defaults**

In `getDefaultAppSettings()`, directly after `dbBackupBeforeDelete: true,`:

```ts
    trashEnabled: true,
    trashRetentionDays: 30,
    trashMaxMB: 200,
```

- [ ] **Step 3: Add the parse fallbacks**

In `loadAppSettings()`, next to the existing `dbBackupBeforeDelete: parsed.dbBackupBeforeDelete !== false,` line (around line 243):

```ts
      trashEnabled: parsed.trashEnabled !== false,
      trashRetentionDays: Number.isFinite(parsed.trashRetentionDays) && parsed.trashRetentionDays > 0
        ? Math.floor(parsed.trashRetentionDays) : 30,
      trashMaxMB: Number.isFinite(parsed.trashMaxMB) && parsed.trashMaxMB > 0
        ? Math.floor(parsed.trashMaxMB) : 200,
```

- [ ] **Step 4: Type check**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: no output.

- [ ] **Step 5: Run the settings tests**

Run: `npx vitest run src/context/UIContext.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/context/UIContext.tsx
git commit -m "feat(trash): add trashEnabled, retention and size settings"
```

---

## Task 7: `src/hooks/useTrash.ts` — React-Anbindung

**Files:**
- Create: `src/hooks/useTrash.ts`
- Modify: `src/hooks/queryKeys.ts`

- [ ] **Step 1: Add the query key**

In `src/hooks/queryKeys.ts`, inside the `queryKeys` object after the `scripts` block, add:

```ts
  trash: {
    root: ['trash'] as const,
    list: ['trash', 'list'] as const,
  },
```

- [ ] **Step 2: Create the hook**

Create `src/hooks/useTrash.ts`:

```ts
import { useCallback, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  commitEntry, listEntries, readPayload, deleteEntries, clearTrash, markRestored,
} from '../api/trashStore';
import {
  buildObjectsEntry, buildHistoryEntry, planEviction, sumBytes,
  type BuildObjectsEntryInput, type BuildHistoryEntryInput, type TrashPayload,
} from '../api/trash';
import { useAppSettingsContext } from '../context/UIContext';
import { queryKeys } from './queryKeys';

export function useTrash() {
  const queryClient = useQueryClient();
  const { appSettings } = useAppSettingsContext();

  const evictionOpts = useMemo(() => ({
    now: Date.now(),
    retentionDays: appSettings.trashRetentionDays,
    maxMB: appSettings.trashMaxMB,
  }), [appSettings.trashRetentionDays, appSettings.trashMaxMB]);

  const entriesQuery = useQuery({
    queryKey: queryKeys.trash.list,
    queryFn: listEntries,
    staleTime: 0,
  });

  const invalidate = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: queryKeys.trash.root });
  }, [queryClient]);

  const writeObjects = useCallback(async (input: BuildObjectsEntryInput) => {
    if (!appSettings.trashEnabled) return;
    if (Object.keys(input.objects).length === 0) return;
    await commitEntry(buildObjectsEntry(input), { ...evictionOpts, now: Date.now() });
    invalidate();
  }, [appSettings.trashEnabled, evictionOpts, invalidate]);

  const writeHistory = useCallback(async (input: BuildHistoryEntryInput) => {
    await commitEntry(buildHistoryEntry(input), { ...evictionOpts, now: Date.now() });
    invalidate();
  }, [evictionOpts, invalidate]);

  const removeEntry = useMutation({
    mutationFn: (id: string) => deleteEntries([id]),
    onSuccess: invalidate,
  });

  const empty = useMutation({
    mutationFn: () => clearTrash(),
    onSuccess: invalidate,
  });

  const setRestored = useCallback(async (id: string) => {
    await markRestored(id, Date.now());
    invalidate();
  }, [invalidate]);

  /** Drops what is past the retention age or over the size cap. Called once on
   *  mount from App.tsx, so a browser that sat closed for months cleans up. */
  const sweep = useCallback(async () => {
    const metas = await listEntries();
    const drop = planEviction(metas, { ...evictionOpts, now: Date.now() });
    if (drop.length === 0) return;
    await deleteEntries(drop);
    invalidate();
  }, [evictionOpts, invalidate]);

  const entries = entriesQuery.data ?? [];

  return {
    entries,
    isLoading: entriesQuery.isLoading,
    totalBytes: sumBytes(entries),
    writeObjects,
    writeHistory,
    readPayload: readPayload as (id: string) => Promise<TrashPayload | null>,
    removeEntry,
    empty,
    setRestored,
    sweep,
  };
}
```

- [ ] **Step 3: Type check**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add src/hooks/useTrash.ts src/hooks/queryKeys.ts
git commit -m "feat(trash): useTrash hook over the IndexedDB store"
```

---

## Task 8: Objekt-Löschen schreibt in den Papierkorb

**Files:**
- Modify: `src/hooks/useObjectMutations.ts:157-197`
- Test: `src/hooks/useObjectMutations.test.tsx`

Snapshot in `onMutate` (der Body liegt im `allObjects`-Cache), Schreiben erst in `onSuccess` — ein fehlgeschlagenes DELETE darf keinen Eintrag hinterlassen.

- [ ] **Step 1: Write the failing test**

Append to `src/hooks/useObjectMutations.test.tsx`:

```ts
import { useDeleteObject, useDeleteObjectsMany } from './useObjectMutations'
import type { IoBrokerObject } from '../types/iobroker'

vi.mock('./useTrash', () => ({
  useTrash: () => ({ writeObjects: mockWriteObjects }),
}))

const mockWriteObjects = vi.fn(async () => {})

const OBJ_A = { _id: 'test.0.a', type: 'state', common: { name: 'A' }, native: {} } as IoBrokerObject
const OBJ_B = { _id: 'test.0.b', type: 'state', common: { name: 'B' }, native: {} } as IoBrokerObject

describe('delete mutations — trash capture', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQueryClient()
    qc.setQueryData(queryKeys.objects.all, { 'test.0.a': OBJ_A, 'test.0.b': OBJ_B })
    vi.clearAllMocks()
  })

  it('writes one trash entry with the object body on success', async () => {
    const { deleteObject } = await import('../api/iobroker')
    ;(deleteObject as ReturnType<typeof vi.fn>).mockResolvedValue(undefined)

    const { result } = renderHook(() => useDeleteObject(), { wrapper: makeWrapper(qc) })
    await act(async () => { await result.current.mutateAsync('test.0.a') })

    await waitFor(() => expect(mockWriteObjects).toHaveBeenCalledTimes(1))
    expect(mockWriteObjects).toHaveBeenCalledWith({
      objects: { 'test.0.a': OBJ_A },
      source: 'row',
    })
  })

  it('writes nothing when the delete fails', async () => {
    const { deleteObject } = await import('../api/iobroker')
    ;(deleteObject as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('boom'))

    const { result } = renderHook(() => useDeleteObject(), { wrapper: makeWrapper(qc) })
    await act(async () => {
      await result.current.mutateAsync('test.0.a').catch(() => {})
    })

    expect(mockWriteObjects).not.toHaveBeenCalled()
  })

  it('useDeleteObjectsMany writes exactly one entry for N ids', async () => {
    const { deleteObjectsMany } = await import('../api/iobroker')
    ;(deleteObjectsMany as ReturnType<typeof vi.fn>).mockResolvedValue(undefined)

    const { result } = renderHook(() => useDeleteObjectsMany(), { wrapper: makeWrapper(qc) })
    await act(async () => { await result.current.mutateAsync({ ids: ['test.0.a', 'test.0.b'] }) })

    await waitFor(() => expect(mockWriteObjects).toHaveBeenCalledTimes(1))
    expect(mockWriteObjects).toHaveBeenCalledWith({
      objects: { 'test.0.a': OBJ_A, 'test.0.b': OBJ_B },
      source: 'multi',
    })
  })
})
```

Extend the existing `vi.mock('../api/iobroker', …)` factory at the top of the file so it also stubs the delete calls:

```ts
    deleteObject: vi.fn(),
    deleteObjectsMany: vi.fn(),
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/hooks/useObjectMutations.test.tsx`
Expected: FAIL — `useDeleteObjectsMany is not a function` and the capture assertions fail.

- [ ] **Step 3: Add the shared snapshot helper and rewrite the delete mutations**

In `src/hooks/useObjectMutations.ts`, add the import:

```ts
import { useTrash } from './useTrash';
```

Then replace `useDeleteObject` and `useDeleteSubtree` (lines 157–197) with:

```ts
/** Reads the object bodies out of the cached `allObjects` map. The delete
 *  endpoint returns nothing, so the snapshot has to be taken before the call. */
function snapshotObjects(
  queryClient: ReturnType<typeof useQueryClient>,
  ids: string[],
): Record<string, IoBrokerObject> {
  const all = queryClient.getQueryData<Record<string, IoBrokerObject>>(queryKeys.objects.all) ?? {};
  const out: Record<string, IoBrokerObject> = {};
  for (const id of ids) {
    if (Object.prototype.hasOwnProperty.call(all, id)) out[id] = all[id];
  }
  return out;
}

function dropFromObjectCaches(
  queryClient: ReturnType<typeof useQueryClient>,
  ids: Set<string>,
) {
  queryClient.setQueriesData(
    { queryKey: queryKeys.objects.root },
    (old: Record<string, IoBrokerObject> | undefined) => {
      if (!old) return old;
      let touched = false;
      const next = { ...old };
      for (const id of ids) {
        if (id in next) { delete next[id]; touched = true; }
      }
      return touched ? next : old;
    }
  );
}

export function useDeleteObject() {
  const queryClient = useQueryClient();
  const { writeObjects } = useTrash();
  return useMutation({
    mutationFn: (id: string) => deleteObject(id),
    onMutate: (id: string) => ({ snapshot: snapshotObjects(queryClient, [id]) }),
    // Written only after the delete succeeded — a trash entry for an object that
    // is still live would offer a restore that does nothing.
    onSuccess: async (_data, id, ctx) => {
      await writeObjects({ objects: ctx?.snapshot ?? {}, source: 'row' });
      dropFromObjectCaches(queryClient, new Set([id]));
    },
  });
}

/** Deletes a checked set in one mutation. Exists so the trash holds one entry
 *  for the whole batch instead of one per id. */
export function useDeleteObjectsMany() {
  const queryClient = useQueryClient();
  const { writeObjects } = useTrash();
  return useMutation({
    mutationFn: ({ ids }: { ids: string[] }) => deleteObjectsMany(ids),
    onMutate: ({ ids }: { ids: string[] }) => ({ snapshot: snapshotObjects(queryClient, ids) }),
    onSuccess: async (_data, { ids }, ctx) => {
      await writeObjects({ objects: ctx?.snapshot ?? {}, source: 'multi' });
      dropFromObjectCaches(queryClient, new Set(ids));
    },
  });
}

export function useDeleteSubtree() {
  const queryClient = useQueryClient();
  const { writeObjects } = useTrash();
  return useMutation({
    mutationFn: ({ id, allObjects }: { id: string; allObjects: Record<string, IoBrokerObject> }) => {
      const prefix = id + '.';
      const ids = Object.keys(allObjects).filter(k => k === id || k.startsWith(prefix));
      return deleteObjectsMany(ids.length > 0 ? ids : [id]);
    },
    onMutate: ({ id, allObjects }: { id: string; allObjects: Record<string, IoBrokerObject> }) => {
      const prefix = id + '.';
      const ids = Object.keys(allObjects).filter(k => k === id || k.startsWith(prefix));
      return { snapshot: snapshotObjects(queryClient, ids.length > 0 ? ids : [id]) };
    },
    onSuccess: async (_data, { id, allObjects }, ctx) => {
      await writeObjects({ objects: ctx?.snapshot ?? {}, source: 'subtree', subject: id });
      const prefix = id + '.';
      const idsToRemove = new Set(Object.keys(allObjects).filter(k => k === id || k.startsWith(prefix)));
      idsToRemove.add(id);
      dropFromObjectCaches(queryClient, idsToRemove);
    },
  });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/hooks/useObjectMutations.test.tsx`
Expected: PASS.

- [ ] **Step 5: Export the new hook from the barrel**

`src/hooks/useStates.ts` re-exports `./useObjectMutations` with `export *`, so `useDeleteObjectsMany` is already reachable. Verify:

Run: `grep -n "export \*" src/hooks/useStates.ts`
Expected: `export * from './useObjectMutations';` — no change needed.

- [ ] **Step 6: Type check and commit**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: no output.

```bash
git add src/hooks/useObjectMutations.ts src/hooks/useObjectMutations.test.tsx
git commit -m "feat(trash): capture deleted objects in the delete mutations"
```

---

## Task 9: Multi-Delete auf den neuen Hook umstellen

**Files:**
- Modify: `src/components/statelist/StateList.tsx:175`, `src/components/statelist/StateList.tsx:558-565`

Ohne diese Umstellung erzeugt das Löschen von 40 markierten Zeilen 40 einzelne Papierkorb-Einträge.

- [ ] **Step 1: Import and instantiate the new hook**

In the `useStates` import at `src/components/statelist/StateList.tsx:4`, add `useDeleteObjectsMany` to the import list.

Next to `const deleteObject = useDeleteObject();` (line 175), add:

```ts
  const deleteObjectsMany = useDeleteObjectsMany();
```

- [ ] **Step 2: Rewrite handleDeleteAll**

Replace `handleDeleteAll` (lines 558–565) with:

```ts
  function handleDeleteAll(ids: string[]) {
    deleteObjectsMany.mutate({ ids }, {
      onSuccess: () => {
        setCheckedIds((prev) => { const next = new Set(prev); ids.forEach((id) => next.delete(id)); return next; });
        showToast(isEn ? `${ids.length} datapoints deleted` : `${ids.length} Datenpunkte gelöscht`, 'success');
      },
      onError: (err) => showToast((isEn ? 'Delete failed: ' : 'Löschen fehlgeschlagen: ') + String(err)),
    });
  }
```

- [ ] **Step 3: Type check**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: no output.

- [ ] **Step 4: Manual smoke test**

Run: `npm run dev`, open the app, check three rows, delete them via the batch bar. Expected: one success toast, three rows gone.

- [ ] **Step 5: Commit**

```bash
git add src/components/statelist/StateList.tsx
git commit -m "refactor(statelist): delete checked rows through one mutation"
```

---

## Task 10: Enum-Löschen schreibt in den Papierkorb

**Files:**
- Modify: `src/hooks/useEnumMutations.ts:185-200`

- [ ] **Step 1: Add the imports**

At the top of `src/hooks/useEnumMutations.ts`, after the existing `import { queryKeys } from './queryKeys';`:

```ts
import { useTrash } from './useTrash';
import type { IoBrokerObject } from '../types/iobroker';
```

- [ ] **Step 2: Replace useDeleteEnum**

`useDeleteEnum` currently has only an `onSettled`. Replace the whole function with:

```ts
export function useDeleteEnum() {
  const queryClient = useQueryClient();
  const { writeObjects } = useTrash();
  return useMutation({
    mutationFn: (enumId: string) => deleteObject(enumId),
    onMutate: (enumId: string) => {
      const all = queryClient.getQueryData<Record<string, IoBrokerObject>>(queryKeys.objects.all) ?? {};
      const obj = Object.prototype.hasOwnProperty.call(all, enumId) ? all[enumId] : undefined;
      return { snapshot: obj ? { [enumId]: obj } : {} };
    },
    // Written only after the delete succeeded, same rule as the object deletes.
    onSuccess: async (_data, _enumId, ctx) => {
      await writeObjects({ objects: ctx?.snapshot ?? {}, source: 'enum' });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.roomEnums });
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.functionEnums });
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.roomMap });
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.functionMap });
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.roomDirect });
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.functionDirect });
      queryClient.invalidateQueries({ queryKey: queryKeys.objects.all });
    },
  });
}
```

- [ ] **Step 3: Type check**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: no output.

- [ ] **Step 4: Run the suite**

Run: `npm test`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/useEnumMutations.ts
git commit -m "feat(trash): capture deleted enums"
```

---

## Task 11: `useDbBackup.emit()` schreibt in beide Senken

**Files:**
- Modify: `src/hooks/useDbBackup.ts:59-136`, plus the four export functions

Die Rows werden weiterhin genau einmal gelesen. `emit` wird asynchron, weil der IndexedDB-Schreibvorgang awaited werden muss; alle vier Aufrufer stehen bereits in einem `try`, dessen `catch` daraus `{ ok:false, error }` macht — genau das gewünschte "Senken-Fehler bricht das Löschen ab".

- [ ] **Step 1: Extend the outcome type and the args**

In `src/hooks/useDbBackup.ts`, replace the `ExportOutcome` type (line 59) with:

```ts
export type ExportOutcome =
  | { ok: true; rows: number; truncated: boolean }
  | { ok: false; needsCapDecision: true; total: number; cap: number }
  | { ok: false; needsTrashCapDecision: true; estimatedBytes: number; capMB: number }
  | { ok: false; error: string };
```

Add a shared sink type above the args interfaces:

```ts
/** Which sinks this export feeds. Defaults to download-only, so the manual
 *  export button keeps working regardless of the delete-guard settings. */
export interface ExportSinks {
  download?: boolean;
  trash?: boolean;
}
```

Add `sinks?: ExportSinks;` to `ExportNamedArgs`, `ExportAllTablesArgs`, `ExportOrphanArgs` and `ExportRowsArgs`.

Add `acceptTrashCap?: boolean;` to the same four interfaces — set once the user confirmed the "too large for the trash" prompt; the export then proceeds with the download sink only.

- [ ] **Step 2: Extend the hook Options**

Replace the `Options` interface (line 96) with:

```ts
interface Options {
  /** Injected so tests can capture the payload instead of hitting the DOM. */
  onDownload?: (filename: string, text: string) => void;
  /** Injected so tests can observe the trash sink without IndexedDB. */
  onTrashWrite?: (input: BuildHistoryEntryInput) => Promise<void>;
  /** Host label recorded in the dump for provenance. */
  host?: string;
  /** Size cap for one trash entry, in MB. */
  trashMaxMB?: number;
}
```

with the imports:

```ts
import { useTrash } from './useTrash';
import { estimateHistoryBytes, exceedsTrashCap, type BuildHistoryEntryInput, type TrashSource } from '../api/trash';
```

- [ ] **Step 3: Rewrite emit**

Replace `emit` (lines 123–136) with:

```ts
  const trash = useTrash();
  const trashWrite = opts.onTrashWrite ?? trash.writeHistory;
  const trashMaxMB = opts.trashMaxMB ?? 200;

  const emit = useCallback(
    async (
      trigger: DumpTrigger,
      subject: string,
      truncated: boolean,
      series: DumpSeriesInput[],
      sinks: ExportSinks = { download: true },
    ) => {
      setProgress({ phase: 'writing', done: 1, total: 1 });
      const dump = buildDump({
        trigger,
        truncated,
        createdAt: Date.now(),
        source: { db: 'iobroker', host },
        series,
      });
      if (sinks.download) {
        download(dumpFilename(trigger, subject, new Date()), serializeDump(dump));
      }
      // 'manual' is an export, not a delete — it must never create a trash entry,
      // and it is the one DumpTrigger with no TrashSource counterpart.
      if (sinks.trash && trigger !== 'manual') {
        // Throws on failure — the caller's catch turns that into ok:false, which
        // aborts the delete. An enabled sink that silently drops data is worse
        // than no trash at all.
        await trashWrite({ dump, source: trigger as TrashSource, subject });
      }
    },
    [download, host, trashWrite],
  );
```

`trashMaxMB` is consumed in the next step; leave it declared here.

- [ ] **Step 4: Await emit and add the trash cap pre-check in the four exports**

In `exportNamed`, after the existing `DB_DUMP_MAX_ROWS` check (line 145–147), insert:

```ts
        const wantsTrash = args.sinks?.trash === true && !args.acceptTrashCap;
        if (wantsTrash) {
          const estimated = estimateHistoryBytes(Math.min(total, DB_DUMP_MAX_ROWS));
          if (exceedsTrashCap(estimated, trashMaxMB)) {
            return { ok: false, needsTrashCapDecision: true, estimatedBytes: estimated, capMB: trashMaxMB };
          }
        }
```

and change the `emit(...)` call to:

```ts
        await emit(args.trigger, args.id, truncated, [{
          kind: 'named',
          id: args.id,
          table: tsTableForType(args.type) as DumpTable,
          type: String(args.type),
          rows,
        }], { download: args.sinks?.download ?? true, trash: (args.sinks?.trash ?? false) && !args.acceptTrashCap });
```

In `exportOrphan`, after its cap check (lines 185–187), insert the same pre-check with `args.count`:

```ts
        const wantsTrash = args.sinks?.trash === true && !args.acceptTrashCap;
        if (wantsTrash) {
          const estimated = estimateHistoryBytes(Math.min(args.count, DB_DUMP_MAX_ROWS));
          if (exceedsTrashCap(estimated, trashMaxMB)) {
            return { ok: false, needsTrashCapDecision: true, estimatedBytes: estimated, capMB: trashMaxMB };
          }
        }
```

and change its emit to `await emit(args.trigger ?? 'orphan-delete', \`${args.table}-${args.dbId}\`, truncated, [...], { download: args.sinks?.download ?? true, trash: (args.sinks?.trash ?? false) && !args.acceptTrashCap });`.

In `exportAllTables`, after its cap check (lines 228–230), insert the same pre-check with `total`, and change its emit the same way (subject `args.id`).

In `exportRows`, replace the body's emit block with:

```ts
        const wantsTrash = args.sinks?.trash === true && !args.acceptTrashCap;
        if (wantsTrash) {
          const estimated = estimateHistoryBytes(args.rows.length);
          if (exceedsTrashCap(estimated, trashMaxMB)) {
            return { ok: false, needsTrashCapDecision: true, estimatedBytes: estimated, capMB: trashMaxMB };
          }
        }
        await emit(args.trigger, args.id, false, [{
          kind: 'named',
          id: args.id,
          table: tsTableForType(args.type) as DumpTable,
          type: String(args.type),
          rows: args.rows,
        }], { download: args.sinks?.download ?? true, trash: (args.sinks?.trash ?? false) && !args.acceptTrashCap });
```

Add `trashMaxMB` and `emit` to the `useCallback` dependency arrays of all four functions.

- [ ] **Step 5: Type check**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: no output.

- [ ] **Step 6: Run the suite**

Run: `npm test`
Expected: all pass — `DbBackupModal` uses only `prepareRestore`/`runRestore` and is unaffected.

- [ ] **Step 7: Commit**

```bash
git add src/hooks/useDbBackup.ts
git commit -m "feat(trash): route history dumps through download and trash sinks"
```

---

## Task 12: Gemeinsamer Dialog für den Papierkorb-Cap

**Files:**
- Create: `src/components/modals/TrashCapDialog.tsx`

Wird von drei Modalen benutzt; deshalb einmal geschrieben statt dreimal kopiert.

- [ ] **Step 1: Create the component**

```tsx
import ConfirmDialog from './ConfirmDialog';

interface Props {
  estimatedBytes: number;
  capMB: number;
  /** Deletes anyway, without writing a trash entry. */
  onProceed: () => void;
  onCancel: () => void;
  language: 'en' | 'de';
}

function mb(bytes: number): string {
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

export default function TrashCapDialog({ estimatedBytes, capMB, onProceed, onCancel, language }: Props) {
  const isEn = language === 'en';
  return (
    <ConfirmDialog
      language={language}
      title={isEn ? 'Too large for the trash' : 'Zu groß für den Papierkorb'}
      message={isEn
        ? `This delete would store about ${mb(estimatedBytes)} in the trash, over the ${capMB} MB limit.`
        : `Diese Löschung würde etwa ${mb(estimatedBytes)} im Papierkorb ablegen — mehr als das Limit von ${capMB} MB.`}
      description={isEn
        ? 'You can delete anyway; no trash entry will be created and the data cannot be restored from the app.'
        : 'Du kannst trotzdem löschen; es wird kein Papierkorb-Eintrag angelegt und die Daten sind aus der App nicht wiederherstellbar.'}
      confirmLabel={isEn ? 'Delete without trash entry' : 'Ohne Papierkorb löschen'}
      onConfirm={onProceed}
      onCancel={onCancel}
    />
  );
}
```

- [ ] **Step 2: Type check and commit**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: no output.

```bash
git add src/components/modals/TrashCapDialog.tsx
git commit -m "feat(trash): shared dialog for the trash size cap decision"
```

---

## Task 13: DB-Modale an die zweite Senke anschließen

**Files:**
- Modify: `src/components/modals/DbOverviewModal.tsx:165-195`
- Modify: `src/components/modals/DpValuesModal.tsx:130-150`, `src/components/modals/DpValuesModal.tsx:229-243`
- Modify: `src/components/modals/OrphanValuesModal.tsx:105-125`

- [ ] **Step 1: DbOverviewModal — gate, sinks and the new prompt state**

Add the import:

```tsx
import TrashCapDialog from './TrashCapDialog';
```

Next to the existing `capPrompt` state, add:

```tsx
  const [trashCapPrompt, setTrashCapPrompt] = useState<{ estimatedBytes: number; capMB: number } | null>(null);
```

Change the signature of `handleDeleteConfirm` to `async function handleDeleteConfirm(acceptCap = false, acceptTrashCap = false)`.

Replace the gate line `if (appSettings.dbBackupBeforeDelete) {` with:

```tsx
      if (appSettings.dbBackupBeforeDelete || appSettings.trashEnabled) {
        const sinks = { download: appSettings.dbBackupBeforeDelete, trash: appSettings.trashEnabled };
```

Add `sinks, acceptTrashCap` to both `backup.exportAllTables({…})` and `backup.exportNamed({…})` argument objects, and pass `trashMaxMB: appSettings.trashMaxMB` to the `useDbBackup(…)` call at line 64:

```tsx
  const backup = useDbBackup({ trashMaxMB: appSettings.trashMaxMB });
```

Extend the `if (!res.ok)` branch, before the existing `needsCapDecision` check:

```tsx
          if ('needsTrashCapDecision' in res) {
            setTrashCapPrompt({ estimatedBytes: res.estimatedBytes, capMB: res.capMB });
            return;
          }
```

Render the dialog next to the existing cap prompt:

```tsx
      {trashCapPrompt && (
        <TrashCapDialog
          estimatedBytes={trashCapPrompt.estimatedBytes}
          capMB={trashCapPrompt.capMB}
          language={language}
          onCancel={() => { setTrashCapPrompt(null); setDeleting(false); }}
          onProceed={() => { setTrashCapPrompt(null); void handleDeleteConfirm(false, true); }}
        />
      )}
```

- [ ] **Step 2: DpValuesModal — purge path**

Same four edits in `purgeOld`: import `TrashCapDialog`, add `const [trashCapPrompt, setTrashCapPrompt] = useState<{ estimatedBytes: number; capMB: number } | null>(null);`, change the signature to `async function purgeOld(acceptCap = false, acceptTrashCap = false)`, replace the gate with:

```tsx
      if (appSettings.dbBackupBeforeDelete || appSettings.trashEnabled) {
        const sinks = { download: appSettings.dbBackupBeforeDelete, trash: appSettings.trashEnabled };
        const res = await backup.exportNamed({
          id, type, trigger: 'purge', startTs: null, endTs: purgeCutoff, acceptCap, sinks, acceptTrashCap,
        });
        if (!res.ok) {
          if ('needsTrashCapDecision' in res) {
            setTrashCapPrompt({ estimatedBytes: res.estimatedBytes, capMB: res.capMB });
            return;
          }
          if ('needsCapDecision' in res) {
            setCapPrompt({ total: res.total, cap: res.cap, action: 'purge' });
            return;
          }
          showToast(
            isEn ? `Backup failed, nothing deleted: ${res.error}` : `Backup fehlgeschlagen, nichts gelöscht: ${res.error}`,
            'error',
          );
          return;
        }
      }
```

Pass `trashMaxMB` to `useDbBackup` at line 34 and render `TrashCapDialog` with `onProceed={() => { setTrashCapPrompt(null); void purgeOld(false, true); }}` and `onCancel={() => { setTrashCapPrompt(null); setPurging(false); }}`.

- [ ] **Step 3: DpValuesModal — dedupe path**

Change `async function runDedupe()` to `async function runDedupe(acceptTrashCap = false)` and replace its gate block with:

```tsx
      if ((appSettings.dbBackupBeforeDelete || appSettings.trashEnabled) && dedupeRows && dedupeRows.length > 0) {
        // No row cap prompt here: the rows are already in memory from the scan, so
        // there is nothing left to fetch and nothing to truncate.
        const res = await backup.exportRows({
          id, type, trigger: 'dedupe', rows: dedupeRows,
          sinks: { download: appSettings.dbBackupBeforeDelete, trash: appSettings.trashEnabled },
          acceptTrashCap,
        });
        if (!res.ok) {
          if ('needsTrashCapDecision' in res) {
            setTrashCapPrompt({ estimatedBytes: res.estimatedBytes, capMB: res.capMB });
            return;
          }
          showToast(
            isEn
              ? `Backup failed, nothing deleted: ${'error' in res ? res.error : ''}`
              : `Backup fehlgeschlagen, nichts gelöscht: ${'error' in res ? res.error : ''}`,
            'error',
          );
          return;
        }
      }
```

The `TrashCapDialog` in this modal now serves two callers. Track which one:

```tsx
  const [trashCapPrompt, setTrashCapPrompt] = useState<{ estimatedBytes: number; capMB: number; action: 'purge' | 'dedupe' } | null>(null);
```

Set `action: 'purge'` / `action: 'dedupe'` at the two call sites and branch in `onProceed`:

```tsx
          onProceed={() => {
            const action = trashCapPrompt.action;
            setTrashCapPrompt(null);
            if (action === 'purge') void purgeOld(false, true);
            else void runDedupe(true);
          }}
          onCancel={() => { setTrashCapPrompt(null); setPurging(false); setDeduping(false); }}
```

- [ ] **Step 4: OrphanValuesModal**

Same shape as Step 1: import `TrashCapDialog`, add the `trashCapPrompt` state, change the signature to `async function handleDeleteConfirm(acceptCap = false, acceptTrashCap = false)`, replace the gate with `if (appSettings.dbBackupBeforeDelete || appSettings.trashEnabled) {`, add `sinks: { download: appSettings.dbBackupBeforeDelete, trash: appSettings.trashEnabled }, acceptTrashCap` to the `backup.exportOrphan({…})` args, add the `needsTrashCapDecision` branch before the `needsCapDecision` branch, pass `trashMaxMB: appSettings.trashMaxMB` to `useDbBackup(…)` at line 37, and render the dialog with `onProceed={() => { setTrashCapPrompt(null); void handleDeleteConfirm(false, true); }}` and `onCancel={() => { setTrashCapPrompt(null); setDeleting(false); }}`.

- [ ] **Step 5: Type check and lint**

Run: `npx tsc --noEmit -p tsconfig.app.json && npm run lint`
Expected: no errors.

- [ ] **Step 6: Manual smoke test**

Run: `npm run dev`. In Settings turn off "Back up database values before deleting" and leave the trash on. Purge a small datapoint. Expected: no file download, one new trash entry after Task 15 lands (for now, verify via DevTools → Application → IndexedDB → `iobroker-explorer-trash`).

- [ ] **Step 7: Commit**

```bash
git add src/components/modals/DbOverviewModal.tsx src/components/modals/DpValuesModal.tsx src/components/modals/OrphanValuesModal.tsx
git commit -m "feat(trash): feed history deletes into the trash sink"
```

---

## Task 14: `TrashModal` — Liste

**Files:**
- Create: `src/components/modals/TrashModal.tsx`

- [ ] **Step 1: Create the modal with the listing only**

```tsx
import { useMemo, useState } from 'react';
import { X, Archive, Database, FileJson, RotateCcw, Trash2, Download } from 'lucide-react';
import Modal from '../ui/Modal';
import { useTrash } from '../../hooks/useTrash';
import { useAppSettingsContext } from '../../context/UIContext';
import type { TrashEntryMeta, TrashKind } from '../../api/trash';

interface Props {
  onClose: () => void;
  language: 'en' | 'de';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatWhen(ts: number, isEn: boolean): string {
  return new Date(ts).toLocaleString(isEn ? 'en-GB' : 'de-DE');
}

export default function TrashModal({ onClose, language }: Props) {
  const isEn = language === 'en';
  const { appSettings } = useAppSettingsContext();
  const { entries, isLoading, totalBytes } = useTrash();
  const [kindFilter, setKindFilter] = useState<TrashKind | 'all'>('all');

  const shown = useMemo(
    () => (kindFilter === 'all' ? entries : entries.filter((e) => e.kind === kindFilter)),
    [entries, kindFilter],
  );

  const capBytes = appSettings.trashMaxMB * 1024 * 1024;
  const fillPct = Math.min(100, Math.round((totalBytes / capBytes) * 100));

  return (
    <Modal onClose={onClose} panelClassName="w-full max-w-5xl max-h-[85vh] flex flex-col" titleId="trash-title">
      <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-700">
        <h2 id="trash-title" className="flex items-center gap-2 text-sm font-semibold text-gray-800 dark:text-gray-100">
          <Archive size={16} />
          {isEn ? 'Trash' : 'Papierkorb'}
        </h2>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200" aria-label={isEn ? 'Close' : 'Schließen'}>
          <X size={16} />
        </button>
      </div>

      <div className="flex items-center gap-2 px-5 py-2 border-b border-gray-200 dark:border-gray-700">
        {(['all', 'objects', 'history'] as const).map((k) => (
          <button
            key={k}
            onClick={() => setKindFilter(k)}
            className={`px-2 py-1 rounded text-xs ${kindFilter === k
              ? 'bg-blue-600 text-white'
              : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300'}`}
          >
            {k === 'all' ? (isEn ? 'All' : 'Alle') : k === 'objects' ? (isEn ? 'Objects' : 'Objekte') : 'History'}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-auto px-5 py-3">
        {isLoading ? (
          <p className="text-xs text-gray-400">{isEn ? 'Loading…' : 'Lädt…'}</p>
        ) : shown.length === 0 ? (
          <p className="text-xs text-gray-400">{isEn ? 'The trash is empty.' : 'Der Papierkorb ist leer.'}</p>
        ) : (
          <table className="w-full text-xs">
            <thead className="text-gray-500 dark:text-gray-400">
              <tr className="text-left">
                <th className="py-1 pr-3 font-medium">{isEn ? 'Deleted' : 'Gelöscht'}</th>
                <th className="py-1 pr-3 font-medium">{isEn ? 'Type' : 'Typ'}</th>
                <th className="py-1 pr-3 font-medium">{isEn ? 'Subject' : 'Bezeichnung'}</th>
                <th className="py-1 pr-3 font-medium">{isEn ? 'Source' : 'Quelle'}</th>
                <th className="py-1 pr-3 font-medium text-right">{isEn ? 'Count' : 'Anzahl'}</th>
                <th className="py-1 pr-3 font-medium text-right">{isEn ? 'Size' : 'Größe'}</th>
                <th className="py-1 pr-3 font-medium">Status</th>
                <th className="py-1 font-medium" />
              </tr>
            </thead>
            <tbody>
              {shown.map((e) => (
                <TrashRow key={e.id} meta={e} isEn={isEn} />
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="flex items-center justify-between gap-4 px-5 py-3 border-t border-gray-200 dark:border-gray-700">
        <div className="flex-1">
          <div className="h-1.5 rounded bg-gray-200 dark:bg-gray-700 overflow-hidden">
            <div className={`h-full ${fillPct > 90 ? 'bg-red-500' : 'bg-blue-500'}`} style={{ width: `${fillPct}%` }} />
          </div>
          <p className="mt-1 text-[11px] text-gray-400">
            {formatBytes(totalBytes)} / {appSettings.trashMaxMB} MB · {entries.length} {isEn ? 'entries' : 'Einträge'}
          </p>
        </div>
      </div>
    </Modal>
  );
}

function TrashRow({ meta, isEn }: { meta: TrashEntryMeta; isEn: boolean }) {
  return (
    <tr className="border-t border-gray-100 dark:border-gray-800">
      <td className="py-1.5 pr-3 whitespace-nowrap text-gray-500">{formatWhen(meta.deletedAt, isEn)}</td>
      <td className="py-1.5 pr-3">
        {meta.kind === 'objects' ? <FileJson size={13} /> : <Database size={13} />}
      </td>
      <td className="py-1.5 pr-3 font-mono text-gray-700 dark:text-gray-200">{meta.label}</td>
      <td className="py-1.5 pr-3 text-gray-500">{meta.source}</td>
      <td className="py-1.5 pr-3 text-right tabular-nums">{meta.itemCount}</td>
      <td className="py-1.5 pr-3 text-right tabular-nums">{formatBytes(meta.bytes)}</td>
      <td className="py-1.5 pr-3">
        {meta.restoredAt
          ? <span className="text-green-600 dark:text-green-400">{isEn ? 'restored' : 'wiederhergestellt'}</span>
          : null}
      </td>
      <td className="py-1.5 text-right whitespace-nowrap">
        <RotateCcw size={13} className="inline opacity-30" />
        <Download size={13} className="inline ml-2 opacity-30" />
        <Trash2 size={13} className="inline ml-2 opacity-30" />
      </td>
    </tr>
  );
}
```

Die drei Icons in der letzten Spalte sind in diesem Task noch inaktiv; Task 15 verdrahtet sie.

- [ ] **Step 2: Type check**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: no output.

- [ ] **Step 3: Commit**

```bash
git add src/components/modals/TrashModal.tsx
git commit -m "feat(trash): trash modal listing"
```

---

## Task 15: `TrashModal` — Restore, Export, Löschen

**Files:**
- Modify: `src/components/modals/TrashModal.tsx`

- [ ] **Step 1: Add the object restore path**

Add to the imports:

```tsx
import { usePutObject, useAllObjects } from '../../hooks/useStates';
import { useDbBackup } from '../../hooks/useDbBackup';
import { buildExportPayload } from '../../utils/exportSchema';
import { serializeDump } from '../../api/dbBackup';
import { useToast } from '../../context/ToastContext';
import ConfirmDialog from './ConfirmDialog';
```

Check the exact export names first:

Run: `grep -n "usePutObject\|export function useAllObjects" src/hooks/useObjectMutations.ts src/hooks/useObjectQueries.ts | head`
Expected: both exist; adjust the import if a name differs.

In `TrashModal`, add:

```tsx
  const { readPayload, removeEntry, empty, setRestored } = useTrash();
  const { data: allObjects } = useAllObjects();
  const putObject = usePutObject();
  const backup = useDbBackup();
  const { showToast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [conflict, setConflict] = useState<{ id: string; taken: string[]; total: number } | null>(null);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
```

and the restore functions:

```tsx
  async function restoreObjects(entryId: string, force: boolean) {
    const payload = await readPayload(entryId);
    if (!payload || payload.kind !== 'objects') return;
    const ids = Object.keys(payload.objects);
    const taken = ids.filter((id) => allObjects && id in allObjects);
    if (taken.length > 0 && !force) {
      setConflict({ id: entryId, taken, total: ids.length });
      return;
    }
    setBusyId(entryId);
    try {
      for (const id of ids) {
        await putObject.mutateAsync({ id, obj: payload.objects[id] });
      }
      await setRestored(entryId);
      showToast(isEn ? `${ids.length} objects restored` : `${ids.length} Objekte wiederhergestellt`, 'success');
    } catch (err) {
      showToast((isEn ? 'Restore failed: ' : 'Wiederherstellen fehlgeschlagen: ') + String(err), 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function restoreHistory(entryId: string) {
    const payload = await readPayload(entryId);
    if (!payload || payload.kind !== 'history') return;
    setBusyId(entryId);
    try {
      // Same path as the file-based restore in DbBackupModal: INSERT IGNORE, so
      // rows that came back on their own are never overwritten.
      const plan = await backup.prepareRestore(serializeDump(payload.dump));
      const blocked = plan.series.filter((s) => s.status !== 'ok');
      const report = await backup.runRestore(plan, plan.series.map((s) => s.index));
      await setRestored(entryId);
      const missingNote = blocked.length > 0
        ? (isEn
            ? ` — ${blocked.length} series skipped (datapoint missing or id reassigned); restore the object first`
            : ` — ${blocked.length} Serien übersprungen (Datenpunkt fehlt oder ID neu vergeben); zuerst das Objekt wiederherstellen`)
        : '';
      showToast(
        (isEn ? `${report.inserted} rows restored` : `${report.inserted} Zeilen wiederhergestellt`) + missingNote,
        blocked.length > 0 ? 'error' : 'success',
      );
    } catch (err) {
      showToast((isEn ? 'Restore failed: ' : 'Wiederherstellen fehlgeschlagen: ') + String(err), 'error');
    } finally {
      setBusyId(null);
    }
  }
```

Check `usePutObject`'s argument shape before writing the loop:

Run: `grep -n "export function usePutObject" -A8 src/hooks/useObjectMutations.ts`
Expected: a `mutationFn` taking `{ id, obj }` — adapt the call if the property names differ.

- [ ] **Step 2: Add the per-row JSON export**

```tsx
  function download(filename: string, text: string) {
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function exportEntry(meta: TrashEntryMeta) {
    const payload = await readPayload(meta.id);
    if (!payload) return;
    const stamp = new Date(meta.deletedAt).toISOString().slice(0, 10);
    if (payload.kind === 'objects') {
      const ids = Object.keys(payload.objects);
      download(
        `iobroker-trash-objects-${stamp}.json`,
        JSON.stringify(buildExportPayload(ids, payload.objects), null, 2),
      );
    } else {
      download(`iobroker-trash-history-${stamp}.json`, serializeDump(payload.dump));
    }
  }
```

- [ ] **Step 3: Wire the row actions**

Replace the placeholder action cell in `TrashRow` — pass the callbacks down:

```tsx
function TrashRow({ meta, isEn, busy, onRestore, onExport, onDelete }: {
  meta: TrashEntryMeta;
  isEn: boolean;
  busy: boolean;
  onRestore: () => void;
  onExport: () => void;
  onDelete: () => void;
}) {
```

and the cell:

```tsx
      <td className="py-1.5 text-right whitespace-nowrap">
        <button onClick={onRestore} disabled={busy} title={isEn ? 'Restore' : 'Wiederherstellen'}
          className="text-blue-600 hover:text-blue-800 disabled:opacity-40">
          <RotateCcw size={13} />
        </button>
        <button onClick={onExport} disabled={busy} title={isEn ? 'Export as JSON' : 'Als JSON exportieren'}
          className="ml-2 text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 disabled:opacity-40">
          <Download size={13} />
        </button>
        <button onClick={onDelete} disabled={busy} title={isEn ? 'Delete entry' : 'Eintrag löschen'}
          className="ml-2 text-red-500 hover:text-red-700 disabled:opacity-40">
          <Trash2 size={13} />
        </button>
      </td>
```

and in the table body:

```tsx
              {shown.map((e) => (
                <TrashRow
                  key={e.id}
                  meta={e}
                  isEn={isEn}
                  busy={busyId === e.id}
                  onRestore={() => (e.kind === 'objects' ? void restoreObjects(e.id, false) : void restoreHistory(e.id))}
                  onExport={() => void exportEntry(e)}
                  onDelete={() => removeEntry.mutate(e.id)}
                />
              ))}
```

Add the *belegt* badge to the status cell, computed in the parent and passed as a prop `taken: boolean`:

```tsx
        {meta.restoredAt
          ? <span className="text-green-600 dark:text-green-400">{isEn ? 'restored' : 'wiederhergestellt'}</span>
          : taken
            ? <span className="text-amber-600 dark:text-amber-400">{isEn ? 'id in use' : 'belegt'}</span>
            : <span className="text-gray-400">{isEn ? 'free' : 'frei'}</span>}
```

In the parent, compute it per entry (only meaningful for object entries):

```tsx
                  taken={e.kind === 'objects' && !!allObjects && idsOf(e).some((id) => id in allObjects)}
```

with a lookup that avoids reading payloads for the listing — the single-object label *is* the id, and multi-object entries always show *frei* until opened:

```tsx
  function idsOf(meta: TrashEntryMeta): string[] {
    return meta.kind === 'objects' && meta.itemCount === 1 ? [meta.label] : [];
  }
```

- [ ] **Step 4: Add the conflict and empty-trash dialogs**

Below the `</Modal>`-internal content, before the closing tag:

```tsx
      {conflict && (
        <ConfirmDialog
          language={language}
          title={isEn ? 'ID already exists' : 'ID existiert bereits'}
          message={conflict.total === 1
            ? (isEn ? `${conflict.taken[0]} exists again.` : `${conflict.taken[0]} existiert wieder.`)
            : (isEn
                ? `${conflict.taken.length} of ${conflict.total} IDs already exist.`
                : `${conflict.taken.length} von ${conflict.total} IDs existieren bereits.`)}
          description={isEn
            ? 'Restoring overwrites them with the stored version.'
            : 'Beim Wiederherstellen werden sie mit der gespeicherten Fassung überschrieben.'}
          confirmLabel={isEn ? 'Overwrite' : 'Überschreiben'}
          onConfirm={() => { const id = conflict.id; setConflict(null); void restoreObjects(id, true); }}
          onCancel={() => setConflict(null)}
        />
      )}
      {confirmEmpty && (
        <ConfirmDialog
          language={language}
          title={isEn ? 'Empty trash' : 'Papierkorb leeren'}
          message={isEn
            ? `${entries.length} entries will be removed permanently.`
            : `${entries.length} Einträge werden unwiderruflich entfernt.`}
          description={isEn ? 'Nothing will be deleted in ioBroker.' : 'In ioBroker wird nichts gelöscht.'}
          confirmLabel={isEn ? 'Empty' : 'Leeren'}
          onConfirm={() => { empty.mutate(); setConfirmEmpty(false); }}
          onCancel={() => setConfirmEmpty(false)}
        />
      )}
```

and the footer button next to the fill bar:

```tsx
        <button
          onClick={() => setConfirmEmpty(true)}
          disabled={entries.length === 0}
          className="px-2 py-1 rounded text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-40"
        >
          {isEn ? 'Empty trash' : 'Papierkorb leeren'}
        </button>
```

- [ ] **Step 5: Guard the shell against a mid-restore dismiss**

Change the `Modal` props:

```tsx
    <Modal
      onClose={onClose}
      panelClassName="w-full max-w-5xl max-h-[85vh] flex flex-col"
      closeOnEscape={busyId === null}
      closeOnBackdrop={busyId === null}
      titleId="trash-title"
    >
```

- [ ] **Step 6: Type check and lint**

Run: `npx tsc --noEmit -p tsconfig.app.json && npm run lint`
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add src/components/modals/TrashModal.tsx
git commit -m "feat(trash): restore, export and delete actions in the trash modal"
```

---

## Task 16: Einstieg über Toolbar und Command-Palette

**Files:**
- Modify: `src/hooks/useStateListModals.ts:33`, `src/hooks/useStateListModals.ts:97`
- Modify: `src/components/statelist/StateListToolbar.tsx:2`, `:45`, `:70`, `:236-241`
- Modify: `src/components/statelist/StateList.tsx`
- Modify: `src/App.tsx`

- [ ] **Step 1: Add the modal state**

In `src/hooks/useStateListModals.ts`, next to `const [dbOverviewOpen, setDbOverviewOpen] = useState(false);` (line 33):

```ts
  const [trashOpen, setTrashOpen] = useState(false);
```

and next to `dbOverviewOpen, setDbOverviewOpen,` in the returned object (line 97):

```ts
    trashOpen, setTrashOpen,
```

- [ ] **Step 2: Add the toolbar menu item**

In `src/components/statelist/StateListToolbar.tsx`, add `ArchiveRestore` to the lucide import on line 2. Add `onTrash: () => void;` to the props interface next to `onDbOverview` (line 46), and `onTrash` to the destructuring on line 70.

Insert after the "Database overview" button (line 241):

```tsx
                <button
                  onClick={() => { onTrash(); onOverflowMenuToggle(); }}
                  className="flex items-center gap-2 px-3 py-1.5 text-xs text-left text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  <ArchiveRestore size={14} />
                  {isEn ? 'Trash' : 'Papierkorb'}
                </button>
```

`ArchiveRestore` and not `Trash2` — the latter is already the toolbar's "delete selected" button.

- [ ] **Step 3: Wire StateList**

In `src/components/statelist/StateList.tsx`, add `ArchiveRestore` to the lucide import and `TrashModal` to the modal imports:

```tsx
import TrashModal from '../modals/TrashModal';
```

Destructure `trashOpen, setTrashOpen,` next to `dbOverviewOpen, setDbOverviewOpen,` (line 145).

Add the handler to `cmdHandlersRef` next to `'db-overview'`:

```ts
    'trash': () => setTrashOpen(true),
```

Add the command to the `useRegisterCommands` array after the `db-overview` entry:

```ts
    { id: 'trash', titleEn: 'Trash', titleDe: 'Papierkorb', group: 'data', icon: ArchiveRestore, keywords: ['restore', 'undelete', 'wiederherstellen', 'gelöscht'], panelId, run: runCmd('trash') },
```

Only *opening* the trash is registered. Emptying it and deleting a row stay out of the palette — a fuzzy match plus Enter is too short a path to data loss.

Pass `onTrash={() => setTrashOpen(true)}` to `<StateListToolbar …>`.

Render next to the `DbOverviewModal` block (line 1619):

```tsx
    {trashOpen && (
      <TrashModal
        onClose={() => setTrashOpen(false)}
        language={language as 'en' | 'de'}
      />
    )}
```

- [ ] **Step 4: Sweep expired entries on start**

In `src/App.tsx`, inside the top-level component, add:

```tsx
  const { sweep } = useTrash();
  useEffect(() => { void sweep(); }, [sweep]);
```

with `import { useTrash } from './hooks/useTrash';`. Place it below the existing effect hooks. This is what cleans up after a browser that sat closed past the retention window.

- [ ] **Step 5: Type check, lint, full suite**

Run: `npx tsc --noEmit -p tsconfig.app.json && npm run lint && npm test`
Expected: no errors, all tests pass.

- [ ] **Step 6: Manual smoke test**

Run: `npm run dev`. Delete one datapoint via the row context menu, open the overflow menu → *Papierkorb*, confirm the entry is listed with status *frei*, click restore, confirm a success toast and the row returning to the table.

- [ ] **Step 7: Commit**

```bash
git add src/hooks/useStateListModals.ts src/components/statelist/StateListToolbar.tsx src/components/statelist/StateList.tsx src/App.tsx
git commit -m "feat(trash): open the trash from the toolbar and the command palette"
```

---

## Task 17: Einstellungen im SettingsModal

**Files:**
- Modify: `src/components/modals/SettingsModal.tsx:159`, `:447-455`

- [ ] **Step 1: Carry the new settings through the draft**

Next to `dbBackupBeforeDelete: settingsDraft.dbBackupBeforeDelete ?? true,` (line 159):

```tsx
      trashEnabled: settingsDraft.trashEnabled ?? true,
      trashRetentionDays: settingsDraft.trashRetentionDays ?? 30,
      trashMaxMB: settingsDraft.trashMaxMB ?? 200,
```

- [ ] **Step 2: Correct the existing description**

The text on line 452–454 calls the download the only guard. Replace the German and English strings with:

```tsx
                        ? 'Downloads a JSON dump of the affected rows before delete-all, 3-month purge, dedupe and orphan delete. If the export fails, nothing is deleted. Independent of the trash bin below.'
                        : 'Lädt vor Delete-all, 3-Monats-Purge, Dedupe und Orphan-Delete einen JSON-Dump der betroffenen Zeilen herunter. Schlägt der Export fehl, wird nichts gelöscht. Unabhängig vom Papierkorb unten.'}
```

- [ ] **Step 3: Add the three controls**

Directly after that block:

```tsx
                  <div className="flex flex-col gap-1">
                    <SettingsToggleRow isEn={isEn} labelEn="Keep deleted data in the trash" labelDe="Gelöschte Daten im Papierkorb behalten"
                      value={settingsDraft.trashEnabled ?? true} onToggle={() => setSettingsDraft((prev) => ({ ...prev, trashEnabled: !prev.trashEnabled }))} />
                    <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed">
                      {isEn
                        ? 'Deleted objects and deleted history rows are kept in the browser (IndexedDB) and can be restored from the trash. If the trash write fails, nothing is deleted.'
                        : 'Gelöschte Objekte und gelöschte History-Zeilen bleiben im Browser (IndexedDB) und lassen sich aus dem Papierkorb wiederherstellen. Schlägt das Schreiben fehl, wird nichts gelöscht.'}
                    </p>
                    <div className="flex items-center gap-4 mt-1">
                      <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
                        {isEn ? 'Keep for (days)' : 'Aufbewahren (Tage)'}
                        <input
                          type="number" min={1} max={3650}
                          value={settingsDraft.trashRetentionDays ?? 30}
                          onChange={(e) => setSettingsDraft((prev) => ({ ...prev, trashRetentionDays: Math.max(1, Number(e.target.value) || 30) }))}
                          className="w-20 px-2 py-1 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800"
                        />
                      </label>
                      <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
                        {isEn ? 'Max size (MB)' : 'Maximalgröße (MB)'}
                        <input
                          type="number" min={1} max={10000}
                          value={settingsDraft.trashMaxMB ?? 200}
                          onChange={(e) => setSettingsDraft((prev) => ({ ...prev, trashMaxMB: Math.max(1, Number(e.target.value) || 200) }))}
                          className="w-20 px-2 py-1 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800"
                        />
                      </label>
                    </div>
                  </div>
```

- [ ] **Step 4: Type check and manual check**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: no output.

Run: `npm run dev`, open Settings, change the retention to 7 days, save, reload, confirm the value persisted.

- [ ] **Step 5: Commit**

```bash
git add src/components/modals/SettingsModal.tsx
git commit -m "feat(trash): settings for trash retention and size cap"
```

---

## Task 18: Dokumentation und Abschluss-Verifikation

**Files:**
- Modify: `docs/features.md`, `src/components/modals/HelpModal.tsx`, `CLAUDE.md`

- [ ] **Step 1: Document the feature**

Add to `docs/features.md`, in the section that lists the database and destructive-action features:

```markdown
### Papierkorb

Gelöschte Objekte (Kontextmenü, Multi-Delete, ObjectEditModal, Subtree-Delete, Enum-Manager) und gelöschte History-Zeilen (Delete-all, 3-Monats-Purge, Dedupe, Orphan-Delete) landen in einem Papierkorb im Browser (IndexedDB). Das `TrashModal` — Overflow-Menü „Weitere Werkzeuge" oder Ctrl+K → *Papierkorb* — listet die Einträge und stellt sie per Zeile wieder her.

Einstellungen: `trashEnabled` (Standard an), `trashRetentionDays` (30), `trashMaxMB` (200). Der Datei-Download vor DB-Löschungen (`dbBackupBeforeDelete`) bleibt davon unabhängig. Jede aktivierte Senke muss erfolgreich schreiben, sonst wird nicht gelöscht.

Grenzen: Objekt zuerst wiederherstellen, dann die History — ohne Datenpunkt in `datapoints` meldet der History-Restore `missing`. Orphan-Serien, deren numerische ID neu vergeben wurde, sind `blocked`.
```

- [ ] **Step 2: Add a HelpModal entry**

Open `src/components/modals/HelpModal.tsx`, find the section listing the tool modals, and add an entry in the same shape as the existing "Datenbank-Übersicht" one, describing the trash and the restore order rule (object before history).

Run: `grep -n "Datenbank-Übersicht\|Database overview" src/components/modals/HelpModal.tsx`
Expected: one or more hits showing the pattern to copy.

- [ ] **Step 3: Update CLAUDE.md**

In the **Key Patterns** section, after the "Backup before delete" bullet, add:

```markdown
- **Papierkorb**: `AppSettings.trashEnabled` (default on) keeps deleted objects and deleted history rows in IndexedDB (`iobroker-explorer-trash`, stores `entries` + `payloads`) so `TrashModal` can restore them per entry. Logic is IO-free in `src/api/trash.ts`, storage in `src/api/trashStore.ts`, React in `src/hooks/useTrash.ts`. History payloads reuse the `Dump` format from `dbBackup.ts`, so `prepareRestore`/`runRestore` serve both the file and the trash path. Objects and history are two independent sinks next to the file download — **every enabled sink must succeed or the delete is aborted**. Eviction runs on app start and after every write (`trashRetentionDays`, `trashMaxMB`); an entry larger than the cap triggers an explicit user decision, same as `DB_DUMP_MAX_ROWS`.
```

Also add `TrashModal` to the **Datenpunkt-ops** / **Analysis** modal list and `useTrash` to the **`src/hooks/`** line.

- [ ] **Step 4: Full verification**

Run: `npm run lint`
Expected: no errors.

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: no output.

Run: `npm test`
Expected: all tests pass, including `src/api/trash.test.ts` (17), `src/api/trashStore.test.ts` (13) and the three new cases in `src/hooks/useObjectMutations.test.tsx`.

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 5: Manual end-to-end check**

Run: `npm run dev` and walk through all four paths:

1. Delete a single datapoint → trash shows one `objects` entry, source `row`, status *frei* → restore → row is back.
2. Check three rows, delete via the batch bar → **one** entry, source `multi`, count 3.
3. Delete a subtree from TreeStatsModal → one entry, source `subtree`, label `<root> (N)`.
4. With `dbBackupBeforeDelete` off and the trash on, purge a datapoint's old values → no download, one `history` entry → restore → toast reports the inserted row count.

Then set the retention to 1 day, reload, and confirm older entries disappear.

- [ ] **Step 6: Commit**

```bash
git add docs/features.md src/components/modals/HelpModal.tsx CLAUDE.md
git commit -m "docs: document the trash bin feature"
```
