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
  | 'delete-all' | 'purge' | 'dedupe' | 'orphan-delete';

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
