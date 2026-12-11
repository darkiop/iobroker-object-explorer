# Features

## Search & Filters

- Pattern search with wildcard support (e.g. `alias.0.*`, `javascript.0.*`)
- Full-text search across ID, name, description and alias targets
- Exact-match mode (no wildcard fuzziness)
- ID suggest mode: autocomplete for known IDs
- Filter-prefix suggestions: focusing the empty search field lists all available prefixes; `id:` offers object-ID value suggestions with auto-submit
- Type filter inside the pattern, e.g. `type:state`, `type:channel`
- Room and function filters extracted from the pattern
- Quick-filter buttons for common namespaces in the sidebar (configurable)
- Quick-filter buttons for every configured room
- Quick-filter buttons for every configured function
- Quick-filter buttons for object types
- History filter: only datapoints with active history recording
- SmartName filter: only datapoints with a configured smart-home name
- Dangling-alias filter: only `alias.0.*` entries whose target datapoint is missing
- All filters combinable; active filters highlighted, clearable individually or all at once
- Folder scoping: show datapoints below a tree path in the table
- Save & load filters: named filter sets persisted in localStorage
- Filter history: back/forward buttons next to the app title step through previously applied filters
- Filter state restored across sessions (pattern, page, all active filters)
- `defaultAliasFilterOnStartup`: first load defaults the pattern to `alias.0.*` (on by default)

## Object Tree (Sidebar)

- Hierarchical view of the ioBroker object structure (folder / device / channel / datapoint)
- Two display modes: adapter view (default) and path view
- Distinct icons per node type; history and SmartName indicators
- Object counter per namespace: configurable (off / states / objects / both)
- Expand / collapse the whole tree
- Collapsible sidebar with drag-resize (180–600 px), width persisted in localStorage
- Font size configurable independently of the table (small / normal / large / xl)
- Hover actions: scope, copy, new datapoint
- Right-click context menu: set as filter, select, copy ID, edit object, rename, move, replace alias target, auto-create aliases, delete datapoint

## Table

- Sort ascending / descending by clicking a column header
- Filter row directly below the headers (ID, name, room, function, role, value, unit)
- Timestamp range filter (from / to) for the timestamp column
- Icon columns (read-only, history, SmartName, alias) filterable by click
- Column widths draggable; double-click fits width to content
- Custom default, min and max widths configurable per column
- Columns toggleable via the column picker; selection persisted in localStorage
- All column widths persisted in localStorage; settings resettable
- Font size configurable (small / normal / large / xl)
- Row height density configurable (`rowHeight`, default comfortable)
- Description column toggleable
- Grouping by path prefix (optional collapse behavior), with a toggle for shortened vs. full group paths — the shorten toggle stays in the toolbar in the flat view too, disabled, so the button row does not shift when grouping is switched
- Toolbar view toggles (description, alias sub-rows, grouping, shorten paths) each keep one fixed icon in both states and are highlighted blue only while the setting deviates from its default, so an untouched toolbar is entirely unlit
- Alias sub-rows hideable (`hideAliasSubRows`)
- Object and object-type icons toggleable
- No pagination: all matching rows are rendered virtualized, with a row count below the table
- Color coding for values: boolean green/red, null values highlighted
- Room and function values colorized
- Threshold highlighting: value cell turns yellow (warn) or red (exceeded) when `common.min`/`common.max` is crossed
- Type colors in the ID column (by object type)
- Virtualized rendering via `@tanstack/react-virtual`

## Row Actions & Context Menu

- Clicking a row opens the object editor — a resizable drawer on the right by default (table stays visible), or a full-screen dialog if "Open the object editor as a dialog" is enabled in Settings → General, or always in dual-pane mode
- Double-clicking a value opens the ValueEditModal (focused value editor)
- Right-click context menu: copy ID / name / value, show history, set as filter, edit room/function, edit object, copy datapoint, rename, move, create alias, replace alias target (`alias.*` only), open in other panel, delete datapoint
- Right-click a folder/device/channel group row: copy path, set as filter, expand/collapse, select/deselect all, auto-create aliases, replace alias target (`alias.*` groups only), open in other panel, optimize, delete all in group
- Hovering the ID cell reveals copy ID, rename, move, delete and edit-object icons — rename/move open their dialogs directly, without going through the context menu or object editor
- Clicking an alias's Source/Target sub-row link searches the table for that id (single-pane), or — in dual-pane mode — sets the *other* panel's ID column filter to it and switches focus there, leaving the panel you clicked in untouched
- Inline editing of name, role, unit, type and value directly in the table
- Inline editing of room and function with enum assignment (portal dropdown)
- All seven inline cell editors (name, role, unit, type, value, room, function) lock — read-only, pencils hidden — while the object editor drawer is open for that row's table; the value cell's boolean switch/trigger button and the batch bar keep working
- Multi-select via checkbox → batch delete and batch edit (role, unit, room, function)
- Single delete with confirmation dialog

## Value Editor (ValueEditModal)

- Opens on double-click of a value cell
- Type-aware input with automatic conversion (number, boolean, string)
- Ack flag settable
- Force-write option (also for read-only datapoints)
- Numeric values validated against `common.min`/`common.max` — out-of-range input shows an inline error and blocks saving instead of clamping
- JSON syntax highlighting for JSON values
- HTML preview for HTML content

## Object Editor (ObjectEditor)

- Opens via row click, right-click → "Edit object", the tree's folder pencil / context menu, or the palette command "Toggle object editor"
- Two surfaces, resolved from Settings → General → "Open the object editor as a dialog" (off by default) **or** dual-pane view — either being on selects the dialog:
  - **Drawer** (default, single-pane only): a **resizable column on the right** — the table stays visible next to it. Divider drags the width (25–70%), double-click resets to 40%, width remembered. With it open, ↑/↓ in the table moves the selection and the drawer follows immediately. Below 768 px viewport width it takes the full content width and the list hides. The sidebar auto-collapses while it's open (restored on close, unless toggled manually in between). The row's own inline cell editors (name, role, unit, type, value, room, function) lock read-only while it's open — see Row Actions above
  - **Dialog** (opt-in via the setting, or forced by dual-pane view): the pre-drawer full-screen overlay. The table stays behind it and is not reachable — ↑/↓ only move the focus ring, no pane is hidden in dual-pane mode, and the sidebar does not auto-collapse
  - **Dual-pane view always forces the dialog**, regardless of the setting — two lists plus a drawer would leave nothing usable of either
  - The chosen surface is **frozen for the lifetime of an open editor** — flipping the setting, or toggling dual-pane view, takes effect only the next time the editor opens, never mid-session. Opening the drawer in single-pane mode and then turning dual-pane on keeps the drawer mounted until it's closed, so an in-progress edit isn't dropped
- Escape closes the editor on either surface (confirms first if there are unsaved changes); Escape in the table (not focused in a filter input) clears every column filter set in that pane's header, on top of the focus ring it already cleared. A filter input focused directly (currently ID/name) clears just that field on Escape
- The object's description is shown read-only as a muted subtitle under the id in the header, on both surfaces, so it's readable on every tab and not just on Details: plain text with line breaks kept, a multilingual `desc` resolved through the UI language, a long one scrolling inside a capped height, and nothing rendered at all when there is no description. The editable field stays on the Details tab
- **Details** tab: metadata (name, type, role, unit, min/max, read/write), live value with ack/quality/timestamp, value controls (switch, button, number, text, boolean); fields save individually as you leave them
- Expert mode: free-form input field with automatic type conversion
- Number inputs validated against `common.min`/`common.max`, in both the number control and the expert control
- **History** tab: own tab with the chart, shown only when history is configured (sql.0)
- **JSON** tab: full JSON view with raw editor, line-number gutter and syntax-error display; saved via PUT. A parse error marks its line in the gutter red. Indentation keys: Tab indents (a multi-line selection indents every line), Shift+Tab dedents, Enter keeps the current indent and opens a block between a `{}`/`[]` pair; Ctrl+Z still undoes step by step. Shift+Tab with nothing left to remove moves focus out of the editor instead, so the keyboard is never trapped
- **Alias** tab: set or clear target ID, read and write formulas; separate read/write IDs
- **Custom** tab: adapter-specific settings (`common.custom`)
- **States** tab: edits `common.states`, the value→label map for an enumerated datapoint, as rows of value + label (add/delete) with a read-only marker on the row matching the live value; only shown for a `state` object whose `common.type` is `number` or `string`. An "Edit as JSON" toggle swaps the rows for a textarea of the same map for pasting a whole enum; reads all three encodings ioBroker accepts (object, array, `"0:off;1:on"` string) and always saves the object form — an empty list removes `common.states` entirely
- **SmartName** tab: smart-home name configuration
- **Usage** tab: everything the app can see referencing the current datapoint — incoming alias references, `common.custom` mentions on other objects, and javascript.0 scripts (text-match search, so false positives are possible for the custom and script sections; VIS views, Node-RED flows, and Blockly are not visible through the REST API and are not covered)
- Saving on JSON / Alias / States / Custom / SmartName shows a "Saved" toast and keeps the editor open; renaming or moving follows the object to its new id instead of closing it
- Delete datapoint directly from the editor, which then closes

## Creating & Managing Datapoints

- New datapoint: ID, name, type, role, unit, initial value, min/max, read/write; ID pre-filled from the active search path
- Device type template (optional, when creating a `device` or `channel`): pick one of 37 ioBroker device types derived from `iobroker.type-detector` and create its states in one submit — per-state checkboxes with the required ones pre-checked, inline-editable ID segments, ids that already exist marked and skipped, and a per-id result report with a retry for the failures
- Copy datapoint: new ID and name pre-filled; copies type, role, unit, read/write, min/max, description, states mapping
- Rename datapoint: dialog with a new ID (POST + DELETE)
- Move datapoint: path change with validation
- Create alias: suggests `alias.0.<source-id>`; carries over name, type, role, unit, read/write, min/max/step, states and description from the source
- Replace alias target (AliasReplaceModal): find & replace across all alias read/write targets with preview
- Auto-create aliases (AutoCreateAliasModal): create `alias.0.*` entries in one go, assigning room/function directly — for all state children of a device from the context menus, or for exactly the checked rows from the Auto Alias toolbar button (base path = their common ancestor)
- Drag & drop (opt-in, off by default): drag a row, group header, or tree folder onto another one — dropping a non-alias datapoint on `alias.0.*` opens Create Alias pre-filled; any other drop opens Move or Copy pre-filled with the target instead, per a setting (holding Ctrl/Cmd on drop flips it for that drop). Works within one panel, onto the sidebar tree, or across panes in dual-pane view. Each of the three dialogs has an optional auto-confirm that submits immediately, falling back to the dialog on invalid/failed submission with a success toast offering an Edit shortcut

## Virtual Folders (VirtualFoldersModal)

- Lists intermediate folder paths that have no real ioBroker object behind them
- Filter input (defaults to `alias.0.`); per-row filter button sets the table ID filter
- Such separator rows are styled italic and dimmed in the table, with a tooltip
- Paths of depth ≤ 2 (e.g. `alias`, `alias.0`) are excluded

## Enum Manager

- Manages rooms (`enum.rooms.*`) and functions (`enum.functions.*`) in one modal
- Create new enum entries, rename or delete existing ones
- Show and remove members per enum
- Confirmation dialog before deleting

## Namespace Statistics (TreeStatsModal)

- Overview of all namespaces with object / state / history / SmartName / alias counters
- Sortable by every column
- Bar visualization of the relative share
- Click a namespace → set it directly as the scope filter
- Delete a whole namespace (subtree) with confirmation
- Script analysis: which datapoints are used by javascript.0 scripts
- Colorized IDs and columns, matching the table

## Import / Export

- Export: filtered datapoint list as CSV or JSON (ID-keyed object)
- JSON export always contains the full field schema — fields the object doesn't have are written as `null`, so the structure is complete and can be filled in by hand
- CSV export stays nine flat columns (`id`, `name`, `type`, `role`, `unit`, `room`, `function`, `read`, `write`) for Excel/Sheets — no nested values, but it does resolve room and function, which the JSON doesn't carry. JSON is the lossless, re-importable format; there is no CSV import
- Copy the filtered list as JSON to the clipboard
- Import: JSON editor with syntax highlighting, file upload via button or drag & drop
- Import ignores `null` fields, so an export file round-trips without writing empty values into ioBroker

## History Chart

> Only the **`sql.0` adapter** is currently supported.

- Range presets: 1 h, 6 h, 24 h, 7 d, 30 d, 1 year; manual datetime picker
- Chart types: line, area, bar
- Aggregation: none / average / min+max / min / max
- Stats panel: min / max / avg / last value as badges above the chart
- Multi-datapoint comparison: several history-capable states on one time axis
- Periodic comparison: overlay the current range with the same range of the previous week
- Zoom & pan: mouse-wheel zoom on the time axis plus drag-to-pan
- Chart export as PNG
- Delete a single value (click mode), delete a time range, delete all history (each with confirmation)
- Table view with a per-row delete icon
- Recharts is lazy-loaded, keeping it out of the initial bundle

## Database Overview (sql.0)

- **DbOverviewModal**: lists all datapoints stored in the sql.0 database via `getDpOverview`, independent of the current history configuration
- Header stats: approximate total value rows and DB size via `information_schema` (instant, no full-table COUNT)
- Per-row value count on demand (type-specific indexed query); "Count and sort desc" counts all shown rows and sorts by count
- Per-column filter row: text columns match the formatted cell value, the status column uses a select over the four `DpStatus` values, epoch columns offer relative age buckets
- Rename the DB name via raw query (`UPDATE datapoints`) — history preserved, object untouched; existing target names rejected, quotes escaped
- Per row: clear all stored values (datapoint row stays) or remove the datapoint from the database entirely (all value tables + the `datapoints` row), each with confirmation
- Refresh button: re-reads the overview and drops the cached on-demand row counts
- Numeric DB id column, sortable columns, type column colored via `getTypeColor`
- "Copy SQL" button in both DB modals (`buildDpValuesSql` / `buildDpOverviewSql`)
- Per-row chart button opens the history modal on top of the DB modal

### Stored Values (DpValuesModal)

- Paginated per-datapoint value view: edit and delete rows, insert rows, timestamp range filter, raw-ts toggle
- Header badges: total row count and oldest timestamp, via a single indexed `getDpValueSpan()` query
- Deduplicate consecutive duplicate values
- Purge values older than three months ("> 3M"), with the exact affected row count previewed before the irreversible delete
- Chart button in the header

### Orphan Values (OrphanValuesModal)

- Scans for `ts_*` value rows whose numeric id no longer exists in `datapoints`
- Runs automatically when the modal opens (probes the id gaps in `datapoints` instead of a full table scan); the button rescans, e.g. after deleting a group
- Per-group export and delete with SQL preview

### Backup & Restore (DbBackupModal)

- "Back up database values before deleting" (Settings → General, on by default) downloads a JSON dump of the affected rows before delete-all, the 3-month purge, dedupe, orphan delete and deleting a single row in DpValuesModal; a failed export aborts the delete
- Manual JSON export without deleting: per row in the overview, per group in the orphan view, and for the active timestamp filter in the stored-values view
- Restore from a dump: every series is classified against the live `datapoints` table as ok / missing / blocked, only ok is preselected, and writes use `INSERT IGNORE` so re-running the same file is safe

### Papierkorb

Gelöschte Objekte (Kontextmenü, Multi-Delete, Objekt-Editor, Subtree-Delete, Enum-Manager) und gelöschte History-Zeilen (Delete-all, 3-Monats-Purge, Dedupe, Orphan-Delete, Einzelzeile im DpValuesModal) landen in einem Papierkorb im Browser (IndexedDB). Das `TrashModal` — Overflow-Menü „Weitere Werkzeuge" oder Ctrl+K → *Papierkorb* — listet die Einträge und stellt sie per Zeile wieder her.

Einstellungen: `trashEnabled` (Standard an), `trashRetentionDays` (30), `trashMaxMB` (200). Der Datei-Download vor DB-Löschungen (`dbBackupBeforeDelete`) bleibt davon unabhängig. Jede aktivierte Senke muss erfolgreich schreiben, sonst wird nicht gelöscht.

Die Löschdialoge (Zeile, Gruppe, Multi-Delete, Baum-Subtree, Objekt-Editor, TreeStatsModal) sagen jetzt, was tatsächlich passiert („wandert in den Papierkorb" statt „unwiderruflich") und bieten eine Checkbox **Unwiderruflich löschen (ohne Papierkorb)** — Standard aus, also immer Papierkorb. Bei `trashEnabled: false` verschwindet die Checkbox und der Text nennt die Löschung wieder unwiderruflich.

Grenzen: Objekt zuerst wiederherstellen, dann die History — ohne Datenpunkt in `datapoints` meldet der History-Restore `missing`. Orphan-Serien, deren numerische ID neu vergeben wurde, sind `blocked`.

## Metadata Optimization (OptimizeModal)

- Quality scanner: checks all visible datapoints for missing metadata (room, function, role, name, description, unit, min/max, type, SmartName)
- Individual checks toggleable; scope narrowable to a namespace
- Issues fixable inline per datapoint (input fields directly in the table row)
- Batch fix for all flagged datapoints at once
- Direct link to the object editor for deeper editing
- Colorized IDs, matching the table

## Dual-Pane Mode

- Two independent panels side by side (table + tree), toggled in the settings
- Each panel has its own search filter, tree navigation and column settings
- The sidebar's search box always controls whichever panel is currently active (click a panel to activate it) — each panel's own toolbar also shows its search pattern as a small chip (with a ✕ to clear it) whenever one is set, so you can see (and clear) either panel's search without switching to it first
- Drag & drop between the two panes works the same as everywhere else — see "Creating & Managing Datapoints" above; it is not limited to dual-pane
- "Open in other panel" action in the context menu (row or group), available even in single-pane — it turns dual-pane on first
- Clicking an alias's Source/Target sub-row link sets the *other* panel's ID column filter while dual-pane is on — see "Row Actions & Context Menu" under Table above
- Opening the object editor while dual-pane is on always uses the full-screen dialog — an overlay that touches neither panel — regardless of the "Open the object editor as a dialog" setting, since two lists plus a drawer would leave nothing usable of either. If the drawer was already open before dual-pane was turned on, it stays open (taking the right slot, hiding the other panel) until it's closed

## Realtime Transport

- **Socket.io** (default): connects to the `socketio` adapter (default port 8084, socket.io-client v2); live updates for state values and objects without polling
  - Diff-based resubscribe: on filter change only new/dropped patterns are (un)subscribed — running subscriptions are not interrupted
  - Ack-based error handling: failed subscribes are retried once after 5 s
- **Long polling** (fallback): REST API `/states/subscribe`; activates automatically when Socket.io is unreachable
- Automatic fallback: if the Socket.io adapter does not answer, the app activates long polling in parallel and shows the effective transport in the status badge
- Connection status in the header (`HostConnectedButton`): wifi icon (REST), zap/radio badge (Socket.io / long polling) with colored status; amber marker when the fallback is active
- Realtime transport setting: Socket.io host/port configurable per saved connection; switchable without a page reload (only a changed REST host triggers a reload)
- **Pause mode**: the header play/pause button halts the object poll, the state-value poll and both push transports. Ephemeral — resets to running on reload; resuming refetches everything immediately. An amber viewport ring and a "Paused" badge signal the state.

## Object Cache (IndexedDB)

- Large `/objects` bulk payloads are cached in IndexedDB
- Two-phase loading: phase 1 fetches `type=state` immediately (fast, fills the table); phase 2 loads all types in parallel (full object map for tree + enums)
- Cache expiry: configurable by number of reloads (`objectsCacheReloads`: off / 5 / 10 / 20 / 50) and by time (`objectsCacheTTL`: off / 1h / 6h / 24h / 7d); whichever triggers first forces a refetch
- The manual refresh button always bypasses both and fetches fresh
- `includeIdPrefixes`: when configured, only objects with the given ID prefixes are loaded — reduces payload on large ioBroker installs (enums are always fetched)

## Progressive Web App (PWA)

- Installable as a standalone app: a download button appears in the header on browsers that support `beforeinstallprompt` (hidden on narrow screens)
- Works offline — the UI shell is precached, and the last-fetched objects and state values stay readable; writes need a connection
- Object and state requests use a `NetworkFirst` cache with a 3 s network timeout, so an online client always sees live data
- Automatic update check: when a new version is deployed, a toast offers a reload
- One-off "ready for offline use" notification once precaching completes
- Both PWA notifications follow the UI language (EN/DE)

## Settings (SettingsModal)

- **Connections**: manage multiple saved ioBroker instances (name, REST host, Socket.io host, admin port, realtime transport per connection), each with its own connectivity test; switch instantly from a row button or the header's connection dropdown. A single legacy host is auto-migrated into one "Default" connection on first load. Also holds the object-cache settings that apply regardless of instance count: auto-refresh, cache reuse (reloads + TTL), load-only-visible-rows, value fetch limit
- **General**: language (DE/EN), date format (DE/US/ISO), theme, font size (table + tree), toolbar labels, header button visibility (expert-mode wrench, admin link), object editor as a dialog (`editorAsModal`, off by default — switches from the resizable drawer to the full-screen dialog; no visible effect with dual-pane on, which forces the dialog either way), default alias filter on startup
- **Drag & Drop**: enable drag & drop (`dragDropEnabled`, off by default), choose move or copy for the non-alias-creating branch (`dragDropMode`), and separate auto-confirm toggles for the alias dialog (`dragDropAutoConfirmAlias`) and the move/copy dialog (`dragDropAutoConfirmMove`)
- **StateList**: row height, visible columns, custom column widths, group-by-path, description-under-name, object/type icons, group-expand animation, hide alias sub-rows, show unit / ack / type in the value column (`showUnitInValue`, `showAckInValue`, `showTypeInValue`) — each independent of the standalone Unit / Ack / Type column, "Reset table layout" in a danger zone
- **StateTree**: tree node count badge (off / objects / states / both)
- **Database**: back up database values before deleting (`dbBackupBeforeDelete`, on by default), keep deleted data in the trash (`trashEnabled`, on by default) with retention (`trashRetentionDays`) and size cap (`trashMaxMB`), database-modal warning banner toggle
- **Quick Search**: configurable quick-search buttons (custom ID patterns)
- **Namespaces**: ID prefix filter (`includeIdPrefixes`) restricting which objects are fetched at all
- Changes live in a settings draft — applied on "Save"; a few toggles (expertMode, toolbarLabels, groupByPath) save immediately; a connection's own edit form has its own Save, independent of the modal's

## UI & General

- 7 themes: Light, Dark, Abyss, Abyss Pro (navy-black), Catppuccin Frappé, Catppuccin Macchiato, Catppuccin Mocha; switched by click in the header, persisted in localStorage
- German and English (switchable in the header)
- Responsive layout; sidebar collapsible for more table width
- Fullscreen mode
- Toast notifications for actions and errors
- Keyboard shortcuts overview (modal)
- In-app help modal covering all feature areas, including a "Database (sql.0)" section
- Local storage clearable (reset all persisted settings)
- Multiple ioBroker instances configurable directly in the browser: Server-icon dropdown in the header lists saved connections and switches on click; add/edit/test/delete them in Settings → Connections. A legacy single host is auto-migrated into one connection; each connection's host/transport persists in localStorage
- Auto-refresh for objects: configurable (off / 30s / 1min / 5min / 10min)
- ioBroker admin port configurable (default 8081) for direct admin links
- Include script IDs: analyze javascript.0 scripts for the datapoints they use
- Docker-compatible: `nginx.conf` proxies the REST API and Socket.io; runtime config via `window.__CONFIG__.ioBrokerHost` from environment variables
