# StateList Transparent Background Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the `StateList` scroll container transparent so a background placed on an ancestor can later show through the table area.

**Architecture:** One JSX className edit. The container currently paints `bg-white dark:bg-gray-900`; its ancestor `<main>` paints the identical pair, so removing it changes nothing visible today and unblocks a custom background later. The sticky `thead` and the group separator rows keep their opaque backgrounds — rows scroll underneath both, and transparency there would let rows bleed through.

**Tech Stack:** React 18, TypeScript, Tailwind CSS, Vite, Vitest.

**Spec:** [docs/superpowers/specs/2026-08-07-statelist-transparent-background-design.md](../specs/2026-08-07-statelist-transparent-background-design.md)

---

## Note on TDD

This plan has no test-first task, which is a deliberate exception, not an oversight.

The change alters one Tailwind utility class and, by design, produces no observable behaviour change — the surface behind the rows keeps the exact same colour in all six themes because `<main>` paints it identically. The only test that could "fail first" would be `expect(container).toHaveClass('bg-transparent')`, which asserts the implementation verbatim rather than any behaviour, and would break on the next unrelated styling change. The spec rules it out explicitly.

Verification is therefore the existing suite (nothing may regress) plus browser checks that the two surfaces which *must* stay opaque still are.

---

## File Structure

| File | Change | Responsibility |
|---|---|---|
| `src/components/statelist/StateList.tsx` | Modify line 1029 | Owns the virtualized table's scroll container; this is the only element painting the surface behind the state rows |

No files created. No files deleted. No test files touched — see "Note on TDD" above.

---

## Task 1: Make the scroll container transparent

**Files:**
- Modify: `src/components/statelist/StateList.tsx:1029`

- [ ] **Step 1: Confirm the starting state of the line**

Run:

```bash
sed -n '1029p' src/components/statelist/StateList.tsx
```

Expected output — one line, exactly:

```
      <div ref={containerRef} onKeyDown={handleContainerKeyDown} tabIndex={0} className="overflow-x-auto overflow-y-auto [scrollbar-gutter:stable] flex-1 outline-none bg-white dark:bg-gray-900" data-table-fontsize={tableFontSize}>
```

If the line differs, stop — the file has moved on since this plan was written. Re-locate the container with `grep -n 'ref={containerRef}' src/components/statelist/StateList.tsx` and adapt.

- [ ] **Step 2: Replace the background classes and add the explanatory comment**

Replace this exact text in `src/components/statelist/StateList.tsx`:

```tsx
      <div ref={containerRef} onKeyDown={handleContainerKeyDown} tabIndex={0} className="overflow-x-auto overflow-y-auto [scrollbar-gutter:stable] flex-1 outline-none bg-white dark:bg-gray-900" data-table-fontsize={tableFontSize}>
```

with:

```tsx
      {/* Transparent on purpose: the surface behind the rows comes from <main>
          (Layout.tsx), which paints the identical bg-white/dark:bg-gray-900, so
          a background set higher up can show through the table area. Do NOT
          restore a background here — but the sticky thead below and the group
          separator rows must stay opaque, because rows scroll underneath both. */}
      <div ref={containerRef} onKeyDown={handleContainerKeyDown} tabIndex={0} className="overflow-x-auto overflow-y-auto [scrollbar-gutter:stable] flex-1 outline-none bg-transparent" data-table-fontsize={tableFontSize}>
```

Nothing else on the line changes: `ref`, `onKeyDown`, `tabIndex`, the four layout/outline classes and `data-table-fontsize` all stay as they are.

- [ ] **Step 3: Verify the edit landed and nothing else moved**

Run:

```bash
git diff --stat && git diff src/components/statelist/StateList.tsx
```

Expected: `1 file changed`, one line replaced by six (five comment lines + the rewritten `<div>`). The diff must show `bg-white dark:bg-gray-900` removed and `bg-transparent` added on the container line, and no other hunk.

- [ ] **Step 4: Confirm the two surfaces that must stay opaque were not touched**

Run:

```bash
grep -n 'sticky top-0 z-10' src/components/statelist/StateList.tsx
grep -n "bg-white dark:bg-gray-800/60 group-hover/sep" src/components/statelist/StateList.tsx
```

Expected: the first prints the `thead` line still carrying `bg-white dark:bg-gray-800`; the second prints the separator-row background line still carrying `bg-white dark:bg-gray-800/60`. Both must still be present — they are the surfaces rows scroll under.

- [ ] **Step 5: Type check**

Run:

```bash
npx tsc --noEmit -p tsconfig.app.json
```

Expected: no output, exit code 0.

- [ ] **Step 6: Lint**

Run:

```bash
npm run lint
```

Expected: exit code 0, no errors reported for `StateList.tsx`.

- [ ] **Step 7: Run the full test suite**

Run:

```bash
npm test
```

Expected: all tests pass. Nothing should change here — if any test fails, it is a regression from this edit, not an expected update. Do not "fix" a test to make it green; investigate the failure.

- [ ] **Step 8: Commit**

```bash
git add src/components/statelist/StateList.tsx
git commit -m "$(cat <<'EOF'
refactor(statelist): drop the scroll container background

The container painted bg-white/dark:bg-gray-900, the same pair <main>
already paints, so the class only blocked a future ancestor background
from reaching the table area. Visually a no-op in all six themes.

The sticky thead and the group separator rows keep their opaque
backgrounds — rows scroll underneath both.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: Browser verification

**Files:** none — this task only observes the running app.

The automated suite cannot see any of this; the whole point of the change is that it is invisible, and the risk is exactly the two surfaces that must *not* become invisible.

- [ ] **Step 1: Start the dev server**

Run:

```bash
npm run dev
```

Expected: Vite reports `Local: http://localhost:5173/`. Open it.

- [ ] **Step 2: Check the table area in light and dark**

Toggle the theme (header, theme dropdown). Compare the area behind the state rows against the area behind `<main>` around it.

Expected: no seam, no colour step where the table starts. Identical to before the change.

- [ ] **Step 3: Check all six themes**

Cycle through `light`, `dark`, `abyss`, and the three catppuccin themes (`mocha`, `frappé`, `macchiato`).

Expected: in every one, the table surface matches its surroundings. A visible lighter or darker rectangle behind the rows in any theme means `<main>` and the container did *not* resolve to the same colour there — stop and report it, that would contradict the spec's premise.

- [ ] **Step 4: Scroll with the sticky header visible**

Scroll the state list down far enough that rows pass under the column header.

Expected: the header stays fully opaque; no row text is visible through it. If text bleeds through, the `thead` background was removed by mistake — re-check Step 4 of Task 1.

- [ ] **Step 5: Scroll with `groupByPath` enabled**

Enable grouping (toolbar group toggle, or Settings → Display → group by path), then scroll so separator rows pass under the header and other rows pass behind separators.

Expected: separator rows stay opaque; no row text shows through them.

- [ ] **Step 6: Check dual-pane mode**

Enable the second pane (Settings → Display → `panel2Open`).

Expected: both panes render exactly as in single-pane mode, no colour difference between the two table surfaces or against the divider.

- [ ] **Step 7: Check the row state colours still work**

Hover a row, click a row to select it, page with ↑/↓ to move focus, and tick a row's checkbox.

Expected: hover grey, selected blue, focused blue with outline, checked green — all unchanged. These live in `StateRow.tsx` and were not touched, so any change here is a surprise worth reporting.

- [ ] **Step 8: Stop the dev server**

Ctrl+C in the terminal running `npm run dev`.

---

## Done

Both tasks complete means: one commit on the branch, suite green, and the table area visually identical to before in all six themes with the header and separators still opaque.

Introducing an actual background image or gradient is out of scope for this plan — the blocker is now gone.
