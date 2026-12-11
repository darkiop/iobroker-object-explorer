# Settable StateList Font Sizes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `tableFontSize` / `treeFontSize` scale everything inside the StateList and StateTree — text of every role, badges, chips, separators, alias sub-rows, header labels, Editable-cell portal dropdowns and Lucide icons — proportionally, with `normal` pixel-identical to today.

**Architecture:** A CSS custom-property ladder (`--oe-fs` and derived `--oe-fs-*` / `--oe-icon*`) is defined in `styles/table.css` keyed off `data-table-fontsize` / `data-tree-fontsize` stamped on `document.documentElement` (so portals rendered onto `body` inherit it). In-surface `text-*` utilities become `text-(length:--oe-fs-*)` — the project's existing `py-(--row-py)` idiom. Icons scale through a `.oe-fs-scope svg` CSS rule with four size buckets. The two settings stay independent of `rowHeight`; the virtualizer re-measures on a font change.

**Tech Stack:** React 18, TypeScript, Tailwind v4 (arbitrary `text-(length:--var)` syntax), @tanstack/react-virtual, Vitest + @testing-library/react + jsdom.

**Spec:** [docs/superpowers/specs/2026-08-14-statelist-font-sizes-design.md](../specs/2026-08-14-statelist-font-sizes-design.md)

---

## File structure

| File | Responsibility | Change |
|---|---|---|
| `src/context/UIContext.tsx` | Font-size records (`FONT_ROW_BONUS_PX`), stamp effect on `<html>` | Modify |
| `src/context/UIContext.test.ts` | Assert defaults + record shape | Modify |
| `src/styles/table.css` | The `--oe-fs` / `--oe-tree-fs` / `--oe-icon*` ladder + icon buckets | Modify |
| `src/components/statelist/StateList.tsx` | Container `.oe-fs-scope`, header-label var class, virtualizer measure reset + estimate nudge | Modify |
| `src/components/statelist/StateList.test.tsx` | Assert `measure()` fires on font change | Modify |
| `src/components/statelist/StateRow.tsx` | Row/badge/sep var classes + icon bucket classes | Modify |
| `src/components/cells/Editable*.tsx` (7 files) | Cell + dropdown var classes + icon bucket classes | Modify |
| `src/components/cells/EditableEnumCells.test.tsx` | Assert a cell renders the var class, not `text-xs` | Modify |
| `src/components/StateTree.tsx` | Tree root `.oe-fs-scope`, node var class, drop `nodeFontClass` threading | Modify |
| `docs/ideas.md`, `CLAUDE.md` | Status + architecture note | Modify |

---

## Task 1: Font-size records and the `<html>` stamp

**Files:**
- Modify: `src/context/UIContext.tsx:1` (add `useEffect` import), `:9-14` (add record after `ROW_HEIGHT_PX`), `:374-377` (add effect near `persistSettings`)
- Test: `src/context/UIContext.test.ts`

- [ ] **Step 1: Write the failing test**

Add to `src/context/UIContext.test.ts`, after the existing `getDefaultAppSettings` block:

```typescript
import { FONT_ROW_BONUS_PX } from './UIContext'

describe('FONT_ROW_BONUS_PX', () => {
  it('is zero at normal and grows with the step', () => {
    expect(FONT_ROW_BONUS_PX.normal).toBe(0)
    expect(FONT_ROW_BONUS_PX.small).toBeLessThan(0)
    expect(FONT_ROW_BONUS_PX.large).toBeGreaterThan(0)
    expect(FONT_ROW_BONUS_PX.xl).toBeGreaterThan(FONT_ROW_BONUS_PX.large)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/context/UIContext.test.ts`
Expected: FAIL — `FONT_ROW_BONUS_PX` is not exported.

- [ ] **Step 3: Add the record**

In `src/context/UIContext.tsx`, immediately after the `ROW_PADDING_Y` block (around `:24`):

```typescript
/** Estimate-only pixel nudge per font-size step, added to the row-height
 *  estimate so the scrollbar stays steady when tableFontSize changes.
 *  measureElement remains the source of truth once rows are on screen. */
export const FONT_ROW_BONUS_PX: Record<UiFontSize, number> = {
  small: -2,
  normal: 0,
  large: 2,
  xl: 5,
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/context/UIContext.test.ts`
Expected: PASS.

- [ ] **Step 5: Add the `<html>` stamp effect**

In `src/context/UIContext.tsx:1`, add `useEffect` to the React import:

```typescript
import { createContext, useContext, useState, useCallback, useMemo, useEffect, type ReactNode } from 'react';
```

Then, inside `UIProvider`, just before `const persistSettings = useCallback(` (around `:374`), add:

```typescript
  // Stamp the font-size settings on <html> so the CSS ladder in styles/table.css
  // reaches even the Editable-cell dropdowns, which portal onto document.body and
  // so escape any cascade rooted at the StateList scroll container.
  useEffect(() => {
    document.documentElement.setAttribute('data-table-fontsize', appSettings.tableFontSize);
    document.documentElement.setAttribute('data-tree-fontsize', appSettings.treeFontSize);
  }, [appSettings.tableFontSize, appSettings.treeFontSize]);
```

- [ ] **Step 6: Verify build + full context test**

Run: `npx tsc --noEmit -p tsconfig.app.json && npm test -- src/context/UIContext.test.ts`
Expected: no TS errors, tests PASS.

- [ ] **Step 7: Commit**

```bash
git add src/context/UIContext.tsx src/context/UIContext.test.ts
git commit -m "feat(ui): stamp font-size settings on <html>, add FONT_ROW_BONUS_PX

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 2: The CSS ladder

**Files:**
- Modify: `src/styles/table.css:20-26` (replace the three font-size rules)

No unit test — jsdom does not resolve `calc()` / `var()`. Verified via `npm run build` and the browser check.

- [ ] **Step 1: Replace the font-size block**

In `src/styles/table.css`, replace the current block:

```css
/* Table font size overrides */
[data-table-fontsize="small"] td,
[data-table-fontsize="small"] th { font-size: 0.65rem !important; }
[data-table-fontsize="large"] td,
[data-table-fontsize="large"] th { font-size: 0.875rem !important; }
[data-table-fontsize="xl"] td,
[data-table-fontsize="xl"] th { font-size: 1.05rem !important; }
```

with:

```css
/* Font-size ladder. One base size per step drives every derived role and the
   icon buckets, so a badge/chip/separator/icon stays proportional at every step.
   normal = 0.75rem = the old text-xs, so the default view is pixel-identical to
   before. Keyed on <html> (stamped in UIContext) so the Editable-cell dropdowns,
   which portal onto body, inherit the same values. No !important: the relative
   utilities below no longer fight a fixed size. */
[data-table-fontsize="small"]  { --oe-fs: 0.65rem; }
[data-table-fontsize="normal"] { --oe-fs: 0.75rem; }
[data-table-fontsize="large"]  { --oe-fs: 0.875rem; }
[data-table-fontsize="xl"]     { --oe-fs: 1.05rem; }

[data-tree-fontsize="small"]  { --oe-tree-fs: 0.75rem; }
[data-tree-fontsize="normal"] { --oe-tree-fs: 0.875rem; }
[data-tree-fontsize="large"]  { --oe-tree-fs: 1rem; }
[data-tree-fontsize="xl"]     { --oe-tree-fs: 1.125rem; }

:root {
  /* Derived text roles, table surface. Fallback 0.75rem so a missing attribute
     (tests, first paint) degrades to today's default, never to 0. */
  --oe-fs-2xs: calc(var(--oe-fs, 0.75rem) * 0.667);  /* was text-[8px]  */
  --oe-fs-xs:  calc(var(--oe-fs, 0.75rem) * 0.833);  /* was text-[10px] */
  --oe-fs-s:   calc(var(--oe-fs, 0.75rem) * 0.917);  /* was text-[11px] */
  --oe-fs-lg:  calc(var(--oe-fs, 0.75rem) * 1.167);  /* was text-sm     */

  /* Icon buckets, table surface. Default bucket ~ size={12}. */
  --oe-icon:    calc(var(--oe-fs, 0.75rem) * 1.15);
  --oe-icon-sm: calc(var(--oe-fs, 0.75rem) * 0.95);
  --oe-icon-lg: calc(var(--oe-fs, 0.75rem) * 1.35);
  --oe-icon-xl: calc(var(--oe-fs, 0.75rem) * 1.55);
}

/* Icons inside a scaling surface follow their text. size={..} stays on each
   call site as the no-CSS fallback (tests, first paint). Scoped to .oe-fs-scope
   so no SVG elsewhere in the app is touched. */
.oe-fs-scope svg         { width: var(--oe-icon);    height: var(--oe-icon);    }
.oe-fs-scope svg.oe-i-sm { width: var(--oe-icon-sm); height: var(--oe-icon-sm); }
.oe-fs-scope svg.oe-i-lg { width: var(--oe-icon-lg); height: var(--oe-icon-lg); }
.oe-fs-scope svg.oe-i-xl { width: var(--oe-icon-xl); height: var(--oe-icon-xl); }
```

- [ ] **Step 2: Verify build**

Run: `npm run build`
Expected: build succeeds, no CSS errors.

- [ ] **Step 3: Commit**

```bash
git add src/styles/table.css
git commit -m "feat(css): add --oe-fs font-size ladder and icon buckets

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 3: StateList container, header labels, virtualizer

**Files:**
- Modify: `src/components/statelist/StateList.tsx:1046` (container class), `:750` (estimate), `:768-775` (measure reset), plus in-container `text-*` header/cell utilities
- Modify: `src/components/statelist/StateList.test.tsx` (add a container-marker test)

> **Why no `measure()` spy test:** `renderList` (`StateList.test.tsx:134`) mounts the *real* `UIContextProvider` and reads `tableFontSize` from context defaults — there is no seam to flip the setting mid-session, so a spy test would be brittle. The measure-reset effect is exercised for real by the manual check (Task 7) and is a line-for-line parallel of the already-proven `rowHeight` reset effect. The cheap, stable unit test is that the container carries the ladder marker.

- [ ] **Step 1: Write the failing test — container carries the ladder marker**

In `src/components/statelist/StateList.test.tsx`, add a test in a new describe block (reuse the existing `renderList` helper at `:134` and `tableContainer` at `:169`):

```typescript
describe('StateList — font-size ladder', () => {
  it('marks the scroll container for the CSS ladder and icon scope', () => {
    renderList();
    const container = tableContainer();
    // No @testing-library/jest-dom in this project — plain DOM assertions only.
    expect(container.classList.contains('oe-fs-scope')).toBe(true);
    expect(container.getAttribute('data-table-fontsize')).toBe('normal');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/components/statelist/StateList.test.tsx`
Expected: FAIL — the container has no `oe-fs-scope` class yet.

- [ ] **Step 3: Add `.oe-fs-scope` to the container (minimal impl)**

Change the scroll container (`:1046`) to add `oe-fs-scope`:

```tsx
      <div ref={containerRef} onKeyDown={handleContainerKeyDown} tabIndex={0} className="oe-fs-scope overflow-x-auto overflow-y-auto scrollbar-gutter-stable flex-1 outline-none bg-white dark:bg-gray-900" data-table-fontsize={tableFontSize}>
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/components/statelist/StateList.test.tsx`
Expected: PASS.

- [ ] **Step 5: Extend the measure-reset effect**

In `src/components/statelist/StateList.tsx`, change the `lastRowHeightRef` effect (`:768-775`) to watch both settings:

```typescript
  // Row-height OR font-size changed: every cached measurement describes the old
  // padding/font, so drop them all and let the rows re-measure. Skipped on the
  // first pass, where there is nothing cached yet.
  const lastRowSizingRef = useRef(`${appSettings.rowHeight}|${appSettings.tableFontSize}`);
  useEffect(() => {
    const key = `${appSettings.rowHeight}|${appSettings.tableFontSize}`;
    if (lastRowSizingRef.current === key) return;
    lastRowSizingRef.current = key;
    rowVirtualizer.measure();
  }, [appSettings.rowHeight, appSettings.tableFontSize, rowVirtualizer]);
```

- [ ] **Step 6: Add the estimate nudge**

In `src/components/statelist/StateList.tsx`, import the new record — find the existing `ROW_HEIGHT_PX` import (`:41`) and extend it:

```typescript
import { ROW_HEIGHT_PX, FONT_ROW_BONUS_PX } from '../../context/UIContext';
```

Change `estimateSize` (`:750`):

```typescript
    estimateSize: () => ROW_HEIGHT_PX[appSettings.rowHeight] + FONT_ROW_BONUS_PX[appSettings.tableFontSize],
```

- [ ] **Step 7: Swap header/cell utilities and icon buckets**

For each `text-*` utility in `StateList.tsx` that styles **table content** (column-header `<th>` labels, group separator rows, in-cell text — grep `text-xs`, `text-sm`, `text-\[10px\]`), swap per the table below. Leave any `text-*` on empty-state / chrome elements as-is (per-site judgement).

| Today | New |
|---|---|
| `text-[10px]` | `text-(length:--oe-fs-xs)` |
| `text-xs` (table content) | `text-(length:--oe-fs)` |
| `text-sm` (table content) | `text-(length:--oe-fs-lg)` |

For off-default Lucide icons in `StateList.tsx`, add the bucket class: `size={10}`/`size={11}` → add `className="oe-i-sm"`, `size={14}`/`size={15}` → `oe-i-lg`, `size={16}`/`size={17}` → `oe-i-xl`. Leave `size={12}`/`size={13}` untouched (default bucket). Merge into any existing `className`.

- [ ] **Step 8: Verify types + tests + build**

Run: `npx tsc --noEmit -p tsconfig.app.json && npm test -- src/components/statelist/StateList.test.tsx && npm run build`
Expected: no TS errors, tests PASS, build succeeds.

- [ ] **Step 9: Commit**

```bash
git add src/components/statelist/StateList.tsx src/components/statelist/StateList.test.tsx
git commit -m "feat(statelist): scale table text and icons via --oe-fs ladder

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 4: StateRow badges, separators, icons

**Files:**
- Modify: `src/components/statelist/StateRow.tsx` (1× `text-xs`, 1× `text-sm`, 1× `text-[10px]`, 2× `text-[8px]`, off-default icons)

- [ ] **Step 1: Swap the text utilities**

In `src/components/statelist/StateRow.tsx`, apply per the mapping:

| Today | New |
|---|---|
| `text-[8px]` | `text-(length:--oe-fs-2xs)` |
| `text-[10px]` | `text-(length:--oe-fs-xs)` |
| `text-xs` | `text-(length:--oe-fs)` |
| `text-sm` | `text-(length:--oe-fs-lg)` |

- [ ] **Step 2: Add icon bucket classes**

For each Lucide icon in `StateRow.tsx` with a non-default size, add the bucket class (`oe-i-sm` for 10/11, `oe-i-lg` for 14/15, `oe-i-xl` for 16/17), merged into existing `className`. Leave 12/13 alone.

- [ ] **Step 3: Verify + run StateRow tests**

Run: `npx tsc --noEmit -p tsconfig.app.json && npm test -- src/components/statelist/StateRow.test.tsx`
Expected: no TS errors; the existing `--row-py` test still PASSES (padding path untouched).

- [ ] **Step 4: Commit**

```bash
git add src/components/statelist/StateRow.tsx
git commit -m "feat(statelist): scale StateRow badges and icons via --oe-fs ladder

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 5: Editable cells and their dropdowns

**Files:**
- Modify the 7 cell files: `src/components/cells/EditableNameCell.tsx`, `EditableRoleCell.tsx`, `EditableRoomCell.tsx`, `EditableFunctionCell.tsx`, `EditableTypeCell.tsx`, `EditableUnitCell.tsx`, `EditableValueCell.tsx`
- Test: `src/components/cells/EditableEnumCells.test.tsx`

- [ ] **Step 1: Write the failing test**

In `src/components/cells/EditableEnumCells.test.tsx`, add a test using the file's existing `RoomHost` host (defined at `:17`) and the `locked` prop, which renders the plain read-only `<td>` (class `group/room`, `EditableRoomCell.tsx:73`):

```typescript
describe('EditableRoomCell — font-size ladder', () => {
  it('renders the font-size var class, not a hardcoded text-xs', () => {
    const { container } = render(<RoomHost locked />);
    const cell = container.querySelector('[class*="group/room"]') as HTMLElement;
    expect(cell.className).toContain('text-(length:--oe-fs)');
    expect(cell.className).not.toMatch(/\btext-xs\b/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/components/cells/EditableEnumCells.test.tsx`
Expected: FAIL — the cell still has `text-xs`.

- [ ] **Step 3: Swap the cell + dropdown utilities**

In each of the 7 files, apply the mapping (`text-[10px]` → `text-(length:--oe-fs-xs)`, `text-xs` → `text-(length:--oe-fs)`, `text-sm` → `text-(length:--oe-fs-lg)`) on both the `<td>` cell class (e.g. `EditableRoleCell.tsx:50`) and the portal dropdown class (e.g. `EditableRoleCell.tsx:66`). The dropdowns inherit `--oe-fs` from `<html>` (Task 1), so no scope class is needed there for text — but add `.oe-fs-scope` to each portal's root element so its icons scale too.

- [ ] **Step 4: Add icon bucket classes in the cells**

For off-default Lucide icons in the 7 files, add the bucket class as in Task 3/4.

- [ ] **Step 5: Run test to verify it passes**

Run: `npm test -- src/components/cells/EditableEnumCells.test.tsx`
Expected: PASS.

- [ ] **Step 6: Verify types + build**

Run: `npx tsc --noEmit -p tsconfig.app.json && npm run build`
Expected: no TS errors, build succeeds.

- [ ] **Step 7: Commit**

```bash
git add src/components/cells/
git commit -m "feat(cells): scale editable cells and dropdowns via --oe-fs ladder

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 6: Unify the tree onto the ladder

**Files:**
- Modify: `src/components/StateTree.tsx:506` (drop mapping), `:547` (root `.oe-fs-scope`), `:284` (node class), `:50/:76/:213/:449/:480/:626` (drop `nodeFontClass` prop threading)

- [ ] **Step 1: Point node text at the tree ladder**

In `src/components/StateTree.tsx`, replace the mapping at `:506`:

```typescript
  const nodeFontClass = 'text-(length:--oe-tree-fs)';
```

(Keep the `const` for now — the prop threading is removed in Step 3.)

- [ ] **Step 2: Add `.oe-fs-scope` to the tree root**

At the tree root (`:547`), add the scope class so tree icons scale:

```tsx
    <div className="oe-fs-scope flex flex-col h-full overflow-hidden">
```

- [ ] **Step 3: Remove the now-dead `nodeFontClass` threading**

`nodeFontClass` is now a constant, so threading it through `TreeNodeComponent` is dead weight. Remove: the prop from the `TreeNodeComponent` signature/default (`:50`), its type (`:76`), the two pass-throughs (`:213`, `:449`), the comparator line (`:480`), and the top-level pass (`:626`). Inline the constant `text-(length:--oe-tree-fs)` directly into the node row `className` (`:284`) in place of `${nodeFontClass}`, and delete the `const nodeFontClass` from Step 1.

- [ ] **Step 4: Add icon bucket classes in the tree**

For off-default Lucide icons rendered on tree **nodes** (not the expand/collapse toolbar buttons, which stay fixed), add the bucket class as in Task 3.

- [ ] **Step 5: Verify types + tests + build**

Run: `npx tsc --noEmit -p tsconfig.app.json && npm test && npm run build`
Expected: no TS errors (`noUnusedLocals` confirms the threading is fully removed), all tests PASS, build succeeds.

- [ ] **Step 6: Commit**

```bash
git add src/components/StateTree.tsx
git commit -m "refactor(tree): scale tree via --oe-tree-fs ladder, drop nodeFontClass prop

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Task 7: Manual browser verification

No code. Run `npm run dev` against a real instance and confirm, per the spec's manual-check list:

- [ ] All four `tableFontSize` steps scale rows, badges, chips, separators, alias sub-rows, header labels and icons together.
- [ ] An open Editable dropdown scales with the setting (proves the `<html>` stamp reaches portals).
- [ ] `normal` looks pixel-identical to the pre-change build (compare screenshots).
- [ ] Toolbar / batch bar / column picker stay fixed size across all four steps.
- [ ] All four `treeFontSize` steps scale the tree nodes and their icons; the expand/collapse buttons stay fixed.
- [ ] `groupByPath` on and off both scale correctly.

Record the result. If anything clips or misaligns, file it in `docs/bugs.md` before proceeding.

---

## Task 8: Docs

**Files:**
- Modify: `docs/ideas.md` (§ O status), `CLAUDE.md` (architecture note)

- [ ] **Step 1: Mark idea O done**

In `docs/ideas.md`, set the § O status cell (and the summary-table row) to `✅ 2026-08-14`.

- [ ] **Step 2: Add the CLAUDE.md note**

In `CLAUDE.md`, next to the existing `--row-py` explanation, add a paragraph:

> **Font-size ladder**: `tableFontSize` / `treeFontSize` are stamped on `<html>` as `data-table-fontsize` / `data-tree-fontsize` (UIContext effect), and `styles/table.css` turns each into a `--oe-fs` / `--oe-tree-fs` base plus derived `--oe-fs-*` and `--oe-icon*` vars. In-surface elements use `text-(length:--oe-fs-*)` (the `py-(--row-py)` idiom) and icons scale via `.oe-fs-scope svg` buckets (`oe-i-sm/lg/xl`), so everything stays proportional. `normal` = `0.75rem` = the old `text-xs`. ⚠️ A new hardcoded `text-*` utility under `statelist/` or `cells/` silently un-scales itself — use the var class. The stamp is on `<html>` because the Editable-cell dropdowns portal onto `body`.

- [ ] **Step 3: Commit**

```bash
git add docs/ideas.md CLAUDE.md
git commit -m "docs: mark idea O done, document the --oe-fs font ladder

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Notes for the implementer

- **Tailwind arbitrary length syntax:** `text-(length:--oe-fs)` is the v4 shorthand for `text-[length:var(--oe-fs)]`. The project already uses the sibling `py-(--row-py)` form, so it is known-good here.
- **Do not touch** `StateListToolbar.tsx`, `StateListBatchBar.tsx`, `BatchComboControl.tsx`, `ColPicker` — chrome, out of scope by design.
- **Icon default bucket:** only `size={10/11/14/15/16/17}` icons need a class; `size={12/13}` inherit `--oe-icon`. Roughly 48 of 94 need a class.
- **jsdom limits:** unit tests assert class strings / attributes / spy calls, never computed pixels. Real optics live in Task 7.
