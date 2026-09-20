import { describe, it, expect } from 'vitest';
import { DEVICE_TEMPLATES_BY_KEY } from './deviceTemplates';
import {
  initialSelection, setRowChecked, setAllChecked, renameRow,
  revalidate, selectedCreateItems, hasBlockingError, checkedCount,
} from './templateSelection';

const dimmer = DEVICE_TEMPLATES_BY_KEY.get('dimmer')!;
const noIds = new Set<string>();

describe('initialSelection', () => {
  it('checks the required states only', () => {
    const rows = initialSelection(dimmer, 'alias.0.Lamp', noIds);
    expect(rows.filter((r) => r.checked).map((r) => r.name)).toEqual(['SET']);
  });

  it('keeps every state as a row, checked or not', () => {
    expect(initialSelection(dimmer, 'alias.0.Lamp', noIds)).toHaveLength(dimmer.states.length);
  });

  it('unchecks and marks a row whose target id already exists', () => {
    const rows = initialSelection(dimmer, 'alias.0.Lamp', new Set(['alias.0.Lamp.SET']));
    const set = rows.find((r) => r.name === 'SET')!;
    expect(set.collision).toBe(true);
    expect(set.checked).toBe(false);
  });
});

describe('setRowChecked / setAllChecked', () => {
  it('toggles one row by source name', () => {
    const rows = setRowChecked(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'ACTUAL', true);
    expect(rows.find((r) => r.name === 'ACTUAL')!.checked).toBe(true);
    expect(rows.find((r) => r.name === 'SET')!.checked).toBe(true);
  });

  it('does not toggle another row that transiently shares its display name', () => {
    // Rename SET to "ACTUAL" so two rows both display "ACTUAL" — one keyed by
    // source name SET, the other by source name ACTUAL. Addressing by source
    // name must reach only the intended row, unlike matching on `.name`.
    let rows = renameRow(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'SET', 'ACTUAL', 'alias.0.Lamp', noIds);
    rows = setAllChecked(rows, false);
    rows = setRowChecked(rows, 'ACTUAL', true);
    expect(rows.find((r) => r.source.name === 'ACTUAL')!.checked).toBe(true);
    expect(rows.find((r) => r.source.name === 'SET')!.checked).toBe(false);
  });

  it('checks everything except colliding rows', () => {
    const rows = setAllChecked(initialSelection(dimmer, 'alias.0.Lamp', new Set(['alias.0.Lamp.ACTUAL'])), true);
    expect(rows.find((r) => r.name === 'ACTUAL')!.checked).toBe(false);
    expect(rows.filter((r) => r.checked)).toHaveLength(dimmer.states.length - 1);
  });

  it('leaves an errored row unchecked when checking all', () => {
    // User renamed SET to the invalid "a b" and unchecked it to get past
    // hasBlockingError; pressing "All" afterwards must not silently re-check it.
    let rows = renameRow(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'SET', 'a b', 'alias.0.Lamp', noIds);
    rows = setRowChecked(rows, 'SET', false);
    rows = setAllChecked(rows, true);
    expect(rows.find((r) => r.source.name === 'SET')!.checked).toBe(false);
    expect(rows.filter((r) => r.checked)).toHaveLength(dimmer.states.length - 1);
  });

  it('unchecks everything', () => {
    expect(setAllChecked(initialSelection(dimmer, 'alias.0.Lamp', noIds), false).some((r) => r.checked)).toBe(false);
  });

  it('counts the checked rows', () => {
    expect(checkedCount(initialSelection(dimmer, 'alias.0.Lamp', noIds))).toBe(1);
  });
});

describe('renameRow', () => {
  it('renames and keeps the row checked', () => {
    const rows = renameRow(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'SET', 'Level', 'alias.0.Lamp', noIds);
    const row = rows.find((r) => r.source.name === 'SET')!;
    expect(row.name).toBe('Level');
    expect(row.error).toBeUndefined();
    expect(row.checked).toBe(true);
  });

  it('flags an empty name', () => {
    const rows = renameRow(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'SET', '', 'alias.0.Lamp', noIds);
    expect(rows.find((r) => r.source.name === 'SET')!.error).toBe('invalid');
  });

  it('flags a name that does not form a valid id', () => {
    const rows = renameRow(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'SET', 'a b', 'alias.0.Lamp', noIds);
    expect(rows.find((r) => r.source.name === 'SET')!.error).toBe('invalid');
  });

  it('flags a dotted name as invalid — it must stay one flat segment', () => {
    const rows = renameRow(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'SET', 'Foo.Bar', 'alias.0.Lamp', noIds);
    expect(rows.find((r) => r.source.name === 'SET')!.error).toBe('invalid');
  });

  it('trims a whitespace-padded rename before building the create item', () => {
    const rows = renameRow(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'SET', 'SET ', 'alias.0.Lamp', noIds);
    expect(rows.find((r) => r.source.name === 'SET')!.error).toBeUndefined();
    const items = selectedCreateItems(rows, 'alias.0.Lamp');
    const set = items.find((i) => i.id.startsWith('alias.0.Lamp.SET'))!;
    expect(set.id).toBe('alias.0.Lamp.SET');
    expect(set.common.name).toBe('SET');
  });

  it('sees a collision through the padding of an untrimmed name', () => {
    const rows = renameRow(
      initialSelection(dimmer, 'alias.0.Lamp', noIds),
      'ON_SET', 'ACTUAL ', 'alias.0.Lamp', new Set(['alias.0.Lamp.ACTUAL'])
    );
    const row = rows.find((r) => r.source.name === 'ON_SET')!;
    expect(row.collision).toBe(true);
    expect(row.checked).toBe(false);
  });

  it('flags a name that duplicates another row', () => {
    const rows = renameRow(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'SET', 'ACTUAL', 'alias.0.Lamp', noIds);
    expect(rows.find((r) => r.source.name === 'SET')!.error).toBe('duplicate');
  });

  it('flags a rename onto an existing object as a collision', () => {
    const rows = renameRow(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'SET', 'Level', 'alias.0.Lamp', new Set(['alias.0.Lamp.Level']));
    const row = rows.find((r) => r.source.name === 'SET')!;
    expect(row.collision).toBe(true);
    expect(row.checked).toBe(false);
  });
});

describe('revalidate', () => {
  it('recomputes collisions against a new parent id, keeping the checked set', () => {
    const rows = setRowChecked(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'ACTUAL', true);
    const moved = revalidate(rows, 'alias.0.Other', new Set(['alias.0.Other.ACTUAL']));
    expect(moved.find((r) => r.name === 'ACTUAL')!.collision).toBe(true);
    expect(moved.find((r) => r.name === 'ACTUAL')!.checked).toBe(false);
    expect(moved.find((r) => r.name === 'SET')!.checked).toBe(true);
  });

  it('clears a collision that no longer applies', () => {
    const rows = initialSelection(dimmer, 'alias.0.Lamp', new Set(['alias.0.Lamp.SET']));
    expect(revalidate(rows, 'alias.0.Other', noIds).find((r) => r.name === 'SET')!.collision).toBe(false);
  });

  it('is idempotent — applying it twice with the same inputs changes nothing further', () => {
    const rows = initialSelection(dimmer, 'alias.0.Lamp', new Set(['alias.0.Lamp.SET']));
    const once = revalidate(rows, 'alias.0.Lamp', new Set(['alias.0.Lamp.SET']));
    const twice = revalidate(once, 'alias.0.Lamp', new Set(['alias.0.Lamp.SET']));
    expect(twice).toEqual(once);
  });
});

describe('selectedCreateItems', () => {
  it('maps the checked rows onto create items below the parent', () => {
    const rows = setRowChecked(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'ON_SET', true);
    const items = selectedCreateItems(rows, 'alias.0.Lamp');
    expect(items).toEqual([
      {
        id: 'alias.0.Lamp.SET',
        objectType: 'state',
        common: { name: 'SET', type: 'number', role: 'level.dimmer', read: true, write: true, unit: '%' },
      },
      {
        id: 'alias.0.Lamp.ON_SET',
        objectType: 'state',
        common: { name: 'ON_SET', type: 'boolean', role: 'switch.light', read: true, write: true },
      },
    ]);
  });

  it('returns nothing when no row is checked', () => {
    expect(selectedCreateItems(setAllChecked(initialSelection(dimmer, 'alias.0.Lamp', noIds), false), 'alias.0.Lamp')).toEqual([]);
  });
});

describe('hasBlockingError', () => {
  it('is false for a clean selection', () => {
    expect(hasBlockingError(initialSelection(dimmer, 'alias.0.Lamp', noIds))).toBe(false);
  });

  it('is true while a checked row carries a rename error', () => {
    const rows = renameRow(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'SET', 'a b', 'alias.0.Lamp', noIds);
    expect(hasBlockingError(rows)).toBe(true);
  });

  it('ignores an error on an unchecked row', () => {
    let rows = renameRow(initialSelection(dimmer, 'alias.0.Lamp', noIds), 'SET', 'a b', 'alias.0.Lamp', noIds);
    rows = setRowChecked(rows, 'SET', false);
    expect(hasBlockingError(rows)).toBe(false);
  });
});
