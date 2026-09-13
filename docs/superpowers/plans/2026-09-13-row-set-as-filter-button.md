# Row "Set as Filter" Button Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "Set as filter" icon button to `StateList`'s per-row inline action group (next to Copy ID / Rename / Move / Edit / Delete), which sets the panel's global search pattern to that row's own ID.

**Architecture:** One new required prop `onSetFilterClick: (id: string) => void` on `StateRow`, rendered as an always-visible hover-reveal `Search`-icon button (same convention as the existing Delete button). `StateList` wires it to `handleSearch` from `usePanelContext()` — the same function the tree's existing "Set as filter" context-menu entry uses — so behavior is correct per-panel in dual-pane mode without any new plumbing.

**Tech Stack:** React 18 + TypeScript, Vitest + @testing-library/react, lucide-react icons.

**Design doc:** `docs/superpowers/specs/2026-09-13-row-set-as-filter-button-design.md`

> **Post-implementation correction:** Task 2 as originally written below wires the button to the
> global search pattern (`handleSearch` via `PanelContext`). After both tasks were implemented,
> reviewed, and approved, the user corrected the intended behavior: the button must set the
> **column `id` filter** (`setDraftAndPropagate({ ...colFiltersDraft, id })`), matching the
> existing row-context-menu "Set as filter" entry exactly — not the tree's global-pattern
> behavior. The user also asked for the same button on group-separator rows (folder/device/channel
> prefixes), matching the separator context menu's `onSepSetFilter`. Both corrections were applied
> directly (see the updated design doc for the final, accurate design) rather than by rewriting
> this plan's tasks after the fact. The steps below are kept as originally written for historical
> accuracy; they no longer reflect the shipped behavior for Task 2's wiring line, and they omit the
> group-separator-row addition entirely.

---

### Task 1: Add `onSetFilterClick` to `StateRow` — prop, button, tests

**Files:**
- Modify: `src/components/statelist/StateRow.tsx`
- Test: `src/components/statelist/StateRow.test.tsx`

- [ ] **Step 1: Write the failing test**

Add this test in `src/components/statelist/StateRow.test.tsx`, right after the existing Delete-button test (after the block ending at line 157, i.e. right before `it('does not render Rename/Move buttons...'`):

```tsx
  it('clicking the Set as filter button fires onSetFilterClick and stops propagation, without triggering row onSelect', async () => {
    const user = userEvent.setup({ delay: null });
    const onSetFilterClick = vi.fn();
    const onSelect = vi.fn();
    renderRow({ onSetFilterClick, onSelect });

    await user.click(screen.getByRole('button', { name: 'Set as filter' }));

    expect(onSetFilterClick).toHaveBeenCalledWith('test.0.foo');
    expect(onSelect).not.toHaveBeenCalled();
  });
```

Also update the test-file scaffolding so the new prop can be overridden and is always passed (it is a required prop on the real component, like `onDeleteClick`):

In `RowOverrides` (around line 40-57), add a field next to `onDeleteClick`:

```tsx
interface RowOverrides {
  onSelect?: (id: string) => void;
  onDeleteClick?: (id: string) => void;
  onSetFilterClick?: (id: string) => void;
  onRenameClick?: (id: string) => void;
  onMoveClick?: (id: string) => void;
  editLocked?: boolean;
  rowIndex?: number;
  measureRef?: (el: HTMLTableRowElement | null) => void;
  rowHeight?: UiRowHeight;
  showDesc?: boolean;
  obj?: Omit<typeof baseObj, 'common'> & { common: typeof baseObj.common & { desc?: string; write?: boolean } };
  state?: Omit<typeof rowState, 'val'> & { val: unknown };
  visibleCols?: SortKey[];
  showAckInValue?: boolean;
  showTypeInValue?: boolean;
  dragEnabled?: boolean;
  onRowDrop?: (sourceId: string, targetPath: string) => void;
}
```

In `rowTree` (around line 90), pass it through right after `onDeleteClick`:

```tsx
            onDeleteClick={overrides.onDeleteClick ?? noop}
            onSetFilterClick={overrides.onSetFilterClick ?? noop}
            onRenameClick={overrides.onRenameClick}
            onMoveClick={overrides.onMoveClick}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/statelist/StateRow.test.tsx -t "Set as filter"`
Expected: FAIL — `onSetFilterClick` does not exist on `StateRowProps` (TypeScript error) and/or `getByRole('button', { name: 'Set as filter' })` finds nothing.

- [ ] **Step 3: Add the `Search` import**

In `src/components/statelist/StateRow.tsx`, extend the lucide-react import at line 2:

```tsx
import { Trash2, History, Mic2, Link2, Wrench, Lock, FileCode2, Cpu, Layers as LayersIcon, Folder, Pencil, PenLine, FolderInput, Search } from 'lucide-react';
```

- [ ] **Step 4: Add the prop to `StateRowProps`**

In the same file, add the new prop to the interface right after `onMoveClick` (around line 49):

```tsx
  /** Opens MoveDatapointModal directly for this row, bypassing the object editor. */
  onMoveClick?: (id: string) => void;
  /** Sets the panel's global search pattern to this row's own ID (via PanelContext.handleSearch). */
  onSetFilterClick: (id: string) => void;
```

- [ ] **Step 5: Destructure the new prop**

In the component's destructure list (around line 109), add `onSetFilterClick` right after `onMoveClick`:

```tsx
  onSelect, onEditClick, onRenameClick, onMoveClick, onSetFilterClick, onCheck, onContextMenu, onHistoryClick, onScriptsClick, onCustomClick, onAliasClick, onSmartNameClick, onNavigateTo, onDeleteClick, onEditJson,
```

- [ ] **Step 6: Render the button**

In the same file, insert the button right after the `<CopyIdButton id={id} />` line (around line 267), before the Rename button block:

```tsx
              <CopyIdButton id={id} />
              <Tooltip content={isEn ? 'Set as filter' : 'Als Filter setzen'}>
                <button
                  onClick={(e) => { e.stopPropagation(); onSetFilterClick(id); }}
                  aria-label={isEn ? 'Set as filter' : 'Als Filter setzen'}
                  className="opacity-0 group-hover/id:opacity-100 text-gray-400 hover:text-gray-900 dark:text-gray-500 dark:hover:text-white shrink-0"
                >
                  <Search size={12} />
                </button>
              </Tooltip>
              {onRenameClick && (
```

- [ ] **Step 7: Run test to verify it passes**

Run: `npx vitest run src/components/statelist/StateRow.test.tsx`
Expected: PASS (all tests in the file, including the new one).

- [ ] **Step 8: Type-check**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: no errors. (This will fail until Task 2 also updates the one other place that constructs `<StateRow>` with all props — `StateList.tsx` — since `onSetFilterClick` is now required. If it fails only on `StateList.tsx` missing the new prop, that's expected at this point; proceed to Task 2.)

- [ ] **Step 9: Commit**

```bash
git add src/components/statelist/StateRow.tsx src/components/statelist/StateRow.test.tsx
git commit -m "$(cat <<'EOF'
feat(statelist): add Set as filter button to row inline actions

Adds a Search-icon button to StateRow's existing Copy ID / Rename /
Move / Edit / Delete button group, wired up in the next commit.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01KUEZ8r8bxuDT3D2rb7qKBH
EOF
)"
```

---

### Task 2: Wire the button in `StateList` to `handleSearch`

**Files:**
- Modify: `src/components/statelist/StateList.tsx`

- [ ] **Step 1: Destructure `handleSearch` from `usePanelContext()`**

In `src/components/statelist/StateList.tsx` at line 89, add `handleSearch` to the existing destructure:

```tsx
  const { panelId, colFilters, handleColFilterChange: onColFilterChange, pattern, treeFilter, handleClearTreeFilter: onClearTreeFilter, fulltextEnabled, handleTreeScope, resetAllFilters, handleSearch } = usePanelContext();
```

- [ ] **Step 2: Pass `onSetFilterClick` to `StateRow`**

In the same file, in the `<StateRow ... />` JSX (around line 1627-1628), add the new prop right after `onMoveClick`:

```tsx
                  onRenameClick={(rowId) => setRenameId(rowId)}
                  onMoveClick={(rowId) => setMoveId(rowId)}
                  onSetFilterClick={(rowId) => handleSearch(rowId)}
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: no errors.

- [ ] **Step 4: Run the full StateList + StateRow test suites**

Run: `npx vitest run src/components/statelist/StateList.test.tsx src/components/statelist/StateRow.test.tsx`
Expected: PASS.

- [ ] **Step 5: Manual smoke test**

Run: `npm run dev`, open the app, hover a row in the table. Confirm a magnifying-glass icon appears in the same group as the Copy/Rename/Move/Edit/Delete icons, and clicking it sets the search box to that row's exact ID. In dual-pane mode (`panel2Open`), confirm clicking it in panel 2's list sets panel 2's pattern, not panel 1's.

- [ ] **Step 6: Commit**

```bash
git add src/components/statelist/StateList.tsx
git commit -m "$(cat <<'EOF'
feat(statelist): wire row Set as filter button to panel search pattern

Uses PanelContext.handleSearch (not FilterContext directly) so the
button targets the correct panel's pattern in dual-pane mode — the
same function StateTree's existing "Set as filter" entry already
uses for panel 1 / panel 2 routing.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01KUEZ8r8bxuDT3D2rb7qKBH
EOF
)"
```

---

## Self-Review Notes

- **Spec coverage:** icon/placement/tooltip (Task 1, Steps 3-6), required-prop shape and no memo-comparator entry (Task 1 Step 4 — matches `onDeleteClick` precedent, confirmed absent from `StateRow`'s comparator, so no edit needed there), panel-aware wiring via `PanelContext.handleSearch` (Task 2), out-of-scope items (no modal/DeleteConfirmDialog/MultiDeleteDialog/docs changes) — none touched by either task.
- **Placeholder scan:** none.
- **Type consistency:** `onSetFilterClick: (id: string) => void` used identically in the interface (Task 1 Step 4), the destructure (Task 1 Step 5), the test scaffolding (Task 1 Step 1), and the call site (Task 2 Step 2).
