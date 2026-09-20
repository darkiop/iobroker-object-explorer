import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useSetState, useCreateDatapoint, useCreateObjectsMany, useDeleteObject, useDeleteObjectsMany } from './useObjectMutations'
import { queryKeys } from './queryKeys'
import type { IoBrokerState, IoBrokerObject } from '../types/iobroker'

vi.mock('../api/iobroker', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/iobroker')>()
  return {
    ...actual,
    setState: vi.fn(),
    createObject: vi.fn(),
    updateRoomMembership: vi.fn(),
    updateFunctionMembership: vi.fn(),
    deleteObject: vi.fn(),
    deleteObjectsMany: vi.fn(),
  }
})

// vi.mock is hoisted above the const declarations, so the spy has to be created
// inside vi.hoisted — a plain const would still be in its TDZ when the factory runs.
const { mockWriteObjects } = vi.hoisted(() => ({ mockWriteObjects: vi.fn(async () => {}) }))

vi.mock('./useTrash', () => ({
  useTrash: () => ({ writeObjects: mockWriteObjects }),
}))

const { setState, createObject, deleteObject, deleteObjectsMany } = await import('../api/iobroker')
const mockSetState = setState as ReturnType<typeof vi.fn>
const mockCreateObject = createObject as ReturnType<typeof vi.fn>
const mockDeleteObject = deleteObject as ReturnType<typeof vi.fn>
const mockDeleteObjectsMany = deleteObjectsMany as ReturnType<typeof vi.fn>

const STATE_ID = 'test.0.x'
const INITIAL_STATE: IoBrokerState = { val: 42, ts: 1000, ack: true, q: 0, from: '', user: '', lc: 1000, id: STATE_ID }

function makeWrapper(qc: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(QueryClientProvider, { client: qc }, children)
  }
}

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })
}

describe('useSetState — optimistic update', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQueryClient()
    // Seed state data using the actual values key pattern
    qc.setQueryData(
      queryKeys.states.values([STATE_ID]),
      { [STATE_ID]: { ...INITIAL_STATE } }
    )
    vi.clearAllMocks()
  })

  it('applies optimistic value before API resolves', async () => {
    let resolveApi!: () => void
    mockSetState.mockReturnValue(new Promise<void>((r) => { resolveApi = r }))

    const { result } = renderHook(() => useSetState(), { wrapper: makeWrapper(qc) })

    act(() => { result.current.mutate({ id: STATE_ID, val: 99 }) })

    // onMutate is async — wait for optimistic update to be applied
    await waitFor(() => {
      const allData = qc.getQueriesData<Record<string, IoBrokerState>>({
        queryKey: queryKeys.states.valuesRoot,
      })
      const entry = allData.find(([, v]) => v?.[STATE_ID])?.[1]
      expect(entry?.[STATE_ID]?.val).toBe(99)
    })

    // API still pending — resolve it now
    resolveApi()
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
  })

  it('rolls back optimistic update when API call fails', async () => {
    mockSetState.mockRejectedValue(new Error('network error'))

    const { result } = renderHook(() => useSetState(), { wrapper: makeWrapper(qc) })

    await act(async () => { result.current.mutate({ id: STATE_ID, val: 999 }) })
    await waitFor(() => expect(result.current.isError).toBe(true))

    // Value should be restored to original
    const allData = qc.getQueriesData<Record<string, IoBrokerState>>({
      queryKey: queryKeys.states.valuesRoot,
    })
    const entry = allData.find(([, v]) => v?.[STATE_ID])?.[1]
    expect(entry?.[STATE_ID]?.val).toBe(42)
  })

  it('sets ack: false on optimistic update when ack not provided', async () => {
    mockSetState.mockResolvedValue(undefined)

    const { result } = renderHook(() => useSetState(), { wrapper: makeWrapper(qc) })

    await act(async () => { result.current.mutate({ id: STATE_ID, val: 1 }) })

    // After success, detail query is invalidated — check optimistic ack was false
    // We verify by checking the rollback context captured ack correctly
    // (The onMutate sets ack: ack ?? false)
    const allData = qc.getQueriesData<Record<string, IoBrokerState>>({
      queryKey: queryKeys.states.valuesRoot,
    })
    // After success the data may still reflect the optimistic update (no refetch unless invalidated)
    const entry = allData.find(([, v]) => v?.[STATE_ID])?.[1]
    expect(entry?.[STATE_ID]?.ack).toBe(false)
  })
})

describe('useCreateDatapoint', () => {
  let qc: QueryClient

  beforeEach(() => {
    qc = makeQueryClient()
    qc.setQueryData(queryKeys.objects.root, {
      'alias.0.existing': { _id: 'alias.0.existing', type: 'state', common: {}, native: {} },
    })
    vi.clearAllMocks()
    mockCreateObject.mockResolvedValue(undefined)
  })

  it('patches the objects cache in place instead of invalidating it', async () => {
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries')

    const { result } = renderHook(() => useCreateDatapoint(), { wrapper: makeWrapper(qc) })

    await act(async () => {
      await result.current.mutateAsync({
        id: 'alias.0.new',
        common: { name: 'New' },
        objectType: 'state',
      })
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    const cache = qc.getQueryData<Record<string, unknown>>(queryKeys.objects.root)
    expect(cache?.['alias.0.new']).toBeDefined()
    expect(invalidateSpy).not.toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: queryKeys.objects.root })
    )
  })
})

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
    mockDeleteObject.mockResolvedValue(undefined)

    const { result } = renderHook(() => useDeleteObject(), { wrapper: makeWrapper(qc) })
    await act(async () => { await result.current.mutateAsync({ id: 'test.0.a' }) })

    await waitFor(() => expect(mockWriteObjects).toHaveBeenCalledTimes(1))
    expect(mockWriteObjects).toHaveBeenCalledWith({
      objects: { 'test.0.a': OBJ_A },
      source: 'row',
    })
  })

  it('writes nothing when the delete fails', async () => {
    mockDeleteObject.mockRejectedValue(new Error('boom'))

    const { result } = renderHook(() => useDeleteObject(), { wrapper: makeWrapper(qc) })
    await act(async () => {
      await result.current.mutateAsync({ id: 'test.0.a' }).catch(() => {})
    })

    expect(mockWriteObjects).not.toHaveBeenCalled()
  })

  it('skips the trash when the delete is marked permanent', async () => {
    mockDeleteObject.mockResolvedValue(undefined)

    const { result } = renderHook(() => useDeleteObject(), { wrapper: makeWrapper(qc) })
    await act(async () => { await result.current.mutateAsync({ id: 'test.0.a', permanent: true }) })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mockWriteObjects).not.toHaveBeenCalled()
  })

  it('skips the trash for a permanent multi-delete', async () => {
    mockDeleteObjectsMany.mockResolvedValue(undefined)

    const { result } = renderHook(() => useDeleteObjectsMany(), { wrapper: makeWrapper(qc) })
    await act(async () => { await result.current.mutateAsync({ ids: ['test.0.a', 'test.0.b'], permanent: true }) })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mockWriteObjects).not.toHaveBeenCalled()
  })

  it('useDeleteObjectsMany writes exactly one entry for N ids', async () => {
    mockDeleteObjectsMany.mockResolvedValue(undefined)

    const { result } = renderHook(() => useDeleteObjectsMany(), { wrapper: makeWrapper(qc) })
    await act(async () => { await result.current.mutateAsync({ ids: ['test.0.a', 'test.0.b'] }) })

    await waitFor(() => expect(mockWriteObjects).toHaveBeenCalledTimes(1))
    expect(mockWriteObjects).toHaveBeenCalledWith({
      objects: { 'test.0.a': OBJ_A, 'test.0.b': OBJ_B },
      source: 'multi',
    })
  })
})

describe('useCreateObjectsMany', () => {
  let qc: QueryClient

  const parent = { id: 'alias.0.Lamp', objectType: 'device' as const, common: { name: 'Lamp' } }
  const child = (name: string) => ({
    id: `alias.0.Lamp.${name}`,
    objectType: 'state' as const,
    common: { name, type: 'boolean', role: 'switch.light', read: true, write: true },
  })

  beforeEach(() => {
    qc = makeQueryClient()
    vi.clearAllMocks()
  })

  it('creates the parent first, then every child, in order', async () => {
    mockCreateObject.mockResolvedValue(undefined)
    const { result } = renderHook(() => useCreateObjectsMany(), { wrapper: makeWrapper(qc) })

    await act(async () => {
      await result.current.mutateAsync({ parent, children: [child('SET'), child('ACTUAL')] })
    })

    expect(mockCreateObject.mock.calls.map((c) => c[0])).toEqual([
      'alias.0.Lamp', 'alias.0.Lamp.SET', 'alias.0.Lamp.ACTUAL',
    ])
    expect(mockCreateObject.mock.calls[0][2]).toBe('device')
    expect(mockCreateObject.mock.calls[1][2]).toBe('state')
  })

  it('reports every id it created', async () => {
    mockCreateObject.mockResolvedValue(undefined)
    const { result } = renderHook(() => useCreateObjectsMany(), { wrapper: makeWrapper(qc) })

    let outcome!: Awaited<ReturnType<typeof result.current.mutateAsync>>
    await act(async () => {
      outcome = await result.current.mutateAsync({ parent, children: [child('SET')] })
    })

    expect(outcome.created).toEqual(['alias.0.Lamp', 'alias.0.Lamp.SET'])
    expect(outcome.failed).toEqual([])
  })

  it('skips the children when the parent fails, and reports them as blocked', async () => {
    mockCreateObject.mockRejectedValueOnce(new Error('API error: 500 Server Error'))
    const { result } = renderHook(() => useCreateObjectsMany(), { wrapper: makeWrapper(qc) })

    let outcome!: Awaited<ReturnType<typeof result.current.mutateAsync>>
    await act(async () => {
      outcome = await result.current.mutateAsync({ parent, children: [child('SET'), child('ACTUAL')] })
    })

    expect(mockCreateObject).toHaveBeenCalledTimes(1)
    expect(outcome.created).toEqual([])
    expect(outcome.failed.map((f) => f.id)).toEqual(['alias.0.Lamp', 'alias.0.Lamp.SET', 'alias.0.Lamp.ACTUAL'])
    expect(outcome.failed[0].message).toContain('500')
  })

  it('keeps going when one child fails and resolves instead of throwing', async () => {
    mockCreateObject
      .mockResolvedValueOnce(undefined)                                   // parent
      .mockRejectedValueOnce(new Error('API error: 404 Not Found'))       // SET
      .mockResolvedValueOnce(undefined)                                  // ACTUAL
    const { result } = renderHook(() => useCreateObjectsMany(), { wrapper: makeWrapper(qc) })

    let outcome!: Awaited<ReturnType<typeof result.current.mutateAsync>>
    await act(async () => {
      outcome = await result.current.mutateAsync({ parent, children: [child('SET'), child('ACTUAL')] })
    })

    expect(outcome.created).toEqual(['alias.0.Lamp', 'alias.0.Lamp.ACTUAL'])
    expect(outcome.failed).toEqual([{ id: 'alias.0.Lamp.SET', message: 'API error: 404 Not Found' }])
  })

  it('patches the objects cache once, with every created object', async () => {
    mockCreateObject.mockResolvedValue(undefined)
    qc.setQueryData(queryKeys.objects.all, { 'existing.0.a': { _id: 'existing.0.a', type: 'state', common: {}, native: {} } })
    const setSpy = vi.spyOn(qc, 'setQueriesData')

    const { result } = renderHook(() => useCreateObjectsMany(), { wrapper: makeWrapper(qc) })
    await act(async () => {
      await result.current.mutateAsync({ parent, children: [child('SET'), child('ACTUAL')] })
    })

    await waitFor(() => expect(setSpy).toHaveBeenCalledTimes(1))
    const cached = qc.getQueryData<Record<string, unknown>>(queryKeys.objects.all)
    expect(Object.keys(cached!).sort()).toEqual(['alias.0.Lamp', 'alias.0.Lamp.ACTUAL', 'alias.0.Lamp.SET', 'existing.0.a'])
  })

  it('does not patch the cache when nothing was created', async () => {
    mockCreateObject.mockRejectedValue(new Error('API error: 500 Server Error'))
    const setSpy = vi.spyOn(qc, 'setQueriesData')

    const { result } = renderHook(() => useCreateObjectsMany(), { wrapper: makeWrapper(qc) })
    await act(async () => {
      await result.current.mutateAsync({ parent, children: [child('SET')] })
    })

    expect(setSpy).not.toHaveBeenCalled()
  })

  it('patches only what was created when part of the batch failed', async () => {
    mockCreateObject
      .mockResolvedValueOnce(undefined)                              // parent
      .mockRejectedValueOnce(new Error('API error: 404 Not Found'))  // SET
      .mockResolvedValueOnce(undefined)                              // ACTUAL
    qc.setQueryData(queryKeys.objects.all, {})

    const { result } = renderHook(() => useCreateObjectsMany(), { wrapper: makeWrapper(qc) })
    await act(async () => {
      await result.current.mutateAsync({ parent, children: [child('SET'), child('ACTUAL')] })
    })

    const cached = qc.getQueryData<Record<string, unknown>>(queryKeys.objects.all)
    expect(Object.keys(cached!).sort()).toEqual(['alias.0.Lamp', 'alias.0.Lamp.ACTUAL'])
  })

  it('leaves a single-object detail cache entry alone', async () => {
    // objects.root is a prefix key, so the patch also visits objects.detail(id),
    // whose value is one IoBrokerObject rather than a map of them.
    mockCreateObject.mockResolvedValue(undefined)
    const detail = { _id: 'other.0.x', type: 'state', common: { name: 'x' }, native: {} }
    qc.setQueryData(queryKeys.objects.detail('other.0.x'), detail)

    const { result } = renderHook(() => useCreateObjectsMany(), { wrapper: makeWrapper(qc) })
    await act(async () => {
      await result.current.mutateAsync({ parent, children: [child('SET')] })
    })

    expect(qc.getQueryData(queryKeys.objects.detail('other.0.x'))).toEqual(detail)
  })
})
