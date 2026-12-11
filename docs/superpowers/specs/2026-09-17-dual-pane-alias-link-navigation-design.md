# Dual-pane alias link navigation

## Problem

In dual-pane mode (`AppSettings.panel2Open`), clicking a Source/Target sub-row
link on a table row (`StateRow.tsx`) navigates within the **same** pane the
row belongs to. With two panes open side by side, that's rarely what the user
wants — jumping to the alias source/target in the same pane loses the current
view, while the other pane sits idle. The link should instead open the
target id in the *other* pane and bring that pane into focus.

## Current behavior

- `StateRow.tsx:326` (Source) and `StateRow.tsx:343` (Target) call
  `onNavigateTo([id])` on click.
- Panel 1's `StateList` wires `onNavigateTo` to `FilterContext.handleNavigateTo`
  (`App.tsx:1058`), which sets `pattern`, and resets `colFilters`,
  `historyOnly`, `smartOnly` for panel 1.
- Panel 2's `StateList` wires `onNavigateTo` to an inline closure
  (`App.tsx:1125-1128`) that sets `p2Pattern` only (parent-prefix wildcard for
  multi-id, no reset of `p2ColFilters`) — it does not mirror panel 1's reset
  semantics.
- Both panes already have an `onOpenInOtherPanel` prop (from the row context
  menu's "Open in other panel" item) that does target the other pane: it
  flips `activePanelIdx` and sets the other pane's pattern
  (`App.tsx:1059-1065`, `App.tsx:1129-1132`). This is the precedent to copy.

## Design

When `appSettings.panel2Open` is `true`, a Source/Target link click routes to
the *other* pane instead of its own:

- **Panel 1's `onNavigateTo`** (when `panel2Open`): calls
  `setActivePanelIdx(1)` then a new `p2HandleNavigateTo(ids)` — a panel-2
  analog of `FilterContext.handleNavigateTo` (single id → that id, else
  fallback to `'alias.0.*'`; sets `setP2Pattern` + `setP2ColFilters({})`).
  When `panel2Open` is `false`, behavior is unchanged: `handleNavigateTo`
  (same pane).
- **Panel 2's `onNavigateTo`**: always calls `setActivePanelIdx(0)` then the
  existing `handleNavigateTo(ids)` (panel 2 only renders while `panel2Open`
  is `true`, so there's no same-pane case to preserve here). This replaces
  panel 2's current ad-hoc inline closure, so both directions end up with the
  same reset semantics (pattern + colFilters) instead of panel 2's previous
  weaker one.
- `p2HandleNavigateTo` is added next to the other `p2*` handlers in
  `App.tsx` (near `p2HandleColFilterChange`, `p2ResetAllFilters`, etc.),
  following the same single-id/fallback logic as `FilterContext.handleNavigateTo`.

### Out of scope

Panel 2 has no `p2HistoryOnly`/`p2SmartOnly` state today (confirmed
nonexistent in the codebase) — both panes currently share the same
`historyIds`/`smartIds` arrays computed once in `App.tsx`. This is a
pre-existing gap unrelated to link direction and is not addressed here;
`p2HandleNavigateTo` resets only what panel 2 actually has (`p2Pattern`,
`p2ColFilters`).

## Testing

- Unit-test the single-id vs. multi-id fallback logic of the new
  `p2HandleNavigateTo` if it can be tested in isolation (e.g. extracted as a
  pure helper mirroring `FilterContext.handleNavigateTo`'s shape).
- Otherwise, cover via existing `StateList`/`StateRow` interaction tests for
  `onNavigateTo`/`onOpenInOtherPanel`, if such tests exist; add a focused test
  asserting that a Source/Target click with `panel2Open: true` flips
  `activePanelIdx` and sets the other pane's pattern, and that with
  `panel2Open: false` behavior is unchanged.
