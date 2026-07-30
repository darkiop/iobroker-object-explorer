# Full-Schema JSON Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every JSON export writes the complete field set of an ioBroker object — fields the object doesn't have appear as `null` — and the importer strips those `null`s again so the round-trip is lossless.

**Architecture:** One new IO-free util module `src/utils/exportSchema.ts` holds the field schema, the fill-in function, and the null-stripper. All existing JSON export call sites (three in `StateList.tsx`, one in `StateTree.tsx`, plus one in `StateListModals.tsx` found by review during Task 5b — five in total) delegate to it instead of hand-rolling their own object copy. `importDatapoints()` in `src/api/iobroker.ts` pipes the object through `stripNulls` before the PUT.

**Tech Stack:** TypeScript (strict, `noUnusedLocals`/`noUnusedParameters`), React 18, Vitest. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-07-26-full-schema-json-export-design.md`

---

## File Structure

| File | Responsibility |
|---|---|
| `src/utils/exportSchema.ts` (create) | Schema constants, `applyExportSchema`, `buildExportPayload`, `stripNulls`. IO-free, no React imports. |
| `src/utils/exportSchema.test.ts` (create) | Unit tests for the above. No DOM, no network. |
| `src/components/statelist/StateList.tsx` (modify) | Three JSON export call sites delegate to `buildExportPayload`. |
| `src/components/StateTree.tsx` (modify) | Subtree export delegates to `buildExportPayload`. |
| `src/api/iobroker.ts` (modify) | `importDatapoints` strips `null` before PUT. |
| `src/components/modals/HelpModal.tsx` (modify) | In-app help text, EN + DE. |
| `docs/features.md`, `README.md`, `CLAUDE.md` (modify) | User + contributor docs. |

Commands used throughout:

- Single test file: `npx vitest run src/utils/exportSchema.test.ts`
- Full suite: `npm test`
- Types: `npx tsc --noEmit`
- Lint: `npm run lint`

---

### Task 1: Schema constants and `applyExportSchema`

**Files:**
- Create: `src/utils/exportSchema.ts`
- Create: `src/utils/exportSchema.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/utils/exportSchema.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import type { IoBrokerObject } from '../types/iobroker';
import { applyExportSchema, COMMON_SCHEMA_KEYS, OBJECT_SCHEMA_KEYS } from './exportSchema';

const full = {
  _id: 'hm-rpc.0.ABC.1.STATE',
  type: 'state',
  common: {
    name: 'Licht', type: 'boolean', role: 'switch', unit: '%',
    read: true, write: true, min: 0, max: 100, step: 1,
    states: { 0: 'off', 1: 'on' },
    custom: { 'sql.0': { enabled: true } },
    desc: 'desc', members: ['a'], smartName: 'Licht',
    alias: { id: 'x' }, enabled: true, supportCustoms: true,
    source: 'src', engineType: 'Javascript/js', icon: 'i.png',
  },
  native: { RAW: 1 },
  from: 'system.adapter.hm-rpc.0',
  user: 'system.user.admin',
  ts: 1700000000000,
} as unknown as IoBrokerObject;

const minimal = {
  _id: '0_userdata.0.dp',
  type: 'state',
  common: { name: 'DP' },
  native: {},
} as unknown as IoBrokerObject;

describe('applyExportSchema', () => {
  it('emits every schema key of a complete object, in schema order', () => {
    const out = applyExportSchema(full, full._id);
    expect(Object.keys(out)).toEqual([...OBJECT_SCHEMA_KEYS]);
    expect(Object.keys(out.common as object)).toEqual([...COMMON_SCHEMA_KEYS]);
  });

  it('keeps every real value of a complete object', () => {
    const out = applyExportSchema(full, full._id);
    expect(out).toEqual({ ...full });
  });

  it('fills missing fields with null', () => {
    const out = applyExportSchema(minimal, minimal._id);
    const common = out.common as Record<string, unknown>;
    expect(common.name).toBe('DP');
    expect(common.unit).toBeNull();
    expect(common.min).toBeNull();
    expect(common.states).toBeNull();
    expect(common.custom).toBeNull();
    expect(common.alias).toBeNull();
    expect(out.native).toEqual({});
    expect(out.from).toBeNull();
    expect(out.user).toBeNull();
    expect(out.ts).toBeNull();
  });

  it('keeps falsy values instead of turning them into null', () => {
    const obj = {
      _id: 'a.0.b', type: 'state',
      common: { name: '', unit: '', read: false, write: false, min: 0, states: {} },
      native: {},
    } as unknown as IoBrokerObject;
    const common = applyExportSchema(obj, 'a.0.b').common as Record<string, unknown>;
    expect(common.name).toBe('');
    expect(common.unit).toBe('');
    expect(common.read).toBe(false);
    expect(common.write).toBe(false);
    expect(common.min).toBe(0);
    expect(common.states).toEqual({});
  });

  it('keeps unknown fields and puts them behind the schema keys', () => {
    const obj = {
      _id: 'a.0.b', type: 'state',
      common: { name: 'X', def: 5, color: '#fff' },
      native: {},
      acl: { object: 1636 },
    } as unknown as IoBrokerObject;
    const out = applyExportSchema(obj, 'a.0.b');
    expect(out.acl).toEqual({ object: 1636 });
    expect(Object.keys(out)).toEqual([...OBJECT_SCHEMA_KEYS, 'acl']);
    const common = out.common as Record<string, unknown>;
    expect(common.def).toBe(5);
    expect(common.color).toBe('#fff');
    expect(Object.keys(common)).toEqual([...COMMON_SCHEMA_KEYS, 'def', 'color']);
  });

  it('drops the derived enums field', () => {
    const obj = { ...minimal, enums: { 'enum.rooms.living': 'Living' } } as unknown as IoBrokerObject;
    expect(applyExportSchema(obj, minimal._id)).not.toHaveProperty('enums');
  });

  it('returns an all-null schema when the object is missing', () => {
    const out = applyExportSchema(undefined, 'ghost.0.dp');
    expect(out._id).toBe('ghost.0.dp');
    expect(out.type).toBeNull();
    expect(out.native).toBeNull();
    const common = out.common as Record<string, unknown>;
    expect(Object.keys(common)).toEqual([...COMMON_SCHEMA_KEYS]);
    expect(Object.values(common).every((v) => v === null)).toBe(true);
  });

  it('lets the map key win over a mismatching obj._id', () => {
    const out = applyExportSchema(full, 'other.0.id');
    expect(out._id).toBe('other.0.id');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/utils/exportSchema.test.ts`
Expected: FAIL — `Failed to resolve import "./exportSchema"`.

- [ ] **Step 3: Write the implementation**

Create `src/utils/exportSchema.ts`:

```ts
import type { IoBrokerObject } from '../types/iobroker';

/**
 * Every field a datapoint can carry in this app, in the order they are declared
 * in types/iobroker.ts. Exports emit all of them; fields the object doesn't have
 * become null, so the file shows the full structure and can be filled in by hand.
 */
export const COMMON_SCHEMA_KEYS = [
  'name', 'type', 'role', 'unit', 'read', 'write', 'min', 'max', 'step', 'states',
  'custom', 'desc', 'members', 'smartName', 'alias', 'enabled', 'supportCustoms',
  'source', 'engineType', 'icon',
] as const;

export const OBJECT_SCHEMA_KEYS = ['_id', 'type', 'common', 'native', 'from', 'user', 'ts'] as const;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * Fill an object up to the full schema. Missing fields become null, unknown
 * fields survive behind the schema keys, `enums` (derived, not part of the
 * object) is dropped. `id` always wins over obj._id.
 */
export function applyExportSchema(obj: IoBrokerObject | undefined, id: string): Record<string, unknown> {
  const src = asRecord(obj);
  const srcCommon = asRecord(src.common);

  const common: Record<string, unknown> = {};
  for (const key of COMMON_SCHEMA_KEYS) common[key] = srcCommon[key] ?? null;
  for (const [key, value] of Object.entries(srcCommon)) {
    if (!(key in common)) common[key] = value;
  }

  const out: Record<string, unknown> = {};
  for (const key of OBJECT_SCHEMA_KEYS) {
    if (key === '_id') out._id = id;
    else if (key === 'common') out.common = common;
    else out[key] = src[key] ?? null;
  }
  for (const [key, value] of Object.entries(src)) {
    if (key === 'enums' || key in out) continue;
    out[key] = value;
  }
  return out;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/utils/exportSchema.test.ts`
Expected: PASS, 8 tests.

- [ ] **Step 5: Commit**

```bash
git add src/utils/exportSchema.ts src/utils/exportSchema.test.ts
git commit -m "feat(export): add applyExportSchema with full field schema"
```

---

### Task 2: `stripNulls`

**Files:**
- Modify: `src/utils/exportSchema.ts`
- Modify: `src/utils/exportSchema.test.ts`

- [ ] **Step 1: Write the failing tests**

Change the `./exportSchema` import line at the top of `src/utils/exportSchema.test.ts` to:

```ts
import { applyExportSchema, stripNulls, COMMON_SCHEMA_KEYS, OBJECT_SCHEMA_KEYS } from './exportSchema';
```

Append this describe block at the end of the file:

```ts
describe('stripNulls', () => {
  it('removes null keys recursively', () => {
    expect(stripNulls({ a: 1, b: null, c: { d: null, e: 2, f: { g: null } } }))
      .toEqual({ a: 1, c: { e: 2, f: {} } });
  });

  it('keeps falsy non-null values', () => {
    expect(stripNulls({ a: false, b: 0, c: '', d: [], e: {} }))
      .toEqual({ a: false, b: 0, c: '', d: [], e: {} });
  });

  it('leaves null array elements in place so indexes do not shift', () => {
    expect(stripNulls({ a: [1, null, 2] })).toEqual({ a: [1, null, 2] });
  });

  it('strips nulls inside objects nested in arrays', () => {
    expect(stripNulls({ a: [{ b: null, c: 3 }] })).toEqual({ a: [{ c: 3 }] });
  });

  it('passes primitives through unchanged', () => {
    expect(stripNulls(5)).toBe(5);
    expect(stripNulls('x')).toBe('x');
    expect(stripNulls(null)).toBeNull();
  });

  it('round-trips an object through applyExportSchema without loss', () => {
    const obj = {
      _id: '0_userdata.0.dp', type: 'state',
      common: { name: 'DP', type: 'number', role: 'value', read: true, write: false, unit: '' },
      native: {},
    } as unknown as IoBrokerObject;
    expect(stripNulls(applyExportSchema(obj, obj._id))).toEqual({ ...obj });
  });

  it('drops enums on the round-trip', () => {
    const obj = {
      _id: '0_userdata.0.dp', type: 'state',
      common: { name: 'DP' }, native: {},
      enums: { 'enum.rooms.living': 'Living' },
    } as unknown as IoBrokerObject;
    expect(stripNulls(applyExportSchema(obj, obj._id)))
      .toEqual({ _id: '0_userdata.0.dp', type: 'state', common: { name: 'DP' }, native: {} });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/utils/exportSchema.test.ts`
Expected: FAIL — `stripNulls is not a function` / no export named `stripNulls`.

- [ ] **Step 3: Write the implementation**

Append to `src/utils/exportSchema.ts`:

```ts
/**
 * Remove null-valued keys recursively. Import uses this so the null placeholders
 * an export writes never reach ioBroker. Array elements are kept as-is — dropping
 * a null element would shift every following index.
 */
export function stripNulls<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => (v === null ? v : stripNulls(v))) as unknown as T;
  }
  if (value === null || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
    if (v === null) continue;
    out[key] = stripNulls(v);
  }
  return out as unknown as T;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/utils/exportSchema.test.ts`
Expected: PASS, 15 tests.

- [ ] **Step 5: Commit**

```bash
git add src/utils/exportSchema.ts src/utils/exportSchema.test.ts
git commit -m "feat(export): add recursive stripNulls helper"
```

---

### Task 3: `buildExportPayload`

**Files:**
- Modify: `src/utils/exportSchema.ts`
- Modify: `src/utils/exportSchema.test.ts`

- [ ] **Step 1: Write the failing tests**

Change the import line in `src/utils/exportSchema.test.ts` to:

```ts
import { applyExportSchema, buildExportPayload, stripNulls, COMMON_SCHEMA_KEYS, OBJECT_SCHEMA_KEYS } from './exportSchema';
```

Append this describe block at the end of the file:

```ts
describe('buildExportPayload', () => {
  const objects = {
    'b.0.two': { _id: 'b.0.two', type: 'state', common: { name: 'Two' }, native: {} },
    'a.0.one': { _id: 'a.0.one', type: 'state', common: { name: 'One' }, native: {} },
  } as unknown as Record<string, IoBrokerObject>;

  it('returns an empty object for an empty id list', () => {
    expect(buildExportPayload([], objects)).toEqual({});
  });

  it('keeps the order of the given ids', () => {
    expect(Object.keys(buildExportPayload(['b.0.two', 'a.0.one'], objects)))
      .toEqual(['b.0.two', 'a.0.one']);
  });

  it('emits a full schema entry per id', () => {
    const out = buildExportPayload(['a.0.one'], objects);
    expect(Object.keys(out['a.0.one'] as object)).toEqual([...OBJECT_SCHEMA_KEYS]);
  });

  it('emits an all-null entry for an id with no object', () => {
    const out = buildExportPayload(['ghost.0.dp'], objects);
    expect((out['ghost.0.dp'] as Record<string, unknown>)._id).toBe('ghost.0.dp');
    expect((out['ghost.0.dp'] as Record<string, unknown>).type).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/utils/exportSchema.test.ts`
Expected: FAIL — no export named `buildExportPayload`.

- [ ] **Step 3: Write the implementation**

Append to `src/utils/exportSchema.ts`:

```ts
/** Build the export payload for a list of ids: Record<id, full schema object>. */
export function buildExportPayload(
  ids: string[],
  objects: Record<string, IoBrokerObject>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const id of ids) out[id] = applyExportSchema(objects[id], id);
  return out;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/utils/exportSchema.test.ts`
Expected: PASS, 19 tests.

- [ ] **Step 5: Commit**

```bash
git add src/utils/exportSchema.ts src/utils/exportSchema.test.ts
git commit -m "feat(export): add buildExportPayload entry point"
```

---

### Task 4: Wire the three StateList export paths

**Files:**
- Modify: `src/components/statelist/StateList.tsx` (import block; `handleExport` ~line 620, `handleCopyJson` ~line 665, `exportDatapointsToJson` ~line 676)

No new tests: the logic lives in the util and is covered by Tasks 1–3; these call sites become one-liners.

- [ ] **Step 1: Add the import**

Add below the existing `import { copyText, copyToClipboard } from '../../utils/clipboard';` line:

```ts
import { buildExportPayload } from '../../utils/exportSchema';
```

- [ ] **Step 2: Replace the JSON branch of `handleExport`**

Replace this block inside `handleExport`:

```ts
    if (format === 'json') {
      const result: Record<string, object> = {};
      for (const id of allIds) {
        const obj = objects[id] ?? { _id: id };
        const { enums: _enums, ...rest } = obj as unknown as Record<string, unknown>;
        result[id] = rest;
      }
      content = JSON.stringify(result, null, 2);
      mime = 'application/json';
      ext = 'json';
    } else {
```

with:

```ts
    if (format === 'json') {
      content = JSON.stringify(buildExportPayload(allIds, objects), null, 2);
      mime = 'application/json';
      ext = 'json';
    } else {
```

- [ ] **Step 3: Replace the body of `handleCopyJson`**

Replace:

```ts
  function handleCopyJson() {
    const allIds = checkedIds.size > 0 ? [...checkedIds] : (exportIds ?? ids);
    const result: Record<string, object> = {};
    for (const id of allIds) {
      const obj = objects[id] ?? { _id: id };
      const { enums: _enums, ...rest } = obj as unknown as Record<string, unknown>;
      result[id] = rest;
    }
    copyText(JSON.stringify(result, null, 2));
  }
```

with:

```ts
  function handleCopyJson() {
    const allIds = checkedIds.size > 0 ? [...checkedIds] : (exportIds ?? ids);
    copyText(JSON.stringify(buildExportPayload(allIds, objects), null, 2));
  }
```

- [ ] **Step 4: Replace the body of `exportDatapointsToJson`**

Replace:

```ts
  function exportDatapointsToJson(idsToExport: string[]) {
    const result: Record<string, object> = {};
    for (const id of idsToExport) {
      const obj = objects[id] ?? { _id: id };
      const { enums: _enums, ...rest } = obj as unknown as Record<string, unknown>;
      result[id] = rest;
    }
    const content = JSON.stringify(result, null, 2);
```

with:

```ts
  function exportDatapointsToJson(idsToExport: string[]) {
    const content = JSON.stringify(buildExportPayload(idsToExport, objects), null, 2);
```

The remaining Blob/anchor lines of that function stay untouched.

- [ ] **Step 5: Verify types and lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: no errors. (`noUnusedLocals` would flag a leftover `result` variable — a clean run confirms all three replacements landed.)

- [ ] **Step 6: Commit**

```bash
git add src/components/statelist/StateList.tsx
git commit -m "feat(export): use full schema in StateList JSON exports"
```

---

### Task 5: Wire the StateTree subtree export

**Files:**
- Modify: `src/components/StateTree.tsx` (import block; `exportSubtree` ~line 96)

- [ ] **Step 1: Add the import**

Add below the existing `import { copyText } from '../utils/clipboard';` line:

```ts
import { buildExportPayload } from '../utils/exportSchema';
```

- [ ] **Step 2: Replace the body of `exportSubtree`**

Replace:

```ts
  const exportSubtree = useCallback(() => {
    const prefix = node.fullPath + '.';
    const idsToExport = node.isLeaf
      ? [node.fullPath]
      : Object.keys(allObjects).filter((id) => id === node.fullPath || id.startsWith(prefix));
    const out: Record<string, IoBrokerObject> = {};
    for (const id of idsToExport) {
      const obj = allObjects[id];
      if (obj) out[id] = obj;
    }
    if (Object.keys(out).length === 0) return;
    const a = document.createElement('a');
```

with:

```ts
  const exportSubtree = useCallback(() => {
    const prefix = node.fullPath + '.';
    const idsToExport = node.isLeaf
      ? [node.fullPath]
      : Object.keys(allObjects).filter((id) => id === node.fullPath || id.startsWith(prefix));
    if (idsToExport.length === 0) return;
    const out = buildExportPayload(idsToExport, allObjects);
    const a = document.createElement('a');
```

The `a.href = URL.createObjectURL(...)`, `a.download`, `a.click()` lines below stay untouched.

- [ ] **Step 3: Verify types and lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: no errors. If `IoBrokerObject` is now unused in `StateTree.tsx`, `noUnusedLocals` reports it — in that case drop `IoBrokerObject` from the `import type { TreeNode, IoBrokerObject } from '../types/iobroker';` line and re-run. (It is used elsewhere in the file at time of writing, so most likely nothing to do.)

- [ ] **Step 4: Commit**

```bash
git add src/components/StateTree.tsx
git commit -m "feat(export): use full schema in tree subtree export"
```

---

### Task 5b: Wire the StateListModals copy-as-JSON path (found by review, not in the original plan)

**Files:**
- Modify: `src/components/modals/StateListModals.tsx` (import block; row context menu "Copy datapoint as JSON")

A code review after Task 5 landed found a fifth hand-rolled JSON copy: the row context menu's "Copy datapoint as JSON" item in `StateListModals.tsx` built its own `result[id] = obj` object instead of going through `buildExportPayload`, so it skipped the full-schema fill-in and still leaked `enums`. Fixed the same way as Tasks 4–5.

- [x] **Step 1:** Add `import { buildExportPayload } from '../../utils/exportSchema';`.
- [x] **Step 2:** In the context menu item, `copyJsonIds` (checked rows if the clicked row is checked and more than one is checked, else just the clicked id) now feeds `copyText(JSON.stringify(buildExportPayload(copyJsonIds, objects), null, 2))` directly, replacing the ad-hoc loop.
- [x] **Step 3:** Verified types, lint, and tests.
- [x] **Step 4: Commit**

```bash
git add src/components/modals/StateListModals.tsx
git commit -m "feat: use full schema in context-menu copy-as-JSON"
```

This brings the total to **five** JSON export call sites, not the four named in the Goal/Architecture section above and in the design spec.

---

### Task 6: Strip nulls on import

**Files:**
- Modify: `src/api/iobroker.ts` (import block; `importDatapoints` ~line 1701)

No new test file: the export → import round-trip is already covered by the `stripNulls` tests in Task 2.

- [ ] **Step 1: Add the import**

Add to the import block at the top of `src/api/iobroker.ts` (next to the other `../utils/...` imports; if there is none, add it after the last existing import):

```ts
import { stripNulls } from '../utils/exportSchema';
```

- [ ] **Step 2: Pipe the PUT body through `stripNulls`**

In `importDatapoints`, replace:

```ts
        body: JSON.stringify({ ...obj, _id: id }),
```

with:

```ts
        body: JSON.stringify(stripNulls({ ...obj, _id: id })),
```

- [ ] **Step 3: Verify types, lint and the full suite**

Run: `npx tsc --noEmit && npm run lint && npm test`
Expected: no type or lint errors; all tests pass. `src/hooks/useObjectMutations.test.tsx` does not assert the PUT body of `importDatapoints` today — if a failure appears there, update the expectation to the stripped body rather than reverting this change.

- [ ] **Step 4: Commit**

```bash
git add src/api/iobroker.ts
git commit -m "feat(import): strip null placeholders before PUT"
```

---

### Task 7: Manual smoke test in the running app

**Files:** none (verification only)

- [ ] **Step 1: Start the dev server**

Run: `npm run dev`
Open `http://localhost:5173`.

- [ ] **Step 2: Export from the toolbar**

Search for a namespace with a handful of datapoints, then Toolbar → Export → JSON file. Open the downloaded file.
Expected: every entry has `_id`, `type`, `common`, `native`, `from`, `user`, `ts`; `common` has all 20 keys; unset ones are `null`; no `enums` key anywhere.

- [ ] **Step 3: Export a subtree from the tree**

Right-click a folder node in the sidebar → "Export subtree (JSON)".
Expected: same structure as Step 2.

- [ ] **Step 4: Round-trip through the importer**

Toolbar → Import, drop the file from Step 2 in, tick "overwrite existing", run the import.
Expected: import reports the datapoints as updated, no errors. Re-export the same IDs and diff against the first file — the two files are identical.

- [ ] **Step 5: Stop the dev server**

`Ctrl-C` in the dev server terminal. Nothing to commit for this task.

---

### Task 8: Documentation

**Files:**
- Modify: `src/components/modals/HelpModal.tsx:355-356`
- Modify: `docs/features.md:129-133`
- Modify: `README.md:257`
- Modify: `CLAUDE.md` (Key Patterns list)

- [ ] **Step 1: Update the in-app help (EN)**

In `src/components/modals/HelpModal.tsx`, in the toolbar accordion, replace the English fragment

```
Export (filtered datapoints as JSON file, CSV file, or JSON to clipboard)
```

with

```
Export (filtered datapoints as JSON file, CSV file, or JSON to clipboard — the JSON always lists every possible field, empty ones as null)
```

- [ ] **Step 2: Update the in-app help (DE)**

In the same accordion, replace the German fragment

```
Export (gefilterte Datenpunkte als JSON-Datei, CSV-Datei oder JSON in die Zwischenablage)
```

with

```
Export (gefilterte Datenpunkte als JSON-Datei, CSV-Datei oder JSON in die Zwischenablage — das JSON führt immer alle möglichen Felder auf, leere als null)
```

- [ ] **Step 3: Mention the null handling in the import help**

In `src/components/modals/HelpModal.tsx`, in the editing accordion (~line 383/384), replace the English sentence

```
Import loads datapoints from a JSON file with a preview.
```

with

```
Import loads datapoints from a JSON file with a preview; null fields are ignored, so an export file can be re-imported unchanged.
```

and the German sentence

```
Import lädt Datenpunkte aus einer JSON-Datei mit Vorschau.
```

with

```
Import lädt Datenpunkte aus einer JSON-Datei mit Vorschau; null-Felder werden ignoriert, eine Exportdatei lässt sich also unverändert wieder importieren.
```

- [ ] **Step 4: Update `docs/features.md`**

Replace the `## Import / Export` bullet list

```markdown
- Export: filtered datapoint list as CSV or JSON (ID-keyed object)
- Copy the filtered list as JSON to the clipboard
- Import: JSON editor with syntax highlighting, file upload via button or drag & drop
```

with

```markdown
- Export: filtered datapoint list as CSV or JSON (ID-keyed object)
- JSON export always contains the full field schema — fields the object doesn't have are written as `null`, so the structure is complete and can be filled in by hand
- Copy the filtered list as JSON to the clipboard
- Import: JSON editor with syntax highlighting, file upload via button or drag & drop
- Import ignores `null` fields, so an export file round-trips without writing empty values into ioBroker
```

- [ ] **Step 5: Update `README.md`**

Replace the Export table row at line 257

```markdown
| **Export** | <img src="https://api.iconify.design/lucide:download.svg?color=%236b7280" width="16"> | Dropdown: export filtered datapoints as **JSON file**, **CSV file**, or **JSON to clipboard** |
```

with

```markdown
| **Export** | <img src="https://api.iconify.design/lucide:download.svg?color=%236b7280" width="16"> | Dropdown: export filtered datapoints as **JSON file**, **CSV file**, or **JSON to clipboard**. The JSON contains the full field schema — missing fields are written as `null`; the importer strips them again |
```

- [ ] **Step 6: Update `CLAUDE.md`**

Add this bullet to the "Key Patterns" list, right after the "Command registry" bullet:

```markdown
- **JSON export schema**: all five JSON export paths (`StateList` toolbar file/clipboard, `StateList` row context menu, `StateTree` subtree, `StateListModals` copy-as-JSON) go through `buildExportPayload()` in `src/utils/exportSchema.ts`. It emits every field of `IoBrokerObject` / `IoBrokerObjectCommon` in a fixed order, `null` for missing ones, keeps unknown fields behind the schema keys and drops the derived `enums`. Dynamic-key reads/writes use own-property checks plus `Object.defineProperty`, so an id or field named `__proto__` stays data. `importDatapoints()` runs the object through `stripNulls()` before the PUT, so the null placeholders never reach ioBroker and export → import is lossless. CSV export is unaffected.
```

- [ ] **Step 7: Verify the build**

Run: `npx tsc --noEmit && npm run lint && npm test`
Expected: no errors, all tests pass.

- [ ] **Step 8: Commit**

```bash
git add src/components/modals/HelpModal.tsx docs/features.md README.md CLAUDE.md
git commit -m "docs: describe full-schema JSON export and null-stripping import"
```

---

### Task 9: Final verification

**Files:** none

- [ ] **Step 1: Full check**

Run: `npm run build && npm run lint && npm test`
Expected: build succeeds, lint clean, all tests pass. Record the actual test count in the completion message rather than claiming success without it.

- [ ] **Step 2: Review the diff against the spec**

Run: `git diff master --stat`
Expected files: `src/utils/exportSchema.ts`, `src/utils/exportSchema.test.ts`, `src/components/statelist/StateList.tsx`, `src/components/StateTree.tsx`, `src/components/modals/StateListModals.tsx`, `src/api/iobroker.ts`, `src/components/modals/HelpModal.tsx`, `docs/features.md`, `README.md`, `CLAUDE.md`, `docs/bugs.md`, `docs/superpowers/plans/2026-07-26-full-schema-json-export.md`, `docs/superpowers/specs/2026-07-26-full-schema-json-export-design.md`. Nothing else — in particular no changes to `src/api/dbBackup.ts`, the CSV branch, or the history chart export.
