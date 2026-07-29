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
