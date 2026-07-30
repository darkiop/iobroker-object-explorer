import { describe, it, expect, beforeEach } from 'vitest'
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { putEntry, listEntries, readPayload, deleteEntries, clearTrash, markRestored } from './trashStore'
import { commitEntry, TrashTooLargeError } from './trashStore'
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

const MB = 1024 * 1024
const DAY = 24 * 60 * 60 * 1000

function bigEntry(id: string, deletedAt: number, bytes: number) {
  const e = entry(id, deletedAt)
  return { ...e, meta: { ...e.meta, bytes } }
}

describe('commitEntry', () => {
  const OPTS = { now: 100 * DAY, retentionDays: 30, maxMB: 200 }

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory()
  })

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
