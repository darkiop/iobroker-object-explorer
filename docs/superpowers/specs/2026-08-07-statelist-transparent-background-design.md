# StateList — transparent scroll container background

**Date:** 2026-08-07
**Status:** approved, ready for implementation

## Goal

Make the `StateList` scroll container — the surface behind the state rows — transparent, so a background (image, gradient, custom colour) placed on an ancestor can later show through the table area. Groundwork only: the change is deliberately a visual no-op today.

## Current state

State rows carry no base background of their own. `StateRow.tsx:232-240` only sets a background for the four row states (selected, focused, checked, hover) plus the alias drag-drop hover; the default branch sets text colour alone, leaving the row transparent.

The surface visible behind the rows comes from the scroll container:

```
src/components/statelist/StateList.tsx:1029
  className="overflow-x-auto overflow-y-auto [scrollbar-gutter:stable] flex-1 outline-none bg-white dark:bg-gray-900"
```

Its ancestor `<main>` (`src/components/Layout.tsx:472`) carries the identical pair `bg-white dark:bg-gray-900`, and so does the Layout root (`Layout.tsx:228`). The six themes remap `dark:bg-gray-900` through the `!important` overrides in `src/index.css` (`.abyss`, `.catppuccin-mocha`, `.catppuccin-frappe`, `.catppuccin-macchiato`), which apply equally to container and `<main>`.

Because container and `<main>` resolve to the same colour in every theme, dropping the container's background changes nothing on screen. That is the expected outcome, not a failed change.

## Change

One line, `src/components/statelist/StateList.tsx:1029`: replace `bg-white dark:bg-gray-900` with `bg-transparent`, preceded by a comment recording two things — that the surface now comes from `<main>` by design, and that the sticky `thead` and the group separator rows stay opaque on purpose.

`bg-transparent` is preferred over deleting the classes outright: the explicit class plus comment keeps the next person from "fixing" the missing background. It is functionally identical to no class at all.

## Deliberately unchanged

| Element | Location | Why |
|---|---|---|
| Sticky `thead` | `StateList.tsx:1031` | Rows scroll underneath it; a transparent header would show them through |
| Group separator rows | `StateList.tsx:1259-1266` | Same reason; the existing comment at 1259 already documents the requirement |
| Row state backgrounds | `StateRow.tsx:232-240` | selected / focused / checked / hover stay exactly as they are |
| `<main>`, Layout root | `Layout.tsx:472`, `Layout.tsx:228` | Scope is the StateList container only |
| Theme overrides | `src/index.css` | `dark:bg-gray-900` remains in use elsewhere; no rule becomes dead |

Rejected: a `tableTransparentBg` setting in `AppSettings`. A toggle for a change with no visible effect is YAGNI.

## Verification

Automated:

- `npm run lint`
- `npx tsc --noEmit -p tsconfig.app.json`
- `npm test`

No test is added. Asserting a Tailwind class via `toHaveClass` tests the class, not behaviour, and would fail on the next unrelated styling change. No existing test touches the container's background either — the only background assertions in the suite are `StateRow.test.tsx:191` (`button.bg-blue-600`, the boolean switch) and `StateList.test.tsx:388` (`bg-blue-500/15`, a lit toolbar button) — so no existing test needs updating.

Manual, in the browser:

- Table area unchanged in light and dark, across all six themes
- Scrolled list: the sticky header stays opaque, rows do not bleed through it
- `groupByPath` enabled: separator rows stay opaque while scrolling
- Dual-pane mode: both panes render as before

## Out of scope

Actually introducing a background image or gradient. This spec only removes the blocker.
