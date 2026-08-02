# Editor Surface Toggle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Make the object editor's surface a setting — the right-hand drawer (default) or the pre-drawer full-screen dialog — without keeping two copies of the editor or its dirty-gate logic.

**Architecture:** `ObjectEditor` already knows nothing about its frame. A second frame, `ObjectEditModal`, wraps it in the shared `ui/Modal` shell. The selection-following and dirty-gate logic that `ObjectDrawer` owns today moves into a `useEditorSelection` hook that both frames consume, so the branch is one component choice in `App.tsx` plus four behaviours that are drawer-only by nature.

**Tech Stack:** React 18, TypeScript strict, Tailwind, Vitest + @testing-library/react.

**Follows:** [done/2026-07-31-object-drawer.md](done/2026-07-31-object-drawer.md)

---

## Why this costs more than one component

Four behaviours exist only because the editor shares the layout with the table. All of them must become no-ops in modal mode:

| Behaviour | Where | Modal mode |
|---|---|---|
| Hiding the inactive pane | `panelSlotClasses()` | Must return empty classes — otherwise a pane vanishes behind the overlay |
| Sidebar auto-collapse | `Layout.tsx` | Pointless; the overlay already covers the sidebar |
| ↑/↓ moving the selection | `nextArrowSelection()` | The table is unreachable behind the overlay |
| The dirty gate's owner | `ObjectDrawer` | `ui/Modal` closes on Escape and backdrop *around* `ObjectEditor.requestClose`, so the frame must gate it — same as the drawer does |

The fourth is the reason for the hook. Without it the "discard changes?" logic exists twice and will drift.

## Naming

`SelectionContext.drawerOpen` becomes `editorOpen`. Once there are two surfaces the old name describes the state wrongly at exactly the point where the branch is read. 41 occurrences across 10 files, mechanical.

`AppSettings.editorAsModal: boolean`, default `false`. A boolean rather than a `'drawer' | 'modal'` union because the SettingsModal already has `SettingsToggleRow` and there is no third surface in sight.

---

## Task 1: Rename `drawerOpen` to `editorOpen`

Pure rename, no behaviour change, so it lands as its own commit and every later diff stays readable.

**Files:** `src/context/SelectionContext.tsx`, `src/App.tsx`, `src/components/Layout.tsx`, `src/components/Layout.test.tsx`, `src/components/statelist/StateList.tsx`, `src/components/statelist/StateListUtils.ts`, `src/components/statelist/StateListUtils.test.ts`, `src/components/editor/ObjectDrawer.tsx`, `src/utils/panelSlots.ts`, `src/utils/panelSlots.test.ts`

- [ ] **Step 1: Rename**

Rename `drawerOpen` → `editorOpen` and `setDrawerOpen` → `setEditorOpen` everywhere, including the `PanelSlotInput` field and the `ArrowNavInput` field. Update the comments that name the drawer where they now mean "the editor, whichever surface".

Keep `ObjectDrawer`'s own local names (`dragWidth`, `resolvedForRef`, …) as they are — they really are drawer-specific.

- [ ] **Step 2: Verify nothing was missed**

Run: `grep -rn "drawerOpen\|setDrawerOpen" src/`
Expected: no matches.

- [ ] **Step 3: Gate**

Run: `npx tsc --noEmit -p tsconfig.app.json && npx vitest run && npm run lint`
Expected: clean, 38 files / 414 tests, 0 lint errors.

- [ ] **Step 4: Commit**

```bash
git commit -m "refactor(editor): rename drawerOpen to editorOpen

A second surface is coming, and the flag is read at exactly the point
where the two branch."
```

---

## Task 2: Extract the selection gate into a hook

**Files:**
- Create: `src/components/editor/useEditorSelection.ts`
- Create: `src/components/editor/useEditorSelection.test.tsx`
- Modify: `src/components/editor/ObjectDrawer.tsx`

- [ ] **Step 1: Write the hook**

Move the whole block from `ObjectDrawer` — `shownId`, `pendingId`, the resolved-once ref, the vanish effect and the folder skeleton — into `src/components/editor/useEditorSelection.ts`:

```ts
import { useEffect, useRef, useState } from 'react';
import { useSelectionContext } from '../../context/SelectionContext';
import type { IoBrokerObject } from '../../types/iobroker';

export interface EditorSelection {
  /** The id actually on screen. Lags `selectedId` while a draft tab is dirty. */
  shownId: string | null;
  /** The object to edit, or a synthesised folder skeleton for a virtual folder. */
  obj: IoBrokerObject | null;
  /** Set while a selection change is waiting on the discard prompt. */
  pendingId: string | null;
  confirmSwitch: () => void;
  cancelSwitch: () => void;
  setDirty: (dirty: boolean) => void;
  /** Follow a rename or move to the object's new id. */
  relocate: (newId: string) => void;
  close: () => void;
}

export function useEditorSelection(objects: Record<string, IoBrokerObject>): EditorSelection {
  // …body moved verbatim from ObjectDrawer, with `dirtyRef` and the
  // resolved-once logic unchanged…
}
```

The hook owns no rendering. It does not render the `ConfirmDialog` — each frame does, because the drawer and the modal need it at different z-layers.

- [ ] **Step 2: Consume it in `ObjectDrawer`**

`ObjectDrawer` keeps only its frame concerns: width, divider, the scoped Escape handler, the close button, and rendering `ConfirmDialog` + `ObjectEditor`. It should lose roughly 40 lines.

- [ ] **Step 3: Move the drawer's gate tests onto the hook**

The six tests in `ObjectDrawer.test.tsx` cover behaviour that now lives in the hook. Move the four that are purely about selection and lifecycle — follows a selection change, virtual-folder skeleton, closes when the object is deleted elsewhere, closes on a later delete after a virtual folder — into `useEditorSelection.test.tsx`, driving the hook through a minimal harness component. Leave the two frame tests (renders nothing while closed, closes on Escape) in `ObjectDrawer.test.tsx`.

Do not drop a case. The two delete tests were written specifically to catch a resolved-once ordering bug and must survive the move.

- [ ] **Step 4: Gate and commit**

Run the full gate. Test count must not drop.

```bash
git commit -m "refactor(editor): lift the selection gate into a hook

Both frames need it, and a second copy of the discard-changes logic
would drift."
```

---

## Task 3: The modal frame and the setting

**Files:**
- Create: `src/components/editor/ObjectEditModal.tsx`
- Create: `src/components/editor/ObjectEditModal.test.tsx`
- Modify: `src/context/UIContext.tsx`, `src/components/modals/SettingsModal.tsx`, `src/App.tsx`

- [ ] **Step 1: `AppSettings.editorAsModal`**

Add `editorAsModal: boolean` next to `drawerWidth`, default `false`, parsed as `parsed.editorAsModal === true` so an absent key means the drawer. This one goes through the normal `settingsDraft` path — unlike `drawerWidth` it is edited in the dialog, so `saveSettings()` reads `settingsDraft.editorAsModal`.

- [ ] **Step 2: The frame**

`ObjectEditModal` uses `useEditorSelection` and renders `ObjectEditor` inside `ui/Modal` with `panelClassName="w-full max-w-4xl flex flex-col h-[90vh]"` — the dimensions the dialog had before the drawer, recoverable from `git show a0ef3bd:src/components/modals/ObjectEditModal.tsx`.

Escape and the backdrop must route through the gate, not straight to close. Pass `closeOnEscape={false}` and `closeOnBackdrop={false}` and handle both yourself via the shell's `onClose` → dirty check, or gate them on `pendingId === null` — pick one and say which in your report. The failure to avoid: Escape discarding an unsaved JSON draft without asking.

- [ ] **Step 3: Render one or the other**

In `App.tsx`, pick the component from `appSettings.editorAsModal`. Both are lazy-loaded; keep that.

- [ ] **Step 4: Settings control**

A `SettingsToggleRow` in the Display tab, next to the toolbar-labels row, with the explanatory `<p>` the neighbouring rows have:

- EN label "Open the object editor as a dialog", help "Off puts the editor in a resizable column on the right and keeps the table visible; on restores the full-screen dialog."
- DE label "Objekt-Editor als Dialog öffnen", help "Aus zeigt den Editor als breitenverstellbare Spalte rechts, die Tabelle bleibt sichtbar; an bringt den Vollbild-Dialog zurück."

- [ ] **Step 5: Gate and commit**

```bash
git commit -m "feat(editor): optional full-screen dialog instead of the drawer"
```

---

## Task 4: Make the four drawer-only behaviours conditional

**Files:** `src/utils/panelSlots.ts` + test, `src/components/Layout.tsx` + test, `src/components/statelist/StateListUtils.ts` + test, `src/components/statelist/StateList.tsx`

- [ ] **Step 1: `panelSlotClasses`**

Add `editorAsModal: boolean` to `PanelSlotInput`. When true, return `{ panel1: '', panel2: '' }` regardless of the rest — the overlay must not also hide a pane. Add test cases for it.

- [ ] **Step 2: Sidebar auto-collapse**

In `Layout.tsx`, skip the auto-collapse effect entirely when `appSettings.editorAsModal` is true. Add a test.

- [ ] **Step 3: Arrow-key follow**

Add `editorAsModal: boolean` to `ArrowNavInput`; `select` becomes `editorOpen && !editorAsModal && nextId !== null`. Add test cases.

- [ ] **Step 4: Gate and commit**

```bash
git commit -m "fix(editor): keep the layout behaviours out of dialog mode"
```

---

## Task 5: Documentation

- [ ] **Step 1** — invoke the `updating-user-docs` skill for `README.md`, `docs/features.md` and the bilingual `HelpModal.tsx`. Both surfaces now exist; describe the drawer as the default and the dialog as the opt-in, and say which behaviours the dialog does not have.
- [ ] **Step 2** — `CLAUDE.md`: extend the "Object drawer" bullet to name the setting and the hook, and list `editorAsModal` under "Settings worth knowing".
- [ ] **Step 3** — move this plan to `docs/superpowers/done/` and update `docs/superpowers/plan-implementation-status.md`.
- [ ] **Step 4** — commit as `docs: the editor surface is a setting`.

---

## Task 6: Final gate

- [ ] `npm run lint && npx tsc --noEmit -p tsconfig.app.json && npm test && npm run build`
- [ ] Manual pass, both settings: open/close, arrow keys, dirty prompt on a JSON draft, Escape, rename, delete, dual pane, sidebar, and a switch of the setting while the editor is open.

## Not in scope

- A third surface, or per-panel surfaces.
- Remembering a different width per surface — the dialog's size is fixed, as it was before.
