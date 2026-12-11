# Dual-Pane Alias Link Navigation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When dual-pane mode is active, clicking a Source/Target alias sub-row link in the table navigates in the *other* pane instead of its own, and switches focus to that pane.

**Architecture:** Extract the same-pane/other-pane + pattern decision into a small pure function (`resolveNavigateTarget`, `src/utils/navigateTarget.ts`), following the existing `resolveDropAction` (`src/utils/dropAction.ts`) precedent of keeping decision logic IO-free and unit-testable. Wire it into `App.tsx`'s two `<StateList onNavigateTo>` props: panel 1's callback branches same-pane (`handleNavigateTo`, unchanged) vs. other-pane (apply the resolved pattern to panel 2's state + flip `activePanelIdx`); panel 2's callback always targets panel 1 (via the existing `handleNavigateTo`, replacing its current ad-hoc inline closure that didn't reset colFilters).

**Tech Stack:** React 18 + TypeScript, Vitest (unit test for the pure resolver).

**Spec:** `docs/superpowers/specs/2026-09-17-dual-pane-alias-link-navigation-design.md`

---

### Task 1: Pure `resolveNavigateTarget` resolver

**Files:**
- Create: `src/utils/navigateTarget.ts`
- Test: `src/utils/navigateTarget.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
import { describe, it, expect } from 'vitest';
import { resolveNavigateTarget } from './navigateTarget';

describe('resolveNavigateTarget', () => {
  it('single id, panel 2 closed → self pane, pattern is the id', () => {
    expect(resolveNavigateTarget(['hm-rpc.0.ABC.STATE'], false))
      .toEqual({ pane: 'self', pattern: 'hm-rpc.0.ABC.STATE' });
  });

  it('single id, panel 2 open → other pane, pattern is the id', () => {
    expect(resolveNavigateTarget(['hm-rpc.0.ABC.STATE'], true))
      .toEqual({ pane: 'other', pattern: 'hm-rpc.0.ABC.STATE' });
  });

  it('multiple ids, panel 2 closed → self pane, pattern falls back to alias.0.*', () => {
    expect(resolveNavigateTarget(['alias.0.a', 'alias.0.b'], false))
      .toEqual({ pane: 'self', pattern: 'alias.0.*' });
  });

  it('multiple ids, panel 2 open → other pane, pattern falls back to alias.0.*', () => {
    expect(resolveNavigateTarget(['alias.0.a', 'alias.0.b'], true))
      .toEqual({ pane: 'other', pattern: 'alias.0.*' });
  });

  it('empty ids array → pattern falls back to alias.0.*', () => {
    expect(resolveNavigateTarget([], false))
      .toEqual({ pane: 'self', pattern: 'alias.0.*' });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/utils/navigateTarget.test.ts`
Expected: FAIL — `Cannot find module './navigateTarget'` (or similar resolution error), since `navigateTarget.ts` doesn't exist yet.

- [ ] **Step 3: Write minimal implementation**

```typescript
export type NavigateTarget = { pane: 'self' | 'other'; pattern: string };

/**
 * Decides where a Source/Target alias-link click (StateRow) should navigate:
 * the same pane it was clicked in, or — once a second pane is open — the
 * other one. Mirrors FilterContext.handleNavigateTo's single-id/fallback
 * pattern logic so both panes resolve ids the same way.
 */
export function resolveNavigateTarget(ids: string[], panel2Open: boolean): NavigateTarget {
  const pattern = ids.length === 1 ? ids[0] : 'alias.0.*';
  return { pane: panel2Open ? 'other' : 'self', pattern };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/utils/navigateTarget.test.ts`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add src/utils/navigateTarget.ts src/utils/navigateTarget.test.ts
git commit -m "feat(utils): add resolveNavigateTarget for dual-pane alias links"
```

---

### Task 2: Route panel 1's Source/Target clicks to the other pane

**Files:**
- Modify: `src/App.tsx:1058` (panel 1's `<StateList onNavigateTo>`), and add a new callback near `p2ResetAllFilters` (`src/App.tsx:489-493`)

**Context:** Panel 1's `StateList` currently passes `onNavigateTo={handleNavigateTo}` directly (`App.tsx:1058`), which always navigates in panel 1's own `FilterContext` state. This needs to branch: same-pane when panel 2 is closed (unchanged), other-pane (panel 2) when panel 2 is open.

- [ ] **Step 1: Add the import**

In `src/App.tsx`, add near the other utility imports (alongside `resolveDropAction`'s import, if present, or near the top import block):

```typescript
import { resolveNavigateTarget } from './utils/navigateTarget';
```

- [ ] **Step 2: Add the `panel1OnNavigateTo` callback**

In `src/App.tsx`, immediately after `p2ResetAllFilters` (ends at line 493, right before the `panel2PanelCtx` object at line 495), add:

```typescript
  const panel1OnNavigateTo = useCallback((ids: string[]) => {
    const { pane, pattern } = resolveNavigateTarget(ids, appSettings.panel2Open);
    if (pane === 'other') {
      setActivePanelIdx(1);
      setP2Pattern(pattern);
      setP2ColFilters({});
    } else {
      handleNavigateTo(ids);
    }
  }, [appSettings.panel2Open, handleNavigateTo, setP2Pattern]);
```

- [ ] **Step 3: Wire it into panel 1's `<StateList>`**

In `src/App.tsx:1058`, replace:

```tsx
              onNavigateTo={handleNavigateTo}
```

with:

```tsx
              onNavigateTo={panel1OnNavigateTo}
```

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: no new errors.

- [ ] **Step 5: Commit**

```bash
git add src/App.tsx
git commit -m "feat(app): panel 1 alias links target panel 2 when dual-pane is open"
```

---

### Task 3: Route panel 2's Source/Target clicks to panel 1

**Files:**
- Modify: `src/App.tsx:1125-1128` (panel 2's `<StateList onNavigateTo>`)

**Context:** Panel 2's `StateList` currently has an inline `onNavigateTo` closure (`App.tsx:1125-1128`) that only sets `p2Pattern` (parent-prefix wildcard for multi-id) and never resets `p2ColFilters` — it doesn't match panel 1's reset semantics. Since panel 2 only renders while `appSettings.panel2Open` is `true`, every click here should target panel 1; reusing `handleNavigateTo` gives it the same pattern/colFilters/historyOnly/smartOnly reset panel 1 already gets.

- [ ] **Step 1: Add the `panel2OnNavigateTo` callback**

In `src/App.tsx`, add this next to `panel1OnNavigateTo` (from Task 2, after `p2ResetAllFilters`):

```typescript
  const panel2OnNavigateTo = useCallback((ids: string[]) => {
    setActivePanelIdx(0);
    handleNavigateTo(ids);
  }, [handleNavigateTo]);
```

- [ ] **Step 2: Wire it into panel 2's `<StateList>`**

In `src/App.tsx:1125-1128`, replace:

```tsx
                  onNavigateTo={(ids) => {
                    const pat = ids.length === 1 ? ids[0] : ids[0] ? ids[0].split('.').slice(0, -1).join('.') + '.*' : '*';
                    setP2Pattern(pat);
                  }}
```

with:

```tsx
                  onNavigateTo={panel2OnNavigateTo}
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: no new errors.

- [ ] **Step 4: Commit**

```bash
git add src/App.tsx
git commit -m "feat(app): panel 2 alias links navigate panel 1 with full filter reset"
```

---

### Task 4: Full verification pass

**Files:** none (verification only)

- [ ] **Step 1: Run the full test suite**

Run: `npm test`
Expected: all tests pass, including the new `src/utils/navigateTarget.test.ts`.

- [ ] **Step 2: Lint**

Run: `npm run lint`
Expected: no new lint errors (in particular, no `react-hooks/exhaustive-deps` warnings on `panel1OnNavigateTo` / `panel2OnNavigateTo`).

- [ ] **Step 3: Manual smoke test**

Run: `npm run dev`, open the app against a real/mock ioBroker instance:
1. Turn on dual-pane (Settings or toolbar toggle for panel 2).
2. In panel 1, find an alias row (or a row that's an alias target) with an expanded Source/Target sub-row; click the Source or Target link.
3. Expected: panel 2's table pattern jumps to that id, panel 2 gets the blue active-pane border, panel 1's own pattern/table is untouched.
4. Repeat the click from panel 2's own Source/Target sub-row.
5. Expected: panel 1's table pattern jumps to that id (with `colFilters`/`historyOnly`/`smartOnly` reset, same as before this change), panel 1 gets the blue active-pane border.
6. Turn dual-pane back off; click a Source/Target link in the single remaining pane.
7. Expected: unchanged pre-existing behavior — navigates within that same pane.

- [ ] **Step 4: Update `docs/bugs.md` or note any follow-up**

If manual testing surfaces a discrepancy from the spec, note it — otherwise no doc update needed for this task (feature has no other user-facing docs to touch; `docs/features.md` update, if warranted, is a separate follow-up via the `updating-user-docs` skill).
