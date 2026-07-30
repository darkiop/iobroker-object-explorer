// Trash bin for deleted objects and deleted sql.0 history rows. This module is
// deliberately IO-free: entry shape, size estimation and eviction are the parts
// that must be correct, so they are testable without IndexedDB.
import type { IoBrokerObject } from '../types/iobroker';
import type { Dump } from './dbBackup';

export const TRASH_DB_NAME = 'iobroker-explorer-trash';
export const TRASH_DB_VERSION = 1;
export const TRASH_STORE_ENTRIES = 'entries';
export const TRASH_STORE_PAYLOADS = 'payloads';

/** Rough per-row cost of a serialized DumpRow ([ts, val, ack, q, from]).
 *  Used instead of stringifying, because a dump can hold millions of rows and
 *  the estimate runs before every delete. */
export const TRASH_BYTES_PER_ROW = 64;

export type TrashKind = 'objects' | 'history';

export type TrashSource =
  | 'row' | 'multi' | 'edit-modal' | 'subtree' | 'enum'
  | 'delete-all' | 'purge' | 'dedupe' | 'orphan-delete' | 'row-delete';

export interface TrashEntryMeta {
  id: string;
  kind: TrashKind;
  deletedAt: number;
  /** Human-readable subject, e.g. "javascript.0.test (47)". */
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
