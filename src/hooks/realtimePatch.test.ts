import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import { makeApplyStateChange, createRealtimePatcher, FLUSH_INTERVAL_MS } from './realtimePatch'
import { queryKeys } from './queryKeys'
import type { IoBrokerState } from '../types/iobroker'

function state(val: number): IoBrokerState {
  return { val, ts: val, ack: true, q: 0, from: '', user: '', lc: val, id: 'x' }
}

describe('makeApplyStateChange', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  })

  it('patches every batch query that already contains the id', () => {
    qc.setQueryData(queryKeys.states.values(['a', 'b']), { a: state(1), b: state(2) })
    qc.setQueryData(queryKeys.states.values(['b']), { b: state(2) })

    makeApplyStateChange(qc)('b', state(9))

    expect(qc.getQueryData(queryKeys.states.values(['a', 'b']))).toMatchObject({ b: { val: 9 } })
    expect(qc.getQueryData(queryKeys.states.values(['b']))).toMatchObject({ b: { val: 9 } })
  })

  it('updates an existing detail query', () => {
    qc.setQueryData(queryKeys.states.detail('a'), state(1))

    makeApplyStateChange(qc)('a', state(7))

    expect(qc.getQueryData(queryKeys.states.detail('a'))).toMatchObject({ val: 7 })
  })

  // Regression: writing a detail entry for every pushed id grew the query cache
  // by one Query per changed datapoint, which in turn made the setQueriesData
  // scan on the next event more expensive — the UI-freeze feedback loop.
  it('does not create a detail query for an id nobody observes', () => {
    const before = qc.getQueryCache().getAll().length

    makeApplyStateChange(qc)('never.observed.id', state(1))

    expect(qc.getQueryCache().getAll().length).toBe(before)
    expect(qc.getQueryData(queryKeys.states.detail('never.observed.id'))).toBeUndefined()
  })

  it('ignores null states', () => {
    qc.setQueryData(queryKeys.states.detail('a'), state(1))

    makeApplyStateChange(qc)('a', null)

    expect(qc.getQueryData(queryKeys.states.detail('a'))).toMatchObject({ val: 1 })
  })
})

describe('createRealtimePatcher', () => {
  let qc: QueryClient
  const batchKey = queryKeys.states.values(['a', 'b'])

  beforeEach(() => {
    vi.useFakeTimers()
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    qc.setQueryData(batchKey, { a: state(1), b: state(2) })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('holds events back until the flush interval elapses', () => {
    const p = createRealtimePatcher(qc)
    p.applyStateChange('a', state(9))

    expect(qc.getQueryData(batchKey)).toMatchObject({ a: { val: 1 } })

    vi.advanceTimersByTime(FLUSH_INTERVAL_MS)
    expect(qc.getQueryData(batchKey)).toMatchObject({ a: { val: 9 } })
  })

  // The freeze driver: one record copy + one cache notification per event.
  // A burst must collapse into a single write.
  it('collapses a burst into one cache write', () => {
    const p = createRealtimePatcher(qc)
    let writes = 0
    qc.getQueryCache().subscribe((e) => { if (e.type === 'updated' && e.action.type === 'success') writes++ })

    for (let i = 0; i < 500; i++) {
      p.applyStateChange('a', state(i))
      p.applyStateChange('b', state(i))
    }
    vi.advanceTimersByTime(FLUSH_INTERVAL_MS)

    expect(writes).toBe(1)
    expect(qc.getQueryData(batchKey)).toMatchObject({ a: { val: 499 }, b: { val: 499 } })
  })

  it('does not grow the cache for unobserved ids', () => {
    const p = createRealtimePatcher(qc)
    const before = qc.getQueryCache().getAll().length

    for (let i = 0; i < 200; i++) p.applyStateChange(`ghost.${i}`, state(i))
    vi.advanceTimersByTime(FLUSH_INTERVAL_MS)

    expect(qc.getQueryCache().getAll().length).toBe(before)
  })

  it('drops buffered events after dispose', () => {
    const p = createRealtimePatcher(qc)
    p.applyStateChange('a', state(9))
    p.dispose()

    vi.advanceTimersByTime(FLUSH_INTERVAL_MS * 10)
    expect(qc.getQueryData(batchKey)).toMatchObject({ a: { val: 1 } })
  })
})
