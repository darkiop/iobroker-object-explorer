# Object editor "Usage" tab — design

**Date:** 2026-09-17
**Status:** approved, pending implementation plan

## Problem

There is no generic way, from within the app, to answer "is this datapoint (e.g. under `aura.*`) referenced anywhere else?" `ScriptsTab` already answers this for one source — `javascript.0.*` script source code — but two other existing signals are either buried elsewhere or not surfaced in the editor at all:

- **Alias reverse references**: `alias.0.*` objects pointing at this id via `common.alias.id` are already computed app-wide (`buildAliasReverseMap` / `useAliasMap()`, `src/api/iobroker.ts:1634`, `src/hooks/useObjectQueries.ts:77`) and shown as a column in `StateList` — but not visible anywhere in the object editor for the target object itself.
- **Custom-field references**: no mechanism at all searches other objects' `common.custom` blobs for mentions of this id.

## Scope

Extend `ScriptsTab` into a renamed `UsageTab` that shows all three signals together for the currently open object. Editor-only — no new `StateList` column, no per-row cost added to the table (explicit trade-off: a bulk "used/unused" overview across the whole table is out of scope; this is a per-object lookup tool, same usage pattern as the existing Scripts search).

Room/Function enum membership is **not** duplicated here — it's already editable in `DetailsTab` and adding a read-only echo of it would duplicate state for no new information.

Explicitly **not** covered (limitation, stated in the tab, not worked around): VIS views, Node-RED flows, Blockly scripts, or any other adapter configuration that lives outside the ioBroker object tree and isn't reachable through the REST API.

## Data sources & cost

| Signal | Source | Network cost | Computation |
|---|---|---|---|
| Scripts | `findScriptsUsingObject(id)` (existing, `src/api/iobroker.ts:1979`) | Fetches all `javascript.0.*` script sources on demand (existing lazy button + reload) | Text match, per search |
| Alias reverse | `useAliasMap()` (existing, already loaded for `StateList`) | None — cache hit | `aliasMap.get(id)`, O(1) |
| Custom-grep | New `findCustomReferences(id, allObjects)` | None — `useAllObjects()` already cached (`staleTime: Infinity`) | O(n) scan over `allObjects`, runs on tab open / id change |

No new REST calls are introduced. The only network-bound part remains the existing script search, unchanged in behavior.

## New pure helper

`src/api/iobroker.ts`, alongside `buildAliasReverseMap` and `findScriptsUsingObject`:

```ts
export interface CustomUsage {
  objectId: string;
  name: string;
  instances: string[]; // common.custom keys (adapter instance ids) that contain the match
}

export function findCustomReferences(id: string, allObjects: Record<string, IoBrokerObject>): CustomUsage[]
```

Behavior:
- Skips `objectId === id` (an object's own `common.custom` referencing its own id is not "usage").
- Skips objects with no `common.custom`.
- For each remaining object, for each key in `common.custom`, `JSON.stringify(value).includes(id)` — collects the matching instance keys into one `CustomUsage` entry per object (not one entry per instance key).
- Same false-positive caveat as script search (substring text match — comments/strings/dead config are indistinguishable from a real reference).

## `ObjectEditor.tsx` changes

- `Tab` union and `initialTab` prop type: `'scripts'` → `'usage'`.
- Tab label: `isEn ? 'Usage' : 'Verwendung'`.
- `ObjectEditor` already calls `useAllObjects()`; add `useAliasMap()` alongside it (both are cache hits, no new request).
- Custom-grep result: `useMemo(() => findCustomReferences(id, allObjects ?? {}), [id, allObjects])`.
- Alias-reverse result: `aliasMap.get(id) ?? []` (no memo needed — `Map.get` is O(1)).
- Scripts section keeps its existing lazy `useScriptUsages(id, tab === 'usage')` wiring (only the tab-key it gates on changes).

## `UsageTab.tsx` (renamed from `ScriptsTab.tsx`)

Three independent sections, each with its own empty state (no shared "nothing found" — the three sources are independent and load/compute at different times):

1. **Alias references** — one row per `alias.0.*` id from the reverse map. Clicking the id calls `onSelectionContext().setSelectedId(aliasId)`, staying in the (shared, single) editor rather than jumping the table — reuses the existing dirty-gate-safe selection-change path (`useEditorSelection.ts`'s watch on `selectedId !== shownId`), the same mechanism `StateList`'s `onAliasClick` already uses, so no dual-pane-aware plumbing was needed. A copy-to-clipboard button stays alongside it, same as the other two sections.
2. **Custom references** — one row per matching object: id, name, and the matching `common.custom` instance keys.
3. **Scripts** — unchanged from today's `ScriptsTab` (search button, reload, per-script enabled/disabled indicator, copy id, open-in-admin link).

A static, always-visible note at the bottom states the VIS/Node-RED/Blockly limitation, independent of whether any section found matches.

## Error handling & edge cases

- Self-reference guard in `findCustomReferences` (see above).
- Opening the tab for an `alias.0.*` object itself: its own "Alias references" section will almost always be empty (aliases aren't usually aliased) — handled by the normal empty state, no special case.
- `allObjects` still loading: both `findCustomReferences` and the alias lookup default to `{}` / `[]` — no crash, just empty sections until data arrives.
- Large installs: `findCustomReferences` is O(n) per tab-open/id-change, same order of magnitude as the existing one-time `buildAliasReverseMap` pass over the same object set. It cannot be turned into a precomputed reverse index the way alias-reverse can, because the match is an arbitrary substring search rather than a known field — this only runs while the editor tab is open, not per table row, so it doesn't compound like the table-column option would have.

## Testing

- `src/api/iobroker.test.ts` (or wherever `buildAliasReverseMap` is tested): unit tests for `findCustomReferences` — hit, miss, self-reference skip, multiple instance keys matching within one object.
- `ObjectEditor.test.tsx`: update the `'scripts'` tab-key references to `'usage'`; add render cases for alias-reverse and custom-grep sections (populated + empty) using a small fixture.
- `UsageTab.test.tsx` (renamed from `ScriptsTab.test.tsx`): verify the three sections render independently with independent empty states.
- Manual: add an entry to `docs/manuel-tests.md` only if eyeballing shows a layout/scroll issue with three stacked sections in one tab (main risk: a datapoint with many hits across all three).

## Docs

- `CLAUDE.md` Key Components line: `ScriptsTab (javascript.0 scripts referencing the ID)` → `UsageTab (scripts, alias-reverse, and common.custom references across all objects)`.
- `docs/features.md`: update per the `updating-user-docs` skill (user-visible feature change).
- `docs/ideas.md`: file as a new idea entry (new direction, not a defect) alongside/before the implementation plan, per project convention.

## Explicitly out of scope

- Any `StateList` table column or bulk "used/unused" indicator across all rows — rejected during brainstorming in favor of an editor-only, per-object tool (matches the existing Scripts search's usage pattern and avoids adding per-row cost to the virtualized table).
- Room/Function enum membership display in this tab — already covered by `DetailsTab`, not duplicated here.
- VIS views, Node-RED flows, Blockly, or any other adapter state stored outside the ioBroker object tree — not reachable via the REST API, stated as a known limitation rather than worked around.
