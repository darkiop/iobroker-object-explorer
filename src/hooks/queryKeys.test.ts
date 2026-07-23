import { describe, it, expect } from 'vitest'
import { digestIds, queryKeys } from './queryKeys'

describe('digestIds', () => {
  it('is stable for the same list', () => {
    expect(digestIds(['a.0.x', 'b.1.y'])).toBe(digestIds(['a.0.x', 'b.1.y']))
  })

  it('distinguishes different lists', () => {
    expect(digestIds(['a.0.x'])).not.toBe(digestIds(['a.0.y']))
  })

  it('respects id boundaries', () => {
    expect(digestIds(['ab', 'c'])).not.toBe(digestIds(['a', 'bc']))
  })

  it('is order sensitive — callers sort before digesting', () => {
    expect(digestIds(['a', 'b'])).not.toBe(digestIds(['b', 'a']))
  })
})

describe('queryKeys.states.values', () => {
  it('keeps the valuesRoot prefix so partial matching still works', () => {
    const key = queryKeys.states.values(['a', 'b'])
    expect(key.slice(0, 2)).toEqual([...queryKeys.states.valuesRoot])
  })

  it('stays small regardless of id count', () => {
    const many = Array.from({ length: 20_000 }, (_, i) => `adapter.0.some.long.datapoint.id.${i}`)
    expect(JSON.stringify(queryKeys.states.values(many)).length).toBeLessThan(64)
  })

  it('separates different id sets of equal length', () => {
    expect(queryKeys.states.values(['a', 'b'])).not.toEqual(queryKeys.states.values(['a', 'c']))
  })
})
