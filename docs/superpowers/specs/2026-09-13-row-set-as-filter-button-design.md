# StateList row: inline "Set as filter" button

## Problem

`StateList` rows already show a hover-reveal group of inline action buttons next to the ID
(`StateRow.tsx:259-306`): Copy ID, Rename, Move, Edit, Delete. There is no quick way to jump the
search pattern to a single row's own ID without going through the row's context menu (which sets
the *column* `id` filter, not the global search pattern — see "Existing behavior" below). The user
wants a "Set as filter" button added to that same inline button group.

## Existing "Set as filter" behavior (for contrast — unchanged by this work)

Two existing entry points already use the phrase "Set as filter", with two different targets:

1. **Tree row context menu** (`StateTree.tsx:242`) → sets the **global search pattern**
   (`handleSearch`, App-level via `FilterContext` for panel 1, or `p2Pattern` for panel 2 —
   `App.tsx:847`).
2. **StateList row/group-separator context menu** (`StateListModals.tsx:342-343,399`) → sets the
   **column `id` filter** (`colFilters`, local per panel via `usePanelContext()`), not the global
   pattern.

This spec adds a **third** entry point: an inline row button that behaves like (1), the global
pattern, not like (2).

## Design

**Where:** `StateRow.tsx`, in the same inline button group as Copy ID / Rename / Move / Edit /
Delete (around line 267-306), rendered unconditionally (like Edit/Delete, not gated behind an
optional prop like Rename/Move).

**Icon/label:** lucide `Search`, size 12 (matching the other inline buttons' size), same hover
opacity treatment (`opacity-0 group-hover/id:opacity-100`). Tooltip / `aria-label`: "Set as filter"
/ "Als Filter setzen" (same strings already used by the two existing entry points).

**New prop:** `StateRow` gets `onSetFilterClick: (id: string) => void` (required, like
`onDeleteClick`, not optional like `onRenameClick`/`onMoveClick`).

**Wiring:** `StateList.tsx` passes `onSetFilterClick={(rowId) => handleSearch(rowId)}` where
`handleSearch` comes from `usePanelContext()` (already destructured for other panel-scoped state at
`StateList.tsx:89`, add `handleSearch` to that destructure). Using `PanelContext`'s `handleSearch`
(not `FilterContext` directly) is required for dual-pane correctness: `StateList` is instantiated
once per panel, and `PanelContext.handleSearch` already resolves to the right target (panel 1 →
`FilterContext.handleSearch`, panel 2 → `setP2Pattern`) — see `PanelContext.tsx:10-11`.

**Click behavior:** sets the pattern, nothing else. No dialog closes (there is no dialog — this is
a row button), no toast, matching the tree's existing "Set as filter" (no side effects beyond what
`handleSearch` itself does: pushes nav history, resets room/function/quick-pattern/history-only/
smart-only filters — same as clicking it from the tree today).

**Memo comparator:** `StateRow` is wrapped in `React.memo` with a custom comparator
(`StateRow.tsx:604-658`). `onRenameClick`/`onMoveClick`/`onDeleteClick` are passed as inline
closures from `StateList` and are **not** included in that comparator's field list — the new
`onSetFilterClick` follows the same convention (inline closure, not added to the comparator).

## Out of scope

- No changes to any modal (`CopyDatapointModal`, `RenameDatapointModal`, `MoveDatapointModal`,
  `DeleteConfirmDialog`, `MultiDeleteDialog`).
- No changes to the existing tree or row-context-menu "Set as filter" entries.
- No changes to `docs/ideas.md` — this is a small, self-contained addition, not a new idea entry.

## Testing

- `StateRow.test.tsx` (if present) / new test: clicking the button calls the passed
  `onSetFilterClick` with the row's id, `stopPropagation` prevents row selection from also firing.
- Manual: confirm in dual-pane mode that clicking the button in panel 2's list sets panel 2's
  pattern, not panel 1's.
