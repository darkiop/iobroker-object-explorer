# CLAUDE.md

Guidance for Claude Code (claude.ai/code) when working in this repository.

## Commands

| | |
|---|---|
| Dev server | `npm run dev` (Vite HMR, port 5173) |
| Build | `npm run build` (`tsc -b` + Vite bundle) |
| Lint | `npm run lint` |
| Type check | `npx tsc --noEmit -p tsconfig.app.json` |
| Test | `npm test` / `npm run test:watch` / `npm run test:ui` |

Vitest + `@testing-library/react` + jsdom. Test files live next to the code they test (`*.test.ts` / `*.test.tsx`).

## Docs

| File | Content |
|---|---|
| [docs/api.md](docs/api.md) | ioBroker REST endpoints (used + unused), socket.io event protocol, auth, connection/fallback flow |
| [docs/architecture.md](docs/architecture.md) | Mermaid diagrams: system context, transport selection, query pipeline, provider tree, component hierarchy, module layers |
| [docs/features.md](docs/features.md) | User-facing feature overview |
| [docs/findings.md](docs/findings.md) · [docs/ideas.md](docs/ideas.md) · [docs/stats.md](docs/stats.md) | Audit findings + feature backlog, ideas, project metrics |
| [docs/bugs.md](docs/bugs.md) | Small concrete defects — stale comments, missed i18n, tooling glitches; too small for findings.md |

## Architecture

React 18 + TypeScript SPA for browsing and editing ioBroker objects/states via REST API. 6 themes (`light`, `dark`, `abyss`, 3× catppuccin), EN/DE.

**Stack:** React 18, TanStack React Query v5, @tanstack/react-virtual, Recharts, Tailwind, Vite, Vitest, socket.io-client v2, lucide-react, expr-eval, dompurify.

### Data Flow
```
SearchBar (pattern)
  → useAllObjects() → objects cached in IndexedDB + memory, filtered client-side
  → useStateValues(tableIds) → batched fetch, 30s polling (or realtime push)
  → StateList (virtualized table) + StateTree (hierarchical nav)
  → row click / context menu → ObjectDrawer (default, resizable right column) or ObjectEditModal (opt-in full-screen dialog, `AppSettings.editorAsModal`) → ObjectEditor (Details / JSON / Alias / Custom / Scripts / SmartName / History tabs)
  → history icon → HistoryModal → HistoryChart (sql.0 adapter only)
```

### Module Layers
- **`src/types/iobroker.ts`** — `IoBrokerState`, `IoBrokerObject`, `IoBrokerObjectCommon`, `HistoryEntry`, `TreeNode`
- **`src/api/iobroker.ts`** — REST client, global object cache, history via POST `/api/v1/command/sendTo` (sql.0), alias reverse map, enum helpers
- **`src/hooks/`** — `useObjectQueries` (queries), `useObjectMutations` (object CRUD), `useEnumMutations` (room/function membership), `useTrash` (trash bin), `useStates` (re-export barrel for all three), `queryKeys` (key factory), `useStateListView` (sort/filter/group), `useStateListModals`, `useTreeState`, `useBatchEdit`, `useColumnResize`, `useApiConnectivity`, `useLongPolling`, `useSocketIO`, `realtimePatch` (shared cache patching for both transports)
- **`src/context/`** — `ThemeContext`, `UIContext` (settings + scripts), `FilterContext` (pattern, filters, saved filters, history), `PanelContext` (per-pane state in dual-pane mode), `SelectionContext`, `ToastContext`
- **`src/components/`** — `statelist/`, `modals/`, `tabs/`, `cells/`, `history/`, `ui/`
- **`src/utils/`** — pure helpers: `format`, `i18n`, `clipboard`, `coloredId`, `filterObjectIds`, `idPatterns`, `aliasFormula`, `commPause`, `roleColor`, `typeColor`, `enumColor`, `validation`

### Realtime Transport
- **`useSocketIO.ts`** — default. `socket.io-client@2` (adapter runs a v2.x server — v3/v4 incompatible), port `8084`. Diff-based resubscribe on filter change; live-patches React Query caches on push, no polling roundtrip. Falls back to long polling on `connect_error`.
- **`useLongPolling.ts`** — fallback. Polls REST `/states/subscribe` per namespace pattern (`derivePatterns()`).
- Both return `{ supported: boolean | null, connected: boolean }`; selection logic in `App.tsx`, status in `HostConnectedButton`.
- **`realtimePatch.ts`** — both transports push through `createRealtimePatcher()`, which buffers events and flushes every `FLUSH_INTERVAL_MS` (100 ms), so a burst costs one record copy + one React render instead of one per event. It also refuses to write `states.detail` / `objects.detail` entries for ids nobody has mounted — writing those unconditionally grew the query cache by one Query per changed datapoint, which made the next `setQueriesData` scan more expensive and froze the UI after a few minutes. Call `dispose()` on unsubscribe.
- Query keys for `states.values` carry `[count, digestIds(ids)]`, never the raw id array — React Query re-`JSON.stringify`s every key on each render, and the raw array reached >1 MB per render on large installs.
- `scripts/freeze-probe.js` + `window.__OE_DEBUG__.queryClient` are the diagnostics for this class of bug: paste the probe into the console, watch `statesDetail`, `cacheEventsPerSec`, `valuesKeyKB` and `blockedMs`.
- ⚠️ **No auth support** — trusted networks only.

### Proxy & Docker
- Vite proxies `/api` to the REST API (`vite.config.ts`), target from `VITE_IOBROKER_TARGET` in `.env.local` (see `.env.local.example`). The browser can also connect directly without proxy — Settings → Connection.
- `nginx.conf` proxies `/api` and `/socket.io/` (with WebSocket upgrade) so everything is reachable through one port without CORS. `SOCKETIO_PORT` defaults to 8084.
- A Docker entrypoint generates `/config.js` from `IOBROKER_HOST`; `window.__CONFIG__.ioBrokerHost` overrides the proxy label in the header. Declared in `src/vite-env.d.ts`, loaded via `<script src="/config.js">` in `index.html`.

### Key Patterns
- **Two-phase object loading**: phase 1 fetches `type=state` (fast, populates the table), phase 2 runs 5 parallel requests for all types (full map for tree + enums). Both use the IndexedDB cache, controlled by `objectsCacheReloads` / `objectsCacheTTL`.
- Objects use `staleTime: Infinity` and are filtered client-side; state values refetch every 30s or arrive via push. History data is `staleTime: Infinity` (immutable once fetched) and **sql.0 only**.
- **StateTree always uses full `allObjects`** — `allStateIds`, `treeHistoryIds`, `treeSmartIds` are computed from `allObjects`, not from the pattern-filtered set, so the tree namespace stays complete regardless of the search pattern.
- **AppSettings** (`interface AppSettings` in `src/context/UIContext.tsx`) persists to `localStorage` key `iobroker-app-settings`. SettingsModal edits a `settingsDraft` copy applied on "Save"; `expertMode`, `toolbarLabels`, `groupByPath` save immediately *and* update the draft.
- **UIContext split**: `AppSettingsCtx` is stable (identity changes only on settings/scripts change), `UIOverlayCtx` is volatile (every modal open/close). Subscribe to only what you need.
- **Optimistic updates** in `useSetState` via `onMutate` — value shows immediately, reverts on error.
- **Modal shell**: dialogs render through `src/components/ui/Modal.tsx`, which owns portal, backdrop, animation, z-layering (`base` `z-50` / `nested` `z-[60]` / `top` `z-[70]`), focus trap, `role="dialog"`, and Escape. Width/height classes are passed per-dialog via `panelClassName` (the shell supplies only the shared `bg`/`rounded-xl`/`shadow-2xl`/`border` base). A module-level stack (`useModalStack`) ensures only the topmost dialog reacts to Escape. Dialogs with bespoke close semantics opt out via `closeOnEscape` / `closeOnBackdrop` — see `DbOverviewModal` (nested-confirm suppression). A dialog that runs a long operation guards both props on its in-flight flag, so Escape or a backdrop click cannot dismiss it mid-run (`DpValuesModal`'s purge/dedupe/add popups use `layer="top"` plus `closeOnEscape={!purging}` and friends). Not migrated: the non-dismissible `batchProgress` overlay in `StateListModals.tsx` (no close affordance, must not trap focus). Inline Escape handlers inside a dialog must call `e.stopPropagation()` or the shell closes the whole dialog too. The object editor is not part of this shell at all — see "Object drawer" below.
- **Object editor surface**: the editor has two frames, chosen by `AppSettings.editorAsModal` (default `false`, i.e. the drawer). `ObjectDrawer` is the layout-column frame — it owns width (`AppSettings.drawerWidth`), the scoped Escape handler and the divider drag; `ObjectEditModal` is the pre-drawer full-screen dialog, rendered through the shared `ui/Modal` shell. `ObjectEditor` is the body and knows nothing about either frame. Both frames consume `useEditorSelection` (`src/components/editor/useEditorSelection.ts`), which owns the selection-following (`shownId` lags `selectedId` while a draft is dirty) and the discard-changes gate — the reason it's a shared hook rather than duplicated logic is that a second copy of the dirty gate would drift. One app-level instance of whichever frame is driven by `SelectionContext` (`selectedId` + `editorOpen`) — the pre-drawer code rendered the editor from three places (`App.tsx`, `StateListModals`, `StateTree`). `SelectionContext.editorSurface` resolves from `AppSettings.editorAsModal` but **freezes for the lifetime of an open editor** (re-resolves only while `editorOpen` is false) — every consumer that needs to know the surface (`App.tsx`, `Layout.tsx`, `StateList.tsx`, `panelSlotClasses`) reads `editorSurface`, never the raw setting, so flipping the setting mid-session does nothing until the editor is closed and reopened; this is deliberate, not a bug, because live-swapping the frame would unmount the dirty gate along with the draft. Four behaviours are drawer-only by nature and become no-ops on the dialog surface: pane-hiding (`panelSlotClasses()`), sidebar auto-collapse (`Layout.tsx`), ↑/↓ selection-follow (`nextArrowSelection()` in `StateListUtils.ts`), and taking layout space at all — the dialog is a portal overlay. In dual-pane mode the drawer takes the right slot and the inactive list is hidden through `panelSlotClasses()` rather than unmounted, so its column widths and scroll position survive. A tree folder node with no object still opens the editor, which synthesises a folder skeleton so saving materialises it.
- **Command registry**: `src/context/CommandContext.tsx` holds every palette-reachable action. Components register via `useRegisterCommands`, tagging panel-scoped commands with `panelId`. `StateList` reports focus (`onMouseDownCapture`/`onFocusCapture`), so `dispatch` runs the focused panel's copy. Commands are deduplicated by `id` for display. `useRegisterCommands` only re-registers when the id set changes, so command `run` closures must read live state rather than close over it — `StateList` routes every `run` through a per-render `cmdHandlersRef` for exactly this reason. Destructive actions are kept out of the palette list — a fuzzy match plus Enter is too short a path to data loss: delete-selected is not registered at all, and the table-layout reset is registered with `hidden: true` so only the SettingsModal "Danger zone" button reaches it via `findCommand`.
- **JSON export schema**: all five JSON export paths (`StateList` toolbar file/clipboard, `StateList` row context menu, `StateTree` subtree, `StateListModals` copy-as-JSON) go through `buildExportPayload()` in `src/utils/exportSchema.ts`. It emits every field of `IoBrokerObject` / `IoBrokerObjectCommon` in a fixed order, `null` for missing ones, keeps unknown fields behind the schema keys and drops the derived `enums`. Dynamic-key reads/writes use own-property checks plus `Object.defineProperty`, so an id or field named `__proto__` stays data. `importDatapoints()` runs the object through `stripNulls()` before the PUT, so the null placeholders never reach ioBroker and export → import is lossless. CSV export is unaffected.
- **Portals**: editable cell dropdowns (`cells/Editable*.tsx`) and `ui/ContextMenu.tsx` are portal-rendered and positioned via `getBoundingClientRect()` with boundary detection.
- **Batch editing**: checking rows in StateList reveals a batch bar (`StateListBatchBar` + `BatchComboControl`) for role, unit, room, function across all checked IDs.
- **Threshold highlighting**: `getThresholdStatus()` in `statelist/StateListUtils.ts` compares the value against `common.min`/`common.max` — value cell turns yellow (warn) or red (exceeded).
- **Dual-pane mode**: `AppSettings.panel2Open`; each pane keeps independent filter state in `localStorage` via `PanelContext`.
- **Virtual folder nodes**: StateList separator rows whose `item.prefix` has no `allObjects` entry and is deeper than 2 segments render italic at 40%/50% opacity with a tooltip. `VirtualFoldersModal` enumerates them by walking every ID's intermediate segments. Depth ≤ 2 (e.g. `alias`, `alias.0`) is excluded from both.
- **Backup before delete**: `AppSettings.dbBackupBeforeDelete` (default on) makes the five destructive DB actions (delete-all, 3-month purge, dedupe, orphan delete, single-row delete in `DpValuesModal`) download a JSON dump of the affected rows first; a failed export aborts the delete. Format logic lives IO-free in `src/api/dbBackup.ts`, the run in `src/hooks/useDbBackup.ts`. Export is capped at `DB_DUMP_MAX_ROWS` (5M) with an explicit user decision above it. A manual export (trigger `manual`, download icon in DbOverviewModal rows / DpValuesModal toolbar / OrphanValuesModal rows) uses the same path without deleting. Restore goes through `DbBackupModal` and writes with `INSERT IGNORE`, so re-running the same file is safe.
- **Papierkorb**: `AppSettings.trashEnabled` (default on) keeps deleted objects and deleted history rows in IndexedDB (`iobroker-explorer-trash`, stores `entries` + `payloads`) so `TrashModal` can restore them per entry. Logic is IO-free in `src/api/trash.ts`, storage in `src/api/trashStore.ts`, React in `src/hooks/useTrash.ts`. History payloads reuse the `Dump` format from `dbBackup.ts`, so `prepareRestore`/`runRestore` serve both the file and the trash path. Objects and history are two independent sinks next to the file download — **every enabled sink must succeed or the delete is aborted**. Eviction runs on app start (`sweep()` in `App.tsx`) and after every write (`trashRetentionDays`, `trashMaxMB`); an entry larger than the cap triggers an explicit user decision via `TrashCapDialog`, same as `DB_DUMP_MAX_ROWS`. Multi-row deletes go through `useDeleteObjectsMany` so the trash holds one entry per batch, not one per id. Every delete mutation variable carries an optional `permanent` flag that skips the trash write; the six object-delete confirmations offer it as an opt-out checkbox via `DeleteConfirmDialog` / `PermanentDeleteToggle` (both no-ops when `trashEnabled` is off), and the dialog wording comes from `utils/deleteWording.ts` so "permanently" is only claimed when it is true.
- Settings worth knowing: `includeIdPrefixes` (fetch only IDs with these prefixes — cuts payload on large installs), `showUnitInValue` (append `common.unit` in the Value column), `dragDropEnabled` (drag a row onto an `alias.0.*` target in the other pane to prefill CreateAliasModal; off by default because `draggable` adds click latency; dual-pane only), `editorAsModal` (drawer vs. full-screen dialog for the object editor, default `false` — see "Object editor surface" above).
- TypeScript strict mode with `noUnusedLocals` / `noUnusedParameters`.

### ioBroker Concepts
- **Aliases** (`alias.0.*`): `common.alias.id` points at the source; `common.alias.read/write` are optional JS conversion formulas (tested inline in AliasTab via `utils/aliasFormula.ts`). A reverse map `Map<targetId, aliasId[]>` feeds the alias column.
- **Enums** (`enum.rooms.*`, `enum.functions.*`): `common.members[]` lists member IDs; both are editable inline in the Room / Function columns.

### Key Components
Paths are relative to `src/components/`.

- **Table** — `statelist/StateList.tsx` (virtualized main table: sortable + resizable columns, column picker, per-column filters, context menu, batch bar, threshold highlighting), `StateListToolbar.tsx`, `StateRow.tsx`, `StateListBatchBar.tsx`, `StateListColumns.ts`, `StateListUtils.ts`
- **Tree / shell** — `StateTree.tsx` (always fed from `allObjects`), `Layout.tsx` (collapsible sidebar, drag-resize divider), `SearchBar.tsx`, `HostConnectedButton.tsx`, `PwaManager.tsx`
- **Object editor** — `editor/ObjectDrawer.tsx` (default frame: width, divider, scoped Escape) or `editor/ObjectEditModal.tsx` (opt-in full-screen dialog frame), both built on `editor/useEditorSelection.ts` (shared selection-following + dirty gate) → `editor/ObjectEditor.tsx` (body, frame-agnostic) with `tabs/`: `DetailsTab` (fields + live value + mini chart), `JsonTab`, `AliasTab` (separate read/write IDs, formula tester), `CustomTab` (`common.custom`), `ScriptsTab` (javascript.0 scripts referencing the ID), `SmartNameTab`, `HistoryTab`
- **Alias tooling** — `modals/CreateAliasModal`, `AutoCreateAliasModal` (batch aliases for all child states of a device/channel), `AliasReplaceModal` (find & replace across alias targets)
- **Datapoint ops** — `modals/NewDatapointModal`, `CopyDatapointModal`, `RenameDatapointModal`, `MoveDatapointModal`, `ImportDatapointsModal`, `ValueEditModal`, `MultiDeleteDialog`, `StateListModals.tsx`
- **History** — `modals/HistoryModal` (full-screen, up to 4 extra series, periodic comparison, stats, zoom/pan, PNG export) → `history/HistoryChart.tsx` (zoom/pan via `viewWindow`, comparison via `compareOffset`, delete functions)
- **Analysis** — `modals/OptimizeModal` (metadata quality scanner + inline batch fixes), `TreeStatsModal` (namespace stats, subtree delete, script index), `VirtualFoldersModal`, `DbOverviewModal` (sql.0 table overview with per-column filters) → `DpValuesModal`, `OrphanValuesModal` (scan for `ts_*` rows whose id is gone from `datapoints`; per-group delete with SQL preview), `TrashModal` (lists trash entries, per-row restore / JSON export / delete, fill bar, empty-trash), `TrashCapDialog` (the "too large for the trash" decision), `DbBackupModal` (restores a JSON dump of raw `ts_*` rows: file picker, per-series status ok/missing/blocked, batch insert via `INSERT IGNORE`, skip-and-report; opened from DbOverviewModal)
- **Misc** — `modals/EnumManagerModal`, `SettingsModal` (Connection / Display / Columns / Filters), `HelpModal`, `ConfirmDialog`
- **Command palette** — `ui/CommandPalette.tsx` (Ctrl+K palette over commands, datapoint IDs, and search tokens; fed by the command registry, matched via `utils/commandMatch.ts`)
- **UI primitives** — `ui/Modal` (shared dialog shell: portal, backdrop, focus trap, stacking, a11y), `ui/ContextMenu`, `IdSuggestInput`, `ColPicker`, `SortHeader`, `StyledCheckbox`, `Tooltip`, `ToastContainer`, `TsRangeFilterControl`, `TypeIcon`, `LanguageDropdown`
- **Editable cells** — `cells/Editable*.tsx` for Name, Role, Room, Function, Type, Unit, Value
