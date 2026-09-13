# StateList row: inline "Set as filter" button

## Problem

`StateList` rows already show a hover-reveal group of inline action buttons next to the ID
(`StateRow.tsx:259-306`): Copy ID, Rename, Move, Edit, Delete. The group-separator rows (folder /
device / channel prefixes in grouped view) have their own analogous inline button group (Edit, New
datapoint, Copy prefix, Delete group). Both row kinds already offer "Set as filter" via their
right-click context menu, but not as an inline button. The user wants an inline button added to
both button groups, with the exact same effect as the existing context-menu entry.

## Existing "Set as filter" behavior

Two existing entry points already use the phrase "Set as filter", with two different targets:

1. **Tree row context menu** (`StateTree.tsx:242`) → sets the **global search pattern**
   (`handleSearch`, App-level via `FilterContext` for panel 1, or `p2Pattern` for panel 2 —
   `App.tsx:847`).
2. **StateList row/group-separator context menu** (`StateListModals.tsx:342-343,399`) → sets the
   **column `id` filter** (`colFilters`, local per panel, via `setDraftAndPropagate({ ...colFiltersDraft, id })`
   in `StateList.tsx`), not the global pattern.

This spec adds inline-button equivalents of **(2)** — the column `id` filter — to both `StateRow`
and the group-separator row. It intentionally does **not** use the global pattern (1); an earlier
draft of this spec called for that, but the row/separator context menu is the correct behavioral
reference, not the tree.

## Design

### `StateRow` (state rows)

**Where:** in the same inline button group as Copy ID / Rename / Move / Edit / Delete
(`StateRow.tsx`, right after `<CopyIdButton id={id} />`), rendered unconditionally (like Edit/
Delete, not gated behind an optional prop like Rename/Move).

**Icon/label:** lucide `Search`, size 12, same hover-opacity treatment
(`opacity-0 group-hover/id:opacity-100`). Tooltip / `aria-label`: "Set as filter" /
"Als Filter setzen" (same strings the existing entries use).

**New prop:** `StateRow` gets `onSetFilterClick: (id: string) => void` (required, like
`onDeleteClick`, not optional like `onRenameClick`/`onMoveClick`).

**Wiring:** `StateList.tsx` passes
`onSetFilterClick={(rowId) => setDraftAndPropagate({ ...colFiltersDraft, id: rowId })}` — the exact
same call the row context menu's `onCtxSetFilter` already makes (`StateList.tsx:1754` at the time
of writing). `setDraftAndPropagate` and `colFiltersDraft` are local to `StateList`, so no new
context plumbing is needed.

**Memo comparator:** `StateRow`'s custom `React.memo` comparator (`StateRow.tsx:604-658`) already
omits `onRenameClick`/`onMoveClick`/`onDeleteClick` (all passed as inline closures from
`StateList`) — `onSetFilterClick` follows the same convention and is not added to it.

### Group-separator rows (folder / device / channel prefixes)

**Where:** in the same inline button group as Edit / New datapoint / Copy prefix / Delete group
(`StateList.tsx`, in the `item.kind === 'sep'` row branch), placed right after the Copy-prefix
button and before Delete.

**Icon/label:** same as above — lucide `Search`, size 12, "Set as filter" / "Als Filter setzen",
hover-opacity class matching that group's existing buttons (`group-hover/sep:opacity-100`).

**Wiring:** `onClick={(e) => { e.stopPropagation(); setDraftAndPropagate({ ...colFiltersDraft, id: item.prefix }); }}`
— the same call the separator context menu's `onSepSetFilter` already makes
(`StateList.tsx:1783` at the time of writing).

**Layout:** the group's Delete button carries a conditional `ml-auto` (active when
`_sepDetailCols.length === 0`) that pushes it to the row's right edge when no detail columns are
shown. Since the new button now sits between Copy and Delete, the `ml-auto` moves to the new
button instead of Delete, so the whole trailing cluster (Set-as-filter + Delete) is pushed together
rather than leaving Delete isolated at the far right with a gap before it.

**Not gated on `item.prefix` being truthy:** matches the New-datapoint button's convention (always
rendered), not the Edit/Copy buttons' convention (`{item.prefix && (...)}`) — the context menu
offers "Set as filter" for the root separator row too.

## Out of scope

- No changes to any modal (`CopyDatapointModal`, `RenameDatapointModal`, `MoveDatapointModal`,
  `DeleteConfirmDialog`, `MultiDeleteDialog`).
- No changes to the existing tree or row/separator-context-menu "Set as filter" entries.
- No changes to `docs/ideas.md` — this is a small, self-contained addition, not a new idea entry.

## Testing

- `StateRow.test.tsx`: clicking the button calls the passed `onSetFilterClick` with the row's id,
  `stopPropagation` prevents row selection from also firing.
- `StateList.test.tsx`: clicking the separator row's button calls `handleColFilterChange` (via
  `PanelContext`) with `{ id: <prefix> }`.
