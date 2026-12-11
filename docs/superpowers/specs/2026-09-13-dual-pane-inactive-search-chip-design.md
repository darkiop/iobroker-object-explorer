# Dual-pane: surface the inactive pane's search pattern

## Problem

In dual-pane mode (`AppSettings.panel2Open`) there is a single, shared `SearchBar` in the sidebar.
It always shows whichever pane is currently "active" (`App.tsx`'s `activePanelIdx` state,
`key={`searchbar-p${activePanelIdx}-r${resetSeq}`}` forces a remount on switch). If panel 1 is
active and the user sets a search pattern on panel 2 (or vice versa), nothing on screen indicates
that the other pane has a non-default pattern applied — the only way to find out is to switch the
active pane and look at the sidebar box again.

This is the same gap the existing tree-filter chip already closes for `treeFilter`
(`StateListToolbar.tsx:349-355`, a per-pane, always-visible pill) — the ID/wildcard search pattern
has no equivalent.

## Existing partial chip

`StateListToolbar.tsx:362-365` already renders a chip for the pattern, but only when
`fulltextEnabled && pattern && !isGlobPattern(pattern) && pattern !== '*'` — i.e. only in full-text
mode, and only for non-glob patterns. It has no clear button. This spec replaces it with a merged
chip that covers both fulltext and plain/glob pattern search, and is shown specifically to close
the "which pane has an active search" gap.

## Design

### Visibility

The chip renders in `StateListToolbar` under three conditions, all true:

1. `appSettings.panel2Open` is `true` (dual-pane mode only — in single-pane the sidebar's
   `SearchBar` already shows the pattern directly, the chip would be redundant).
2. This pane is **not** the active one (`isActivePane === false`) — the active pane's pattern is
   already visible in the sidebar box.
3. `pattern` is set and not the default (`pattern && pattern !== '*'`).

The active pane and single-pane mode never show this chip.

### Content & style

One merged chip (replacing the current fulltext-only one):

- Text: `pattern` as-is, prefixed with `Volltext: ` / `Fulltext: ` when that pane's
  `fulltextEnabled` is `true` (matches the existing prefix string, just no longer gated on it).
- No longer excludes glob patterns — `!isGlobPattern(pattern)` is dropped. A glob pattern
  (`alias.0.*`) on the inactive pane is exactly the kind of thing this chip needs to surface.
- Same violet pill styling as the current fulltext chip (`bg-violet-500/15 border-violet-400/30
  text-violet-600 dark:text-violet-400`), sitting in the same `flex flex-col items-center gap-0.5`
  stack as the tree-filter chip, so the two can appear stacked together.
- Adds a clear (`X`) button, matching the tree-filter chip's pattern (icon button, same size/hover
  treatment).

### Clear button behavior

Clicking `X` calls that pane's own `handleSearch('*')` — the same call the pane's `SearchBar`
itself makes when its box is cleared (`onSearch` prop). This is a partial reset (just the pattern),
not the full `resetAllFilters` the Reset button in `SearchBar` triggers:

- Panel 1's `handleSearch` (`FilterContext.tsx:300-309`) also resets room/function/quick-pattern
  filters and the history/smart toggles — existing behavior, unchanged.
- Panel 2's `handleSearch` is just `setP2Pattern` (`App.tsx:500`) — a plain pattern reset.

`treeFilter` and `colFilters` are untouched by this button — they already have their own chip
(tree filter) and inline controls (column filter inputs).

### Wiring `isActivePane` into `StateList`

`activePanelIdx` is local state inside `AppContent` (`App.tsx:186`), which renders *below*
`FilterContextProvider` in the component tree. `PanelContextValue` (built inside
`FilterContext.tsx` for panel 1, and inline in `App.tsx` for panel 2) therefore cannot cleanly
receive it — lifting the state above the provider is unnecessary churn for one boolean.

Instead, add an optional prop directly on `StateList`:

```ts
interface StateListProps {
  // ...
  isActivePane?: boolean;
}
```

Passed at both call sites in `App.tsx`:

- Panel 1's `<StateList ... />` (around `App.tsx:1047`): `isActivePane={activePanelIdx === 0}`.
- Panel 2's `<StateList ... />` (around `App.tsx:1115`): `isActivePane={activePanelIdx === 1}`.

`StateList` already reads `appSettings.panel2Open` via `useAppSettingsContext()`
(`StateList.tsx:105`). It computes:

```ts
const showPatternChip = appSettings.panel2Open && isActivePane === false && pattern && pattern !== '*';
```

and passes `showPatternChip` down to `StateListToolbar` as a new boolean prop, alongside the
existing `pattern` / `fulltextEnabled` props it already forwards. The clear handler
(`handleSearch` from `usePanelContext()`, already destructured in `StateList.tsx:89`) is passed
through as the chip's `onClearPattern` (or reuse the existing prop name pattern used for
`onClearTreeFilter` — the implementer should follow `StateListToolbar`'s existing prop-naming
convention for the tree-filter chip's clear callback).

Single-pane call sites of `StateList` (if any exist outside dual-pane, e.g. in tests) simply omit
`isActivePane`, leaving it `undefined` — `showPatternChip` evaluates to a falsy value regardless
since `appSettings.panel2Open` is `false` there.

## Out of scope

- No change to the tree-filter chip itself — it already behaves correctly per-pane.
- No change to `SearchBar`'s own reset/clear behavior.
- No change to single-pane mode.
- No visual change to the active pane — it never shows this chip.
- No new context (`PanelContextValue` is not touched).

## Testing

- `StateList.test.tsx` (or a new `StateListToolbar.test.tsx`):
  - Chip hidden when `panel2Open` is `false`, regardless of `isActivePane`/`pattern`.
  - Chip hidden when `isActivePane` is `true`, even with a non-default `pattern`.
  - Chip hidden when `pattern` is `'*'` (or falsy) even when inactive and dual-pane.
  - Chip shown with plain pattern text when inactive, dual-pane, `fulltextEnabled: false`,
    `pattern: 'alias.0.*'`.
  - Chip shown with `Volltext: ` prefix when `fulltextEnabled: true`.
  - Clicking the chip's `X` calls `handleSearch('*')` (verify via the `PanelContext` mock/spy, per
    the existing pattern in `StateList.test.tsx`).
