# Perceived mouse/hover performance — design

**Date:** 2026-09-14
**Status:** approved, pending implementation plan

## Problem

General complaint: mouse-driven interaction (hover, general mouse use — table and rest of the UI equally) feels sluggish, in both `npm run dev` and the production build. Not scroll, not initial load, not typing lag in the main search.

## Root cause 1 — `Tooltip.tsx` re-renders on every mousemove pixel

`src/components/ui/Tooltip.tsx`'s `onMouseMove` handler calls `setAnchor()` — a React `useState` update — on every native `mousemove` event it receives, including:

- during the entire 700ms pending delay before anything is shown (tooltip never becomes visible for most hovers — a fast scan across the UI never waits out the delay, yet still spams state updates the whole time), and
- continuously while visible, to keep the tooltip glued to the cursor (`CURSOR_OFFSET_X/Y`).

There are 89 `<Tooltip>` usages across the app — icon buttons, toolbar, table cells, and `StateRow.tsx:218` wraps the *entire* `<tr>` of every visible row in one. Because the primitive is used almost everywhere, normal mouse movement over nearly any part of the UI triggers a React state update + re-render per pixel. This matches "equally janky everywhere, dev and prod both" — it's a main-thread cost independent of build mode.

## Fix 1 — ref-based position tracking, `Tooltip.tsx` only

Keep the cursor-follow UX and the viewport-edge clamping exactly as today. Change *how* position updates reach the DOM:

- `visible` (`useState`) stays — it's the only thing that needs a React re-render (mount/unmount the portal).
- `anchor` / `pos` state is removed. Cursor position lives in a `posRef` (`useRef`), written synchronously on every `mousemove` — a plain ref write, no reconciliation.
- **Pending phase** (timer running, nothing shown yet): mousemove only updates `posRef`. No render at all.
- **Visible phase**: mousemove computes the clamped `top`/`left` (same boundary logic as today's `useLayoutEffect`) and writes it directly onto `contentRef.current.style` — bypasses React entirely.
- **Show**: timer fires → `setVisible(true)` (one render, portal mounts) → a `useLayoutEffect` reads `posRef` once to paint the initial clamped position before first paint (no flash at 0,0).
- **Hide**: `setVisible(false)` (one render, portal unmounts); cancel any pending timer.
- `TooltipNestingContext` (`childActive`) is untouched — it only fires on discrete enter/leave transitions, not per pixel, so it's already cheap.

Net effect: mousemove goes from "React state update + re-render, every pixel, everywhere" to "one ref write, or one direct style write." No behavior change for users.

**Testing:** update `Tooltip.test.tsx` — assertions on tooltip position after `mousemove` read `element.style.top/left` directly instead of relying on state-driven re-render timing. Add a case asserting no React re-render happens during the pending phase (render-count spy) to lock in the fix.

**Out of scope:** `StateList`/`StateRow` virtualization tuning, `findings.md` F-14 (context churn) and F-24 (unverified `StateRow` memo/callback stability) — separate, pre-existing open items, not touched here.

## Root cause 2 — sidebar "Quick Search" (`treeSearch`) has no debounce

Two other free-text inputs in the app already avoid this class of problem:

- The main `SearchBar` pattern box only commits (`onSearch` → `FilterContext.setPattern`) on submit (Enter / picked suggestion), never per keystroke.
- The table-header column filters (`colFilters`) already go through a local draft + 350ms debounce (`StateList.tsx:381-398`, `setDraftAndDebounce`) before committing to `FilterContext`.

The sidebar tree's "Quick Search" box (`StateTree.tsx:634-635`, renamed from "Quick Filter(s)" in a recent commit) does neither: `onChange={(e) => setTreeSearch(e.target.value)}` writes straight into `FilterContext` on every keystroke. `treeSearch` drives:

1. the tree's own node filtering (walks `allObjects`), and
2. `App.tsx`'s `tableIds` memo (`matchesTreeSearchStandalone` over every already pattern/column-filtered id) — i.e. it also re-filters the main visible table.

So every keystroke in this one box re-scans both the tree and the table, unthrottled — the one genuinely live, unthrottled, full-scan-per-keystroke path left in the app.

## Fix 2 — mirror the existing `colFilters` draft/debounce pattern onto `treeSearch`

Same shape as `StateList.tsx:381-398`, applied in `StateTree.tsx`:

- Local draft state for the input's displayed value → instant keystroke feedback, no typing lag.
- Debounce the commit into `FilterContext.setTreeSearch` by 300ms (in line with the existing 350ms precedent for column filters).
- Non-typing writers — `onAddToTreeFilter` (`StateTree.tsx:621`), the clear `×` button (`StateTree.tsx:641`) — commit immediately, same as `setDraftAndPropagate` bypasses the debounce for non-typing `colFilters` changes.
- A `useEffect` syncs draft ← context when `treeSearch` changes from outside (tree-filter click, history navigation, saved filter) — same shape as `StateList.tsx:362-365`.

**Testing:** cover in whatever test file already exercises `StateTree`'s quick-search box (or add one) — draft updates immediately on keystroke, committed value lags by the debounce window, non-typing setters bypass it, external `treeSearch` changes sync the draft.

## Explicitly out of scope

- `findings.md` F-14 (Context granularity — `ToastContext`/`FilterContext` re-render breadth) and F-24 (unverified `StateRow` memo/callback stability) — pre-existing, separate perf findings, not addressed here.
- Any broader "gefühlte Geschwindigkeit" work (skeleton screens, bundle size, PWA cache) — out of scope; this spec is scoped strictly to the reported mouse/hover jank.
