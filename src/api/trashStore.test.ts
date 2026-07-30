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
