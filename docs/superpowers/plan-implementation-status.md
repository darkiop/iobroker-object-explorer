# Plan Status

As of 2026-07-30 — all plans under `docs/` checked against the current code on branch `master`. The object-drawer and editor-surface-toggle plans below were verified on `feat/object-drawer` (2026-07-31 and 2026-08-02 respectively), not yet merged.

Legend: ✅ done · ⚠️ partial · ❌ open

---

## Overview

### Open in `specs/`

| Plan | Status | Evidence |
|---|---|---|
| [specs/2026-07-05-dropdown-flip.md](specs/2026-07-05-dropdown-flip.md) | ❌ open | `src/hooks/useDropdownPosition.ts` missing |
| [plans/2026-07-05-optimization-cleanup.md](plans/2026-07-05-optimization-cleanup.md) | ⚠️ partial | 1 of 3 tasks fully done, 1 partial (see below) |
| [done/2026-07-20-db-backup-restore.md](done/2026-07-20-db-backup-restore.md) | ✅ done | `src/api/dbBackup.ts`, `src/hooks/useDbBackup.ts`, `src/components/modals/DbBackupModal.tsx` exist; merged in `39968e2` |
| [done/2026-07-20-db-backup-restore-design.md](done/2026-07-20-db-backup-restore-design.md) | ✅ done | design document for the plan above |
| [plans/2026-07-21-rest-api-auth.md](plans/2026-07-21-rest-api-auth.md) | ❌ open | no auth code in `src/api/iobroker.ts`; CLAUDE.md still states "no auth support" |
| [specs/2026-07-21-optimization-performance.md](specs/2026-07-21-optimization-performance.md) | ⚠️ partial | merge of optimization-plan + performance-analysis, verified against the code; see the measures table below |
| [specs/2026-07-21-i18n-language-files-design.md](specs/2026-07-21-i18n-language-files-design.md) | ❌ open | design only, no plan written yet |
| [plans/2026-09-27-common-states-tab.md](plans/2026-09-27-common-states-tab.md) | ✅ done | `src/utils/commonStates.ts` + `.test.ts` (`parseStates`/`statesToValue`/`validateStates`/`lookupStateLabel`), `src/components/tabs/StatesTab.tsx` + `.test.tsx`, wired into `src/components/editor/ObjectEditor.tsx` (`showStatesTab`, `handleSaveStates`); `src/types/iobroker.ts:23` widened to all three encodings; `EditableValueCell.tsx` and `ValueEditModal.tsx` read through `lookupStateLabel`/`parseStates` instead of indexing the field directly |

### Moved to `done/` (2026-08-02)

| Plan | Status | Evidence |
|---|---|---|
| [done/2026-08-02-editor-surface-toggle.md](done/2026-08-02-editor-surface-toggle.md) | ✅ done | all 6 tasks implemented (see below); `src/components/editor/ObjectEditModal.tsx` and `src/components/editor/useEditorSelection.ts` exist, `AppSettings.editorAsModal` and `SelectionContext.editorSurface` are wired through `App.tsx`, `Layout.tsx`, `StateList.tsx`, `panelSlots.ts` |

### Moved to `done/` (2026-07-31)

| Plan | Status | Evidence |
|---|---|---|
| [done/2026-07-31-object-drawer.md](done/2026-07-31-object-drawer.md) | ✅ done | all 10 tasks implemented (see below); `src/components/editor/ObjectEditor.tsx`, `src/components/editor/ObjectDrawer.tsx`, `src/utils/panelSlots.ts` exist, `modals/ObjectEditModal.tsx` is gone |
| [done/2026-07-31-object-drawer-design.md](done/2026-07-31-object-drawer-design.md) | ✅ done | design document for the plan above |

### Moved to `done/` (2026-07-30)

| Plan | Status | Evidence |
|---|---|---|
| [done/2026-07-21-command-palette.md](done/2026-07-21-command-palette.md) | ✅ done | all 10 tasks implemented (see below) |
| [done/2026-07-21-modal-shell.md](done/2026-07-21-modal-shell.md) | ✅ done | `ui/Modal.tsx`, `useFocusTrap.ts`, `useModalStack.ts` all exist; filed to `done/` earlier |
| [done/2026-07-26-full-schema-json-export.md](done/2026-07-26-full-schema-json-export.md) | ✅ done | `src/utils/exportSchema.ts` + test; all five export paths and `importDatapoints` routed through it (see below) |
| [done/2026-07-26-full-schema-json-export-design.md](done/2026-07-26-full-schema-json-export-design.md) | ✅ done | design document for the plan above |

### Moved to `done/` (2026-07-21)

| Plan | Status | Evidence |
|---|---|---|
| [done/2026-07-04-remove-compact-view.md](done/2026-07-04-remove-compact-view.md) | ✅ done | no hits for `isCompactView` / `COMPACT_COLS` in `src/` |
| [done/2026-07-16-f12-states-namespace-patterns.md](done/2026-07-16-f12-states-namespace-patterns.md) | ✅ done | `src/utils/idPatterns.ts:6` + `derivePatterns()` in `useSocketIO.ts:123` and `api/iobroker.ts` |
| [done/2026-06-12-optimization-plan.md](done/2026-06-12-optimization-plan.md) | 📦 superseded | absorbed into the merge document above |
| [done/2026-07-04-performance-analysis.md](done/2026-07-04-performance-analysis.md) | 📦 superseded | absorbed into the merge document above |

### Already in `done/` beforehand

| Plan | Status | Evidence |
|---|---|---|
| [done/2026-07-16-f15-bundle-recharts.md](done/2026-07-16-f15-bundle-recharts.md) | ✅ done | visualizer + lazy imports present |
| [done/2026-07-19-dboverview-logging-mismatch-design.md](done/2026-07-19-dboverview-logging-mismatch-design.md) | ✅ done | `DpStatus` in `DbOverviewModal.tsx:25` |

The remaining plans in `superpowers/done/` count as finished by virtue of being filed there and were not re-checked. Exception: the two superseded analysis documents sit there as history — their current state lives in the merge document.

---

## Open plans in detail

### ❌ dropdown-flip-plan.md — dropdown auto-flip

No `useDropdownPosition` hook in the repo. All three cells still position
downwards unconditionally, without a viewport check:

- [EditableRoleCell.tsx:70](../../src/components/cells/EditableRoleCell.tsx#L70) — `top: cellRect.bottom + 2`
- [EditableRoomCell.tsx:64](../../src/components/cells/EditableRoomCell.tsx#L64) — same
- [EditableFunctionCell.tsx:64](../../src/components/cells/EditableFunctionCell.tsx#L64) — same

Fully open. Small effort (1 new hook + 3 call sites).

### ✅ 2026-07-20-db-backup-restore.md — DB backup/restore

Implemented and merged in `39968e2`; plan and design moved to `done/`:

- `src/api/dbBackup.ts` + `dbBackup.test.ts` — ✅
- `src/hooks/useDbBackup.ts` + `useDbBackup.test.ts` — ✅
- `src/components/modals/DbBackupModal.tsx` — ✅

`dbBackupBeforeDelete` is in `AppSettings` and the four destructive actions (delete-all, 3M purge,
dedupe, orphan delete) export first. Design document:
[2026-07-20-db-backup-restore-design.md](done/2026-07-20-db-backup-restore-design.md).

### ✅ 2026-07-21-command-palette.md — command palette

All 10 tasks implemented; plan moved to `done/`. The checkboxes in the plan file
were never ticked during execution — the file's location is the status marker.

| Task | Evidence |
|---|---|
| 1 extract token vocabulary | `src/utils/searchTokens.ts` |
| 2 symmetric `PanelContext` | `panelId` + `handleSearch` in `src/context/PanelContext.tsx` |
| 3 matcher | `src/utils/commandMatch.ts` + `.test.ts` |
| 4 registry | `src/context/CommandContext.tsx` + `.test.tsx`, `src/hooks/useRegisterCommands.ts` |
| 5–6 focus reporting + panel commands | `src/components/statelist/StateList.tsx:819` |
| 7 palette UI | `src/components/ui/CommandPalette.tsx` + `.test.tsx` (`6ee2e87`) |
| 8 mount + Ctrl+K | `App.tsx:919`, `Layout.tsx:135`, `HelpModal.tsx:25` |
| 9 toolbar thinning (idea B) | `StateListToolbar.tsx:187` overflow menu, danger zone in `SettingsModal.tsx:723` |
| 10 documentation | "Command registry" entry in `CLAUDE.md` |

Beyond the plan: token value autocompletion in the palette (`32d57ba`), which the
plan listed as a known limitation.

### ✅ 2026-07-26-full-schema-json-export.md — full-schema JSON export

`src/utils/exportSchema.ts` + `exportSchema.test.ts` exist, and every consumer named
by the plan routes through them:

| Call site | Evidence |
|---|---|
| toolbar JSON file + clipboard | `StateList.tsx:637`, `:672` |
| row context menu | `StateList.tsx:676` |
| subtree export | `StateTree.tsx:103` |
| copy-as-JSON | `StateListModals.tsx:384` |
| import (`stripNulls`) | `iobroker.ts:1729` |

Task 9's documentation steps landed in `docs/features.md:132`, `README.md:257`, the
`CLAUDE.md` Key Patterns list, and the `HelpModal` toolbar/editing accordions.

### ✅ 2026-07-21-modal-shell.md — unified modal shell

- `src/components/ui/Modal.tsx` — ✅
- `src/hooks/useFocusTrap.ts` — ✅
- `src/hooks/useModalStack.ts` — ✅
- `src/hooks/useEscapeKey.ts` — ✅ (pre-existing, not from this plan)

Filed to `done/`; the shell and its opt-outs are documented under "Modal shell" in `CLAUDE.md`.

### ✅ 2026-08-02-editor-surface-toggle.md — editor surface toggle

All 6 tasks implemented; plan moved to `done/`.

| Task | Evidence |
|---|---|
| 1 rename `drawerOpen` → `editorOpen` | `src/context/SelectionContext.tsx`, no remaining hits for `drawerOpen`/`setDrawerOpen` in `src/` |
| 2 extract the selection gate into a hook | `src/components/editor/useEditorSelection.ts` + `.test.tsx`; `ObjectDrawer.tsx` now consumes it instead of owning the logic |
| 3 the modal frame and the setting | `src/components/editor/ObjectEditModal.tsx` + `.test.tsx`, `AppSettings.editorAsModal` in `src/context/UIContext.tsx`, toggle row in `SettingsModal.tsx`'s Display tab, both frames rendered from `App.tsx` keyed on `SelectionContext.editorSurface` |
| 4 make the four drawer-only behaviours conditional | `panelSlotClasses()` (`src/utils/panelSlots.ts`) returns empty classes when `editorAsModal`; `Layout.tsx`'s sidebar auto-collapse effect and `nextArrowSelection()` (`StateListUtils.ts`) both gate on the surface |
| 5 documentation | this pass — `CLAUDE.md`, `README.md`, `docs/features.md`, `docs/architecture.md`, `HelpModal.tsx` |
| 6 final gate | `npx tsc --noEmit`, `npx vitest run`, `npm run lint`, `npm run build` |

The interface that shipped differs from the plan's draft in one place: the hook returns `pending` / `confirmPending` / `cancelPending` (an `EditorPending` discriminated union with `kind: 'switch' | 'close'`) rather than the plan's `pendingId` / `confirmSwitch` / `cancelSwitch` — a close request and a selection-switch both land on the same prompt but need different follow-up, so they're one field instead of two. `SelectionContext` also grew `editorSurface: 'drawer' | 'modal'` as the single source of truth for which frame is mounted, resolved from `editorAsModal` but frozen while `editorOpen` is true — every consumer (`App.tsx`, `Layout.tsx`, `StateList.tsx`, `panelSlotClasses`) reads `editorSurface`, never the raw setting, so the two can't disagree mid-session. Task 3's closing-path choice: `ObjectEditModal` passes the hook's `close()` straight through as `ui/Modal`'s `onClose`, so neither `closeOnEscape` nor `closeOnBackdrop` needs to be disabled — the gate lives inside `close()` itself.

### ✅ 2026-07-31-object-drawer.md — object drawer

All 10 implementation tasks done (Task 11 is the final-verification checklist,
not a build step); plan and design moved to `done/`.

| Task | Evidence |
|---|---|
| 1 pane slot classes | `src/utils/panelSlots.ts` + `.test.ts` |
| 2 `drawerWidth` in `AppSettings` | `src/context/UIContext.tsx` |
| 3 `drawerOpen` in `SelectionContext` | `src/context/SelectionContext.tsx` |
| 4 move the editor body out of the modal | `src/components/editor/ObjectEditor.tsx` + `.test.tsx` |
| 5 the drawer frame | `src/components/editor/ObjectDrawer.tsx` + `.test.tsx` |
| 6 wire the drawer into `App.tsx` | `App.tsx:1034`, one instance |
| 7 retire the second (and third) render site | `modals/ObjectEditModal.tsx` deleted, `StateListModals.tsx` and `StateTree.tsx` route through `SelectionContext` |
| 8 ↑/↓ follows the drawer | `StateList.tsx` `handleContainerKeyDown` calls `onSelect` when `drawerOpen` |
| 9 palette command | `'toggle-drawer'` in `StateList.tsx` — "Toggle object editor" / "Objekt-Editor ein/aus" |
| 10 documentation | this pass — `CLAUDE.md`, `README.md`, `docs/features.md`, `HelpModal.tsx`, `docs/ideas.md` |

Task 7 grew mid-implementation: the plan's design doc claimed two render
sites (`App.tsx`, `StateListModals.tsx`); the implementer found a third
(`StateTree.tsx`, which opens the editor for tree nodes including virtual
folders with no backing object) and the plan was corrected in place
(`2610544`) before the task was finished.

### ⚠️ 2026-07-05-optimization-cleanup.md — 1 task open, 1 partial

| Task | Status | Evidence |
|---|---|---|
| Task 1 (M-07) tokenizer instead of regex loop | ❌ open | `src/api/iobroker.ts:1633` still compiles `new RegExp(...)` per ID |
| Task 2 (M-08) parallelize `deleteObjectsMany` | ⚠️ partial | `iobroker.ts:1387-1393` uses `Promise.all` per chunk, but `CHUNK = 8` stays sequential across chunks — still 13 rounds for 100 IDs |
| Task 3 (M-03) make modals genuinely lazy | ✅ done | `ObjectEditModal` via `lazy()` at all 3 call sites |

---

## Measures catalogue (M-01…M-10)

_Source since 2026-07-21: [specs/2026-07-21-optimization-performance.md](specs/2026-07-21-optimization-performance.md)_

| Measure | Status | Note |
|---|---|---|
| M-01 redundant object requests | ⚠️ reverted | deliberately rolled back, documented in the plan |
| M-02 cache bypass for enums | ✅ | |
| M-03 lazy-load modals | ✅ | completed via optimization-cleanup task 3 |
| M-04 search index | ✅ | |
| M-05 split up `StateList.tsx` | ⚠️ partial | state extracted into `useStateListModals`/`useStateListView`; the file stays large |
| M-06 module-global promise singletons | ❌ open | now 10 singletons instead of 4; needs its own design pass |
| M-07 `getScriptUsedIds` regex loop | ❌ open | see above |
| M-08 parallelize `deleteObjectsMany` | ⚠️ partial | `iobroker.ts:1386` — `Promise.all` **within** a chunk, chunks still run sequentially (`CHUNK = 8`). 100 objects = 13 rounds. Raise the chunk size or parallelize fully |
| M-09 virtual scrolling for StateTree | ❌ open | `@tanstack/react-virtual` not imported in `StateTree.tsx`; requires lifting the expand state into a `Set<string>` |
| M-10 Socket.IO transport | ✅ | |

---

## Recommended order

Done since the previous revision: DB backup/restore, modal shell, command palette.
What remains:

1. **Quick wins from the merge document** — `StateRow` comparator (render bug, 15 min), `deleteObjectsMany` chunk size (15 min), split context hooks (30 min). Under 2h combined.
2. **Dropdown flip** — smallest effort, directly visible UI bug.
3. **M-07 tokenizer** — self-contained, plan is ready.
4. **REST API auth** — the only plan left that changes the security posture; CLAUDE.md's "trusted networks only" caveat stands until it lands.
5. **M-09 StateTree virtualization** and **M-06 singletons** — both need their own design pass first.
