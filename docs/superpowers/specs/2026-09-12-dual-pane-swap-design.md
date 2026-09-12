# Dual-Pane Swap Button — Design

## Problem

In dual-pane mode (`AppSettings.panel2Open`), Panel 1 always renders on the left
and Panel 2 always renders on the right — hardcoded by JSX/DOM order in
`App.tsx`. There's no way to flip which side each pane appears on.

## Scope

Visual position swap only. Panel 1 (backed by the rich `FilterContext` state:
room/function/type filters, saved filters, quick patterns) and Panel 2
(backed by simpler local `App.tsx` state: pattern, colFilters, treeFilter,
visible columns, groupByPath) keep their own state exactly as today — only
their left/right screen position flips. A true content swap was rejected:
Panel 2's state model has no slots for Panel 1-only state (room/function/type
filters, saved filters, quick patterns), so swapping content would either
lose that state or require growing Panel 2's model to match Panel 1 — out of
scope here.

## State & Persistence

- New `AppSettings.panelsSwapped: boolean`, default `false`.
- Added to the `AppSettings` interface in `src/context/UIContext.tsx`,
  persisted under the existing `iobroker-app-settings` localStorage key the
  same way `panel2Open` is — no new storage key.

## Rendering (`App.tsx`)

- The Panel 1 div, the divider div, and the Panel 2 div (currently three
  sibling blocks around line 966–1068) each get an inline `order` style so
  flex placement is independent of JSX/DOM source order:
  - Panel 1: `order: panelsSwapped ? -1 : -3`
  - Divider: `order: -2` (always the middle element)
  - Panel 2: `order: panelsSwapped ? -3 : -1`
  - **Must be negative.** The `ObjectDrawer` (rendered conditionally right
    after Panel 2, still inside the same `panelContainerRef` flex container —
    see `App.tsx:1070-1080`) has no `order` style of its own, so it defaults
    to flex order `0`. `panelSlots.test.ts` already encodes the invariant
    that the drawer must never sort ahead of a pane. Using `0/1/2` for the
    panes would violate that in the unswapped case (Panel 2's `order: 2` >
    the drawer's implicit `0`). Keeping all three pane/divider values
    negative guarantees the drawer's default `0` always sorts last,
    regardless of `panelsSwapped` and regardless of whether the divider is
    even rendered (the drawer-coexists-with-dual-pane edge case in
    `CLAUDE.md`'s "Object editor surface" section, where the divider is
    hidden but both panes still render).
- No other prop, handler, or `PanelContextProvider` wiring changes. Both
  `StateList` instances, their callbacks (`onNavigateTo`,
  `onOpenInOtherPanel`, `onDropAlias`, etc.), and `activePanelIdx`-driven
  focus/border-highlight stay keyed to logical panel identity (1 vs 2), not
  screen position — none of that logic needs to change.
- **Divider drag math fix**: `handleDividerMouseDown` computes
  `pct = (mouseX - containerLeft) / containerWidth * 100` and feeds it
  directly into `setP1Width`, assuming Panel 1 is the visually-left pane.
  When swapped, the visually-left pane is Panel 2, so `pct` measures Panel
  2's width instead. Fix: `setP1Width(panelsSwapped ? 100 - pct : pct)`.
  Double-click-to-reset (`setP1Width(50)`) is unaffected since 50/50 is
  symmetric.

## Swap Button

- A small round button overlaid on the divider (which is only 4px/`w-1`
  wide), absolutely positioned and centered vertically, using the
  `ArrowLeftRight` icon from `lucide-react`.
- `onMouseDown` calls `e.stopPropagation()` so clicking the button doesn't
  also start the divider's drag-resize (which listens on the divider's own
  `onMouseDown`).
- `onClick` toggles `panelsSwapped` via `persistSettings({ ...appSettings,
  panelsSwapped: !appSettings.panelsSwapped })` — same pattern as the
  existing dual-pane toggle button in `Layout.tsx`.
- Rendered under the same condition as the divider itself:
  `appSettings.panel2Open && !drawerOpen`. This means it's naturally hidden
  in single-pane mode and in the rare case where the drawer coexists with
  dual-pane (see "Object editor surface" in `CLAUDE.md`) — consistent with
  the resize handle already disappearing in that state.
- `title`/`aria-label`: EN "Swap panels", DE "Panels vertauschen".

## Out of Scope

- No keyboard shortcut for the swap.
- No change to `activePanelIdx` semantics, Tab-cycling, `onOpenInOtherPanel`
  targeting, or drag-drop (`dragEnabled`/`onDropAlias`) direction — all
  logical/panel-identity-based, unaffected by visual position.
- No change to Panel 2's simpler filter model (no new room/function/saved
  filters for Panel 2).

## Testing

- `Layout.test.tsx` / `App.tsx`-adjacent tests: verify the swap button
  toggles `panelsSwapped` and that divider drag produces the expected
  `p1Width` in both swapped and unswapped states.
- Manual check (per `docs/manuel-tests.md` conventions, if applicable):
  swap while dragging is in progress should not misbehave (button click
  stops propagation, so no interaction).
