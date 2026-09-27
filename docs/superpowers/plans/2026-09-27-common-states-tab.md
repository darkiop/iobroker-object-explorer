# `common.states` Editor Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a **States** tab to the object editor that edits `common.states` (the value→label map of an enumerated datapoint) as rows instead of raw JSON.

**Architecture:** All parsing, serializing and validation lives IO-free in a new `src/utils/commonStates.ts`, so it is unit-tested without jsdom and importable from a table cell as readily as from a tab. `src/components/tabs/StatesTab.tsx` is presentational only. `ObjectEditor.tsx` owns the draft through the existing `useDerivedDraft`, which supplies the stale banner and the drawer's dirty gate for free. The same parser retrofits the two existing read sites, which today assume the object encoding and silently render no labels for the array and string ones.

**Tech Stack:** React 18 + TypeScript strict (`noUnusedLocals`/`noUnusedParameters`), Vitest + `@testing-library/react` + jsdom, Tailwind v4, lucide-react.

**Spec:** [../specs/2026-09-27-common-states-tab-design.md](../specs/2026-09-27-common-states-tab-design.md) · **Idea:** [X in ideas.md](../../ideas.md#x--edit-commonstates-in-the-object-editor)

---

## File Structure

| File | Responsibility |
|---|---|
| Create `src/utils/commonStates.ts` | `parseStates`, `statesToValue`, `validateStates`, `lookupStateLabel`. No React, no IO. |
| Create `src/utils/commonStates.test.ts` | Unit tests for all four functions. |
| Create `src/components/tabs/StatesTab.tsx` | Row editor + raw-JSON mode. Props in, callbacks out; no hooks on data, no mutations. |
| Create `src/components/tabs/StatesTab.test.tsx` | Component tests. |
| Modify `src/types/iobroker.ts:23` | Widen `states` to the three encodings ioBroker accepts. |
| Modify `src/components/cells/EditableValueCell.tsx:166-167` | Read the label through `lookupStateLabel`. |
| Modify `src/components/modals/ValueEditModal.tsx:176-179, 293, 312` | Read the map through `parseStates`. |
| Modify `src/components/editor/ObjectEditor.tsx` | Tab union, visibility gate, draft, dirty, save, Save-button gate, render branch. |
| Modify `src/components/editor/ObjectEditor.test.tsx` | Visibility, Save gating, save payload. |
| Modify `docs/ideas.md`, `docs/features.md`, `README.md`, `CLAUDE.md`, `docs/manuel-tests.md` | User- and contributor-facing docs. |

Commands used throughout: `npm test -- <path>` (single file), `npm test` (suite), `npx tsc --noEmit -p tsconfig.app.json`, `npm run lint`.

---

### Task 1: `parseStates` — read all three encodings

**Files:**
- Create: `src/utils/commonStates.ts`
- Test: `src/utils/commonStates.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/utils/commonStates.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { parseStates } from './commonStates'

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
    // Integer-index keys enumerate before other string keys no matter what
    // order the source had (ECMA-262 OrdinaryOwnPropertyKeys), so `0` comes
    // first here. What matters is that `__proto__` survives as an ordinary
    // entry instead of reaching the prototype or being dropped.
    expect(parseStates(raw)).toEqual([
      { key: '0', label: 'off' },
      { key: '__proto__', label: 'evil' },
    ])
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- src/utils/commonStates.test.ts`
Expected: FAIL — `Failed to resolve import "./commonStates"`.

- [ ] **Step 3: Write the minimal implementation**

Create `src/utils/commonStates.ts`:

```ts
/**
 * `common.states` — the value→label map that makes an enumerated datapoint
 * readable. ioBroker accepts three encodings for it:
 *
 *   {"0":"off","1":"on"}   object form — what admin writes
 *   ["off","on"]           array form  — the index is the value
 *   "0:off;1:on"           string form — semicolon-separated pairs
 *
 * Everything here is pure: the editor tab, the table's value cell and the
 * value dialog all read the map through these helpers, so the two legacy
 * encodings are understood in exactly one place.
 */

export type StatesRaw = Record<string, string> | string[] | string | undefined;

/** One row of the map, the shape the editor tab drafts in. */
export interface StateEntry {
  key: string;
  label: string;
}

const isNumericKey = (key: string) => key !== '' && Number.isFinite(Number(key));

function parseStatesString(raw: string): StateEntry[] {
  const out: StateEntry[] = [];
  for (const segment of raw.split(';')) {
    const trimmed = segment.trim();
    if (!trimmed) continue;
    // Only the *first* colon separates — a label may contain one.
    const sep = trimmed.indexOf(':');
    if (sep === -1) {
      // No separator: the segment is both the value and its own label. Keeping
      // it visible beats dropping data the user could fix by hand.
      out.push({ key: trimmed, label: trimmed });
      continue;
    }
    out.push({ key: trimmed.slice(0, sep).trim(), label: trimmed.slice(sep + 1).trim() });
  }
  return out;
}

export function parseStates(raw: StatesRaw): StateEntry[] {
  if (raw === undefined || raw === null) return [];
  let entries: StateEntry[];
  if (typeof raw === 'string') {
    entries = parseStatesString(raw);
  } else if (Array.isArray(raw)) {
    entries = raw.map((label, index) => ({ key: String(index), label: String(label).trim() }));
  } else if (typeof raw === 'object') {
    // Object.entries yields own enumerable properties only, so a `__proto__`
    // key that arrived through JSON.parse shows up as an ordinary entry.
    entries = Object.entries(raw).map(([key, label]) => ({ key: key.trim(), label: String(label).trim() }));
  } else {
    return [];
  }
  // A `number` datapoint's keys are numbers; when they all are, show them in
  // numeric order regardless of the source order. A mixed set keeps its order,
  // because there is no order to restore.
  if (entries.length > 1 && entries.every((entry) => isNumericKey(entry.key))) {
    entries = [...entries].sort((a, b) => Number(a.key) - Number(b.key));
  }
  return entries;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- src/utils/commonStates.test.ts`
Expected: PASS, 10 tests.

- [ ] **Step 5: Commit**

```bash
git add src/utils/commonStates.ts src/utils/commonStates.test.ts
git commit -m "feat(utils): parse all three common.states encodings"
```

---

### Task 2: `statesToValue` — serialize back to the object form

**Files:**
- Modify: `src/utils/commonStates.ts`
- Test: `src/utils/commonStates.test.ts`

- [ ] **Step 1: Write the failing test**

Append to `src/utils/commonStates.test.ts`:

```ts
import { statesToValue } from './commonStates'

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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- src/utils/commonStates.test.ts`
Expected: FAIL — `statesToValue is not a function` / no export named `statesToValue`.

- [ ] **Step 3: Write the minimal implementation**

Append to `src/utils/commonStates.ts`:

```ts
/**
 * The editor always writes the object form: the legacy encodings convert
 * losslessly, nothing in the app or in ioBroker prefers them, and keeping the
 * source encoding would mean three serializers and three test paths.
 *
 * @returns `undefined` for an empty map, so the caller deletes
 *          `common.states` instead of writing `{}`.
 */
export function statesToValue(entries: StateEntry[]): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  let written = 0;
  for (const entry of entries) {
    const key = entry.key.trim();
    if (!key) continue;
    // A key named `__proto__` has to land as data rather than reach the
    // prototype — the rule utils/exportSchema.ts already applies to dynamic
    // key writes. A duplicate key overwrites; validateStates blocks the save
    // before that can happen silently.
    Object.defineProperty(out, key, {
      value: entry.label.trim(),
      enumerable: true,
      writable: true,
      configurable: true,
    });
    written++;
  }
  return written > 0 ? out : undefined;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- src/utils/commonStates.test.ts`
Expected: PASS, 18 tests.

- [ ] **Step 5: Commit**

```bash
git add src/utils/commonStates.ts src/utils/commonStates.test.ts
git commit -m "feat(utils): serialize common.states to the object form"
```

---

### Task 3: `validateStates` — block a broken map, warn on a type mismatch

**Files:**
- Modify: `src/utils/commonStates.ts`
- Test: `src/utils/commonStates.test.ts`

- [ ] **Step 1: Write the failing test**

Append to `src/utils/commonStates.test.ts`:

```ts
import { validateStates } from './commonStates'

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
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- src/utils/commonStates.test.ts`
Expected: FAIL — no export named `validateStates`.

- [ ] **Step 3: Write the minimal implementation**

Append to `src/utils/commonStates.ts`:

```ts
export type IssueKind = 'empty-key' | 'duplicate-key' | 'non-numeric-key';

export interface Issue {
  /** Index into the entry list the issue belongs to. */
  index: number;
  kind: IssueKind;
  severity: 'error' | 'warn';
}

/**
 * An `error` makes the map unusable and blocks the save; a `warn` is only
 * suspicious. A non-numeric key on a `number` datapoint is the warning case:
 * it is almost always a mistake, but an adapter may declare a type the keys do
 * not follow, and refusing to save would leave that map uneditable.
 */
export function validateStates(entries: StateEntry[], commonType?: string): Issue[] {
  const issues: Issue[] = [];
  const firstSeenAt = new Map<string, number>();
  entries.forEach((entry, index) => {
    const key = entry.key.trim();
    if (!key) {
      issues.push({ index, kind: 'empty-key', severity: 'error' });
      return;
    }
    const first = firstSeenAt.get(key);
    if (first === undefined) {
      firstSeenAt.set(key, index);
    } else {
      issues.push({ index, kind: 'duplicate-key', severity: 'error' });
      // Mark the original too, or the user sees only half of the pair and has
      // to guess which other row collides.
      if (!issues.some((i) => i.index === first && i.kind === 'duplicate-key')) {
        issues.push({ index: first, kind: 'duplicate-key', severity: 'error' });
      }
    }
    if (commonType === 'number' && !isNumericKey(key)) {
      issues.push({ index, kind: 'non-numeric-key', severity: 'warn' });
    }
  });
  return issues;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- src/utils/commonStates.test.ts`
Expected: PASS, 26 tests.

- [ ] **Step 5: Commit**

```bash
git add src/utils/commonStates.ts src/utils/commonStates.test.ts
git commit -m "feat(utils): validate a common.states draft"
```

---

### Task 4: `lookupStateLabel` — one label read, object form on the fast path

**Files:**
- Modify: `src/utils/commonStates.ts`
- Test: `src/utils/commonStates.test.ts`

- [ ] **Step 1: Write the failing test**

Append to `src/utils/commonStates.test.ts`:

```ts
import { lookupStateLabel } from './commonStates'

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
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- src/utils/commonStates.test.ts`
Expected: FAIL — no export named `lookupStateLabel`.

- [ ] **Step 3: Write the minimal implementation**

Append to `src/utils/commonStates.ts`:

```ts
/**
 * The label for one value, or `undefined` when the map has none.
 *
 * The object form is a single own-property read with no allocation: this runs
 * once per rendered row of a virtualized table, where the code it replaces was
 * a plain index. Only the two legacy encodings pay for `parseStates`.
 */
export function lookupStateLabel(raw: StatesRaw, val: unknown): string | undefined {
  if (raw === undefined || raw === null || val === undefined || val === null) return undefined;
  const key = String(val);
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return Object.prototype.hasOwnProperty.call(raw, key) ? String(raw[key]).trim() : undefined;
  }
  return parseStates(raw).find((entry) => entry.key === key)?.label;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- src/utils/commonStates.test.ts`
Expected: PASS, 33 tests.

- [ ] **Step 5: Commit**

```bash
git add src/utils/commonStates.ts src/utils/commonStates.test.ts
git commit -m "feat(utils): look up a common.states label for one value"
```

---

### Task 5: Widen the type and move both read sites onto the helpers

Widening `states` breaks both existing read sites at compile time, which is the point — they assume the object form. Both move in one task so `tsc` is green at the commit.

There is no new component test here: the behaviour under test is `lookupStateLabel`/`parseStates`, already covered in Tasks 1 and 4, and neither `EditableValueCell` nor `ValueEditModal` has a test harness (only `cells/EditableEnumCells.test.tsx` exists, for different components). Verification is the type checker plus the full suite; the visible result gets a manual row in Task 10.

**Files:**
- Modify: `src/types/iobroker.ts:23`
- Modify: `src/components/cells/EditableValueCell.tsx:166-167`
- Modify: `src/components/modals/ValueEditModal.tsx:176-179, 293, 312`

- [ ] **Step 1: Widen the declared type**

In `src/types/iobroker.ts`, replace line 23:

```ts
  states?: Record<string, string>;
```

with:

```ts
  // ioBroker also accepts `["off","on"]` (the index is the value) and
  // `"0:off;1:on"`. Read it through utils/commonStates.ts, never by indexing.
  states?: Record<string, string> | string[] | string;
```

- [ ] **Step 2: Run the type checker to see what breaks**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: FAIL, errors in `src/components/cells/EditableValueCell.tsx` and `src/components/modals/ValueEditModal.tsx` — an index signature is missing on `string[] | string | Record<string, string>`.

- [ ] **Step 3: Move `EditableValueCell` onto `lookupStateLabel`**

In `src/components/cells/EditableValueCell.tsx`, add to the imports:

```ts
import { lookupStateLabel } from '../../utils/commonStates';
```

Replace lines 166-167:

```ts
          const statesMap = obj?.common?.states;
          const stateLabel = statesMap && val !== null && val !== undefined ? statesMap[String(val)] : undefined;
```

with:

```ts
          const stateLabel = lookupStateLabel(obj?.common?.states, val);
```

- [ ] **Step 4: Move `ValueEditModal` onto `parseStates`**

In `src/components/modals/ValueEditModal.tsx`, add to the imports:

```ts
import { parseStates, lookupStateLabel } from '../../utils/commonStates';
```

Replace lines 176-177:

```ts
  const statesMap = obj?.common?.states;
  const hasStates = statesMap && Object.keys(statesMap).length > 0;
```

with:

```ts
  // Parsed once per open, not per render branch — the dropdown, the label on
  // the current value and the input-kind decision all read the same list.
  const stateEntries = useMemo(() => parseStates(obj?.common?.states), [obj?.common?.states]);
  const hasStates = stateEntries.length > 0;
```

Replace line 293:

```ts
                    const label = statesMap && state?.val !== null && state?.val !== undefined ? statesMap[String(state.val)] : undefined;
```

with:

```ts
                    const label = lookupStateLabel(obj?.common?.states, state?.val);
```

Replace line 312:

```ts
                  {statesMap && Object.entries(statesMap).map(([key, label]) => (
                    <option key={key} value={key}>{label} ({key})</option>
                  ))}
```

with:

```ts
                  {stateEntries.map(({ key, label }) => (
                    <option key={key} value={key}>{label} ({key})</option>
                  ))}
```

- [ ] **Step 5: Verify the type checker, the linter and the suite**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: no output (success).

Run: `npm run lint`
Expected: no errors.

Run: `npm test`
Expected: PASS, no regressions.

- [ ] **Step 6: Commit**

```bash
git add src/types/iobroker.ts src/components/cells/EditableValueCell.tsx src/components/modals/ValueEditModal.tsx
git commit -m "fix(states): read common.states through one parser, legacy forms included"
```

---

### Task 6: `StatesTab` — the row editor

**Files:**
- Create: `src/components/tabs/StatesTab.tsx`
- Test: `src/components/tabs/StatesTab.test.tsx`

- [ ] **Step 1: Write the failing test**

Create `src/components/tabs/StatesTab.test.tsx`:

```tsx
import { describe, it, expect, afterEach, vi } from 'vitest'
import { useState } from 'react'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import StatesTab from './StatesTab'
import type { StateEntry, Issue } from '../../utils/commonStates'

afterEach(() => cleanup())

const TWO: StateEntry[] = [{ key: '0', label: 'off' }, { key: '1', label: 'on' }]

/** Controlled render with a spy, for asserting what the tab asks for. */
function renderTab(props: Partial<Parameters<typeof StatesTab>[0]> = {}) {
  const setDraft = vi.fn()
  const defaults: Parameters<typeof StatesTab>[0] = {
    draft: TWO,
    setDraft,
    issues: [],
    currentVal: undefined,
    language: 'en',
  }
  render(<StatesTab {...defaults} {...props} />)
  return { setDraft: (props.setDraft as typeof setDraft) ?? setDraft }
}

/** Stateful host, for asserting what the tab looks like after its own edit. */
function Harness({ initial, issues = [], currentVal }: { initial: StateEntry[]; issues?: Issue[]; currentVal?: unknown }) {
  const [draft, setDraft] = useState(initial)
  return <StatesTab draft={draft} setDraft={setDraft} issues={issues} currentVal={currentVal} language="en" />
}

describe('StatesTab — rows', () => {
  it('renders one row per entry', () => {
    renderTab()
    expect((screen.getByTestId('states-key-0') as HTMLInputElement).value).toBe('0')
    expect((screen.getByTestId('states-label-0') as HTMLInputElement).value).toBe('off')
    expect((screen.getByTestId('states-key-1') as HTMLInputElement).value).toBe('1')
    expect((screen.getByTestId('states-label-1') as HTMLInputElement).value).toBe('on')
  })

  it('shows an empty state instead of a header when there are no entries', () => {
    renderTab({ draft: [] })
    expect(screen.getByTestId('states-empty')).toBeDefined()
  })

  it('editing a key reports the whole list back', () => {
    const { setDraft } = renderTab()
    fireEvent.change(screen.getByTestId('states-key-1'), { target: { value: '2' } })
    expect(setDraft).toHaveBeenCalledWith([{ key: '0', label: 'off' }, { key: '2', label: 'on' }])
  })

  it('editing a label reports the whole list back', () => {
    const { setDraft } = renderTab()
    fireEvent.change(screen.getByTestId('states-label-0'), { target: { value: 'Aus' } })
    expect(setDraft).toHaveBeenCalledWith([{ key: '0', label: 'Aus' }, { key: '1', label: 'on' }])
  })

  it('add appends an empty entry and focuses its key input', () => {
    render(<Harness initial={TWO} />)
    fireEvent.click(screen.getByTestId('states-add'))
    expect((screen.getByTestId('states-key-2') as HTMLInputElement).value).toBe('')
    expect(document.activeElement).toBe(screen.getByTestId('states-key-2'))
  })

  it('delete removes that row', () => {
    render(<Harness initial={TWO} />)
    fireEvent.click(screen.getByTestId('states-delete-0'))
    expect((screen.getByTestId('states-key-0') as HTMLInputElement).value).toBe('1')
    expect(screen.queryByTestId('states-key-1')).toBeNull()
  })
})

describe('StatesTab — issues', () => {
  it('marks a row carrying an error', () => {
    renderTab({ issues: [{ index: 1, kind: 'duplicate-key', severity: 'error' }] })
    expect(screen.getByTestId('states-issue-1').getAttribute('data-severity')).toBe('error')
    expect(screen.getByTestId('states-issue-1').getAttribute('aria-label')).toBe('Duplicate key')
    expect(screen.queryByTestId('states-issue-0')).toBeNull()
  })

  it('marks a row carrying only a warning', () => {
    renderTab({ issues: [{ index: 0, kind: 'non-numeric-key', severity: 'warn' }] })
    expect(screen.getByTestId('states-issue-0').getAttribute('data-severity')).toBe('warn')
  })
})

describe('StatesTab — current value marker', () => {
  it('marks the row whose key is the live value', () => {
    renderTab({ currentVal: 1 })
    expect(screen.queryByTestId('states-current-0')).toBeNull()
    expect(screen.getByTestId('states-current-1')).toBeDefined()
  })

  it('marks nothing when there is no live value', () => {
    renderTab({ currentVal: undefined })
    expect(screen.queryByTestId('states-current-0')).toBeNull()
    expect(screen.queryByTestId('states-current-1')).toBeNull()
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- src/components/tabs/StatesTab.test.tsx`
Expected: FAIL — `Failed to resolve import "./StatesTab"`.

- [ ] **Step 3: Write the implementation**

Create `src/components/tabs/StatesTab.tsx`:

```tsx
import { useRef } from 'react';
import { Plus, Trash2, AlertTriangle, AlertCircle, CircleDot } from 'lucide-react';
import type { StateEntry, Issue, IssueKind } from '../../utils/commonStates';

const inputCls = 'px-2.5 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-400 dark:focus:ring-blue-500 w-full';

const ISSUE_TEXT: Record<IssueKind, { en: string; de: string }> = {
  'empty-key': { en: 'Key is missing', de: 'Schlüssel fehlt' },
  'duplicate-key': { en: 'Duplicate key', de: 'Schlüssel doppelt' },
  'non-numeric-key': { en: 'Key is not a number, but the datapoint is', de: 'Schlüssel ist keine Zahl, der Datenpunkt aber schon' },
};

export interface StatesTabProps {
  draft: StateEntry[];
  setDraft: (entries: StateEntry[]) => void;
  /** Computed by the editor, which also gates Save on the errors in here. */
  issues: Issue[];
  /** The live `state.val`, for the read-only "current" marker. */
  currentVal: unknown;
  language: 'en' | 'de';
}

export default function StatesTab({ draft, setDraft, issues, currentVal, language }: StatesTabProps) {
  const isEn = language === 'en';
  // Focus is handed to the key input of a freshly added row. A ref rather than
  // state: the row that needs focus does not exist yet at the moment `add()`
  // runs, and a callback ref lets the input claim its own focus the instant it
  // mounts, with no extra render (an effect + setState round-trip would need
  // one, and — worse — calling setState from inside an effect body is exactly
  // the cascading-render pattern react-hooks/set-state-in-effect flags).
  const pendingFocusRef = useRef<number | null>(null);

  function focusIfPending(index: number) {
    return (el: HTMLInputElement | null) => {
      if (el && pendingFocusRef.current === index) {
        el.focus();
        pendingFocusRef.current = null;
      }
    };
  }

  const currentKey = currentVal === undefined || currentVal === null ? null : String(currentVal);

  function patch(index: number, part: Partial<StateEntry>) {
    setDraft(draft.map((entry, i) => (i === index ? { ...entry, ...part } : entry)));
  }

  function remove(index: number) {
    setDraft(draft.filter((_, i) => i !== index));
  }

  function add() {
    pendingFocusRef.current = draft.length;
    setDraft([...draft, { key: '', label: '' }]);
  }

  // The worst issue on a row decides its icon: an error hides a warning on the
  // same row, because the error is what blocks the save.
  function issueFor(index: number): Issue | undefined {
    const rowIssues = issues.filter((issue) => issue.index === index);
    return rowIssues.find((issue) => issue.severity === 'error') ?? rowIssues[0];
  }

  return (
    <div className="flex-1 min-h-0 overflow-auto px-5 py-4">
      <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
        {isEn
          ? 'Value list for this datapoint (common.states): the raw value on the left, the label shown for it on the right.'
          : 'Werteliste dieses Datenpunkts (common.states): links der Rohwert, rechts die Bezeichnung dafür.'}
      </p>

      {draft.length === 0 ? (
        <div data-testid="states-empty" className="text-sm text-gray-500 dark:text-gray-400 mb-3">
          {isEn ? 'No value list configured.' : 'Keine Werteliste konfiguriert.'}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5 mb-3">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-gray-400 dark:text-gray-500">
            <span className="w-32 shrink-0">{isEn ? 'Value' : 'Wert'}</span>
            <span className="flex-1">{isEn ? 'Label' : 'Bezeichnung'}</span>
            <span className="w-24 shrink-0" />
          </div>
          {draft.map((entry, index) => {
            const issue = issueFor(index);
            return (
              <div key={index} className="flex items-center gap-2">
                <input
                  ref={focusIfPending(index)}
                  data-testid={`states-key-${index}`}
                  value={entry.key}
                  onChange={(e) => patch(index, { key: e.target.value })}
                  aria-label={isEn ? `Value ${index + 1}` : `Wert ${index + 1}`}
                  className={`${inputCls} w-32 shrink-0 font-mono`}
                />
                <input
                  data-testid={`states-label-${index}`}
                  value={entry.label}
                  onChange={(e) => patch(index, { label: e.target.value })}
                  aria-label={isEn ? `Label ${index + 1}` : `Bezeichnung ${index + 1}`}
                  className={`${inputCls} flex-1`}
                />
                <div className="w-24 shrink-0 flex items-center gap-1.5">
                  {issue && (
                    <span
                      data-testid={`states-issue-${index}`}
                      data-severity={issue.severity}
                      title={isEn ? ISSUE_TEXT[issue.kind].en : ISSUE_TEXT[issue.kind].de}
                      aria-label={isEn ? ISSUE_TEXT[issue.kind].en : ISSUE_TEXT[issue.kind].de}
                      className={issue.severity === 'error' ? 'text-red-500 dark:text-red-400' : 'text-amber-500 dark:text-amber-400'}
                    >
                      {issue.severity === 'error' ? <AlertCircle size={14} /> : <AlertTriangle size={14} />}
                    </span>
                  )}
                  {currentKey !== null && entry.key.trim() === currentKey && (
                    <span
                      data-testid={`states-current-${index}`}
                      title={isEn ? 'Current value' : 'Aktueller Wert'}
                      className="flex items-center gap-1 text-xs text-blue-500 dark:text-blue-400"
                    >
                      <CircleDot size={12} />
                      {isEn ? 'current' : 'aktuell'}
                    </span>
                  )}
                  <button
                    type="button"
                    data-testid={`states-delete-${index}`}
                    onClick={() => remove(index)}
                    title={isEn ? 'Remove entry' : 'Eintrag entfernen'}
                    aria-label={isEn ? `Remove entry ${index + 1}` : `Eintrag ${index + 1} entfernen`}
                    className="ml-auto p-1 rounded text-gray-400 hover:text-red-500 dark:hover:text-red-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <button
        type="button"
        data-testid="states-add"
        onClick={add}
        className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
      >
        <Plus size={12} />
        {isEn ? 'Add entry' : 'Eintrag hinzufügen'}
      </button>
    </div>
  );
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- src/components/tabs/StatesTab.test.tsx`
Expected: PASS, 10 tests.

- [ ] **Step 5: Type-check and lint**

Run: `npx tsc --noEmit -p tsconfig.app.json && npm run lint`
Expected: no output from either.

- [ ] **Step 6: Commit**

```bash
git add src/components/tabs/StatesTab.tsx src/components/tabs/StatesTab.test.tsx
git commit -m "feat(tabs): row editor for common.states"
```

---

### Task 7: `StatesTab` — raw JSON mode

The toggle and the textarea text are local state, deliberately **not** part of the draft: a draft-held toggle would make switching modes count as an edit and trip the editor's dirty gate.

**Files:**
- Modify: `src/components/tabs/StatesTab.tsx`
- Test: `src/components/tabs/StatesTab.test.tsx`

- [ ] **Step 1: Write the failing test**

Append to `src/components/tabs/StatesTab.test.tsx`:

```tsx
describe('StatesTab — raw JSON mode', () => {
  it('rows are visible and the textarea is not, by default', () => {
    renderTab()
    expect(screen.getByTestId('states-key-0')).toBeDefined()
    expect(screen.queryByTestId('states-raw')).toBeNull()
  })

  it('the toggle shows the draft as JSON', () => {
    render(<Harness initial={TWO} />)
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    expect((screen.getByTestId('states-raw') as HTMLTextAreaElement).value)
      .toBe(JSON.stringify({ '0': 'off', '1': 'on' }, null, 2))
    expect(screen.queryByTestId('states-key-0')).toBeNull()
  })

  it('an empty draft opens as an empty object', () => {
    render(<Harness initial={[]} />)
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    expect((screen.getByTestId('states-raw') as HTMLTextAreaElement).value).toBe('{}')
  })

  it('valid JSON updates the draft', () => {
    render(<Harness initial={TWO} />)
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    fireEvent.change(screen.getByTestId('states-raw'), { target: { value: '{"5":"five"}' } })
    expect(screen.queryByTestId('states-raw-error')).toBeNull()
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    expect((screen.getByTestId('states-key-0') as HTMLInputElement).value).toBe('5')
    expect((screen.getByTestId('states-label-0') as HTMLInputElement).value).toBe('five')
  })

  it('invalid JSON shows an error and leaves the draft alone', () => {
    const { setDraft } = renderTab()
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    fireEvent.change(screen.getByTestId('states-raw'), { target: { value: '{"5":' } })
    expect(screen.getByTestId('states-raw-error')).toBeDefined()
    expect(setDraft).not.toHaveBeenCalled()
  })

  it('a JSON array is rejected — the object form is what gets saved', () => {
    const { setDraft } = renderTab()
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    fireEvent.change(screen.getByTestId('states-raw'), { target: { value: '["off","on"]' } })
    expect(screen.getByTestId('states-raw-error')).toBeDefined()
    expect(setDraft).not.toHaveBeenCalled()
  })

  it('an error clears once the text parses again', () => {
    render(<Harness initial={TWO} />)
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    fireEvent.change(screen.getByTestId('states-raw'), { target: { value: '{' } })
    expect(screen.getByTestId('states-raw-error')).toBeDefined()
    fireEvent.change(screen.getByTestId('states-raw'), { target: { value: '{"0":"off"}' } })
    expect(screen.queryByTestId('states-raw-error')).toBeNull()
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- src/components/tabs/StatesTab.test.tsx`
Expected: FAIL — `Unable to find an element by: [data-testid="states-raw-toggle"]`.

- [ ] **Step 3: Write the implementation**

In `src/components/tabs/StatesTab.tsx`, extend the imports:

```tsx
import { parseStates, statesToValue } from '../../utils/commonStates';
import type { StateEntry, Issue, IssueKind } from '../../utils/commonStates';
```

Add below the `focusRow` state:

```tsx
  // Raw mode is UI state, not draft state: making the toggle part of the draft
  // would count switching modes as an edit and trip the editor's dirty gate.
  // Both are lost when the editor switches tabs and unmounts this component —
  // the canonical map survives in the draft, an unparsable half-typed JSON
  // does not, and that is the intended trade.
  const [rawMode, setRawMode] = useState(false);
  const [rawText, setRawText] = useState('');
  const [rawError, setRawError] = useState<string | null>(null);

  function toggleRaw() {
    if (rawMode) { setRawMode(false); setRawError(null); return; }
    setRawText(JSON.stringify(statesToValue(draft) ?? {}, null, 2));
    setRawError(null);
    setRawMode(true);
  }

  function onRawChange(text: string) {
    setRawText(text);
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      setRawError((isEn ? 'Invalid JSON: ' : 'Ungültiges JSON: ') + (e instanceof Error ? e.message : String(e)));
      return;
    }
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      setRawError(isEn ? 'Expected a JSON object of value → label.' : 'JSON-Objekt aus Wert → Bezeichnung erwartet.');
      return;
    }
    setRawError(null);
    // A pasted map may carry numbers as labels; parseStates stringifies them.
    setDraft(parseStates(parsed as Record<string, string>));
  }
```

Then replace the component's whole `return (…)` block with this one. Raw mode
replaces the rows, the empty state and the Add button; the toggle sits below
either.

```tsx
  return (
    <div className="flex-1 min-h-0 overflow-auto px-5 py-4">
      <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
        {isEn
          ? 'Value list for this datapoint (common.states): the raw value on the left, the label shown for it on the right.'
          : 'Werteliste dieses Datenpunkts (common.states): links der Rohwert, rechts die Bezeichnung dafür.'}
      </p>

      {rawMode ? (
        <div className="flex flex-col gap-2 mb-3">
          <textarea
            data-testid="states-raw"
            value={rawText}
            onChange={(e) => onRawChange(e.target.value)}
            spellCheck={false}
            rows={12}
            aria-label={isEn ? 'Value list as JSON' : 'Werteliste als JSON'}
            className="w-full font-mono text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 p-2 focus:outline-none focus:ring-1 focus:ring-blue-400 dark:focus:ring-blue-500"
          />
          {rawError && (
            <div data-testid="states-raw-error" className="text-xs text-red-500 dark:text-red-400">{rawError}</div>
          )}
        </div>
      ) : draft.length === 0 ? (
        <div data-testid="states-empty" className="text-sm text-gray-500 dark:text-gray-400 mb-3">
          {isEn ? 'No value list configured.' : 'Keine Werteliste konfiguriert.'}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5 mb-3">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-gray-400 dark:text-gray-500">
            <span className="w-32 shrink-0">{isEn ? 'Value' : 'Wert'}</span>
            <span className="flex-1">{isEn ? 'Label' : 'Bezeichnung'}</span>
            <span className="w-24 shrink-0" />
          </div>
          {draft.map((entry, index) => {
            const issue = issueFor(index);
            return (
              <div key={index} className="flex items-center gap-2">
                <input
                  ref={focusIfPending(index)}
                  data-testid={`states-key-${index}`}
                  value={entry.key}
                  onChange={(e) => patch(index, { key: e.target.value })}
                  aria-label={isEn ? `Value ${index + 1}` : `Wert ${index + 1}`}
                  className={`${inputCls} w-32 shrink-0 font-mono`}
                />
                <input
                  data-testid={`states-label-${index}`}
                  value={entry.label}
                  onChange={(e) => patch(index, { label: e.target.value })}
                  aria-label={isEn ? `Label ${index + 1}` : `Bezeichnung ${index + 1}`}
                  className={`${inputCls} flex-1`}
                />
                <div className="w-24 shrink-0 flex items-center gap-1.5">
                  {issue && (
                    <span
                      data-testid={`states-issue-${index}`}
                      data-severity={issue.severity}
                      title={isEn ? ISSUE_TEXT[issue.kind].en : ISSUE_TEXT[issue.kind].de}
                      aria-label={isEn ? ISSUE_TEXT[issue.kind].en : ISSUE_TEXT[issue.kind].de}
                      className={issue.severity === 'error' ? 'text-red-500 dark:text-red-400' : 'text-amber-500 dark:text-amber-400'}
                    >
                      {issue.severity === 'error' ? <AlertCircle size={14} /> : <AlertTriangle size={14} />}
                    </span>
                  )}
                  {currentKey !== null && entry.key.trim() === currentKey && (
                    <span
                      data-testid={`states-current-${index}`}
                      title={isEn ? 'Current value' : 'Aktueller Wert'}
                      className="flex items-center gap-1 text-xs text-blue-500 dark:text-blue-400"
                    >
                      <CircleDot size={12} />
                      {isEn ? 'current' : 'aktuell'}
                    </span>
                  )}
                  <button
                    type="button"
                    data-testid={`states-delete-${index}`}
                    onClick={() => remove(index)}
                    title={isEn ? 'Remove entry' : 'Eintrag entfernen'}
                    aria-label={isEn ? `Remove entry ${index + 1}` : `Eintrag ${index + 1} entfernen`}
                    className="ml-auto p-1 rounded text-gray-400 hover:text-red-500 dark:hover:text-red-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!rawMode && (
        <button
          type="button"
          data-testid="states-add"
          onClick={add}
          className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
        >
          <Plus size={12} />
          {isEn ? 'Add entry' : 'Eintrag hinzufügen'}
        </button>
      )}

      <label className="flex items-center gap-2 mt-4 text-xs text-gray-500 dark:text-gray-400 select-none">
        <input
          type="checkbox"
          data-testid="states-raw-toggle"
          checked={rawMode}
          onChange={toggleRaw}
        />
        {isEn ? 'Edit as JSON' : 'Als JSON bearbeiten'}
      </label>
    </div>
  );
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- src/components/tabs/StatesTab.test.tsx`
Expected: PASS, 17 tests.

- [ ] **Step 5: Type-check and lint**

Run: `npx tsc --noEmit -p tsconfig.app.json && npm run lint`
Expected: no output from either.

- [ ] **Step 6: Commit**

```bash
git add src/components/tabs/StatesTab.tsx src/components/tabs/StatesTab.test.tsx
git commit -m "feat(tabs): raw JSON mode in the States tab"
```

---

### Task 8: Wire the tab into `ObjectEditor`

**Files:**
- Modify: `src/components/editor/ObjectEditor.tsx`
- Test: `src/components/editor/ObjectEditor.test.tsx`

- [ ] **Step 1: Write the failing test**

In `src/components/editor/ObjectEditor.test.tsx`, add a stub next to the other tab mocks (after the `vi.mock('../tabs/CustomTab', …)` block). The stub exposes two draft edits so the editor's own validation and save path can be driven without the real tab:

```tsx
vi.mock('../tabs/StatesTab', () => ({
  default: ({ draft, setDraft }: { draft: { key: string; label: string }[]; setDraft: (d: { key: string; label: string }[]) => void }) => (
    <div data-testid="states-tab-content">
      <span data-testid="states-draft">{JSON.stringify(draft)}</span>
      <button data-testid="states-make-duplicate" onClick={() => setDraft([{ key: '1', label: 'a' }, { key: '1', label: 'b' }])}>dup</button>
      <button data-testid="states-clear" onClick={() => setDraft([])}>clear</button>
    </div>
  ),
}))
```

Then append these suites at the end of the file:

```tsx
describe('ObjectEditor — States tab visibility', () => {
  it('visible for a number state', () => {
    renderEditor()
    expect(screen.getByRole('button', { name: 'States' })).toBeDefined()
  })

  it('visible for a string state', () => {
    renderEditor({ obj: makeObj(STATE_ID, { common: { name: 'Mode', type: 'string', read: true, write: true } }) })
    expect(screen.getByRole('button', { name: 'States' })).toBeDefined()
  })

  it('NOT visible for a boolean state — the map is not evaluated there', () => {
    renderEditor({ obj: makeObj(STATE_ID, { common: { name: 'Switch', type: 'boolean', read: true, write: true } }) })
    expect(screen.queryByRole('button', { name: 'States' })).toBeNull()
  })

  it('NOT visible for a folder', () => {
    renderEditor({ obj: makeObj(STATE_ID, { type: 'folder', common: { name: 'Folder' } }) })
    expect(screen.queryByRole('button', { name: 'States' })).toBeNull()
  })

  it('clicking the States tab switches to its content', () => {
    renderEditor()
    fireEvent.click(screen.getByRole('button', { name: 'States' }))
    expect(screen.getByTestId('states-tab-content')).toBeDefined()
  })
})

describe('ObjectEditor — States tab draft', () => {
  const legacyObj = makeObj(STATE_ID, {
    common: { name: 'Mode', type: 'number', read: true, write: true, states: ['off', 'on'] },
  })

  it('seeds the draft from the legacy array form', () => {
    renderEditor({ obj: legacyObj, initialTab: 'states' })
    expect(screen.getByTestId('states-draft').textContent)
      .toBe(JSON.stringify([{ key: '0', label: 'off' }, { key: '1', label: 'on' }]))
  })

  it('reports no unsaved changes for a legacy map that was only normalised for display', () => {
    const onDirtyChange = vi.fn()
    renderEditor({ obj: legacyObj, initialTab: 'states', onDirtyChange })
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)
  })

  it('Save writes the object form', () => {
    renderEditor({ obj: legacyObj, initialTab: 'states' })
    fireEvent.click(screen.getByRole('button', { name: /Save/ }))
    const written = putMutate.mock.calls[0][0] as { obj: IoBrokerObject }
    expect(written.obj.common.states).toEqual({ '0': 'off', '1': 'on' })
    expect(toastSpy).toHaveBeenCalledWith('Saved', 'success')
  })

  it('Save removes common.states when the last entry is deleted', () => {
    renderEditor({ obj: legacyObj, initialTab: 'states' })
    fireEvent.click(screen.getByTestId('states-clear'))
    fireEvent.click(screen.getByRole('button', { name: /Save/ }))
    const written = putMutate.mock.calls[0][0] as { obj: IoBrokerObject }
    expect('states' in written.obj.common).toBe(false)
  })

  it('Save is blocked while a duplicate key stands', () => {
    renderEditor({ obj: legacyObj, initialTab: 'states' })
    expect((screen.getByRole('button', { name: /Save/ }) as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(screen.getByTestId('states-make-duplicate'))
    expect((screen.getByRole('button', { name: /Save/ }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /Save/ }))
    expect(putMutate).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- src/components/editor/ObjectEditor.test.tsx`
Expected: FAIL — `Unable to find an accessible element with the role "button" and name "States"`.

- [ ] **Step 3: Wire the tab in**

All edits are in `src/components/editor/ObjectEditor.tsx`.

Imports — add next to the other tab imports and the util imports:

```ts
import StatesTab from '../tabs/StatesTab';
import { parseStates, statesToValue, validateStates } from '../../utils/commonStates';
```

The `initialTab` prop union (line ~30) and the `Tab` type (line ~43) each gain `'states'`:

```ts
  initialTab?: 'details' | 'history' | 'json' | 'alias' | 'custom' | 'usage' | 'smartname' | 'states';
```

```ts
type Tab = 'details' | 'history' | 'json' | 'alias' | 'custom' | 'usage' | 'smartname' | 'states';
```

`SAVEABLE_TABS` gains it too:

```ts
const SAVEABLE_TABS: ReadonlySet<Tab> = new Set(['json', 'alias', 'custom', 'smartname', 'states']);
```

Draft, below the SmartName draft block:

```ts
  // States tab. `rawStates` is hoisted for the same reason `rawSmartName` is:
  // an optional-chained member expression as a dependency is opaque to the
  // compiler, which then cannot prove the memoization safe to keep.
  const rawStates = obj.common?.states;
  const statesSource = useMemo(() => parseStates(rawStates), [rawStates]);
  const states = useDerivedDraft(statesSource, deepEqual);
  const statesDraft = states.draft;
  const statesIssues = useMemo(
    () => validateStates(statesDraft, obj.common?.type),
    [statesDraft, obj.common?.type],
  );
  const statesHasErrors = statesIssues.some((issue) => issue.severity === 'error');
  // Only where ioBroker evaluates the map. Same shape of gate as the alias
  // tab's `id.startsWith('alias.')`.
  const showStatesTab = obj.type === 'state' && (obj.common?.type === 'number' || obj.common?.type === 'string');
```

`activeDraft` gains a branch:

```ts
  const activeDraft =
    tab === 'json' ? json
    : tab === 'alias' ? aliasDraft
    : tab === 'custom' ? custom
    : tab === 'smartname' ? smartName
    : tab === 'states' ? states
    : null;
```

`isDirty` gains a branch — the draft against what it was derived from, like the
alias and custom branches. Comparing against `rawStates` instead would report a
legacy-encoded map as dirty the moment the tab opens:

```ts
    if (tab === 'states') return !deepEqual(statesDraft, statesSource);
```

and its two deps join the dependency array: `statesDraft, statesSource`.

Save handler, next to `handleSaveSmartName`:

```ts
  function handleSaveStates() {
    // The button is disabled in this state; this is the belt to that braces.
    if (statesHasErrors) return;
    states.markOwnChange();
    const value = statesToValue(statesDraft);
    const newCommon: IoBrokerObjectCommon = { ...obj.common };
    if (value === undefined) {
      delete newCommon.states;
    } else {
      newCommon.states = value;
    }
    // putObject, not extendObject: extend merges, so a removed key would
    // survive the write.
    putObject.mutate({ id, obj: { ...obj, common: newCommon } }, {
      onSuccess: () => showToast(isEn ? 'Saved' : 'Gespeichert', 'success'),
      onError: (err) => showToast((isEn ? 'Save failed: ' : 'Speichern fehlgeschlagen: ') + String(err), 'error'),
    });
  }
```

and its dispatch line in `handleSave`:

```ts
    if (tab === 'states') { handleSaveStates(); return; }
```

Tab bar — add `'states'` to the array and its label to the ternary chain:

```tsx
            {(['details', ...(hasHistory(obj) ? ['history'] : []), 'json', ...(id.startsWith('alias.') ? ['alias'] : []), ...(showStatesTab ? ['states'] : []), 'custom', 'smartname', 'usage'] as Tab[]).map((t) => (
```

```tsx
                {t === 'details' ? 'Details' : t === 'history' ? (isEn ? 'History' : 'Verlauf') : t === 'json' ? 'JSON' : t === 'alias' ? 'Alias' : t === 'states' ? 'States' : t === 'custom' ? 'Custom' : t === 'smartname' ? 'SmartName' : (isEn ? 'Usage' : 'Verwendung')}
```

Render branch, after the `smartname` one:

```tsx
            {tab === 'states' && (
              <StatesTab
                draft={statesDraft}
                setDraft={states.setDraft}
                issues={statesIssues}
                currentVal={state?.val}
                language={language}
              />
            )}
```

Save button — extend the `disabled` expression:

```tsx
                disabled={putObject.isPending || !SAVEABLE_TABS.has(tab) || (tab === 'states' && statesHasErrors)}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- src/components/editor/ObjectEditor.test.tsx`
Expected: PASS — the 10 new tests plus every pre-existing one in the file.

- [ ] **Step 5: Run the full suite, the type checker and the linter**

Run: `npm test`
Expected: PASS, no regressions.

Run: `npx tsc --noEmit -p tsconfig.app.json && npm run lint`
Expected: no output from either.

- [ ] **Step 6: Verify it in the browser**

Run: `npm run dev`, open http://localhost:5173, click a `number` datapoint that
has a states map (e.g. any `…mode` or `…state` datapoint of a zigbee/hm-rpc
instance), open the **States** tab.

Expected: the rows show the map, the row matching the live value is marked
"current", `Add entry` focuses the new value field, a duplicate value greys out
Save, `Edit as JSON` shows the same map as JSON, and Save raises "Saved" while
the editor stays open.

- [ ] **Step 7: Commit**

```bash
git add src/components/editor/ObjectEditor.tsx src/components/editor/ObjectEditor.test.tsx
git commit -m "feat(editor): States tab for common.states"
```

---

### Task 9: Docs

**Files:**
- Modify: `docs/ideas.md`
- Modify: `docs/features.md:100` (the editor's tab list)
- Modify: `README.md:426-434` (the editor's tab list and the saving note)
- Modify: `CLAUDE.md` (the **Object editor** bullet under Key Components)
- Modify: `docs/manuel-tests.md` (new section `P · States-Tab`)

- [ ] **Step 1: Flip idea X to done and link the plan**

In `docs/ideas.md`, in the *4 · Editing behaviour* table, change the X row's
status cell from `⬜` to `✅ 2026-09-27`. At the end of the `### X — Edit
common.states in the object editor` block, replace the `Design:` line with:

```markdown
Planned in: [superpowers/plans/2026-09-27-common-states-tab.md](superpowers/plans/2026-09-27-common-states-tab.md) — design: [superpowers/specs/2026-09-27-common-states-tab-design.md](superpowers/specs/2026-09-27-common-states-tab-design.md)
```

- [ ] **Step 2: Update `docs/features.md`**

Insert after the `- **Custom** tab: adapter-specific settings (`common.custom`)` line:

```markdown
- **States** tab: the value→label list (`common.states`) as rows — one value and its label per row, add and remove entries, a read-only marker on the row matching the live value, and an "Edit as JSON" mode for pasting a whole map. Shown only for `number` and `string` states, the two types where ioBroker evaluates the list. Reads all three encodings ioBroker accepts (object, `["off","on"]`, `"0:off;1:on"`) and always saves the object form; an empty list removes `common.states`. An empty value or a duplicate value blocks Save
```

In the same file, extend the saving line so it names the new tab:

```markdown
- Saving on JSON / Alias / Custom / SmartName / States shows a "Saved" toast and keeps the editor open; renaming or moving follows the object to its new id instead of closing it
```

- [ ] **Step 3: Update `README.md`**

Line 426 — add States to the tab list:

```markdown
- **Tabs**: Details, JSON, Alias (only for `alias.*` ids), States (only for `number`/`string` states), Custom Settings, SmartName, Usage, and History (only when history is configured)
```

Insert a bullet after the **Alias** one:

```markdown
  - **States**: the value→label list (`common.states`) as rows — value, label, add, remove; the row matching the live value is marked "current" (read-only — values are set in the Details tab or the value dialog); "Edit as JSON" swaps the rows for the raw map for pasting. Reads the object, array and `"0:off;1:on"` encodings and always saves the object form; clearing the list removes the field. An empty or duplicate value blocks Save
```

Line 434 — add States to the saving note:

```markdown
- **Saving**: JSON / Alias / Custom Settings / SmartName / States have an explicit Save button and a "Saved" toast — the editor stays open afterward, so you can keep working on the same or the next datapoint
```

- [ ] **Step 4: Update `CLAUDE.md`**

In the **Object editor** bullet under *Key Components*, add the tab to the
`tabs/` list, between `AliasTab` and `CustomTab`:

```markdown
`StatesTab` (`common.states` value→label rows, plus a raw-JSON mode; only for `number`/`string` states)
```

And in the *Key Patterns* list, add a bullet after **JSON export schema**:

```markdown
- **`common.states` has three encodings**: `{"0":"off"}`, `["off","on"]` (index is the value) and `"0:off;1:on"`. `src/types/iobroker.ts` declares all three, and every read goes through `src/utils/commonStates.ts` (`parseStates` / `lookupStateLabel`) — never by indexing the field, which is what `EditableValueCell` and `ValueEditModal` used to do and why the legacy forms rendered no labels. `lookupStateLabel` keeps the object form on an allocation-free fast path because it runs once per rendered table row. Writes always emit the object form (`statesToValue`), and an empty map deletes the field rather than writing `{}`.
```

- [ ] **Step 5: Add the manual-test section**

Append to `docs/manuel-tests.md`, before the `## Ohne automatische Abdeckung`
section, a new section in the same HTML table shape the other sections use:

```markdown
## P · States-Tab

Der States-Tab im Objekt-Editor (`number`/`string`-State → Tab „States"). Deckt ab, was die Suite nicht sieht: Fokus nach „Eintrag hinzufügen", Scrollverhalten bei langen Listen und der Marker gegen einen live wechselnden Wert.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Test</th><th align="left">Schritte</th><th align="left">Erwartet</th><th align="left">2026-09-27</th></tr></thead>
<tbody>
<tr><td>P1</td><td>Fokus nach „Eintrag hinzufügen"</td><td>States-Tab öffnen, „Eintrag hinzufügen" klicken</td><td>Neue Zeile unten, Cursor steht im <em>Wert</em>-Feld der neuen Zeile, Tippen landet dort</td><td>⬜</td></tr>
<tr><td>P2</td><td>Lange Liste scrollt im Tab</td><td>Einen Datenpunkt mit ~30 Einträgen öffnen (oder im JSON-Modus 30 Einträge einfügen)</td><td>Die Liste scrollt im Tab-Bereich, Kopfzeile des Editors und Footer mit „Speichern" bleiben stehen</td><td>⬜</td></tr>
<tr><td>P3</td><td>Marker folgt dem Live-Wert</td><td>States-Tab offen lassen, den Wert von außen ändern (Adapter oder zweites Fenster)</td><td>Die Markierung „aktuell" wandert auf die passende Zeile, ohne den Entwurf anzufassen</td><td>⬜</td></tr>
<tr><td>P4</td><td>JSON-Modus und Rückweg</td><td>„Als JSON bearbeiten" an, Map per Zwischenablage ersetzen, Haken wieder abwählen</td><td>Zeilen zeigen die eingefügte Map, numerische Schlüssel numerisch sortiert; ungültiges JSON zeigt den Fehler und lässt die Zeilen unverändert</td><td>⬜</td></tr>
<tr><td>P5</td><td>Tabwechsel wirft den Rohtext weg</td><td>Im JSON-Modus etwas Unparsbares tippen, auf „Details" und zurück auf „States"</td><td>Tab startet wieder in der Zeilenansicht mit der letzten gültigen Map — der unparsbare Text ist weg, absichtlich</td><td>⬜</td></tr>
<tr><td>P6</td><td>Dirty-Gate greift</td><td>Eine Bezeichnung ändern, dann Escape bzw. eine andere Zeile anklicken</td><td>Rückfrage „Änderungen verwerfen?" erscheint; nach „Speichern" verschwindet sie</td><td>⬜</td></tr>
<tr><td>P7</td><td>Werte-Spalte in der Tabelle</td><td>Bei einem Datenpunkt mit Legacy-Map (<code>["off","on"]</code>) in die Tabelle schauen</td><td>Value-Spalte zeigt <code>off (0)</code> statt nur <code>0</code>; der Wert-Dialog zeigt dasselbe Dropdown</td><td>⬜</td></tr>
</tbody>
</table>

---
```

- [ ] **Step 6: Refresh the metrics**

Invoke the `refreshing-project-docs` skill to re-verify `docs/stats.md` against
the new files, and `docs/features.md` against the shipped feature.

- [ ] **Step 7: Commit**

```bash
git add docs/ideas.md docs/features.md docs/manuel-tests.md docs/stats.md README.md CLAUDE.md
git commit -m "docs: the States tab (idea X)"
```

---

## Verification checklist

- [ ] `npm test` — full suite green
- [ ] `npx tsc --noEmit -p tsconfig.app.json` — no output
- [ ] `npm run lint` — no errors
- [ ] `npm run build` — succeeds
- [ ] Browser pass on Task 8 Step 6 plus the `P` rows of `docs/manuel-tests.md`
