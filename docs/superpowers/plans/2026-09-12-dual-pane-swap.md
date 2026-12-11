# Dual-Pane Swap Button Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a button that swaps which screen side (left/right) Panel 1 and Panel 2 render on in dual-pane mode, without touching either panel's own filter/search/column state.

**Architecture:** A new persisted `AppSettings.panelsSwapped` boolean drives a pure `panelOrderStyles()` helper that returns flex `order` values for the Panel 1 div, the divider, and the Panel 2 div in `App.tsx` — all three already sit in one `flex flex-row` container, so swapping is a CSS-only reorder. A second pure helper, `dividerDragWidth()`, fixes the divider's drag-to-resize math so dragging still measures Panel 1's width correctly once its visual side has flipped. A small button sits on the divider and toggles the setting.

**Tech Stack:** React 18, TypeScript, Tailwind (inline `style` for the dynamic `order`/width values, matching the existing `p1Width` pattern), Vitest for the pure-function unit tests.

**Spec:** `docs/superpowers/specs/2026-09-12-dual-pane-swap-design.md`

---

## File Structure

- **Modify** `src/context/UIContext.tsx` — add `panelsSwapped` to `AppSettings`, its default, and its localStorage parse line.
- **Modify** `src/context/UIContext.test.ts` — cover the new field's default and round-trip.
- **Modify** `src/utils/panelSlots.ts` — add two pure, unit-testable helpers: `panelOrderStyles()` (flex `order` values) and `dividerDragWidth()` (drag-to-width math, swap-aware). This file already holds the other dual-pane layout helper (`panelSlotClasses`) and its tests, so the new helpers live alongside it rather than in a new file.
- **Modify** `src/utils/panelSlots.test.ts` — tests for both new helpers.
- **Modify** `src/App.tsx` — wire `panelOrderStyles()` into the three divs' `style` props, replace the divider's inline drag math with `dividerDragWidth()`, and add the swap button on the divider.

No new files.

---

### Task 1: `AppSettings.panelsSwapped`

**Files:**
- Modify: `src/context/UIContext.tsx:69` (interface), `:172` (default), `:288` (parse)
- Test: `src/context/UIContext.test.ts`

- [ ] **Step 1: Write the failing tests**

Add to `src/context/UIContext.test.ts`, inside the existing `describe('loadAppSettings', ...)` block (right after the `includeScripts true is preserved` test at line ~128):

```ts
  it('panelsSwapped true is preserved', () => {
    localStorage.setItem(LS_KEY, JSON.stringify({ panelsSwapped: true }))
    const s = loadAppSettings()
    expect(s.panelsSwapped).toBe(true)
  })
```

Add to the existing `describe('getDefaultAppSettings', ...)` block, inside the `returns object with expected shape` test (after the `expect(defaults.includeScripts).toBe(false)` line):

```ts
    expect(defaults.panelsSwapped).toBe(false)
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/context/UIContext.test.ts`
Expected: FAIL — `defaults.panelsSwapped` is `undefined`, `s.panelsSwapped` is `undefined`.

- [ ] **Step 3: Add the field to the `AppSettings` interface**

In `src/context/UIContext.tsx`, right after line 69 (`panel2Open: boolean;`):

```ts
  panel2Open: boolean;
  /** Swaps which screen side Panel 1 and Panel 2 render on in dual-pane
   *  mode. Purely a visual flip — each panel keeps its own filter/search/
   *  column state, only the left/right position changes. No-op when
   *  `panel2Open` is false. */
  panelsSwapped: boolean;
```

- [ ] **Step 4: Add the default**

Right after `panel2Open: false,` (line 172) in the defaults object:

```ts
    panel2Open: false,
    panelsSwapped: false,
```

- [ ] **Step 5: Add the parse line**

Right after `panel2Open: parsed.panel2Open === true,` (line 288) in `loadAppSettings`:

```ts
      panel2Open: parsed.panel2Open === true,
      panelsSwapped: parsed.panelsSwapped === true,
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `npx vitest run src/context/UIContext.test.ts`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/context/UIContext.tsx src/context/UIContext.test.ts
git commit -m "$(cat <<'EOF'
feat(settings): add panelsSwapped app setting

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01MtZn8GkKRk316sntRFYwvr
EOF
)"
```

---

### Task 2: Pure layout helpers — `panelOrderStyles` and `dividerDragWidth`

**Files:**
- Modify: `src/utils/panelSlots.ts`
- Test: `src/utils/panelSlots.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `src/utils/panelSlots.test.ts` (add the two new names to the existing import on line 2 first):

```ts
import { panelSlotClasses, panelOrderStyles, dividerDragWidth } from './panelSlots';
```

Then append these two new `describe` blocks at the end of the file:

```ts
describe('panelOrderStyles', () => {
  it('unswapped: panel 1 left, panel 2 right, divider in the middle', () => {
    const r = panelOrderStyles(false);
    expect(r).toEqual({ panel1: -3, divider: -2, panel2: -1 });
  });

  it('swapped: panel 1 right, panel 2 left, divider still in the middle', () => {
    const r = panelOrderStyles(true);
    expect(r).toEqual({ panel1: -1, divider: -2, panel2: -3 });
  });

  it('all three values stay negative, so the drawer\'s implicit order 0 always sorts last', () => {
    for (const swapped of [false, true]) {
      const r = panelOrderStyles(swapped);
      expect(r.panel1).toBeLessThan(0);
      expect(r.divider).toBeLessThan(0);
      expect(r.panel2).toBeLessThan(0);
    }
  });
});

describe('dividerDragWidth', () => {
  it('unswapped: raw pct passes through as panel 1 width', () => {
    expect(dividerDragWidth(35, false)).toBe(35);
  });

  it('swapped: pct is inverted, since the raw pct measures the visually-left pane (panel 2)', () => {
    expect(dividerDragWidth(35, true)).toBe(65);
  });

  it('clamps below the 20% minimum', () => {
    expect(dividerDragWidth(5, false)).toBe(20);
    expect(dividerDragWidth(95, true)).toBe(20);
  });

  it('clamps above the 80% maximum', () => {
    expect(dividerDragWidth(95, false)).toBe(80);
    expect(dividerDragWidth(5, true)).toBe(80);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/utils/panelSlots.test.ts`
Expected: FAIL with `panelOrderStyles is not a function` / `dividerDragWidth is not a function`.

- [ ] **Step 3: Implement the helpers**

Append to `src/utils/panelSlots.ts`:

```ts
export interface PanelOrder {
  panel1: number;
  divider: number;
  panel2: number;
}

/**
 * Flex `order` values for the two panes and the divider between them, so
 * swapping which side each pane renders on is a pure style flip — no change
 * to prop wiring, PanelContext, or DOM/JSX source order.
 *
 * Values are negative so the `ObjectDrawer` — a flex sibling rendered after
 * both panes in the same container, with no `order` of its own (implicit
 * `0`) — always sorts last, regardless of `panelsSwapped` and regardless of
 * whether the divider is even rendered (the drawer-coexists-with-dual-pane
 * case described in CLAUDE.md's "Object editor surface" section).
 */
export function panelOrderStyles(panelsSwapped: boolean): PanelOrder {
  return panelsSwapped
    ? { panel1: -1, divider: -2, panel2: -3 }
    : { panel1: -3, divider: -2, panel2: -1 };
}

/**
 * Converts a divider-drag mouse position (`pct`: percent of the pane
 * container's width, measured from its left edge) into Panel 1's width
 * percentage, then clamps to the allowed [20, 80] range.
 *
 * `pct` always measures the visually-left pane. When panels are swapped,
 * that's Panel 2, so Panel 1's width is the remainder.
 */
export function dividerDragWidth(pct: number, panelsSwapped: boolean): number {
  const width = panelsSwapped ? 100 - pct : pct;
  return Math.min(80, Math.max(20, width));
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/utils/panelSlots.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/utils/panelSlots.ts src/utils/panelSlots.test.ts
git commit -m "$(cat <<'EOF'
feat(panels): add panelOrderStyles and dividerDragWidth helpers

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01MtZn8GkKRk316sntRFYwvr
EOF
)"
```

---

### Task 3: Wire the order styles and fixed drag math into `App.tsx`

**Files:**
- Modify: `src/App.tsx`

- [ ] **Step 1: Import the new helpers**

Change (line 37):

```ts
import { panelSlotClasses } from './utils/panelSlots';
```

to:

```ts
import { panelSlotClasses, panelOrderStyles, dividerDragWidth } from './utils/panelSlots';
```

- [ ] **Step 2: Compute `panelOrder` next to `slots`**

In `AppContent`, right after the existing `slots` computation (`src/App.tsx:560-565`):

```ts
  const slots = panelSlotClasses({
    editorOpen,
    panel2Open: appSettings.panel2Open,
    activePanelIdx,
    editorAsModal: editorSurface === 'modal',
  });
  const panelOrder = panelOrderStyles(appSettings.panelsSwapped);
```

- [ ] **Step 3: Fix `handleDividerMouseDown` to use `dividerDragWidth` and depend on `panelsSwapped`**

Replace (`src/App.tsx:229-245`):

```ts
  const handleDividerMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isDraggingRef.current = true;
    const onMouseMove = (ev: MouseEvent) => {
      if (!isDraggingRef.current || !panelContainerRef.current) return;
      const rect = panelContainerRef.current.getBoundingClientRect();
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      setP1Width(Math.min(80, Math.max(20, pct)));
    };
    const onMouseUp = () => {
      isDraggingRef.current = false;
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }, []);
```

with:

```ts
  const handleDividerMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isDraggingRef.current = true;
    const onMouseMove = (ev: MouseEvent) => {
      if (!isDraggingRef.current || !panelContainerRef.current) return;
      const rect = panelContainerRef.current.getBoundingClientRect();
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      setP1Width(dividerDragWidth(pct, appSettings.panelsSwapped));
    };
    const onMouseUp = () => {
      isDraggingRef.current = false;
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }, [appSettings.panelsSwapped]);
```

- [ ] **Step 4: Apply `order` to the Panel 1 div**

Replace (`src/App.tsx:968-976`):

```tsx
          <div
            className={`flex flex-col min-w-0 overflow-hidden ${activePanelIdx === 0 && appSettings.panel2Open ? 'border-t-2 border-blue-500' : 'border-t-2 border-transparent'} ${slots.panel1}`}
            style={drawerOpen
              ? { flex: '1' }
              : appSettings.panel2Open
                ? { flex: 'none', width: `${p1Width}%` }
                : { flex: '1' }}
            onClick={() => setActivePanelIdx(0)}
          >
```

with:

```tsx
          <div
            className={`flex flex-col min-w-0 overflow-hidden ${activePanelIdx === 0 && appSettings.panel2Open ? 'border-t-2 border-blue-500' : 'border-t-2 border-transparent'} ${slots.panel1}`}
            style={drawerOpen
              ? { flex: '1', order: panelOrder.panel1 }
              : appSettings.panel2Open
                ? { flex: 'none', width: `${p1Width}%`, order: panelOrder.panel1 }
                : { flex: '1', order: panelOrder.panel1 }}
            onClick={() => setActivePanelIdx(0)}
          >
```

- [ ] **Step 5: Apply `order` to the divider div**

Replace (`src/App.tsx:1014-1020`):

```tsx
          {appSettings.panel2Open && !drawerOpen && (
            <div
              className="w-1 shrink-0 bg-gray-200 dark:bg-gray-700 hover:bg-blue-400 dark:hover:bg-blue-600 active:bg-blue-500 cursor-col-resize transition-colors select-none"
              onMouseDown={handleDividerMouseDown}
              onDoubleClick={() => setP1Width(50)}
            />
          )}
```

with:

```tsx
          {appSettings.panel2Open && !drawerOpen && (
            <div
              className="relative w-1 shrink-0 bg-gray-200 dark:bg-gray-700 hover:bg-blue-400 dark:hover:bg-blue-600 active:bg-blue-500 cursor-col-resize transition-colors select-none"
              style={{ order: panelOrder.divider }}
              onMouseDown={handleDividerMouseDown}
              onDoubleClick={() => setP1Width(50)}
            />
          )}
```

(`relative` is added so the swap button, added in Task 4, can be absolutely positioned against it.)

- [ ] **Step 6: Apply `order` to the Panel 2 div**

Replace (`src/App.tsx:1025-1028`):

```tsx
              <div
                className={`flex flex-col flex-1 min-w-0 overflow-hidden ${activePanelIdx === 1 ? 'border-t-2 border-blue-500' : 'border-t-2 border-transparent'} ${slots.panel2}`}
                onClick={() => setActivePanelIdx(1)}
              >
```

with:

```tsx
              <div
                className={`flex flex-col flex-1 min-w-0 overflow-hidden ${activePanelIdx === 1 ? 'border-t-2 border-blue-500' : 'border-t-2 border-transparent'} ${slots.panel2}`}
                style={{ order: panelOrder.panel2 }}
                onClick={() => setActivePanelIdx(1)}
              >
```

- [ ] **Step 7: Type-check and lint**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: no errors.

Run: `npm run lint`
Expected: no errors.

- [ ] **Step 8: Commit**

```bash
git add src/App.tsx
git commit -m "$(cat <<'EOF'
feat(panels): wire panel order + swap-aware divider drag math

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01MtZn8GkKRk316sntRFYwvr
EOF
)"
```

---

### Task 4: Swap button on the divider

**Files:**
- Modify: `src/App.tsx`

- [ ] **Step 1: Import the `ArrowLeftRight` icon**

Change (line 39):

```ts
import { Database, Mic2, ChevronDown, ChevronRight, Home, Zap, RefreshCw, Layers, X, Check, Bookmark, AlertTriangle, Tag, Wrench } from 'lucide-react';
```

to:

```ts
import { Database, Mic2, ChevronDown, ChevronRight, Home, Zap, RefreshCw, Layers, X, Check, Bookmark, AlertTriangle, Tag, Wrench, ArrowLeftRight } from 'lucide-react';
```

- [ ] **Step 2: Destructure `persistSettings` from `useUIContext`**

Change (`src/App.tsx:166-170`):

```ts
  const {
    appSettings, settingsOpen, shortcutsOpen, setShortcutsOpen,
    paletteOpen, setPaletteOpen,
    handleScriptRefreshConfirmed, expertMode, handleToggleExpertMode,
  } = useUIContext();
```

to:

```ts
  const {
    appSettings, settingsOpen, shortcutsOpen, setShortcutsOpen,
    paletteOpen, setPaletteOpen, persistSettings,
    handleScriptRefreshConfirmed, expertMode, handleToggleExpertMode,
  } = useUIContext();
```

- [ ] **Step 3: Add the button inside the divider div**

This continues from Task 3 Step 5's result. Replace:

```tsx
          {appSettings.panel2Open && !drawerOpen && (
            <div
              className="relative w-1 shrink-0 bg-gray-200 dark:bg-gray-700 hover:bg-blue-400 dark:hover:bg-blue-600 active:bg-blue-500 cursor-col-resize transition-colors select-none"
              style={{ order: panelOrder.divider }}
              onMouseDown={handleDividerMouseDown}
              onDoubleClick={() => setP1Width(50)}
            />
          )}
```

with:

```tsx
          {appSettings.panel2Open && !drawerOpen && (
            <div
              className="relative w-1 shrink-0 bg-gray-200 dark:bg-gray-700 hover:bg-blue-400 dark:hover:bg-blue-600 active:bg-blue-500 cursor-col-resize transition-colors select-none"
              style={{ order: panelOrder.divider }}
              onMouseDown={handleDividerMouseDown}
              onDoubleClick={() => setP1Width(50)}
            >
              <button
                type="button"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => persistSettings({ ...appSettings, panelsSwapped: !appSettings.panelsSwapped })}
                className="absolute top-1/2 left-1/2 z-10 flex items-center justify-center w-5 h-5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gray-200 dark:bg-gray-700 hover:bg-blue-400 dark:hover:bg-blue-600 text-gray-500 dark:text-gray-400 hover:text-white shadow-sm cursor-pointer transition-colors"
                title={isEn ? 'Swap panels' : 'Panels vertauschen'}
                aria-label={isEn ? 'Swap panels' : 'Panels vertauschen'}
              >
                <ArrowLeftRight size={12} />
              </button>
            </div>
          )}
```

- [ ] **Step 4: Type-check and lint**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: no errors.

Run: `npm run lint`
Expected: no errors.

- [ ] **Step 5: Manual verification**

Run: `npm run dev`

In the browser:
1. Open Settings or the header toggle to turn on dual-pane mode (`panel2Open`).
2. Confirm the small round swap button with the left-right arrow icon appears centered on the divider between the two panes.
3. Click it. Confirm Panel 1 (with its richer filter sidebar state — room/function filters, saved filters) now renders on the right, and Panel 2 renders on the left. Confirm each panel's own search pattern/columns/filters are unchanged — only position flipped.
4. Drag the divider in both the swapped and unswapped state; confirm the pane that's home to Panel 1 still grows/shrinks correctly under the cursor in both orientations (this exercises `dividerDragWidth`).
5. Double-click the divider; confirm it resets to a 50/50 split in both orientations.
6. Click the button again; confirm it swaps back.
7. Reload the page with panels swapped; confirm the swap persists (via `panelsSwapped` in `localStorage['iobroker-app-settings']`).
8. Close dual-pane mode, then reopen it; confirm the last swap state is remembered.
9. If reachable in your test data, open a tree folder node with no object so the drawer opens while dual-pane is on (the frozen-drawer edge case from `CLAUDE.md`'s "Object editor surface" section) — confirm the drawer still renders on the far right and never gets sorted behind a pane, in both swap states.

- [ ] **Step 6: Commit**

```bash
git add src/App.tsx
git commit -m "$(cat <<'EOF'
feat(panels): add divider button to swap pane positions

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01MtZn8GkKRk316sntRFYwvr
EOF
)"
```

---

### Task 5: Full test suite pass

**Files:** none (verification only)

- [ ] **Step 1: Run the full test suite**

Run: `npm test -- --run`
Expected: all tests pass, including the new ones from Tasks 1 and 2.

- [ ] **Step 2: Run the full build**

Run: `npm run build`
Expected: builds cleanly (`tsc -b` + Vite bundle), no type errors.

No commit needed for this task — it's a verification-only checkpoint on top of Tasks 1-4's commits.

---

## Notes for the implementer

- The spec (`docs/superpowers/specs/2026-09-12-dual-pane-swap-design.md`) initially proposed `order: 0/1/2` for the panes/divider; that was corrected during planning to negative values (`-3/-2/-1`) after finding that the `ObjectDrawer` shares the same flex container and relies on its implicit `order: 0` to always sort last (`panelSlots.test.ts` already encodes this invariant for `panelSlotClasses`). The spec file has been updated to match — use the negative values in this plan, not the ones a stale copy of the spec might show.
- `appSettings.panelsSwapped` is read directly, not funneled through `PanelContextValue` — it's a layout concern for `App.tsx`, not something either panel's own state needs to know about.
