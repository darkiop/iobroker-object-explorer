# Dual-Pane Inactive-Pane Search Chip Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In dual-pane mode, show a toolbar chip on the *inactive* pane with its own search pattern (plus a clear button), since the shared sidebar search box only ever shows the active pane's pattern.

**Architecture:** Merge the existing fulltext-only pattern chip in `StateListToolbar` into one chip that always shows the pattern (prefixed when in fulltext mode), gated by a new `showPatternChip` boolean computed in `StateList` from `appSettings.panel2Open` and a new `isActivePane` prop passed down from `App.tsx`.

**Tech Stack:** React 18, TypeScript, Vitest + @testing-library/react.

Spec: `docs/superpowers/specs/2026-09-13-dual-pane-inactive-search-chip-design.md`

Branch: `feature/dual-pane-inactive-search-chip` (already checked out).

---

### Task 1: Extend the test harness and write the failing tests

**Files:**
- Modify: `src/components/statelist/StateList.test.tsx`

- [ ] **Step 1: Extend `renderList` to accept `PanelContextValue` overrides**

Find the current `renderList` function:

```tsx
function renderList(props: Partial<Parameters<typeof StateList>[0]> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(
    <QueryClientProvider client={qc}>
      <UIContextProvider>
        <ToastProvider>
          <FilterContextProvider>
            <CommandProvider>
              <SelectionContextProvider>
                <SelectionProbe />
                <PanelContextProvider value={panelValue}>
                  <StateList
                    ids={IDS}
                    states={states}
                    objects={objects}
                    roomMap={{}}
                    functionMap={{}}
                    aliasMap={new Map()}
                    allObjectIds={new Set(IDS)}
                    exportIds={IDS}
                    onNavigateTo={() => {}}
                    {...props}
                  />
                </PanelContextProvider>
              </SelectionContextProvider>
            </CommandProvider>
          </FilterContextProvider>
        </ToastProvider>
      </UIContextProvider>
    </QueryClientProvider>,
  );
  return result;
}
```

Replace it with:

```tsx
function renderList(
  props: Partial<Parameters<typeof StateList>[0]> = {},
  panelOverrides: Partial<PanelContextValue> = {},
) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(
    <QueryClientProvider client={qc}>
      <UIContextProvider>
        <ToastProvider>
          <FilterContextProvider>
            <CommandProvider>
              <SelectionContextProvider>
                <SelectionProbe />
                <PanelContextProvider value={{ ...panelValue, ...panelOverrides }}>
                  <StateList
                    ids={IDS}
                    states={states}
                    objects={objects}
                    roomMap={{}}
                    functionMap={{}}
                    aliasMap={new Map()}
                    allObjectIds={new Set(IDS)}
                    exportIds={IDS}
                    onNavigateTo={() => {}}
                    {...props}
                  />
                </PanelContextProvider>
              </SelectionContextProvider>
            </CommandProvider>
          </FilterContextProvider>
        </ToastProvider>
      </UIContextProvider>
    </QueryClientProvider>,
  );
  return result;
}
```

This is backward compatible — every existing `renderList()` / `renderList({...})` call still works since the second parameter is optional.

- [ ] **Step 2: Add the new test block**

Add this at the end of the file (after the closing `});` of the existing `describe('StateListToolbar — lit means "deviates from the default"', ...)` block):

```tsx

const LS_APP_SETTINGS = 'iobroker-app-settings';

describe('StateListToolbar — inactive-pane search chip', () => {
  it('stays hidden in single-pane mode even with a non-default pattern', () => {
    renderList({ isActivePane: false }, { pattern: 'alias.0.*' });
    expect(screen.queryByText('alias.0.*')).not.toBeInTheDocument();
  });

  it('stays hidden for the active pane', () => {
    localStorage.setItem(LS_APP_SETTINGS, JSON.stringify({ panel2Open: true }));
    renderList({ isActivePane: true }, { pattern: 'alias.0.*' });
    expect(screen.queryByText('alias.0.*')).not.toBeInTheDocument();
  });

  it('stays hidden when the pattern is the default', () => {
    localStorage.setItem(LS_APP_SETTINGS, JSON.stringify({ panel2Open: true }));
    renderList({ isActivePane: false }, { pattern: '*' });
    expect(screen.queryByText('*')).not.toBeInTheDocument();
  });

  it('shows the plain pattern for the inactive pane in dual-pane mode', () => {
    localStorage.setItem(LS_APP_SETTINGS, JSON.stringify({ panel2Open: true }));
    renderList({ isActivePane: false }, { pattern: 'alias.0.*' });
    expect(screen.getByText('alias.0.*')).toBeInTheDocument();
  });

  it('prefixes the pattern when fulltext search is active', () => {
    localStorage.setItem(LS_APP_SETTINGS, JSON.stringify({ panel2Open: true }));
    renderList({ isActivePane: false }, { pattern: 'kitchen', fulltextEnabled: true });
    expect(screen.getByText('Fulltext: kitchen')).toBeInTheDocument();
  });

  it("clears the pattern via handleSearch when the chip's X is clicked", () => {
    const handleSearchSpy = vi.fn();
    localStorage.setItem(LS_APP_SETTINGS, JSON.stringify({ panel2Open: true }));
    renderList({ isActivePane: false }, { pattern: 'alias.0.*', handleSearch: handleSearchSpy });
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(handleSearchSpy).toHaveBeenCalledWith('*');
  });
});
```

- [ ] **Step 3: Run the new tests and confirm the meaningful ones fail**

Run: `npx vitest run src/components/statelist/StateList.test.tsx -t "inactive-pane search chip"`

Expected: the three "stays hidden" tests PASS (there's no chip to find yet, so they're vacuously true), but these three FAIL:
- `shows the plain pattern for the inactive pane in dual-pane mode` — `Unable to find an element with the text: alias.0.*`
- `prefixes the pattern when fulltext search is active` — `Unable to find an element with the text: Fulltext: kitchen`
- `clears the pattern via handleSearch when the chip's X is clicked` — `Unable to find role="button" and name "Clear search"`

This confirms `isActivePane` currently does nothing (`StateList` doesn't declare or use it yet) and the toolbar has no such chip/button.

- [ ] **Step 4: Commit the test scaffolding**

```bash
git add src/components/statelist/StateList.test.tsx
git commit -m "test(statelist): add failing tests for inactive-pane search chip"
```

---

### Task 2: Merge the pattern chip in `StateListToolbar`

**Files:**
- Modify: `src/components/statelist/StateListToolbar.tsx`

- [ ] **Step 1: Drop the now-unused `isGlobPattern` import**

Find:

```tsx
import { isGlobPattern } from '../../api/iobroker';
```

Delete this line entirely (it becomes unused once Step 3 below replaces its only call site).

- [ ] **Step 2: Add the two new props to `StateListToolbarProps`**

Find:

```tsx
  treeFilter: string | null | undefined;
  pattern: string | null | undefined;
  fulltextEnabled: boolean;
  checkedIds: Set<string>;
```

Replace with:

```tsx
  treeFilter: string | null | undefined;
  pattern: string | null | undefined;
  fulltextEnabled: boolean;
  showPatternChip: boolean;
  onClearPattern: () => void;
  checkedIds: Set<string>;
```

- [ ] **Step 3: Destructure the new props**

Find:

```tsx
  treeFilter, pattern, fulltextEnabled,
  checkedIds, visibleCols,
```

Replace with:

```tsx
  treeFilter, pattern, fulltextEnabled, showPatternChip, onClearPattern,
  checkedIds, visibleCols,
```

- [ ] **Step 4: Replace the old fulltext-only chip with the merged chip**

Find:

```tsx
        {fulltextEnabled && pattern && !isGlobPattern(pattern) && pattern !== '*' && (
          <span className="flex items-center gap-1 px-2 py-0.5 rounded bg-violet-500/15 border border-violet-400/30 text-violet-600 dark:text-violet-400 text-sm font-mono max-w-[520px]">
            <span className="truncate">Volltext: {pattern}</span>
          </span>
        )}
```

Replace with:

```tsx
        {showPatternChip && pattern && (
          <span className="flex items-center gap-1 px-2 py-0.5 rounded bg-violet-500/15 border border-violet-400/30 text-violet-600 dark:text-violet-400 text-sm font-mono max-w-[520px]">
            <span className="truncate">{fulltextEnabled ? `${isEn ? 'Fulltext' : 'Volltext'}: ${pattern}` : pattern}</span>
            <button onClick={onClearPattern} title={isEn ? 'Clear search' : 'Suche leeren'} className="shrink-0 hover:text-violet-800 dark:hover:text-violet-200">
              <X size={10} />
            </button>
          </span>
        )}
```

(`X` and `isEn` are both already imported/available in this file — `X` from the existing `lucide-react` import, `isEn` as an existing destructured prop.)

- [ ] **Step 5: Commit**

```bash
git add src/components/statelist/StateListToolbar.tsx
git commit -m "feat(statelist): merge fulltext/pattern chip into one clearable chip"
```

---

### Task 3: Wire `isActivePane` and `showPatternChip` through `StateList`

**Files:**
- Modify: `src/components/statelist/StateList.tsx`

- [ ] **Step 1: Add the new prop to `StateListProps`**

Find:

```tsx
  dragEnabled?: boolean;
  onRowDrop?: (sourceId: string, targetPath: string) => void;
}
```

Replace with:

```tsx
  dragEnabled?: boolean;
  onRowDrop?: (sourceId: string, targetPath: string) => void;
  /** Whether this pane is the one currently driven by the shared sidebar
   *  search box. Only meaningful in dual-pane mode — see "showPatternChip"
   *  below. Omitted in single-pane usage. */
  isActivePane?: boolean;
}
```

- [ ] **Step 2: Accept the prop and pull in `handleSearch`**

Find:

```tsx
function StateList({ ids, states, objects, roomMap, functionMap, aliasMap, allObjectIds, exportIds, onNavigateTo, onOpenInOtherPanel, forceHideToolbarLabels, visibleColsOverride, onVisibleColsChange, groupByPathOverride, onToggleGroupByPathOverride, historyIds, smartIds, onVisibleIdsChange, dragEnabled = false, onRowDrop }: StateListProps, ref: React.ForwardedRef<StateListHandle>) {
  const { panelId, colFilters, handleColFilterChange: onColFilterChange, pattern, treeFilter, handleClearTreeFilter: onClearTreeFilter, fulltextEnabled, handleTreeScope, resetAllFilters } = usePanelContext();
```

Replace with:

```tsx
function StateList({ ids, states, objects, roomMap, functionMap, aliasMap, allObjectIds, exportIds, onNavigateTo, onOpenInOtherPanel, forceHideToolbarLabels, visibleColsOverride, onVisibleColsChange, groupByPathOverride, onToggleGroupByPathOverride, historyIds, smartIds, onVisibleIdsChange, dragEnabled = false, onRowDrop, isActivePane }: StateListProps, ref: React.ForwardedRef<StateListHandle>) {
  const { panelId, colFilters, handleColFilterChange: onColFilterChange, pattern, treeFilter, handleClearTreeFilter: onClearTreeFilter, fulltextEnabled, handleTreeScope, resetAllFilters, handleSearch } = usePanelContext();
```

- [ ] **Step 3: Compute `showPatternChip`**

Find:

```tsx
  const isEn = language === 'en';
```

Replace with:

```tsx
  const isEn = language === 'en';
  // Dual-pane mode has one shared sidebar search box that only shows the
  // active pane's pattern — this chip is the only place the inactive pane's
  // pattern is visible without switching to it.
  const showPatternChip = appSettings.panel2Open && isActivePane === false && !!pattern && pattern !== '*';
```

- [ ] **Step 4: Pass the new props to `StateListToolbar`**

Find:

```tsx
        treeFilter={treeFilter}
        pattern={pattern}
        fulltextEnabled={fulltextEnabled}
        checkedIds={checkedIds}
```

Replace with:

```tsx
        treeFilter={treeFilter}
        pattern={pattern}
        fulltextEnabled={fulltextEnabled}
        showPatternChip={showPatternChip}
        onClearPattern={() => handleSearch('*')}
        checkedIds={checkedIds}
```

- [ ] **Step 5: Run the tests and confirm they pass**

Run: `npx vitest run src/components/statelist/StateList.test.tsx -t "inactive-pane search chip"`

Expected: all 6 tests PASS.

- [ ] **Step 6: Run the full `StateList` test file to check for regressions**

Run: `npx vitest run src/components/statelist/StateList.test.tsx`

Expected: all tests PASS (no regressions in the pre-existing suite, including the `StateListToolbar — lit means "deviates from the default"` block).

- [ ] **Step 7: Type-check**

Run: `npx tsc --noEmit -p tsconfig.app.json`

Expected: no errors.

- [ ] **Step 8: Commit**

```bash
git add src/components/statelist/StateList.tsx
git commit -m "feat(statelist): compute inactive-pane pattern-chip visibility"
```

---

### Task 4: Wire `isActivePane` at both `StateList` call sites in `App.tsx`

**Files:**
- Modify: `src/App.tsx`

- [ ] **Step 1: Pass `isActivePane` to panel 1's `StateList`**

Find (panel 1's call, 14-space indent):

```tsx
              historyIds={treeHistoryIds}
              smartIds={treeSmartIds}
              dragEnabled={appSettings.dragDropEnabled}
              onRowDrop={handleRowDrop}
            />
```

Replace with:

```tsx
              historyIds={treeHistoryIds}
              smartIds={treeSmartIds}
              dragEnabled={appSettings.dragDropEnabled}
              onRowDrop={handleRowDrop}
              isActivePane={activePanelIdx === 0}
            />
```

- [ ] **Step 2: Pass `isActivePane` to panel 2's `StateList`**

Find (panel 2's call, 18-space indent — same three lines as above but more deeply nested, so the indentation makes this a distinct match):

```tsx
                  historyIds={treeHistoryIds}
                  smartIds={treeSmartIds}
                  dragEnabled={appSettings.dragDropEnabled}
                  onRowDrop={handleRowDrop}
                />
```

Replace with:

```tsx
                  historyIds={treeHistoryIds}
                  smartIds={treeSmartIds}
                  dragEnabled={appSettings.dragDropEnabled}
                  onRowDrop={handleRowDrop}
                  isActivePane={activePanelIdx === 1}
                />
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit -p tsconfig.app.json`

Expected: no errors.

- [ ] **Step 4: Manual smoke check in the dev server**

Run: `npm run dev`, open the app, then:
1. Settings → General → enable dual-pane mode (or use the toolbar's dual-pane toggle button).
2. In panel 1 (active by default — blue top border), type `alias.0.*` in the sidebar search box.
3. Click into panel 2 to make it active. Type `0_userdata.0.*` in the sidebar search box.
4. Click back into panel 1. Confirm panel 2's toolbar now shows a violet chip reading `0_userdata.0.*`, with an X.
5. Click that chip's X. Confirm panel 2's table reverts to showing everything (pattern `*`) and the chip disappears.
6. Turn dual-pane mode off. Confirm no chip appears anywhere (single-pane mode).

Stop the dev server (`Ctrl+C`) once confirmed.

- [ ] **Step 5: Commit**

```bash
git add src/App.tsx
git commit -m "feat(app): tell each pane's StateList whether it is the active one"
```

---

### Task 5: Update user-facing docs

**Files:**
- Modify: `docs/features.md`

- [ ] **Step 1: Add a bullet to the "Dual-Pane Mode" section**

Find:

```markdown
## Dual-Pane Mode

- Two independent panels side by side (table + tree), toggled in the settings
- Each panel has its own search filter, tree navigation and column settings
- Drag & drop between the two panes works the same as everywhere else — see "Creating & Managing Datapoints" above; it is not limited to dual-pane
- "Open in other panel" action in the context menu (row or group), available even in single-pane — it turns dual-pane on first
- Opening the object editor while dual-pane is on always uses the full-screen dialog — an overlay that touches neither panel — regardless of the "Open the object editor as a dialog" setting, since two lists plus a drawer would leave nothing usable of either. If the drawer was already open before dual-pane was turned on, it stays open (taking the right slot, hiding the other panel) until it's closed
```

Replace with:

```markdown
## Dual-Pane Mode

- Two independent panels side by side (table + tree), toggled in the settings
- Each panel has its own search filter, tree navigation and column settings
- The sidebar's search box always controls whichever panel is currently active (click a panel to activate it) — the *inactive* panel's toolbar shows its own search pattern as a small chip (with a ✕ to clear it) whenever one is set, so you don't have to switch panels just to see what the other one is searching for
- Drag & drop between the two panes works the same as everywhere else — see "Creating & Managing Datapoints" above; it is not limited to dual-pane
- "Open in other panel" action in the context menu (row or group), available even in single-pane — it turns dual-pane on first
- Opening the object editor while dual-pane is on always uses the full-screen dialog — an overlay that touches neither panel — regardless of the "Open the object editor as a dialog" setting, since two lists plus a drawer would leave nothing usable of either. If the drawer was already open before dual-pane was turned on, it stays open (taking the right slot, hiding the other panel) until it's closed
```

- [ ] **Step 2: Commit**

```bash
git add docs/features.md
git commit -m "docs: document the inactive-pane search chip"
```

---

### Task 6: Final verification

- [ ] **Step 1: Run the full test suite**

Run: `npm test`

Expected: all tests PASS.

- [ ] **Step 2: Lint**

Run: `npm run lint`

Expected: no errors.

- [ ] **Step 3: Full type-check**

Run: `npx tsc --noEmit -p tsconfig.app.json`

Expected: no errors.

- [ ] **Step 4: Build**

Run: `npm run build`

Expected: build succeeds.

No commit for this task — it's verification only. If any step fails, fix the underlying issue on this branch and re-run the relevant step before moving on.
