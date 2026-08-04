import { describe, it, expect } from 'vitest'
import { getThresholdStatus, getObjectName, resolveI18n, collectGroupDeleteIds, nextArrowSelection, ancestorPrefixesToExpand, getSepRowHighlight, navigationOrder, virtualSpacers } from './StateListUtils'
import type { IoBrokerObject } from '../../types/iobroker'

function obj(name: IoBrokerObject['common']['name']): IoBrokerObject {
  return { _id: 'test.0.x', type: 'state', common: { name }, native: {} }
}

describe('getThresholdStatus', () => {
  it('no min+max → null', () => {
    expect(getThresholdStatus(50, undefined, undefined)).toBeNull()
  })

  it('non-number → null', () => {
    expect(getThresholdStatus('high', 0, 100)).toBeNull()
    expect(getThresholdStatus(null, 0, 100)).toBeNull()
    expect(getThresholdStatus(undefined, 0, 100)).toBeNull()
  })

  it('NaN/Infinity → null', () => {
    expect(getThresholdStatus(NaN, 0, 100)).toBeNull()
    expect(getThresholdStatus(Infinity, 0, 100)).toBeNull()
  })

  it('value above max → exceeded', () => {
    expect(getThresholdStatus(110, 0, 100)).toBe('exceeded')
    expect(getThresholdStatus(101, 0, 100)).toBe('exceeded')
  })

  it('value below min → exceeded', () => {
    expect(getThresholdStatus(-1, 0, 100)).toBe('exceeded')
  })

  it('value in warn zone near max → warn', () => {
    // warn zone = (100-0)*0.1 = 10; warn if val >= 90
    expect(getThresholdStatus(95, 0, 100)).toBe('warn')
    expect(getThresholdStatus(90, 0, 100)).toBe('warn')
  })

  it('value in warn zone near min → warn', () => {
    // warn if val <= 10
    expect(getThresholdStatus(5, 0, 100)).toBe('warn')
    expect(getThresholdStatus(10, 0, 100)).toBe('warn')
  })

  it('value safely in middle → null', () => {
    expect(getThresholdStatus(50, 0, 100)).toBeNull()
    expect(getThresholdStatus(11, 0, 100)).toBeNull()
    expect(getThresholdStatus(89, 0, 100)).toBeNull()
  })

  it('only max defined, value above → exceeded', () => {
    expect(getThresholdStatus(105, undefined, 100)).toBe('exceeded')
  })

  it('only min defined, value below → exceeded', () => {
    expect(getThresholdStatus(-5, 0, undefined)).toBe('exceeded')
  })

  it('only one bound → no warn zone (both needed)', () => {
    // warn zone only computed when both min+max present
    expect(getThresholdStatus(95, undefined, 100)).toBeNull()
  })
})

describe('getObjectName', () => {
  it('undefined → empty string', () => {
    expect(getObjectName(undefined)).toBe('')
  })

  it('no name → empty string', () => {
    expect(getObjectName({ _id: 'x', type: 'state', common: { name: '' }, native: {} })).toBe('')
  })

  it('string name', () => {
    expect(getObjectName(obj('Temperatur'))).toBe('Temperatur')
  })

  it('object name prefers de', () => {
    expect(getObjectName(obj({ de: 'Temperatur', en: 'Temperature' }))).toBe('Temperatur')
  })

  it('object name falls back to en', () => {
    expect(getObjectName(obj({ en: 'Temperature' }))).toBe('Temperature')
  })
})

describe('resolveI18n', () => {
  it('undefined → undefined', () => {
    expect(resolveI18n(undefined)).toBeUndefined()
  })

  it('string passthrough', () => {
    expect(resolveI18n('hello')).toBe('hello')
  })

  it('object prefers de', () => {
    expect(resolveI18n({ de: 'Hallo', en: 'Hello' })).toBe('Hallo')
  })

  it('falls back to en if no de', () => {
    expect(resolveI18n({ en: 'Hello' })).toBe('Hello')
  })

  it('falls back to first value if no de+en', () => {
    expect(resolveI18n({ fr: 'Bonjour' })).toBe('Bonjour')
  })

  it('empty object → undefined', () => {
    expect(resolveI18n({})).toBeUndefined()
  })
})

describe('collectGroupDeleteIds', () => {
  const allObjects: Record<string, IoBrokerObject> = {
    'alias.0.test1': { _id: 'alias.0.test1', type: 'folder', common: { name: 'test1' }, native: {} },
    'alias.0.test1.a': { _id: 'alias.0.test1.a', type: 'state', common: { name: 'a' }, native: {} },
    'alias.0.test1.sub': { _id: 'alias.0.test1.sub', type: 'channel', common: { name: 'sub' }, native: {} },
    'alias.0.test1.sub.b': { _id: 'alias.0.test1.sub.b', type: 'state', common: { name: 'b' }, native: {} },
    'alias.0.other': { _id: 'alias.0.other', type: 'state', common: { name: 'other' }, native: {} },
  }

  it('recursive → all descendants plus the prefix itself, filter-independent', () => {
    expect(collectGroupDeleteIds('alias.0.test1', [], allObjects, true)).toEqual([
      'alias.0.test1',
      'alias.0.test1.a',
      'alias.0.test1.sub',
      'alias.0.test1.sub.b',
    ])
  })

  it('recursive ignores siblings sharing a name prefix', () => {
    const objs = { ...allObjects, 'alias.0.test10': { _id: 'alias.0.test10', type: 'state', common: {}, native: {} } as IoBrokerObject }
    expect(collectGroupDeleteIds('alias.0.test1', [], objs, true)).not.toContain('alias.0.test10')
  })

  it('non-recursive → only direct children from filteredIds plus container prefix', () => {
    const filtered = ['alias.0.test1.a', 'alias.0.test1.sub.b', 'alias.0.other']
    expect(collectGroupDeleteIds('alias.0.test1', filtered, allObjects, false)).toEqual([
      'alias.0.test1.a',
      'alias.0.test1',
    ])
  })

  it('non-recursive → state prefix is not deleted itself', () => {
    const objs: Record<string, IoBrokerObject> = { 'a.0.x': { _id: 'a.0.x', type: 'state', common: { name: 'x' }, native: {} } }
    expect(collectGroupDeleteIds('a.0.x', ['a.0.x.child'], objs, false)).toEqual(['a.0.x.child'])
  })

  it('root prefix never goes recursive', () => {
    expect(collectGroupDeleteIds('', ['top'], allObjects, true)).toEqual(['top'])
  })
})

describe('nextArrowSelection', () => {
  const ids = ['test.0.a', 'test.0.b', 'test.0.c'];

  it('moves down from nothing to the first row', () => {
    const r = nextArrowSelection({ key: 'ArrowDown', focusedId: null, orderedIds: ids, editorOpen: false, editorAsModal: false });
    expect(r).toEqual({ nextId: 'test.0.a', nextIndex: 0, select: false });
  });

  it('stops at the last row', () => {
    const r = nextArrowSelection({ key: 'ArrowDown', focusedId: 'test.0.c', orderedIds: ids, editorOpen: false, editorAsModal: false });
    expect(r).toEqual({ nextId: 'test.0.c', nextIndex: 2, select: false });
  });

  it('stops at the first row going up', () => {
    const r = nextArrowSelection({ key: 'ArrowUp', focusedId: 'test.0.a', orderedIds: ids, editorOpen: false, editorAsModal: false });
    expect(r).toEqual({ nextId: 'test.0.a', nextIndex: 0, select: false });
  });

  it('asks for a selection change only while the drawer is open', () => {
    const r = nextArrowSelection({ key: 'ArrowDown', focusedId: 'test.0.a', orderedIds: ids, editorOpen: true, editorAsModal: false });
    expect(r).toEqual({ nextId: 'test.0.b', nextIndex: 1, select: true });
  });

  it('selects nothing in an empty list', () => {
    const r = nextArrowSelection({ key: 'ArrowDown', focusedId: null, orderedIds: [], editorOpen: true, editorAsModal: false });
    expect(r).toEqual({ nextId: null, nextIndex: -1, select: false });
  });

  it('never asks for a selection change while the editor is the full-screen dialog — the table is unreachable behind it', () => {
    const r = nextArrowSelection({ key: 'ArrowDown', focusedId: 'test.0.a', orderedIds: ids, editorOpen: true, editorAsModal: true });
    expect(r).toEqual({ nextId: 'test.0.b', nextIndex: 1, select: false });
  });

  // B-20: a mouse click sets only selectedId, never focusedId — without the
  // fallback the first arrow key jumped to the top of the list instead of
  // continuing from the clicked row.
  it('starts from the selection when nothing has been focused yet', () => {
    const r = nextArrowSelection({ key: 'ArrowDown', focusedId: null, selectedId: 'test.0.b', orderedIds: ids, editorOpen: true, editorAsModal: false });
    expect(r).toEqual({ nextId: 'test.0.c', nextIndex: 2, select: true });
  });

  it('prefers the focused row over the selection', () => {
    const r = nextArrowSelection({ key: 'ArrowDown', focusedId: 'test.0.a', selectedId: 'test.0.c', orderedIds: ids, editorOpen: false, editorAsModal: false });
    expect(r).toEqual({ nextId: 'test.0.b', nextIndex: 1, select: false });
  });

  it('falls back to the top when the selection is outside the current filter', () => {
    const r = nextArrowSelection({ key: 'ArrowDown', focusedId: null, selectedId: 'other.0.z', orderedIds: ids, editorOpen: false, editorAsModal: false });
    expect(r).toEqual({ nextId: 'test.0.a', nextIndex: 0, select: false });
  });
});

describe('ancestorPrefixesToExpand', () => {
  const allSepPrefixes = new Set(['a', 'a.b', 'a.b.c']);

  it('all ancestors already expanded → nothing to expand', () => {
    const collapsedPrefixes = new Set<string>();
    expect(ancestorPrefixesToExpand('a.b.c.d', collapsedPrefixes, allSepPrefixes)).toEqual([]);
  });

  it('id several levels deep inside collapsed parents → every collapsed ancestor', () => {
    const collapsedPrefixes = new Set(['a', 'a.b']);
    expect(ancestorPrefixesToExpand('a.b.c.d', collapsedPrefixes, allSepPrefixes)).toEqual(['a', 'a.b']);
  });

  it('only the deepest ancestor is collapsed → only that one', () => {
    const collapsedPrefixes = new Set(['a.b.c']);
    expect(ancestorPrefixesToExpand('a.b.c.d', collapsedPrefixes, allSepPrefixes)).toEqual(['a.b.c']);
  });

  it('collapsedPrefixes === null sentinel ("everything collapsed") → every ancestor that is a known group prefix', () => {
    expect(ancestorPrefixesToExpand('a.b.c.d', null, allSepPrefixes)).toEqual(['a', 'a.b', 'a.b.c']);
  });

  it('top-level id has no ancestors → nothing to expand', () => {
    const collapsedPrefixes = new Set(['a']);
    expect(ancestorPrefixesToExpand('a', collapsedPrefixes, allSepPrefixes)).toEqual([]);
  });

  it('ancestor not in allSepPrefixes is ignored under the null sentinel', () => {
    expect(ancestorPrefixesToExpand('x.y.z', null, new Set())).toEqual([]);
  });
});

describe('getSepRowHighlight', () => {
  it('selectedId matches the prefix and isState is true → selected', () => {
    expect(getSepRowHighlight(true, 'zigbee.0.device1', 'zigbee.0.device1', null)).toBe('selected');
  });

  it('focusedId matches the prefix (not selected) and isState is true → focused', () => {
    expect(getSepRowHighlight(true, 'zigbee.0.device1', null, 'zigbee.0.device1')).toBe('focused');
  });

  it('both selectedId and focusedId match the prefix → selected wins (mirrors StateRow precedence)', () => {
    expect(getSepRowHighlight(true, 'zigbee.0.device1', 'zigbee.0.device1', 'zigbee.0.device1')).toBe('selected');
  });

  it('neither selectedId nor focusedId matches the prefix → null', () => {
    expect(getSepRowHighlight(true, 'zigbee.0.device1', 'zigbee.0.other', 'zigbee.0.other')).toBeNull();
  });

  it('isState false is never highlighted, even if selectedId/focusedId happen to equal the prefix', () => {
    // A pure grouping prefix can never actually be selected/focused in practice
    // (it isn't in filteredIds), but the guard must hold regardless.
    expect(getSepRowHighlight(false, 'zigbee.0.device1', 'zigbee.0.device1', null)).toBeNull();
    expect(getSepRowHighlight(false, 'zigbee.0.device1', null, 'zigbee.0.device1')).toBeNull();
  });

  it('null selectedId/focusedId never match', () => {
    expect(getSepRowHighlight(true, 'zigbee.0.device1', null, null)).toBeNull();
  });
});

describe('navigationOrder', () => {
  // Grouping reorders the table: every subgroup of a prefix is drawn before
  // that prefix's own leaves, so the flat, sort-key order of `filteredIds` and
  // the order the rows actually appear in have nothing to do with each other.
  // Arrow keys have to walk the second one (B-20).
  const allSepPrefixes = new Set(['test', 'test.0', 'test.0.beta']);
  const ids = ['test.0.alpha', 'test.0.beta.x', 'test.0.gamma'];

  it('leaves a flat list untouched when grouping is off', () => {
    expect(navigationOrder(ids, false, allSepPrefixes)).toEqual(ids);
  });

  it('walks the rows in the order they are drawn, subgroups before own leaves', () => {
    expect(navigationOrder(ids, true, allSepPrefixes)).toEqual([
      'test.0.beta.x',
      'test.0.alpha',
      'test.0.gamma',
    ]);
  });

  it('includes a separator row that has an object of its own, at its drawn position', () => {
    // `test.0.beta` is a channel that matches the filter, so it renders as a
    // separator row and is selectable — unlike the pure grouping prefixes
    // `test` and `test.0`, which never appear here.
    const withChannel = ['test.0.beta', ...ids];
    expect(navigationOrder(withChannel, true, allSepPrefixes)).toEqual([
      'test.0.beta',
      'test.0.beta.x',
      'test.0.alpha',
      'test.0.gamma',
    ]);
  });

  it('ignores the collapsed state — a target inside a collapsed group is still reachable and gets expanded on arrival', () => {
    // Same expectation as the plain grouped case: the caller expands what it
    // has to (ancestorPrefixesToExpand), so hiding a row must not remove it
    // from the walk.
    expect(navigationOrder(ids, true, allSepPrefixes)).toContain('test.0.beta.x');
  });
});

// B-19, second half: the fix that made the virtualizer measure real row heights
// still scrolled short, because the <thead> sits in the scroll flow and every
// start/end was one header height below the real position. scrollMargin moves the
// coordinates into the container's space; these spacers have to move them back,
// since they live inside the <tbody> where the header is already accounted for.
describe('virtualSpacers', () => {
  it('subtracts the header from the top spacer and gives it back at the bottom', () => {
    // Header 40, rows 44 each, 100 rows -> list height 4400. Rendering rows 10..14
    // means starts 40+440=480 and ends 40+660=700 in container coordinates.
    expect(virtualSpacers({ firstStart: 480, lastEnd: 700, totalSize: 4400, scrollMargin: 40 }))
      .toEqual({ top: 440, bottom: 3740 })
  })

  it('adds up to the total size, so the tbody is exactly as tall as the list', () => {
    const firstStart = 480
    const lastEnd = 700
    const totalSize = 4400
    const { top, bottom } = virtualSpacers({ firstStart, lastEnd, totalSize, scrollMargin: 40 })
    // rendered rows + both spacers must fill the list exactly, or the scrollbar lies
    expect(top + (lastEnd - firstStart) + bottom).toBe(totalSize)
  })

  it('collapses to a bare top spacer at the very first row', () => {
    expect(virtualSpacers({ firstStart: 40, lastEnd: 260, totalSize: 4400, scrollMargin: 40 }))
      .toEqual({ top: 0, bottom: 4180 })
  })

  it('behaves like the pre-scrollMargin version when there is no header', () => {
    expect(virtualSpacers({ firstStart: 440, lastEnd: 660, totalSize: 4400, scrollMargin: 0 }))
      .toEqual({ top: 440, bottom: 3740 })
  })

  it('puts the whole list below the rows when nothing is rendered', () => {
    expect(virtualSpacers({ firstStart: 0, lastEnd: 0, totalSize: 4400, scrollMargin: 40, empty: true }))
      .toEqual({ top: 0, bottom: 4400 })
  })

  it('never returns a negative height while the header height is still being measured', () => {
    // headerHeight arrives one frame late (rAF in the ResizeObserver), so for one
    // render the coordinates and the margin disagree.
    expect(virtualSpacers({ firstStart: 0, lastEnd: 100, totalSize: 100, scrollMargin: 40 }))
      .toEqual({ top: 0, bottom: 40 })
  })
})
