import { describe, it, expect } from 'vitest'
import {
  estimateObjectsBytes, estimateHistoryBytes, exceedsTrashCap, TRASH_BYTES_PER_ROW,
  buildObjectsEntry, buildHistoryEntry, planEviction, sumBytes,
} from './trash'
import type { TrashEntryMeta } from './trash'
import type { IoBrokerObject } from '../types/iobroker'
import type { Dump } from './dbBackup'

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

const DUMP: Dump = {
  format: 'iobroker-object-explorer/db-dump',
  version: 1,
  trigger: 'purge',
  truncated: false,
  createdAt: 1000,
  source: { db: 'iobroker', host: 'h' },
  series: [
    {
      kind: 'named', id: 'test.0.a', table: 'ts_number', type: 'number',
      range: { from: 1, to: 2 }, count: 2, rows: [[1, 1, 1, 1, null], [2, 2, 1, 1, null]],
    },
    {
      kind: 'named', id: 'test.0.a', table: 'ts_bool', type: 'boolean',
      range: { from: 3, to: 3 }, count: 1, rows: [[3, true, 1, 1, null]],
    },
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
