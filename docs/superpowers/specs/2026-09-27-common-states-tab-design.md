# Design — `common.states` editor tab (idea X)

**Date:** 2026-09-27 · **Idea:** [X — Edit `common.states` in the object editor](../../ideas.md#x--edit-commonstates-in-the-object-editor)

## Problem

`common.states` is the value→label map ioBroker uses to render an enumerated
datapoint (`{"0":"off","1":"on"}`). The app reads it in two places and can write
it in one, but never lets a user edit it:

| Site | What it does today |
|---|---|
| [`cells/EditableValueCell.tsx:166`](../../../src/components/cells/EditableValueCell.tsx#L166) | Indexes `common.states[String(val)]` to label the Value column |
| [`modals/ValueEditModal.tsx:176-312`](../../../src/components/modals/ValueEditModal.tsx#L176) | Switches the value input to a dropdown over `Object.entries(states)` |
| [`utils/deviceTemplates.ts:30`](../../../src/utils/deviceTemplates.ts#L30) | `templateCommon()` writes a template state's `states` on create |

Changing an existing map means hand-editing raw JSON in the editor's JSON tab.
Both read sites also assume the object form, so the two legacy encodings render
no labels at all.

`src/types/iobroker.ts:23` declares the field as `Record<string, string>`, but
ioBroker accepts three encodings:

```
{"0":"off","1":"on"}    object form — what admin writes
["off","on"]            array form  — index is the value
"0:off;1:on"            string form — semicolon-separated pairs
```

## Scope

A dedicated **States** tab in the object editor that edits the map as rows,
reads all three encodings and saves the object form.

Out of scope: writing a value from the tab, reordering entries, applying a map
to sibling datapoints, and editing the map for anything but a `number`/`string`
state. See [Known gaps](#known-gaps).

## Data model

`src/types/iobroker.ts` widens to what ioBroker actually allows:

```ts
states?: Record<string, string> | string[] | string;
```

All logic is IO-free in a new `src/utils/commonStates.ts`, so it is unit-tested
without jsdom and importable from a cell as readily as from a tab — the reason
it is not a pair of named exports on the tab component the way
`initSmartNameDraft` / `smartNameDraftToValue` sit on `SmartNameTab.tsx`:
`EditableValueCell` would then import a tab component and drag its imports into
every table row.

```ts
export type StatesRaw = Record<string, string> | string[] | string | undefined;
export interface StateEntry { key: string; label: string }
export type IssueKind = 'empty-key' | 'duplicate-key' | 'non-numeric-key';
export interface Issue { index: number; kind: IssueKind; severity: 'error' | 'warn' }

export function parseStates(raw: StatesRaw): StateEntry[];
export function statesToValue(entries: StateEntry[]): Record<string, string> | undefined;
export function validateStates(entries: StateEntry[], commonType?: string): Issue[];
export function lookupStateLabel(raw: StatesRaw, val: unknown): string | undefined;
```

### `parseStates`

| Input | Result |
|---|---|
| `undefined` / `null` | `[]` |
| Object | `Object.entries` order, label via `String(v)` (an adapter may store a number) |
| Array | key is the index as a string, label via `String(v)` |
| String | split on `;`; the **first** `:` in a segment splits key from label; a segment with no `:` yields key = label = segment; empty segments are dropped |

Keys and labels are trimmed. If every key parses as a number the entries are
sorted numerically, otherwise source order is kept.

### `statesToValue`

Trims, drops entries with an empty key, and returns `undefined` for an empty
list so the caller deletes `common.states` instead of writing `{}` — the same
contract `smartNameDraftToValue` has. Keys are written as own properties via
`Object.defineProperty`, so a key named `__proto__` stays data. This is the rule
`utils/exportSchema.ts` already applies to dynamic key writes.

### `validateStates`

| Issue | Severity | Why |
|---|---|---|
| Empty key | `error` | The entry cannot address a value |
| Duplicate key | `error` | Silent loss — the last one would win |
| Key is not numeric while `common.type === 'number'` | `warn` | Suspicious, not always wrong |

An empty label is not an issue: ioBroker falls back to the raw value.

Errors block saving; the warning does not.

## Wiring in `ObjectEditor.tsx`

One branch each, following the `smartname` tab: the `Tab` union, the
`initialTab` prop union, the tab array, the label ternary, `SAVEABLE_TABS`,
`activeDraft`, `isDirty` and `handleSave`.

**Visibility.** `obj.type === 'state' && (obj.common?.type === 'number' ||
obj.common?.type === 'string')` — the two types for which ioBroker evaluates the
map. Same shape as the `alias` tab's `id.startsWith('alias.')` gate. Tab order:
`details · history · json · alias · states · custom · smartname · usage`.

**Draft.** `const rawStates = obj.common?.states` is hoisted out of the
dependency array before the `useMemo`, for the reason stated on `rawSmartName`:
an optional-chained member expression as a dep is opaque to the compiler, which
then cannot prove the memoization safe to keep.

```ts
const rawStates = obj.common?.states;
const statesSource = useMemo(() => parseStates(rawStates), [rawStates]);
const states = useDerivedDraft(statesSource, deepEqual);
```

`useDerivedDraft` supplies the shared stale banner, the re-seed-while-untouched
rule and `markOwnChange`, so the drawer's dirty gate needs no new code.

**Dirty.** `!deepEqual(states.draft, statesSource)` — the draft against what it
was derived from, like the `alias` and `custom` branches. Comparing against
`rawStates` instead would report a legacy-encoded object as dirty the moment the
tab opens and prompt "discard changes?" on close without the user having typed
anything. Converting a legacy map is still one click, because the Save button's
enabled state does not depend on `isDirty`.

**Save.** `handleSaveStates` mirrors `handleSaveSmartName`: `markOwnChange()`,
then `putObject` with the whole object, `common.states` either set to
`statesToValue(draft)` or deleted when that is `undefined`. `extendObject` is
not usable here — it merges, so a removed key would survive the write.

**Save button.** The existing `disabled={putObject.isPending ||
!SAVEABLE_TABS.has(tab)}` gains `|| (tab === 'states' && statesSaveBlocked)`,
where `statesSaveBlocked` is `statesHasErrors || statesRawInvalid` —
`statesHasErrors` is derived from `validateStates` in the editor and passed to
the tab as `issues` as well; `statesRawInvalid` is the raw-JSON-doesn't-parse
signal the tab reports back via `onRawInvalidChange`.

## `src/components/tabs/StatesTab.tsx`

Presentational only — no data hook, no mutation.

```
Props: { draft: StateEntry[]; setDraft; issues: Issue[]; currentVal: unknown; language; onRawInvalidChange }
```

```
Key      Label            
[0    ]  [aus         ]  ●   🗑
[1    ]  [ein         ]      🗑
[2    ]  [automatik   ]  ⚠   🗑
[+ Eintrag hinzufügen]

[ ] Als JSON bearbeiten
```

A row is a key input, a label input, the marker slot and a delete button; an
issue renders as an icon carrying the reason via a native `title` +
`aria-label`, not `ui/Tooltip` — no tab under `tabs/` uses that shell. **Add
entry** appends `{ key: '', label: '' }` and focuses the new key input. The
marker is read-only and icon-only (a filled dot, no "current" / "aktuell" text
— it lost that to fit a narrow drawer) on the row whose key equals
`String(currentVal)`, which comes from the editor's existing `useStateDetail`
data. Writing values stays with `DetailsTab` and `ValueEditModal`. An empty map
renders a hint plus the add button.

**Raw mode.** The `Als JSON bearbeiten` toggle and the textarea's text are local
`useState` inside the tab, deliberately *not* part of the draft — a draft-held
toggle would make switching modes count as an edit. The textarea is seeded from
`statesToValue(draft)`; every keystroke is parsed, a valid object calls
`setDraft(parseStates(parsed))`, an invalid one shows a local error line and
leaves the draft alone. Switching editor tabs unmounts `StatesTab`, so raw mode
and any unparsable intermediate text are lost while the canonical map survives
in the draft. The toggle and text stay local rather than moving to
`ObjectEditor` (where `CustomTab`'s `shownAdapters` lives) — but the *validity*
of the raw text is not purely local: `ObjectEditor` must keep Save disabled
while the textarea holds something unparsable, so the tab reports that one bit
up via `onRawInvalidChange`, withdrawing it on unmount for the same reason tab
switching must not leave Save disabled by an error no longer on screen.

Strings are inline `isEn ? … : …` ternaries, the convention in the other tabs,
not `utils/i18n.ts`.

## Read path of the existing consumers

Widening the type breaks both read sites, which is the point: they go through
the new helpers and gain legacy support on the way.

- `EditableValueCell.tsx:166` → `lookupStateLabel(obj?.common?.states, val)`.
- `ValueEditModal.tsx:176-312` → `parseStates()` once; `hasStates` becomes
  `entries.length > 0` and the dropdown iterates `entries`.

`lookupStateLabel` must fast-path the object form — a direct own-property read on
`raw`, with `parseStates` reached only for the array and string encodings. It is
called once per rendered row of a virtualized table, where the current code is a
single index; routing every row through an array allocation is the kind of
per-render cost this table has already been bitten by (see the realtime and
tooltip notes in `CLAUDE.md`).

## Tests

`src/utils/commonStates.test.ts`
: all four input shapes; a `__proto__` key; a string segment with no colon; a
  non-string label; whitespace; numeric vs. mixed key sorting. `statesToValue`
  trimming, empty-key dropping and `undefined` on empty. The full
  `validateStates` matrix.

`src/components/tabs/StatesTab.test.tsx`
: rows render from the draft; add; delete; a duplicate key shows its error; the
  current-value marker lands on the right row; raw toggle round-trips; invalid
  JSON leaves the draft untouched.

`src/components/editor/ObjectEditor.test.tsx`
: tab present for a `number` state, absent for a `boolean` one; Save disabled
  while a duplicate key stands; Save writes the object form and deletes
  `common.states` when the last entry is removed.

## Docs

- `docs/ideas.md` — idea **X** row in *4 · Editing behaviour* plus its Details section.
- `CLAUDE.md` — the editor's tab enumeration under **Object editor**.
- `docs/features.md`, `README`, `HelpModal` per the `updating-user-docs` skill.
- `docs/manuel-tests.md` — focus after **Add entry**, scrolling with ~30 entries, marker placement.

## Known gaps

1. **A `boolean` or `mixed` state that already carries a map** has no States
   tab; the JSON tab remains the only way in. Real boolean maps exist, but the
   type gate is what keeps the tab off folders and devices.
2. **No manual ordering.** JS objects order integer-like keys ascending, so a
   hand-arranged order cannot survive a save. Offering drag-to-reorder would be
   a control that silently undoes itself.
3. **Raw mode and its text reset on an editor tab switch** (see above).
