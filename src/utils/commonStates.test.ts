import { describe, it, expect } from 'vitest'
import { parseStates, statesToValue } from './commonStates'

describe('parseStates', () => {
  it('returns an empty list for a missing map', () => {
    expect(parseStates(undefined)).toEqual([])
  })

  it('reads the object form in source order', () => {
    expect(parseStates({ off: 'Aus', on: 'Ein' })).toEqual([
      { key: 'off', label: 'Aus' },
      { key: 'on', label: 'Ein' },
    ])
  })

  it('sorts numerically when every key is a number', () => {
    expect(parseStates({ '10': 'ten', '2': 'two', '1': 'one' })).toEqual([
      { key: '1', label: 'one' },
      { key: '2', label: 'two' },
      { key: '10', label: 'ten' },
    ])
  })

  it('reads the array form with the index as the key', () => {
    expect(parseStates(['off', 'on'])).toEqual([
      { key: '0', label: 'off' },
      { key: '1', label: 'on' },
    ])
  })

  it('reads the string form', () => {
    expect(parseStates('0:off;1:on')).toEqual([
      { key: '0', label: 'off' },
      { key: '1', label: 'on' },
    ])
  })

  it('splits a string segment on its first colon only', () => {
    expect(parseStates('0:a:b')).toEqual([{ key: '0', label: 'a:b' }])
  })

  it('treats a string segment without a colon as key and label', () => {
    expect(parseStates('off')).toEqual([{ key: 'off', label: 'off' }])
  })

  it('drops empty string segments and trims the rest', () => {
    expect(parseStates(' 0 : off ;; 1 : on ;')).toEqual([
      { key: '0', label: 'off' },
      { key: '1', label: 'on' },
    ])
  })

  it('stringifies a non-string label', () => {
    expect(parseStates({ '0': 7 } as unknown as Record<string, string>)).toEqual([
      { key: '0', label: '7' },
    ])
  })

  it('keeps a __proto__ key as data', () => {
    const raw = JSON.parse('{"__proto__":"evil","0":"off"}') as Record<string, string>
    // JS reorders own keys before this function ever sees them — integer-like
    // keys ("0") enumerate ahead of other string keys ("__proto__") per the
    // ECMA-262 OrdinaryOwnPropertyKeys algorithm, regardless of source order.
    // The point of this test is that __proto__ survives as ordinary data
    // (JSON.parse never lets it touch the real prototype) — not the order.
    expect(parseStates(raw)).toEqual([
      { key: '0', label: 'off' },
      { key: '__proto__', label: 'evil' },
    ])
  })
})

describe('statesToValue', () => {
  it('serializes to the object form', () => {
    expect(statesToValue([{ key: '0', label: 'off' }, { key: '1', label: 'on' }]))
      .toEqual({ '0': 'off', '1': 'on' })
  })

  it('trims keys and labels', () => {
    expect(statesToValue([{ key: ' 0 ', label: ' off ' }])).toEqual({ '0': 'off' })
  })

  it('drops an entry with an empty key', () => {
    expect(statesToValue([{ key: '', label: 'orphan' }, { key: '1', label: 'on' }]))
      .toEqual({ '1': 'on' })
  })

  it('keeps an empty label — ioBroker falls back to the raw value', () => {
    expect(statesToValue([{ key: '0', label: '' }])).toEqual({ '0': '' })
  })

  it('returns undefined for an empty list so the caller deletes the field', () => {
    expect(statesToValue([])).toBeUndefined()
  })

  it('returns undefined when every entry was dropped', () => {
    expect(statesToValue([{ key: '  ', label: 'x' }])).toBeUndefined()
  })

  it('writes a __proto__ key as data, not onto the prototype', () => {
    const out = statesToValue([{ key: '__proto__', label: 'evil' }])!
    expect(Object.prototype.hasOwnProperty.call(out, '__proto__')).toBe(true)
    expect(({} as Record<string, unknown>).evil).toBeUndefined()
    expect(JSON.stringify(out)).toBe('{"__proto__":"evil"}')
  })

  it('round-trips the array form into the object form', () => {
    expect(statesToValue(parseStates(['off', 'on']))).toEqual({ '0': 'off', '1': 'on' })
  })
})
