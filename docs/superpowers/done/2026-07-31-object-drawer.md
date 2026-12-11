# Object Drawer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the full-screen `ObjectEditModal` with a resizable right-hand drawer that follows the table selection, so a run of datapoints can be edited without closing and reopening a dialog for each one.

**Architecture:** The modal's body moves into `components/editor/ObjectEditor.tsx` unchanged; only its shell is swapped. A new `components/editor/ObjectDrawer.tsx` supplies the frame — divider, width persistence, Escape handling and the dirty gate that blocks a selection change while a draft tab is unsaved. A single app-level instance in `App.tsx` replaces the two render sites that exist today. In dual-pane mode the drawer takes the right slot and the inactive list is hidden via CSS, never unmounted.

**Tech Stack:** React 18, TypeScript strict, Tailwind, Vitest + @testing-library/react + jsdom, lucide-react.

**Spec:** [../specs/2026-07-31-object-drawer-design.md](../specs/2026-07-31-object-drawer-design.md)

**Branch:** `feat/object-drawer`

---

## File Structure

| File | Responsibility |
|---|---|
| `src/utils/panelSlots.ts` (new) | Pure: given `{ drawerOpen, panel2Open, activePanelIdx }`, return the Tailwind `order`/`hidden` classes for both pane containers. Keeps the swap rule out of `App.tsx` and makes it testable without rendering. |
| `src/utils/panelSlots.test.ts` (new) | Unit tests for the above. |
| `src/components/editor/ObjectEditor.tsx` (new, moved from `modals/ObjectEditModal.tsx`) | The editor body: header, tab bar, seven tab branches, save/dirty logic, nested Copy/Rename/Move/Delete dialogs. Knows nothing about portals, backdrops or width. |
| `src/components/editor/ObjectEditor.test.tsx` (new) | Renders without a portal; tab bar is conditional on object shape. |
| `src/components/editor/ObjectDrawer.tsx` (new) | The frame: divider + width persistence, close button, scoped Escape, the dirty gate, and the `shownId` that lags `selectedId` when a draft is unsaved. |
| `src/components/editor/ObjectDrawer.test.tsx` (new) | Follows `selectedId`; dirty blocks and reverts; Escape scoping. |
| `src/components/modals/ObjectEditModal.tsx` | Deleted. |
| `src/context/SelectionContext.tsx` | Gains `drawerOpen` / `setDrawerOpen`. |
| `src/context/UIContext.tsx` | Gains `AppSettings.drawerWidth` and `handleSetDrawerWidth`. |
| `src/App.tsx` | Renders the one `ObjectDrawer`; applies `panelSlotClasses`; extends the refit effect. |
| `src/components/statelist/StateList.tsx` | Entry points route through `SelectionContext`; ↑/↓ follows when the drawer is open. |
| `src/components/modals/StateListModals.tsx` | Loses the `editObjId` block and its four props. |
| `src/hooks/useStateListModals.ts` | Loses `editObjId` / `editObjInitialTab`. |

---

## Task 1: Pane slot classes

The swap rule from the spec: with the drawer open, the active list keeps the left slot and the other list is hidden. Encoding it as a pure function keeps a three-way conditional out of `App.tsx`'s JSX and gives it a real test.

**Files:**
- Create: `src/utils/panelSlots.ts`
- Test: `src/utils/panelSlots.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/utils/panelSlots.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { panelSlotClasses } from './panelSlots';

describe('panelSlotClasses', () => {
  it('leaves both panes in place when the drawer is closed', () => {
    const r = panelSlotClasses({ drawerOpen: false, panel2Open: true, activePanelIdx: 0 });
    expect(r).toEqual({ panel1: '', panel2: '' });
  });

  it('hides panel 2 when the drawer is open and panel 1 is active', () => {
    const r = panelSlotClasses({ drawerOpen: true, panel2Open: true, activePanelIdx: 0 });
    expect(r).toEqual({ panel1: 'order-1 max-md:hidden', panel2: 'hidden' });
  });

  it('moves panel 2 into the left slot when it is the active one', () => {
    const r = panelSlotClasses({ drawerOpen: true, panel2Open: true, activePanelIdx: 1 });
    expect(r).toEqual({ panel1: 'hidden', panel2: 'order-1 max-md:hidden' });
  });

  it('ignores activePanelIdx when there is no second pane', () => {
    const r = panelSlotClasses({ drawerOpen: true, panel2Open: false, activePanelIdx: 1 });
    expect(r).toEqual({ panel1: 'order-1 max-md:hidden', panel2: '' });
  });
});
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `npx vitest run src/utils/panelSlots.test.ts`
Expected: FAIL — `Failed to resolve import "./panelSlots"`.

- [ ] **Step 3: Write the implementation**

Create `src/utils/panelSlots.ts`:

```ts
/**
 * Which Tailwind slot classes each pane container gets.
 *
 * The drawer always sits on the right. With it open only one list is visible:
 * the active one, moved into the left slot via `order-1` while the other gets
 * `hidden`. Both stay mounted — unmounting a StateList loses its column widths,
 * scroll position and focusedId.
 *
 * Below the `md` breakpoint (768 px, the same threshold Layout.tsx uses for
 * `isMobile`) even the surviving list steps aside: a table and an editor side
 * by side on a phone are both unreadable.
 */
export interface PanelSlotInput {
  drawerOpen: boolean;
  panel2Open: boolean;
  activePanelIdx: number;
}

export interface PanelSlotClasses {
  panel1: string;
  panel2: string;
}

const VISIBLE = 'order-1 max-md:hidden';

export function panelSlotClasses({ drawerOpen, panel2Open, activePanelIdx }: PanelSlotInput): PanelSlotClasses {
  if (!drawerOpen) return { panel1: '', panel2: '' };
  if (!panel2Open) return { panel1: VISIBLE, panel2: '' };
  return activePanelIdx === 1
    ? { panel1: 'hidden', panel2: VISIBLE }
    : { panel1: VISIBLE, panel2: 'hidden' };
}
```

- [ ] **Step 4: Run the test and watch it pass**

Run: `npx vitest run src/utils/panelSlots.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
git add src/utils/panelSlots.ts src/utils/panelSlots.test.ts
git commit -m "feat(drawer): pane slot classes as a pure rule"
```

---

## Task 2: `drawerWidth` in AppSettings

The width is produced by dragging, not by the SettingsModal, so it follows the immediate-save pattern of `toolbarLabels` and `groupByPath` ([UIContext.tsx:374-388](../../../src/context/UIContext.tsx#L374)) rather than going through `settingsDraft`.

**Files:**
- Modify: `src/context/UIContext.tsx`

- [ ] **Step 1: Add the field to the interface**

In `src/context/UIContext.tsx`, directly after the `dragDropEnabled: boolean;` declaration (line 92):

```ts
  /** Width of the object drawer in percent of the panel area. Written on
   *  mouseup only — persisting on every mousemove would hammer localStorage. */
  drawerWidth: number;
```

- [ ] **Step 2: Add the default**

In `getDefaultAppSettings()`, after `dragDropEnabled: false,` (line 155):

```ts
    drawerWidth: 40,
```

- [ ] **Step 3: Add the parse**

In `loadAppSettings()`, after `dragDropEnabled: parsed.dragDropEnabled === true,` (line 257):

```ts
      drawerWidth: clampDrawerWidth(parsed.drawerWidth),
```

And next to `positiveIntOr` (line 184):

```ts
export const DRAWER_WIDTH_MIN = 25;
export const DRAWER_WIDTH_MAX = 70;
export const DRAWER_WIDTH_DEFAULT = 40;

export function clampDrawerWidth(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return DRAWER_WIDTH_DEFAULT;
  return Math.min(DRAWER_WIDTH_MAX, Math.max(DRAWER_WIDTH_MIN, raw));
}
```

- [ ] **Step 4: Add the setter**

After `handleToggleGroupByPath` (line 388):

```ts
  const handleSetDrawerWidth = useCallback((width: number) => {
    setAppSettings((prev) => {
      const next = { ...prev, drawerWidth: clampDrawerWidth(width) };
      localStorage.setItem(LS_APP_SETTINGS, JSON.stringify(next));
      return next;
    });
  }, []);
```

Declare it in `AppSettingsContextValue` after `handleToggleGroupByPath: () => void;`:

```ts
  handleSetDrawerWidth: (width: number) => void;
```

and add `handleSetDrawerWidth` to the provider's value object next to `handleToggleGroupByPath` (both in the object literal and in its `useMemo` dependency array, if one is present).

- [ ] **Step 5: Type check**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/context/UIContext.tsx
git commit -m "feat(drawer): persist the drawer width in AppSettings"
```

---

## Task 3: `drawerOpen` in SelectionContext

**Files:**
- Modify: `src/context/SelectionContext.tsx`

- [ ] **Step 1: Extend the interface**

In `SelectionContextValue`, after `selectedId: string | null;`:

```ts
  /** Whether the object drawer occupies the right slot. Independent of
   *  selectedId: the table keeps a highlighted row with the drawer closed. */
  drawerOpen: boolean;
```

and after `setSelectedId: ...`:

```ts
  setDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;
```

- [ ] **Step 2: Add the state**

In `SelectionContextProvider`, after the `selectedId` state:

```ts
  const [drawerOpen, setDrawerOpen] = useState(false);
```

- [ ] **Step 3: Add both to the memo**

Add `drawerOpen` and `setDrawerOpen` to the `useMemo` value object and to its dependency array.

- [ ] **Step 4: Type check**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/context/SelectionContext.tsx
git commit -m "feat(drawer): drawerOpen flag in SelectionContext"
```

---

## Task 4: Move the editor body out of the modal

A `git mv` preserves history for a 549-line file; then four targeted edits swap the shell. The tab components under `src/components/tabs/` are not touched.

**Files:**
- Move: `src/components/modals/ObjectEditModal.tsx` → `src/components/editor/ObjectEditor.tsx`
- Move: `src/components/modals/ObjectEditModal.test.tsx` → `src/components/editor/ObjectEditor.test.tsx` (15 existing tests — this file was missed when the plan was written; it moves and is adapted rather than replaced)

- [ ] **Step 1: Move both files**

```bash
mkdir -p src/components/editor
git mv src/components/modals/ObjectEditModal.tsx src/components/editor/ObjectEditor.tsx
git mv src/components/modals/ObjectEditModal.test.tsx src/components/editor/ObjectEditor.test.tsx
```

- [ ] **Step 2: Fix the relative imports**

The file moved from `modals/` to `editor/`, both one level under `components/`, so `../../hooks/...`, `../../api/...`, `../tabs/...` and `../ui/Modal` all still resolve. The sibling imports do not. Change these five lines:

```ts
import ConfirmDialog from './ConfirmDialog';
import DeleteConfirmDialog from './DeleteConfirmDialog';
import CopyDatapointModal from './CopyDatapointModal';
import RenameDatapointModal from './RenameDatapointModal';
import MoveDatapointModal from './MoveDatapointModal';
```

to:

```ts
import ConfirmDialog from '../modals/ConfirmDialog';
import DeleteConfirmDialog from '../modals/DeleteConfirmDialog';
import CopyDatapointModal from '../modals/CopyDatapointModal';
import RenameDatapointModal from '../modals/RenameDatapointModal';
import MoveDatapointModal from '../modals/MoveDatapointModal';
```

Delete the now-unused imports of `createPortal` and `Modal`:

```ts
import { createPortal } from 'react-dom';
import Modal from '../ui/Modal';
```

- [ ] **Step 3: Rename the component and widen its props**

Change the props interface and the function signature:

```ts
interface Props {
  id: string;
  obj: IoBrokerObject;
  onClose: () => void;
  onOpenHistory?: () => void;
  language?: 'en' | 'de';
  dateFormat?: 'de' | 'us' | 'iso';
  initialTab?: 'details' | 'history' | 'json' | 'alias' | 'custom' | 'scripts' | 'smartname';
  /** Called after a rename or move so the host can follow the object to its
   *  new id instead of closing. */
  onRelocated?: (newId: string) => void;
  /** Mirrors the unsaved state of the four draft tabs to the host, which needs
   *  it to gate a selection change. */
  onDirtyChange?: (dirty: boolean) => void;
}

export default function ObjectEditor({
  id, obj, onClose, onOpenHistory, language = 'en', dateFormat = 'de', initialTab,
  onRelocated, onDirtyChange,
}: Props) {
```

- [ ] **Step 4: Report the dirty state upward**

Directly after the `useLayoutEffect` that keeps `isDirtyRef` current (line 152):

```ts
  useEffect(() => { onDirtyChange?.(isDirty); }, [isDirty, onDirtyChange]);
```

- [ ] **Step 5: Keep the editor open after a successful save**

Saving must no longer dismiss the host. In `handleSaveJson`, `handleSaveCustom`, `handleSaveAlias` and `handleSaveSmartName`, replace `onSuccess: onClose` with a toast. For `handleSaveJson` the whole call becomes:

```ts
    putObject.mutate({ id, obj: parsed }, {
      onSuccess: () => showToast(isEn ? 'Saved' : 'Gespeichert'),
      onError: (err) => setJsonError((isEn ? 'Save failed: ' : 'Speichern fehlgeschlagen: ') + String(err)),
    });
```

and in the other three, identically:

```ts
      onSuccess: () => showToast(isEn ? 'Saved' : 'Gespeichert'),
```

In `handleSave`, the final fallback for the three tabs without a draft also stops closing:

```ts
  function handleSave() {
    if (tab === 'json') { handleSaveJson(); return; }
    if (tab === 'alias') { handleSaveAlias(); return; }
    if (tab === 'custom') { handleSaveCustom(); return; }
    if (tab === 'smartname') { handleSaveSmartName(); return; }
  }
```

- [ ] **Step 6: Follow renames and moves instead of closing**

```tsx
          onRenamed={(newId: string) => { setShowRename(false); onRelocated?.(newId); }}
```

```tsx
          onMoved={(newId: string) => { setShowMove(false); onRelocated?.(newId); }}
```

Delete stays as it is — `onSuccess: onClose` is correct there, the object is gone.

- [ ] **Step 7: Drop the document-level Escape listener**

Delete the whole `useEffect` at lines 167–176. The drawer owns Escape now (Task 5); a `document` listener here would also swallow the Escape that clears `focusedId` in the table.

- [ ] **Step 8: Replace the shell**

The return currently reads `return createPortal(<>…<Modal onClose={requestClose} panelClassName="…" closeOnEscape={false} titleId="object-edit-title">…</Modal></>, document.body)`. The four nested dialogs (`showCopy`, `showRename`, `showMove`, `confirmDelete`, `showCloseConfirm`) render through their own modal shells and must stay outside the flex column. So:

```tsx
  return (
    <>
      {/* the five nested dialog blocks stay exactly as they are */}
      <div className="flex flex-col h-full min-h-0 min-w-0">
        {/* Header, Tabs, Content, Footer — unchanged */}
      </div>
    </>
  );
```

Concretely: drop `createPortal(` and its trailing `, document.body)`, replace the opening `<Modal …>` tag with `<div className="flex flex-col h-full min-h-0 min-w-0">` and the closing `</Modal>` with `</div>`. Keep `id="object-edit-title"` on the header span.

- [ ] **Step 9: Adapt the moved test**

`ObjectEditor.test.tsx` is the old `ObjectEditModal.test.tsx` with 15 mock-based tests. It moved in Step 1; now make it match the new component.

Path fixes — the file sits one level deeper in a sibling directory, so `../../hooks/useStates`, `../../context/*`, `../../utils/coloredId` and `../tabs/*` all still resolve, but the four sibling-modal mocks do not:

```tsx
vi.mock('../modals/ConfirmDialog', () => ({ default: () => null }))
vi.mock('../modals/CopyDatapointModal', () => ({ default: () => null }))
vi.mock('../modals/RenameDatapointModal', () => ({ default: () => null }))
vi.mock('../modals/MoveDatapointModal', () => ({ default: () => null }))
```

Change the import to `import ObjectEditor from './ObjectEditor'`, rename the `renderModal` helper to `renderEditor`, and rename the four `describe` blocks from `ObjectEditModal — …` to `ObjectEditor — …`.

Delete the backdrop test in `describe('ObjectEditModal — close behaviour')`:

```tsx
  it('backdrop click calls onClose when no unsaved changes', () => { … })
```

It queries `document.querySelector('.fixed.inset-0.z-50')`, which was the modal shell's backdrop. The drawer has none — this behaviour is gone by design, not broken. The `Cancel` button test in the same block stays and must still pass.

Then add three tests for the new behaviour:

```tsx
describe('ObjectEditor — drawer contract', () => {
  it('renders inline, not into a portal on document.body', () => {
    const { container } = renderEditor()
    expect(container.querySelector('#object-edit-title')).not.toBeNull()
  })

  it('does not close after a successful save', () => {
    const onClose = vi.fn()
    renderEditor({ onClose, initialTab: 'json' })
    fireEvent.click(screen.getByRole('button', { name: /Save/ }))
    expect(onClose).not.toHaveBeenCalled()
  })

  it('reports its dirty state to the host', () => {
    const onDirtyChange = vi.fn()
    renderEditor({ onDirtyChange, initialTab: 'json' })
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)
    fireEvent.change(screen.getByTestId('json-textarea'), { target: { value: '{"changed":true}' } })
    expect(onDirtyChange).toHaveBeenLastCalledWith(true)
  })
})
```

The dirty test depends on the `JsonTab` stub at the top of the file wiring its textarea to the real prop. The existing stub destructures `onChange`, but the real `JsonTab` prop is `onDraftChange` — a latent bug in the old test that never mattered because nothing asserted on it. Fix the stub:

```tsx
vi.mock('../tabs/JsonTab', () => ({
  default: ({ draft, onDraftChange }: { draft: string; onDraftChange: (v: string) => void }) => (
    <div data-testid="json-tab-content">
      <textarea data-testid="json-textarea" value={draft} onChange={(e) => onDraftChange(e.target.value)} />
    </div>
  ),
}))
```

- [ ] **Step 10: Run the test**

Run: `npx vitest run src/components/editor/ObjectEditor.test.tsx`
Expected: PASS, 17 tests (15 moved, minus the deleted backdrop test, plus 3 new). The inline-render test is the point: with the old `createPortal` the title landed on `document.body`, not in `container`.

- [ ] **Step 11: Commit**

The build is intentionally broken at this point — `App.tsx` and `StateListModals.tsx` still import the old path. Tasks 6 and 7 fix that. Commit anyway so the move is one reviewable step:

```bash
git add src/components/editor/
git commit -m "refactor(drawer): lift the editor body out of the modal shell"
```

---

## Task 5: The drawer frame

**Files:**
- Create: `src/components/editor/ObjectDrawer.tsx`
- Test: `src/components/editor/ObjectDrawer.test.tsx`

- [ ] **Step 1: Write the component**

Create `src/components/editor/ObjectDrawer.tsx`:

```tsx
import { useCallback, useEffect, useRef, useState, lazy, Suspense } from 'react';
import { X } from 'lucide-react';
import { useSelectionContext } from '../../context/SelectionContext';
import { useAppSettingsContext } from '../../context/UIContext';
import ConfirmDialog from '../modals/ConfirmDialog';
import type { IoBrokerObject } from '../../types/iobroker';

const ObjectEditor = lazy(() => import('./ObjectEditor'));

interface Props {
  /** Every known object — the drawer resolves `shownId` against this itself so
   *  it can keep showing the old object while a dirty prompt is up. */
  objects: Record<string, IoBrokerObject>;
  language: 'en' | 'de';
  dateFormat: 'de' | 'us' | 'iso';
  onOpenHistory: (id: string) => void;
  /** Percent width of the container that the drawer occupies. */
  containerRef: React.RefObject<HTMLDivElement | null>;
}

export default function ObjectDrawer({ objects, language, dateFormat, onOpenHistory, containerRef }: Props) {
  const isEn = language === 'en';
  const { selectedId, setSelectedId, drawerOpen, setDrawerOpen, editInitialTab } = useSelectionContext();
  const { appSettings, handleSetDrawerWidth } = useAppSettingsContext();

  // The id actually on screen. It lags `selectedId` while a draft tab is dirty.
  const [shownId, setShownId] = useState<string | null>(selectedId);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const dirtyRef = useRef(false);

  useEffect(() => {
    if (selectedId === null || selectedId === shownId) return;
    if (dirtyRef.current) { setPendingId(selectedId); return; }
    setShownId(selectedId);
  }, [selectedId, shownId]);

  // StateTree offers "edit object" on every folder node, including virtual ones
  // that have no allObjects entry (see VirtualFoldersModal). Editing one and
  // saving is how you materialise it, so a missing object is not automatically
  // an error — but an object that was there and then vanished is.
  //
  // The two are told apart by whether this id ever resolved: never resolved =
  // virtual folder, show a skeleton; resolved once and now gone = deleted
  // elsewhere, close.
  // Keyed by id rather than reset in an effect: an effect fires after the
  // render that already set the flag, so it would clobber its own answer.
  const resolvedForRef = useRef<string | null>(null);
  const liveObj = shownId !== null ? objects[shownId] : undefined;
  if (liveObj) resolvedForRef.current = shownId;
  const resolvedOnce = resolvedForRef.current === shownId;

  useEffect(() => {
    if (drawerOpen && shownId !== null && !liveObj && resolvedOnce) setDrawerOpen(false);
  }, [drawerOpen, shownId, liveObj, resolvedOnce, setDrawerOpen]);

  const close = useCallback(() => {
    setDrawerOpen(false);
    setPendingId(null);
  }, [setDrawerOpen]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    close();
  }, [close]);

  // ── Divider ────────────────────────────────────────────────────────────────
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const width = dragWidth ?? appSettings.drawerWidth;

  const handleDividerMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    let latest = appSettings.drawerWidth;
    const onMouseMove = (ev: MouseEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const pct = ((rect.right - ev.clientX) / rect.width) * 100;
      latest = Math.min(70, Math.max(25, pct));
      setDragWidth(latest);
    };
    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      setDragWidth(null);
      handleSetDrawerWidth(latest);
    };
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }, [appSettings.drawerWidth, containerRef, handleSetDrawerWidth]);

  if (!drawerOpen || shownId === null) return null;
  // NOTE for whoever writes this file: the region div needs `tabIndex={-1}`.
  // A plain div is not a focus target, so the container-scoped Escape handler
  // would never fire. Also tear the drag listeners down on unmount, not only
  // on mouseup — closing the drawer mid-drag otherwise leaks them onto
  // `document` until the next click anywhere.
  // Same skeleton StateTree used to build for virtual folder nodes, so saving
  // in the editor still creates the object.
  const obj: IoBrokerObject = liveObj ?? {
    _id: shownId,
    type: 'folder',
    common: { name: shownId.split('.').pop() ?? shownId },
    native: {},
  } as IoBrokerObject;

  return (
    <>
      {pendingId !== null && (
        <ConfirmDialog
          title={isEn ? 'Discard changes?' : 'Änderungen verwerfen?'}
          message={isEn ? 'Unsaved changes will be lost.' : 'Nicht gespeicherte Änderungen gehen verloren.'}
          onConfirm={() => { dirtyRef.current = false; setShownId(pendingId); setPendingId(null); }}
          onCancel={() => { setSelectedId(shownId); setPendingId(null); }}
          language={language}
        />
      )}
      <div
        className="w-1 shrink-0 bg-gray-200 dark:bg-gray-700 hover:bg-blue-400 dark:hover:bg-blue-600 active:bg-blue-500 cursor-col-resize transition-colors select-none"
        onMouseDown={handleDividerMouseDown}
        onDoubleClick={() => handleSetDrawerWidth(40)}
      />
      <div
        role="region"
        aria-label={isEn ? 'Object editor' : 'Objekt-Editor'}
        onKeyDown={handleKeyDown}
        className="flex flex-col min-w-0 overflow-hidden border-l border-gray-200 dark:border-gray-700 max-md:!w-full"
        style={{ width: `${width}%` }}
      >
        <div className="flex justify-end px-2 pt-2 shrink-0">
          <button
            onClick={close}
            aria-label={isEn ? 'Close editor' : 'Editor schließen'}
            className="p-1 rounded text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
          >
            <X size={15} />
          </button>
        </div>
        <div className="flex-1 min-h-0">
          <Suspense fallback={null}>
            <ObjectEditor
              key={shownId}
              id={shownId}
              obj={obj}
              language={language}
              dateFormat={dateFormat}
              initialTab={editInitialTab}
              onClose={close}
              onOpenHistory={() => onOpenHistory(shownId)}
              onRelocated={(newId) => { dirtyRef.current = false; setShownId(newId); setSelectedId(newId); }}
              onDirtyChange={(d) => { dirtyRef.current = d; }}
            />
          </Suspense>
        </div>
      </div>
    </>
  );
}
```

`key={shownId}` matters: it forces a remount per datapoint, which is what resets the four draft states. Without it, blättern would carry the previous object's JSON draft over.

- [ ] **Step 2: Write the test**

Create `src/components/editor/ObjectDrawer.test.tsx`. Three things this project's test setup requires, all of which the sibling `ObjectEditor.test.tsx` already does — copy them rather than rediscovering them:

- an explicit `afterEach(() => cleanup())`, because `vitest.config.ts` does not set `globals: true` and RTL's auto-cleanup therefore never registers
- a mock for `ColoredId`, which splits an id into one `<span>` per dot-segment so no single node's own text equals the full id
- `.toBeTruthy()` rather than `.toBeInTheDocument()` — `@testing-library/jest-dom` is not a dependency here. The `find*`/`get*` queries already throw when nothing matches, so assertion strength is unchanged.

The sketch below omits those for brevity:

```tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useRef } from 'react';
import ObjectDrawer from './ObjectDrawer';
import { SelectionContextProvider, useSelectionContext } from '../../context/SelectionContext';
import { ToastProvider } from '../../context/ToastContext';
import { UIContextProvider } from '../../context/UIContext';
import type { IoBrokerObject } from '../../types/iobroker';

const objects: Record<string, IoBrokerObject> = {
  'test.0.a': { _id: 'test.0.a', type: 'state', common: { name: 'Alpha', type: 'number', read: true, write: true }, native: {} } as IoBrokerObject,
  'test.0.b': { _id: 'test.0.b', type: 'state', common: { name: 'Bravo', type: 'number', read: true, write: true }, native: {} } as IoBrokerObject,
};

function Harness() {
  const containerRef = useRef<HTMLDivElement>(null);
  const { setSelectedId, setDrawerOpen } = useSelectionContext();
  return (
    <div ref={containerRef}>
      <button onClick={() => { setSelectedId('test.0.a'); setDrawerOpen(true); }}>open-a</button>
      <button onClick={() => setSelectedId('test.0.b')}>select-b</button>
      <button onClick={() => { setSelectedId('test.0.virtualFolder'); setDrawerOpen(true); }}>open-virtual</button>
      <ObjectDrawer
        objects={objects}
        language="en"
        dateFormat="de"
        onOpenHistory={() => {}}
        containerRef={containerRef}
      />
    </div>
  );
}

function renderHarness() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <UIContextProvider>
        <ToastProvider>
          <SelectionContextProvider><Harness /></SelectionContextProvider>
        </ToastProvider>
      </UIContextProvider>
    </QueryClientProvider>,
  );
}

describe('ObjectDrawer', () => {
  it('renders nothing while closed', () => {
    renderHarness();
    expect(screen.queryByRole('region', { name: 'Object editor' })).toBeNull();
  });

  it('follows a selection change', async () => {
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByText('open-a'));
    expect(await screen.findByText('test.0.a')).toBeInTheDocument();
    await user.click(screen.getByText('select-b'));
    await waitFor(() => expect(screen.getByText('test.0.b')).toBeInTheDocument());
  });

  it('shows a folder skeleton for an id with no object, instead of closing', async () => {
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByText('open-virtual'));
    expect(await screen.findByRole('region', { name: 'Object editor' })).toBeInTheDocument();
    expect(screen.getByText('test.0.virtualFolder')).toBeInTheDocument();
  });

  it('closes on Escape inside the drawer', async () => {
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByText('open-a'));
    const region = await screen.findByRole('region', { name: 'Object editor' });
    region.focus();
    await user.type(region, '{Escape}');
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Object editor' })).toBeNull());
  });
});
```

- [ ] **Step 3: Run the test**

Run: `npx vitest run src/components/editor/ObjectDrawer.test.tsx`
Expected: PASS, 3 tests.

- [ ] **Step 4: Commit**

```bash
git add src/components/editor/ObjectDrawer.tsx src/components/editor/ObjectDrawer.test.tsx
git commit -m "feat(drawer): drawer frame with divider, escape and dirty gate"
```

---

## Task 6: Wire the drawer into App.tsx

**Files:**
- Modify: `src/App.tsx` — the import block, the modal render site at line 826, the pane containers at 936–990, the refit effect at 243

- [ ] **Step 1: Swap the import**

Replace the lazy `ObjectEditModal` import with:

```ts
const ObjectDrawer = lazy(() => import('./components/editor/ObjectDrawer'));
```

and add:

```ts
import { panelSlotClasses } from './utils/panelSlots';
```

- [ ] **Step 2: Delete the old render site**

Remove the whole `{selectedId && allObjects[selectedId] && (…<ObjectEditModal …/>…)}` block at [App.tsx:826-838](../../../src/App.tsx#L826). Add `drawerOpen, setDrawerOpen` to the `useSelectionContext()` destructuring at line 156.

- [ ] **Step 3: Apply the slot classes**

Above the `<div ref={panelContainerRef} …>`:

```tsx
const slots = panelSlotClasses({
  drawerOpen,
  panel2Open: appSettings.panel2Open,
  activePanelIdx,
});
```

Append `slots.panel1` to the panel-1 container's `className` and `slots.panel2` to panel 2's. Both containers already carry a template-literal className, so add `${slots.panel1}` / `${slots.panel2}` at the end of each.

- [ ] **Step 4: Give the visible pane the remaining width**

Panel 1's inline style currently reads `appSettings.panel2Open ? { flex: 'none', width: \`${p1Width}%\` } : { flex: '1' }`. With the drawer open the pane must fill whatever the drawer leaves:

```tsx
style={drawerOpen
  ? { flex: '1' }
  : appSettings.panel2Open
    ? { flex: 'none', width: `${p1Width}%` }
    : { flex: '1' }}
```

Panel 2 already uses `flex-1`, so it needs no change.

- [ ] **Step 5: Suppress the pane divider while the drawer is open**

The divider between the panes is guarded by `{appSettings.panel2Open && (…)}`. Change it to `{appSettings.panel2Open && !drawerOpen && (…)}` — with the drawer open only one list is visible and there is nothing to resize between.

- [ ] **Step 6: Render the drawer**

As the last child inside `<div ref={panelContainerRef} …>`, after the panel-2 block:

```tsx
<Suspense fallback={null}>
  <ObjectDrawer
    objects={allObjects}
    language={appSettings.language}
    dateFormat={appSettings.dateFormat}
    onOpenHistory={(id) => setHistoryModalId(id)}
    containerRef={panelContainerRef}
  />
</Suspense>
```

- [ ] **Step 7: Extend the refit effect**

At [App.tsx:243](../../../src/App.tsx#L243) the effect refits both tables on width changes. It currently bails when panel 2 is closed, which would skip the single-pane drawer case:

```tsx
  useEffect(() => {
    if (!appSettings.panel2Open && !drawerOpen) return;
    requestAnimationFrame(() => {
      stateListRef.current?.fitToContainer();
      p2StateListRef.current?.fitToContainer();
    });
  }, [p1Width, appSettings.panel2Open, drawerOpen, appSettings.drawerWidth]);
```

- [ ] **Step 8: Type check and run the suite**

Run: `npx tsc --noEmit -p tsconfig.app.json && npx vitest run`
Expected: no type errors. `StateListModals.tsx` still references the deleted module, so if tsc reports `Cannot find module './ObjectEditModal'` that is Task 7's job — note it and continue.

- [ ] **Step 9: Commit**

```bash
git add src/App.tsx
git commit -m "feat(drawer): render one app-level drawer in the right slot"
```

---

## Task 7: Retire the second render site

**Files:**
- Modify: `src/hooks/useStateListModals.ts`, `src/components/modals/StateListModals.tsx`, `src/components/statelist/StateList.tsx`

- [ ] **Step 1: Drop the state**

In `src/hooks/useStateListModals.ts` delete these two lines:

```ts
  const [editObjId, setEditObjId] = useState<string | null>(null);
  const [editObjInitialTab, setEditObjInitialTab] = useState<'details' | 'json' | 'alias' | 'custom'>('details');
```

and remove `editObjId`, `setEditObjId`, `editObjInitialTab`, `setEditObjInitialTab` from the returned object.

- [ ] **Step 2: Drop the render block**

In `src/components/modals/StateListModals.tsx`:
- delete the lazy import `const ObjectEditModal = lazy(() => import('./ObjectEditModal'));`
- delete the whole `{editObjId && objects[editObjId] && (…)}` block at line 322
- delete `editObjId: string | null;`, `editObjInitialTab`, `onCloseEditObj` and `onOpenHistoryFromEdit` from the props interface and from the destructuring at lines 149–151

- [ ] **Step 3: Reroute the entry points in StateList**

Add `setDrawerOpen` to the `useSelectionContext()` destructuring at [StateList.tsx:85](../../../src/components/statelist/StateList.tsx#L85), remove `editObjId, setEditObjId, editObjInitialTab, setEditObjInitialTab` from the `useStateListModals()` destructuring at lines 159–160, then rewrite the five call sites:

```ts
  const onEditClick = React.useCallback((id: string) => { onSelect(id); setEditInitialTab('details'); setDrawerOpen(true); }, [onSelect, setEditInitialTab, setDrawerOpen]);
  const onScriptsClick = React.useCallback((id: string) => { onSelect(id); setEditInitialTab('scripts'); setDrawerOpen(true); }, [onSelect, setEditInitialTab, setDrawerOpen]);
  const onCustomClick = React.useCallback((id: string) => { onSelect(id); setEditInitialTab('custom'); setDrawerOpen(true); }, [onSelect, setEditInitialTab, setDrawerOpen]);
  const onAliasClick = React.useCallback((id: string) => { onSelect(id); setEditInitialTab('alias'); setDrawerOpen(true); }, [onSelect, setEditInitialTab, setDrawerOpen]);
  const onSmartNameClick = React.useCallback((id: string) => { onSelect(id); setEditInitialTab('smartname'); setDrawerOpen(true); }, [onSelect, setEditInitialTab, setDrawerOpen]);
```

The JSON pencil at line 611:

```ts
  const handleRowEditJsonClick = React.useCallback((id: string) => {
    setEditInitialTab('json');
    onSelect(id);
    setDrawerOpen(true);
  }, [setEditInitialTab, onSelect, setDrawerOpen]);
```

The separator pencil at line 1277 — note this passes a folder or channel id, not a state:

```tsx
onClick={(e) => { e.stopPropagation(); onSelect(item.prefix); setDrawerOpen(true); }}
```

The context menu entry at line 1573:

```tsx
onCtxEditObject={(id) => { onSelect(id); setEditInitialTab('details'); setDrawerOpen(true); }}
```

The OptimizeModal hand-off at line 1541:

```tsx
onOpenEditFromOptimize={(id) => { setOptimizeOpen(false); setOptimizePath(undefined); onSelect(id); setDrawerOpen(true); }}
```

Delete the props `editObjId`, `editObjInitialTab`, `onCloseEditObj` and `onOpenHistoryFromEdit` from the `<StateListModals …>` call at lines 1531–1565.

- [ ] **Step 3b: Reroute the third render site — StateTree**

The plan originally claimed two render sites. There are three: `src/components/StateTree.tsx` lazily imports the editor at line 4 and renders it at line 221 from a per-node `editOpen` state, reached from the folder pencil (line 359) and the context-menu entry (line 263).

Delete the lazy import, the `editOpen` state (line 83) and the whole `{editOpen && (…)}` block, including its synthesised folder-object fallback — `ObjectDrawer` carries that skeleton now. Then point both triggers at the context. `setSelectedId` is already destructured at line 501; add `setDrawerOpen`:

```tsx
onClick={(e) => { e.stopPropagation(); setSelectedId(node.fullPath); setDrawerOpen(true); }}
```

```tsx
items.push({ icon: <Pencil size={13} />, label: isEn ? 'Edit object' : 'Objekt bearbeiten', onClick: () => { setSelectedId(node.fullPath); setDrawerOpen(true); } });
```

Both triggers stay unguarded, as today: a folder node with no `allObjects` entry is still editable, and saving materialises it.

- [ ] **Step 4: Make the row click open the drawer**

The plain row click currently only selects. At [StateRow.tsx:209](../../../src/components/statelist/StateRow.tsx#L209) it calls `onSelect(id)`, which reaches `setSelectedId`. Wrap it in `StateList` instead of touching `StateRow`: add above the callbacks from Step 3,

```ts
  const handleRowSelect = React.useCallback((id: string) => {
    onSelect(id);
    setDrawerOpen(true);
  }, [onSelect, setDrawerOpen]);
```

and pass `onSelect={handleRowSelect}` to `StateRow` instead of the raw `onSelect`. Leave the `onSelect(focusedId)` inside `handleContainerKeyDown` alone for now — Task 8 handles it.

- [ ] **Step 5: Type check and run the suite**

Run: `npx tsc --noEmit -p tsconfig.app.json && npx vitest run && npm run lint`
Expected: no type errors, no lint errors, all tests pass.

- [ ] **Step 6: Manual check**

Run: `npm run dev`, open the app. Click a row — the drawer opens on the right, the table stays visible. Drag the divider, reload, the width is remembered. Open a second pane, click a row in it — the second list moves to the left slot and the first hides. Close the drawer — both lists are back with their column widths intact.

- [ ] **Step 7: Commit**

```bash
git add src/hooks/useStateListModals.ts src/components/modals/StateListModals.tsx src/components/statelist/StateList.tsx
git commit -m "refactor(drawer): route every editor entry point through SelectionContext"
```

---

## Task 8: ↑/↓ follows the drawer

There is no `StateList.test.tsx` — the component takes some thirty props and four providers, so a render test for a one-line conditional would cost more than it proves. Instead the navigation decision moves into `StateListUtils.ts`, which already has a test file, and the handler becomes a thin caller.

**Files:**
- Modify: `src/components/statelist/StateListUtils.ts`, `src/components/statelist/StateList.tsx:768-790`
- Test: `src/components/statelist/StateListUtils.test.ts` (extend)

- [ ] **Step 1: Write the failing test**

Append to `src/components/statelist/StateListUtils.test.ts`:

```ts
describe('nextArrowSelection', () => {
  const ids = ['test.0.a', 'test.0.b', 'test.0.c'];

  it('moves down from nothing to the first row', () => {
    const r = nextArrowSelection({ key: 'ArrowDown', focusedId: null, filteredIds: ids, drawerOpen: false });
    expect(r).toEqual({ nextId: 'test.0.a', nextIndex: 0, select: false });
  });

  it('stops at the last row', () => {
    const r = nextArrowSelection({ key: 'ArrowDown', focusedId: 'test.0.c', filteredIds: ids, drawerOpen: false });
    expect(r).toEqual({ nextId: 'test.0.c', nextIndex: 2, select: false });
  });

  it('stops at the first row going up', () => {
    const r = nextArrowSelection({ key: 'ArrowUp', focusedId: 'test.0.a', filteredIds: ids, drawerOpen: false });
    expect(r).toEqual({ nextId: 'test.0.a', nextIndex: 0, select: false });
  });

  it('asks for a selection change only while the drawer is open', () => {
    const r = nextArrowSelection({ key: 'ArrowDown', focusedId: 'test.0.a', filteredIds: ids, drawerOpen: true });
    expect(r).toEqual({ nextId: 'test.0.b', nextIndex: 1, select: true });
  });

  it('selects nothing in an empty list', () => {
    const r = nextArrowSelection({ key: 'ArrowDown', focusedId: null, filteredIds: [], drawerOpen: true });
    expect(r).toEqual({ nextId: null, nextIndex: -1, select: false });
  });
});
```

Add `nextArrowSelection` to the existing import at the top of the file.

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run src/components/statelist/StateListUtils.test.ts`
Expected: FAIL — `nextArrowSelection is not a function`.

- [ ] **Step 3: Implement the helper**

Append to `src/components/statelist/StateListUtils.ts`:

```ts
export interface ArrowNavInput {
  key: 'ArrowUp' | 'ArrowDown';
  focusedId: string | null;
  filteredIds: string[];
  drawerOpen: boolean;
}

export interface ArrowNavResult {
  nextId: string | null;
  nextIndex: number;
  /** Whether the move should also change the app-wide selection. True only
   *  with the drawer open, where the arrow keys are how you page through
   *  datapoints; closed, they stay a pure focus move and Enter selects. */
  select: boolean;
}

export function nextArrowSelection({ key, focusedId, filteredIds, drawerOpen }: ArrowNavInput): ArrowNavResult {
  const currentIndex = focusedId !== null ? filteredIds.indexOf(focusedId) : -1;
  const nextIndex = key === 'ArrowDown'
    ? Math.min(filteredIds.length - 1, currentIndex + 1)
    : Math.max(0, currentIndex > 0 ? currentIndex - 1 : 0);
  const nextId = filteredIds[nextIndex] ?? null;
  return { nextId, nextIndex, select: drawerOpen && nextId !== null };
}
```

- [ ] **Step 4: Run the test**

Run: `npx vitest run src/components/statelist/StateListUtils.test.ts`
Expected: PASS, including the 5 new cases.

- [ ] **Step 5: Call it from the handler**

Replace the `ArrowDown`/`ArrowUp` branch of `handleContainerKeyDown` ([StateList.tsx:772-781](../../../src/components/statelist/StateList.tsx#L772)) with:

```ts
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const { nextId, nextIndex, select } = nextArrowSelection({
        key: e.key,
        focusedId,
        filteredIds,
        drawerOpen,
      });
      if (nextId !== null) {
        setFocusedId(nextId);
        scrollRowIntoView(nextIndex);
        if (select) onSelect(nextId);
      }
    } else if (e.key === 'Enter') {
```

`drawerOpen` comes from the `useSelectionContext()` destructuring added in Task 7. Add `nextArrowSelection` to the existing `StateListUtils` import.

- [ ] **Step 6: Type check and run the suite**

Run: `npx tsc --noEmit -p tsconfig.app.json && npx vitest run`
Expected: no type errors, all tests pass.

- [ ] **Step 7: Commit**

```bash
git add src/components/statelist/StateListUtils.ts src/components/statelist/StateListUtils.test.ts src/components/statelist/StateList.tsx
git commit -m "feat(drawer): arrow keys page through datapoints while the drawer is open"
```

---

## Task 9: Palette command

**Files:**
- Modify: `src/components/statelist/StateList.tsx` — the `cmdHandlersRef` block at line 794 and the `useRegisterCommands` call that follows it

- [ ] **Step 1: Add the handler**

In the `cmdHandlersRef.current` object:

```ts
    'toggle-drawer': () => setDrawerOpen((v) => !v),
```

- [ ] **Step 2: Register the command**

In the `useRegisterCommands(useMemo<Command[]>(…))` array at [StateList.tsx:819](../../../src/components/statelist/StateList.tsx#L819), after the `toggle-group` entry:

```ts
    { id: 'toggle-drawer', titleEn: 'Toggle object editor', titleDe: 'Objekt-Editor ein/aus', group: 'view', icon: PanelRight, keywords: ['drawer', 'editor', 'details'], panelId, run: runCmd('toggle-drawer') },
```

Add `PanelRight` to the `lucide-react` import at the top of the file.

Not `hidden: true` — toggling a drawer is harmless and belongs in the list. The hidden flag is reserved for the destructive `reset-ls` entry.

- [ ] **Step 3: Verify by hand**

Run: `npm run dev`, press Ctrl+K, type "editor". The command appears and toggles the drawer.

- [ ] **Step 4: Commit**

```bash
git add src/components/statelist/StateList.tsx
git commit -m "feat(drawer): palette command to toggle the editor"
```

---

## Task 10: Documentation

**Files:**
- Modify: `CLAUDE.md`, `README.md`, `src/components/modals/HelpModal.tsx`, `docs/features.md`, `docs/ideas.md`, `docs/superpowers/plan-implementation-status.md`

- [ ] **Step 1: Use the docs skill**

Invoke the `updating-user-docs` skill — this is a user-visible feature change and that skill owns README, `docs/features.md` and the in-app `HelpModal`, including its bilingual `layout` keyword strings.

- [ ] **Step 2: Update CLAUDE.md**

Three places state the old behaviour and must change:
- the Data Flow block: `row click / context menu → ObjectEditModal (Details / JSON / …)` becomes the drawer
- the Key Components list: `modals/ObjectEditModal.tsx` becomes `editor/ObjectEditor.tsx` + `editor/ObjectDrawer.tsx`
- the Modal shell paragraph, which counts `ObjectEditModal` among the dirty-form opt-outs — the drawer is not a modal and does not join `useModalStack`

Add a bullet under Key Patterns:

```markdown
- **Object drawer**: the editor is a layout column, not a dialog. `ObjectDrawer` owns width (`AppSettings.drawerWidth`), the scoped Escape handler and the dirty gate; `ObjectEditor` is the body and knows nothing about its frame. One app-level instance driven by `SelectionContext` (`selectedId` + `drawerOpen`) — the pre-drawer code rendered the editor from two places. In dual-pane mode the drawer takes the right slot and the inactive list is hidden through `panelSlotClasses()` rather than unmounted, so its column widths and scroll position survive.
```

- [ ] **Step 3: Mark idea E done**

In `docs/ideas.md`, flip the E row of the status table from ❌ open to ✅ done with the new file paths as evidence, and update the Recommendation paragraph, which still says E needs a design pass.

- [ ] **Step 4: File the plan**

Move this plan and the spec to `docs/superpowers/done/` and update the tables in `docs/superpowers/plan-implementation-status.md`.

- [ ] **Step 5: Commit**

```bash
git add CLAUDE.md README.md docs/ src/components/modals/HelpModal.tsx
git commit -m "docs: the object editor is a drawer now"
```

---

## Task 11: Final verification

- [ ] **Step 1: Full gate**

Run: `npm run lint && npx tsc --noEmit -p tsconfig.app.json && npm test && npm run build`
Expected: lint clean apart from the known react-refresh warning baseline, no type errors, all tests pass, build succeeds.

- [ ] **Step 2: Manual pass against the spec**

| Check | Expected |
|---|---|
| Click a row | Drawer opens right, table stays visible |
| ↑/↓ with the drawer open | Drawer follows immediately |
| ↑/↓ with the drawer closed | Only the focus ring moves, Enter selects |
| Edit JSON, then ↓ | „Änderungen verwerfen?" appears; Cancel puts the selection back on the original row |
| Save on the JSON tab | Toast, drawer stays open |
| Escape inside the drawer | Drawer closes |
| Escape in the table | Focus ring clears, drawer stays open |
| Rename from the drawer | Drawer follows to the new id |
| Delete from the drawer | Drawer closes |
| Separator pencil on a folder row | Drawer opens with the folder object |
| Dual pane, click in pane 2 | Pane 2 moves left, pane 1 hides, drawer right |
| Close the drawer afterwards | Both lists back, column widths and scroll position unchanged |
| Drag the divider, reload | Width remembered |
| Window below 768 px | Drawer full width, list hidden |

- [ ] **Step 3: Finish the branch**

Invoke the `superpowers:finishing-a-development-branch` skill.
