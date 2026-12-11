import { describe, it, expect } from 'vitest'
import { parseStates, statesToValue, validateStates, lookupStateLabel, type StatesRaw } from './commonStates'

describe('parseStates', () => {
  it('returns an empty list for a missing map', () => {
    expect(parseStates(undefined)).toEqual([])
  })

  it('returns an empty list for null', () => {
    expect(parseStates(null as unknown as StatesRaw)).toEqual([])
  })

  it('returns an empty list for an empty array', () => {
    expect(parseStates([])).toEqual([])
  })

  it('returns an empty list for an empty object', () => {
    expect(parseStates({})).toEqual([])
  })

  it('returns an empty list for a value of an unsupported runtime type', () => {
    // Unreachable through the declared `StatesRaw` type, but `common.states`
    // arrives as a loosely cast runtime value, so the guard earns a test.
    expect(parseStates(42 as unknown as StatesRaw)).toEqual([])
  })

  it('stringifies a non-string element in the array form', () => {
    expect(parseStates([7, 'on'] as unknown as string[])).toEqual([
      { key: '0', label: '7' },
      { key: '1', label: 'on' },
    ])
  })

  it('keeps two keys that trim to the same string as separate entries', () => {
    // Deliberate: parseStates reports what the source holds, unfiltered.
    // Flagging the collision is validateStates' job (Task 3), not this one's.
    // (Integer-index keys enumerate before other string keys per ECMA-262
    // OrdinaryOwnPropertyKeys, so '1' comes ahead of ' 1 ' here regardless of
    // source order — the point of the test is the duplicate, not the order.)
    expect(parseStates({ ' 1 ': 'a', '1': 'b' })).toEqual([
      { key: '1', label: 'b' },
      { key: '1', label: 'a' },
    ])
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

  it('lets the last of two duplicate keys win — validateStates is what blocks the save', () => {
    expect(statesToValue([{ key: '1', label: 'a' }, { key: '1', label: 'b' }])).toEqual({ '1': 'b' })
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

describe('validateStates', () => {
  it('accepts a clean numeric map', () => {
    expect(validateStates([{ key: '0', label: 'off' }, { key: '1', label: 'on' }], 'number')).toEqual([])
  })

  it('flags an empty key as an error', () => {
    expect(validateStates([{ key: '', label: 'off' }])).toEqual([
      { index: 0, kind: 'empty-key', severity: 'error' },
    ])
  })

  it('flags both halves of a duplicate key', () => {
    const issues = validateStates([
      { key: '1', label: 'a' },
      { key: '2', label: 'b' },
      { key: '1', label: 'c' },
    ])
    expect(issues.filter((i) => i.kind === 'duplicate-key').map((i) => i.index).sort()).toEqual([0, 2])
    expect(issues.every((i) => i.severity === 'error')).toBe(true)
  })

  it('compares duplicates on the trimmed key', () => {
    const issues = validateStates([{ key: '1', label: 'a' }, { key: ' 1 ', label: 'b' }])
    expect(issues.filter((i) => i.kind === 'duplicate-key')).toHaveLength(2)
  })

  it('warns — does not error — on a non-numeric key for a number datapoint', () => {
    expect(validateStates([{ key: 'on', label: 'Ein' }], 'number')).toEqual([
      { index: 0, kind: 'non-numeric-key', severity: 'warn' },
    ])
  })

  it('does not warn about a non-numeric key for a string datapoint', () => {
    expect(validateStates([{ key: 'on', label: 'Ein' }], 'string')).toEqual([])
  })

  it('does not treat an empty label as an issue', () => {
    expect(validateStates([{ key: '0', label: '' }], 'number')).toEqual([])
  })

  it('reports no type warning when the type is unknown', () => {
    expect(validateStates([{ key: 'on', label: 'Ein' }], undefined)).toEqual([])
  })

  it('flags the first index of a three-way duplicate only once', () => {
    const issues = validateStates([
      { key: '1', label: 'a' },
      { key: '1', label: 'b' },
      { key: '1', label: 'c' },
    ])
    const dupes = issues.filter((i) => i.kind === 'duplicate-key')
    expect(dupes.filter((i) => i.index === 0)).toHaveLength(1)
    expect(dupes.map((i) => i.index).sort()).toEqual([0, 1, 2])
  })

  it('lets one row carry both an error and a warning', () => {
    const issues = validateStates([{ key: 'on', label: 'a' }, { key: 'on', label: 'b' }], 'number')
    const row0 = issues.filter((i) => i.index === 0)
    expect(row0.map((i) => i.kind).sort()).toEqual(['duplicate-key', 'non-numeric-key'])
    expect(row0.find((i) => i.kind === 'duplicate-key')!.severity).toBe('error')
    expect(row0.find((i) => i.kind === 'non-numeric-key')!.severity).toBe('warn')
  })
})

describe('lookupStateLabel', () => {
  it('labels a value from the object form', () => {
    expect(lookupStateLabel({ '0': 'off', '1': 'on' }, 1)).toBe('on')
  })

  it('labels a value from the array form', () => {
    expect(lookupStateLabel(['off', 'on'], 1)).toBe('on')
  })

  it('labels a value from the string form', () => {
    expect(lookupStateLabel('0:off;1:on', 0)).toBe('off')
  })

  it('matches booleans and numbers by their string form', () => {
    expect(lookupStateLabel({ true: 'Ein', false: 'Aus' }, true)).toBe('Ein')
  })

  it('returns undefined for a value that is not in the map', () => {
    expect(lookupStateLabel({ '0': 'off' }, 9)).toBeUndefined()
  })

  it('returns undefined for a missing map or a missing value', () => {
    expect(lookupStateLabel(undefined, 1)).toBeUndefined()
    expect(lookupStateLabel({ '0': 'off' }, null)).toBeUndefined()
    expect(lookupStateLabel({ '0': 'off' }, undefined)).toBeUndefined()
  })

  it('does not read an inherited property', () => {
    expect(lookupStateLabel({} as Record<string, string>, 'toString')).toBeUndefined()
  })

  it('matches a whitespace-padded key, like parseStates does', () => {
    expect(lookupStateLabel({ ' 1 ': 'on' }, 1)).toBe('on')
  })

  it('stringifies a non-string label on the fast path', () => {
    expect(lookupStateLabel({ '1': 7 } as unknown as Record<string, string>, 1)).toBe('7')
  })

  it('returns undefined for an out-of-range array index', () => {
    expect(lookupStateLabel(['off', 'on'], 5)).toBeUndefined()
  })
})
