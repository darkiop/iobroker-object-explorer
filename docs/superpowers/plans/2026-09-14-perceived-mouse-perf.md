# Perceived Mouse/Hover Performance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate the two confirmed causes of mouse/hover jank: `Tooltip.tsx` re-rendering on every mousemove pixel (89 usages app-wide), and the sidebar tree "Quick Search" box committing into `FilterContext` on every keystroke with no debounce.

**Architecture:** Two independent, self-contained fixes. (1) `Tooltip.tsx` moves cursor-position tracking from `useState` to a `useRef` + direct DOM style writes, keeping `useState` only for the show/hide (mount/unmount) transition. (2) A new small reusable hook `useDraftDebounce` gives `StateTree.tsx`'s quick-search input an instant local draft with a 300ms-debounced commit into context, mirroring the existing `colFilters` draft/debounce pattern in `StateList.tsx:381-398`.

**Tech Stack:** React 18 (StrictMode), TypeScript strict, Vitest + `@testing-library/react`, jsdom.

**Spec:** `docs/superpowers/specs/2026-09-14-perceived-mouse-perf-design.md`

---

### Task 1: `Tooltip.tsx` — ref-based cursor tracking

**Files:**
- Modify: `src/components/ui/Tooltip.tsx`
- Test: `src/components/ui/Tooltip.test.tsx`

- [ ] **Step 1: Add the failing regression test**

Add this test inside the existing `describe('Tooltip', ...)` block in `src/components/ui/Tooltip.test.tsx` (after the last existing `it(...)`, before the closing `});` of the describe block). Add `Profiler` to the React import at the top of the file — change:

```ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Tooltip, TooltipProvider } from './Tooltip';
```

to:

```ts
import { Profiler } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Tooltip, TooltipProvider } from './Tooltip';
```

Then add the new test:

```tsx
  it('does not re-render while a mousemove is pending or tracking the cursor', () => {
    const onRender = vi.fn();
    render(
      <Profiler id="tooltip-probe" onRender={onRender}>
        <TooltipProvider delayDuration={1000}>
          <Tooltip content="Hello">
            <button>MoveTrigger</button>
          </Tooltip>
        </TooltipProvider>
      </Profiler>
    );

    expect(onRender).toHaveBeenCalledTimes(1); // initial mount only

    const trigger = screen.getByText('MoveTrigger');
    fireEvent.mouseEnter(trigger, { clientX: 10, clientY: 10 });
    for (let i = 0; i < 20; i++) {
      fireEvent.mouseMove(trigger, { clientX: 10 + i, clientY: 10 + i });
    }

    // Delay (1000ms) never advanced, so the tooltip never shows — and none of
    // the mouseenter/mousemove handling above should have caused a re-render.
    expect(onRender).toHaveBeenCalledTimes(1);
  });
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `npx vitest run src/components/ui/Tooltip.test.tsx`
Expected: FAIL — `does not re-render while a mousemove is pending or tracking the cursor` fails because `onRender` is called more than once (current code calls `setAnchor` on `mouseenter` and on every `mousemove`).

- [ ] **Step 3: Replace `Tooltip.tsx` with the ref-based implementation**

Replace the entire contents of `src/components/ui/Tooltip.tsx` with:

```tsx
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface TooltipContextValue {
  delayDuration: number;
}

const TooltipContext = createContext<TooltipContextValue>({ delayDuration: 700 });

export interface TooltipProviderProps {
  delayDuration?: number;
  disableHoverableContent?: boolean;
  children: React.ReactNode;
}

export function TooltipProvider({ delayDuration = 700, children }: TooltipProviderProps) {
  return <TooltipContext.Provider value={{ delayDuration }}>{children}</TooltipContext.Provider>;
}

/**
 * The handlers Tooltip layers onto its child. Spelled out because React 19 types
 * `ReactElement` props as `unknown` unless a shape is given, and cloneElement below
 * has to read the child's own handler off `children.props` to chain it.
 */
type TooltipTriggerProps = {
  onMouseEnter?: React.MouseEventHandler;
  onMouseMove?: React.MouseEventHandler;
  onMouseLeave?: React.MouseEventHandler;
  onFocus?: React.FocusEventHandler;
  onBlur?: React.FocusEventHandler;
};

export interface TooltipProps {
  content: React.ReactNode;
  children: React.ReactElement<TooltipTriggerProps>;
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
  className?: string;
}

const CURSOR_OFFSET_X = 14;
const CURSOR_OFFSET_Y = 18;
const VIEWPORT_MARGIN = 8;

/**
 * Lets a tooltip tell the one wrapping it that the pointer reached a more specific
 * trigger. Rows carry a tooltip of their own (StateRow wraps the whole `<tr>`), so
 * without this both the row and the hovered cell would pop up a box at once.
 */
const TooltipNestingContext = createContext<{ setChildActive: (active: boolean) => void } | null>(null);

export function Tooltip({ content, children, className }: TooltipProps) {
  const { delayDuration } = useContext(TooltipContext);
  const parent = useContext(TooltipNestingContext);
  const [childActive, setChildActive] = useState(false);
  const [visible, setVisible] = useState(false);
  // Cursor position lives in a ref, not state: mousemove fires on every pixel of
  // movement, and routing that through setState re-rendered this component (and
  // reconciled its cloned child) once per pixel, for every one of the ~90 Tooltip
  // instances in the app — including instances that never end up shown, since the
  // old code updated state during the pending delay too. Position updates now go
  // straight onto the mounted node's style; only show/hide (`visible`) still needs
  // a render, since that's what mounts/unmounts the portal.
  const posRef = useRef({ x: 0, y: 0 });
  const contentRef = useRef<HTMLDivElement>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pendingRef = useRef(false);
  // A nested trigger took over: drop whatever this tooltip was about to show.
  // Done here rather than in an effect on `childActive`, because this call is
  // the only thing that ever turns the flag on — handling it at the source
  // keeps the timer and ref writes out of render and off the effect path.
  const handleChildActive = useCallback((active: boolean) => {
    setChildActive(active);
    if (!active) return;
    clearTimeout(timeoutRef.current);
    pendingRef.current = false;
    setVisible(false);
  }, []);
  const nesting = useMemo(() => ({ setChildActive: handleChildActive }), [handleChildActive]);

  useEffect(() => () => clearTimeout(timeoutRef.current), []);

  // Computes the viewport-clamped position for the given cursor point and writes
  // it directly onto the mounted tooltip node — no setState, so no re-render.
  // Before the node is mounted (pending phase) this only updates `posRef`.
  const applyPos = useCallback((x: number, y: number) => {
    posRef.current = { x, y };
    const el = contentRef.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    let px = x + CURSOR_OFFSET_X;
    let py = y + CURSOR_OFFSET_Y;
    if (px + width + VIEWPORT_MARGIN > window.innerWidth) px = x - width - CURSOR_OFFSET_X;
    if (py + height + VIEWPORT_MARGIN > window.innerHeight) py = y - height - CURSOR_OFFSET_Y;
    px = Math.max(VIEWPORT_MARGIN, Math.min(px, window.innerWidth - width - VIEWPORT_MARGIN));
    py = Math.max(VIEWPORT_MARGIN, Math.min(py, window.innerHeight - height - VIEWPORT_MARGIN));
    el.style.left = `${px}px`;
    el.style.top = `${py}px`;
    el.style.visibility = 'visible';
  }, []);

  // The portal just mounted (visible flipped true): paint the clamped position
  // before the browser's next paint so there's no flash at the unclamped
  // fallback spot the initial inline style uses.
  useLayoutEffect(() => {
    if (!visible) return;
    applyPos(posRef.current.x, posRef.current.y);
  }, [visible, applyPos]);

  if (content === undefined || content === null || content === '') {
    return children;
  }

  function scheduleShow(x: number, y: number) {
    applyPos(x, y);
    clearTimeout(timeoutRef.current);
    if (childActive) return;
    // The pointer sits on this trigger, so any tooltip further out must stand down.
    parent?.setChildActive(true);
    pendingRef.current = true;
    timeoutRef.current = setTimeout(() => { pendingRef.current = false; setVisible(true); }, delayDuration);
  }

  function hide() {
    clearTimeout(timeoutRef.current);
    pendingRef.current = false;
    parent?.setChildActive(false);
    setVisible(false);
  }

  const child = React.cloneElement(children, {
    onMouseEnter: (e: React.MouseEvent) => {
      children.props.onMouseEnter?.(e);
      scheduleShow(e.clientX, e.clientY);
    },
    onMouseMove: (e: React.MouseEvent) => {
      children.props.onMouseMove?.(e);
      // Nothing scheduled and nothing shown means a nested trigger had suppressed this
      // tooltip and the pointer has since moved back out of it — start over.
      if (!visible && !pendingRef.current) { scheduleShow(e.clientX, e.clientY); return; }
      applyPos(e.clientX, e.clientY);
    },
    onMouseLeave: (e: React.MouseEvent) => {
      children.props.onMouseLeave?.(e);
      hide();
    },
    onFocus: (e: React.FocusEvent) => {
      children.props.onFocus?.(e);
      const rect = (e.target as HTMLElement).getBoundingClientRect();
      scheduleShow(rect.left, rect.bottom);
    },
    onBlur: (e: React.FocusEvent) => {
      children.props.onBlur?.(e);
      hide();
    },
  });

  return (
    <TooltipNestingContext.Provider value={nesting}>
      {child}
      {visible &&
        createPortal(
          <div
            ref={contentRef}
            data-testid="tooltip-content"
            style={{
              position: 'fixed',
              top: posRef.current.y,
              left: posRef.current.x,
              visibility: 'hidden',
            }}
            className={
              className ??
              'z-9999 px-2.5 py-1.5 rounded shadow-lg border text-xs font-mono bg-gray-900 border-gray-600 text-gray-100 dark:bg-gray-950 dark:border-gray-700 pointer-events-none'
            }
          >
            {content}
          </div>,
          document.body
        )}
    </TooltipNestingContext.Provider>
  );
}
```

- [ ] **Step 4: Run the full test file and confirm everything passes**

Run: `npx vitest run src/components/ui/Tooltip.test.tsx`
Expected: PASS — all 5 tests (the 4 pre-existing ones plus the new regression test).

- [ ] **Step 5: Type-check and lint**

Run: `npx tsc --noEmit -p tsconfig.app.json && npm run lint`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/components/ui/Tooltip.tsx src/components/ui/Tooltip.test.tsx
git commit -m "$(cat <<'EOF'
perf(tooltip): track cursor position via ref instead of state

Tooltip's onMouseMove called setAnchor (useState) on every mousemove
pixel, including during the entire pending delay before anything is
shown. With ~90 Tooltip usages app-wide (StateRow wraps every row's
<tr> in one), normal mouse movement over nearly any part of the UI
triggered a React re-render per pixel. Position now lives in a ref
and is written directly onto the mounted portal node's style; only
show/hide still uses state, since that's what mounts/unmounts the
portal.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012MEBL1QLQDJbuwsjwATLaY
EOF
)"
```

---

### Task 2: `useDraftDebounce` hook

**Files:**
- Create: `src/hooks/useDraftDebounce.ts`
- Test: `src/hooks/useDraftDebounce.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/hooks/useDraftDebounce.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDraftDebounce } from './useDraftDebounce';

describe('useDraftDebounce', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('updates the draft immediately but delays the commit', () => {
    const commit = vi.fn();
    const { result } = renderHook(() => useDraftDebounce('', commit, 300));

    act(() => { result.current.setDraft('a'); });
    expect(result.current.draft).toBe('a');
    expect(commit).not.toHaveBeenCalled();

    act(() => { vi.advanceTimersByTime(299); });
    expect(commit).not.toHaveBeenCalled();

    act(() => { vi.advanceTimersByTime(1); });
    expect(commit).toHaveBeenCalledWith('a');
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it('resets the delay on every new keystroke', () => {
    const commit = vi.fn();
    const { result } = renderHook(() => useDraftDebounce('', commit, 300));

    act(() => { result.current.setDraft('a'); });
    act(() => { vi.advanceTimersByTime(200); });
    act(() => { result.current.setDraft('ab'); });
    act(() => { vi.advanceTimersByTime(200); });
    expect(commit).not.toHaveBeenCalled();

    act(() => { vi.advanceTimersByTime(100); });
    expect(commit).toHaveBeenCalledWith('ab');
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it('commitNow commits synchronously and cancels a pending debounce', () => {
    const commit = vi.fn();
    const { result } = renderHook(() => useDraftDebounce('', commit, 300));

    act(() => { result.current.setDraft('a'); });
    act(() => { result.current.commitNow('b'); });
    expect(result.current.draft).toBe('b');
    expect(commit).toHaveBeenCalledWith('b');
    expect(commit).toHaveBeenCalledTimes(1);

    act(() => { vi.advanceTimersByTime(300); });
    expect(commit).toHaveBeenCalledTimes(1); // the earlier debounce for 'a' must not also fire
  });

  it('syncs the draft when the committed value changes from outside', () => {
    const commit = vi.fn();
    const { result, rerender } = renderHook(
      ({ committed }) => useDraftDebounce(committed, commit, 300),
      { initialProps: { committed: '' } }
    );

    rerender({ committed: 'external' });
    expect(result.current.draft).toBe('external');
  });
});
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `npx vitest run src/hooks/useDraftDebounce.test.ts`
Expected: FAIL — `Cannot find module './useDraftDebounce'` (or similar; the module doesn't exist yet).

- [ ] **Step 3: Implement the hook**

Create `src/hooks/useDraftDebounce.ts`:

```ts
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * A local, instantly-updating draft for a value whose real owner should only
 * see a change after `delayMs` of no further edits — so typing stays snappy
 * while whatever `commit` triggers (a full re-filter, a query re-key, ...)
 * doesn't run on every keystroke. `commitNow` skips the debounce entirely for
 * non-typing writes (a clear button, a value picked from elsewhere in the UI).
 *
 * Mirrors the draft/debounce pattern already used for `colFilters` in
 * `StateList.tsx` — extracted here so a second consumer (StateTree's tree
 * search) doesn't have to hand-roll the same timer/propagation-guard logic.
 */
export function useDraftDebounce<T>(committed: T, commit: (value: T) => void, delayMs: number) {
  const [draft, setDraftState] = useState(committed);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set for one tick around our own commit so the sync effect below doesn't
  // immediately overwrite the draft it just caused — same shape as
  // `propagatingRef` in StateList.tsx.
  const propagatingRef = useRef(false);
  const commitRef = useRef(commit);
  commitRef.current = commit;

  useEffect(() => {
    if (propagatingRef.current) return;
    setDraftState(committed);
  }, [committed]);

  useEffect(() => () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
  }, []);

  const setDraft = useCallback((value: T) => {
    setDraftState(value);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => {
      timeoutRef.current = null;
      propagatingRef.current = true;
      commitRef.current(value);
      setTimeout(() => { propagatingRef.current = false; }, 0);
    }, delayMs);
  }, [delayMs]);

  const commitNow = useCallback((value: T) => {
    if (timeoutRef.current) { clearTimeout(timeoutRef.current); timeoutRef.current = null; }
    setDraftState(value);
    propagatingRef.current = true;
    commitRef.current(value);
    setTimeout(() => { propagatingRef.current = false; }, 0);
  }, []);

  return { draft, setDraft, commitNow };
}
```

- [ ] **Step 4: Run the test and confirm it passes**

Run: `npx vitest run src/hooks/useDraftDebounce.test.ts`
Expected: PASS — all 4 tests.

- [ ] **Step 5: Type-check and lint**

Run: `npx tsc --noEmit -p tsconfig.app.json && npm run lint`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/hooks/useDraftDebounce.ts src/hooks/useDraftDebounce.test.ts
git commit -m "$(cat <<'EOF'
feat(hooks): add useDraftDebounce

Small reusable draft/debounce primitive — instant local draft, N-ms
debounced commit, immediate commitNow for non-typing writes, and a
sync-from-outside effect. Extracted ahead of wiring StateTree's tree
search through it, to avoid a third hand-rolled copy of the pattern
already used for colFilters in StateList.tsx.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012MEBL1QLQDJbuwsjwATLaY
EOF
)"
```

---

### Task 3: Wire `useDraftDebounce` into `StateTree.tsx`'s quick search

**Files:**
- Modify: `src/components/StateTree.tsx:495-496,621,632-646`

- [ ] **Step 1: Add the import**

In `src/components/StateTree.tsx`, find:

```tsx
import { useTreeState } from '../hooks/useTreeState';
import { useFilterContext } from '../context/FilterContext';
```

Replace with:

```tsx
import { useTreeState } from '../hooks/useTreeState';
import { useDraftDebounce } from '../hooks/useDraftDebounce';
import { useFilterContext } from '../context/FilterContext';
```

- [ ] **Step 2: Add the draft/debounce hook call**

Find (`StateTree.tsx:495-496`):

```tsx
function StateTree({ stateIds, allObjects, historyIds, smartIds, onCreateAtPath, onSearch, onTreeScope, onRowDrop }: StateTreeProps) {
  const { treeFilter, treeSearch, setTreeSearch, treeExpandSignal, pattern, historyOnly, smartOnly } = useFilterContext();
```

Replace with:

```tsx
function StateTree({ stateIds, allObjects, historyIds, smartIds, onCreateAtPath, onSearch, onTreeScope, onRowDrop }: StateTreeProps) {
  const { treeFilter, treeSearch, setTreeSearch, treeExpandSignal, pattern, historyOnly, smartOnly } = useFilterContext();
  // Instant local typing, 300ms-debounced commit into FilterContext — treeSearch
  // drives both this tree's own node filtering and App.tsx's tableIds memo, so an
  // undebounced commit re-scanned both on every keystroke. Mirrors the colFilters
  // draft/debounce in StateList.tsx.
  const { draft: treeSearchDraft, setDraft: setTreeSearchDraft, commitNow: commitTreeSearch } = useDraftDebounce(treeSearch, setTreeSearch, 300);
```

- [ ] **Step 3: Route the "add path to tree filter" context-menu action through `commitTreeSearch`**

Find (`StateTree.tsx:621`):

```tsx
              onAddToTreeFilter={setTreeSearch}
```

Replace with:

```tsx
              onAddToTreeFilter={commitTreeSearch}
```

- [ ] **Step 4: Wire the input to the draft, and the clear button to `commitTreeSearch`**

Find (`StateTree.tsx:632-646`):

```tsx
          <input
            type="text"
            value={treeSearch}
            onChange={(e) => setTreeSearch(e.target.value)}
            placeholder={isEn ? 'Filter tree…' : 'Baum filtern…'}
            className="w-full pl-7 pr-6 py-1 text-xs rounded bg-gray-100 dark:bg-gray-800 border border-gray-300/60 dark:border-gray-600/60 text-gray-700 dark:text-gray-300 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-400 dark:focus:ring-blue-500"
          />
          {treeSearch && (
            <button
              onClick={() => setTreeSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
            >
              ×
            </button>
          )}
```

Replace with:

```tsx
          <input
            type="text"
            value={treeSearchDraft}
            onChange={(e) => setTreeSearchDraft(e.target.value)}
            placeholder={isEn ? 'Filter tree…' : 'Baum filtern…'}
            className="w-full pl-7 pr-6 py-1 text-xs rounded bg-gray-100 dark:bg-gray-800 border border-gray-300/60 dark:border-gray-600/60 text-gray-700 dark:text-gray-300 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-400 dark:focus:ring-blue-500"
          />
          {treeSearchDraft && (
            <button
              onClick={() => commitTreeSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
            >
              ×
            </button>
          )}
```

- [ ] **Step 5: Type-check and lint**

Run: `npx tsc --noEmit -p tsconfig.app.json && npm run lint`
Expected: no errors. (`treeSearch` itself is still read at `StateTree.tsx:532` for `useTreeState({ ..., treeSearch, ... })` — that stays unchanged, now reading the debounced, committed value.)

- [ ] **Step 6: Run the full test suite**

Run: `npm test`
Expected: PASS — no existing test references the tree search input directly, so this should be a clean pass with no changes needed elsewhere.

- [ ] **Step 7: Manual browser check**

Run: `npm run dev`, open the app, type continuously in the sidebar tree's "Filter tree…" box while watching the tree/table. Confirm:
- Typing feels instant (no per-keystroke stutter).
- The tree and main table re-filter shortly (~300ms) after you stop typing.
- The `×` clear button still clears immediately.
- Right-click a tree node → "Add path to tree filter" still populates the box immediately (not debounced).

- [ ] **Step 8: Commit**

```bash
git add src/components/StateTree.tsx
git commit -m "$(cat <<'EOF'
perf(tree): debounce the quick-search input via useDraftDebounce

treeSearch committed into FilterContext on every keystroke with no
debounce, unlike the pattern box (submit-only) and colFilters
(already 350ms-debounced) — and it drives both the tree's own node
filtering and App.tsx's tableIds memo, so every keystroke re-scanned
both. Now goes through an instant local draft with a 300ms-debounced
commit; the clear button and the "add path to tree filter" context
menu action still commit immediately.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012MEBL1QLQDJbuwsjwATLaY
EOF
)"
```

---

### Task 4: Document both fixes in `CLAUDE.md`

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Add the two new "Key Patterns" bullets**

Find this exact text in `CLAUDE.md` (two adjacent bullets under "### Key Patterns"):

```
- **Portals**: editable cell dropdowns (`cells/Editable*.tsx`) and `ui/ContextMenu.tsx` are portal-rendered and positioned via `getBoundingClientRect()` with boundary detection. Locked out while the drawer is open — see "Object editor surface" above.
- **Batch editing**: checking rows in StateList reveals a batch bar (`StateListBatchBar` + `BatchComboControl`) for role, unit, room, function across all checked IDs. Unaffected by the drawer's inline-edit lock.
```

Replace with:

```
- **Portals**: editable cell dropdowns (`cells/Editable*.tsx`) and `ui/ContextMenu.tsx` are portal-rendered and positioned via `getBoundingClientRect()` with boundary detection. Locked out while the drawer is open — see "Object editor surface" above.
- **Tooltip cursor tracking**: `ui/Tooltip.tsx` tracks the cursor via a `useRef`, not `useState` — `onMouseMove` writes the clamped position straight onto the mounted portal node's `style` (or into the ref, before mount) instead of calling `setState` per pixel. With ~90 `<Tooltip>` instances app-wide — including one wrapping every `StateRow`'s whole `<tr>` — routing cursor-follow through React state re-rendered on every mousemove pixel, anywhere in the UI. `visible` is the only state left; it still drives mount/unmount of the portal.
- **Tree quick-search debounce**: `StateTree.tsx`'s "Filter tree…" input goes through `useDraftDebounce()` (`hooks/useDraftDebounce.ts`) — instant local draft, 300ms-debounced commit into `FilterContext.treeSearch` — mirroring the `colFilters` draft/debounce in `StateList.tsx`. `treeSearch` drives both the tree's own node filtering and `App.tsx`'s `tableIds` memo, so an undebounced commit re-scanned both on every keystroke.
- **Batch editing**: checking rows in StateList reveals a batch bar (`StateListBatchBar` + `BatchComboControl`) for role, unit, room, function across all checked IDs. Unaffected by the drawer's inline-edit lock.
```

- [ ] **Step 2: Commit**

```bash
git add CLAUDE.md
git commit -m "$(cat <<'EOF'
docs: document Tooltip ref-tracking and tree-search debounce

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_012MEBL1QLQDJbuwsjwATLaY
EOF
)"
```

---

### Task 5: Final verification

**Files:** none (verification only, no commit)

- [ ] **Step 1: Full suite**

Run: `npx tsc --noEmit -p tsconfig.app.json && npm run lint && npm test`
Expected: all three pass clean.

- [ ] **Step 2: Production build sanity check**

Run: `npm run build`
Expected: build succeeds with no new warnings related to `Tooltip.tsx`, `useDraftDebounce.ts`, or `StateTree.tsx`.

- [ ] **Step 3: Manual browser smoke test (dev server)**

Run: `npm run dev`, open the app, and confirm:
- Hovering rapidly across table rows and toolbar buttons feels smooth — no visible stutter.
- Tooltips still appear after the hover delay and still follow the cursor while visible.
- The nested-tooltip behavior (row tooltip vs. an icon's own tooltip inside it) still works — only the innermost one shows.
- Sidebar tree quick-search still behaves as checked in Task 3, Step 7.

- [ ] **Step 4: Manual browser smoke test (production build)**

Run: `npm run preview` (or serve `dist/` however this project normally does), repeat Step 3's checks against the production build.
