# ioBroker Object Explorer

![alt text](demo.gif)

A React dashboard for browsing, managing, and monitoring ioBroker datapoints.

---

## Getting Started

```bash
npm install
npm run dev        # Dev server on port 5173
```

**Prerequisites:** ioBroker with an active [REST API adapter](https://github.com/ioBroker/ioBroker.rest-api) (port `8093`) with CORS enabled. For history data, only the **`sql.0` adapter** is currently supported.

> **⚠️ No auth support:** Neither the REST API nor the optional Socket.io realtime transport currently support authentication (login/token). Only use this dashboard against ioBroker instances reachable solely from a trusted network — do not expose the REST API or Socket.io adapter to the internet.

The ioBroker address can be configured in the browser via **Settings → Connections**: edit the connection's `host:port` and use "Test" to probe it, then Save (saved in `localStorage`; saving a changed host on the active connection reloads the page). Multiple ioBroker instances can be saved and switched between — see [Settings Modal](#settings-modal). The browser connects directly to the ioBroker REST API (no server-side proxy required).

**Dev server configuration:** Copy `.env.local.example` to `.env.local` and set `VITE_IOBROKER_TARGET`. The Vite dev server proxies `/api` to this address as a fallback when no host is set in the browser.

---

## Docker

The Nginx container proxies `/api` to the ioBroker REST API. `IOBROKER_HOST` is **required** — the container exits on startup if the variable is missing. The entrypoint generates `/config.js` with `window.__CONFIG__`, used as the initial host value in the browser (auto-wrapped into a "Default" saved connection on first load). The host can be changed at any time via Settings → Connections (saved in localStorage).

### docker-compose (recommended)

Copy `docker-compose.yml.example` to `docker-compose.yml`, set your ioBroker IP, then start:

```bash
cp docker-compose.yml.example docker-compose.yml
# edit docker-compose.yml and set IOBROKER_HOST
docker compose up -d --build
```

`docker-compose.yml`:

```yaml
services:
  iobroker-object-explorer:
    container_name: iobroker-object-explorer
    build: .
    ports:
      - "8080:80"
    environment:
      IOBROKER_HOST: 10.4.0.33   # Required — IP of your ioBroker instance
      IOBROKER_PORT: 8093         # Optional, default: 8093
    restart: unless-stopped
```

After the first build, subsequent restarts only need:

```bash
docker compose up -d
```

To rebuild after a code change:

```bash
docker compose up -d --build
```

### Manual docker run

```bash
docker build -t iobroker-object-explorer .
docker run -p 8080:80 \
  -e IOBROKER_HOST=<ip> \
  -e IOBROKER_PORT=8093 \
  iobroker-object-explorer
```

The app is then reachable at `http://localhost:8080`.

---

## Features

### UI Overview

```
┌───────────────────────────────────────────────────────────────────────────────┐
│ Header                                                                        │
│  logo · back/forward · reset filters · connection · theme ·                   │
│  dual-pane toggle · settings · help · fullscreen                              │
├─────────────────────┬─────────────────────────────────────────────────────────┤
│ StateTree           │ Toolbar                                                 │
│ (Sidebar)           │   New · Export · Import · Enums ·                       │
│                     │   Statistics · Optimize · Database · Columns            │
│                     ├─────────────────────────────────────────────────────────┤
│ folder              │ SearchBar                                               │
│  └ device           │   pattern · quick/saved filters ·                       │
│     └ channel       │   history/SmartName/alias badges                        │
│        └ state      │                                                         │
│                     ├─────────────────────────────────────────────────────────┤
│                     │ StateList (virtualized table)                           │
│                     │  StateRow | StateRow | StateRow | ...                   │
│                     │  click/right-click row -> ObjectDrawer (right column)   │
│                     ├─────────────────────────────────────────────────────────┤
│                     │ BatchComboControl bar (rows checked)                    │
│                     ├─────────────────────────────────────────────────────────┤
│                     │ Row count footer                                        │
└─────────────────────┴─────────────────────────────────────────────────────────┘
```

Resizable drag handle sits between **StateTree** sidebar and main content. In **dual-pane mode** (`Columns2` icon) the right side renders a second independent `Toolbar + SearchBar + StateList` stack side by side. With the default drawer surface, opening the object editor takes over that right slot instead — see [Object Editor](#object-editor-objecteditor).

| Area | Component | Notes |
|---|---|---|
| Header | `Layout.tsx` | App-wide controls, always visible |
| Sidebar | `StateTree.tsx` | Hierarchical object tree, collapsible/resizable |
| Toolbar | `StateListToolbar.tsx` | Bulk actions + column controls |
| Search bar | inside `StateList.tsx` | Pattern input, quick/saved filters |
| Table | `StateList.tsx` + `StateRow.tsx` | Virtualized rows, sortable/resizable columns |
| Batch bar | `BatchComboControl.tsx` | Appears when rows are checked |
| Object editor | `editor/ObjectDrawer.tsx` or `editor/ObjectEditModal.tsx` + `editor/ObjectEditor.tsx` | Resizable drawer on the right (default) or a full-screen dialog (opt-in setting); opens on row click / right-click |

---

### Layout & Navigation

- **Collapsible sidebar**: header button toggles the sidebar open/closed (CSS transition); state persisted in `localStorage`
- **Drag-resize**: divider between sidebar and main area is draggable (180–600 px); width persisted in `localStorage`
- **Fullscreen mode**: Maximize/Minimize button in header; press ESC to exit
- **Theme**: Light / Dark / Abyss / Abyss Pro / Catppuccin Frappé / Macchiato / Mocha — switchable in Settings, saved in `localStorage`
- **Language toggle**: EN/DE selector in Settings → General, saved in settings
- **Filter history navigation**: Back / Forward arrow buttons in the header (next to the app title) navigate through the history of applied search filters — works like browser back/forward for filter state
- **Expert mode toggle**: Wrench icon in the header (left of Settings); amber when active. Hideable via Settings → General → "Expert mode button in header" (expert mode itself stays togglable from Settings either way)
- **ioBroker Admin link**: external-link icon in the header opens ioBroker Admin on the configured admin port; hideable via Settings → General → "ioBroker Admin link in header"
- **Saved filters**: frequently used filter combinations can be named and saved; accessible via the bookmark icon in the search bar; persisted to `localStorage`
- **Multiple connections**: Server-icon dropdown in the header (left of the connection status badge) lists every saved ioBroker instance, checkmarks the active one, and switches on click — no confirmation dialog. Only rendered once at least one connection is saved (always true after first load, see below). "Manage connections..." at the bottom opens Settings → Connections — see [Settings Modal](#settings-modal)
- **Connection status**: host badge in the header (left of the version number) shows connected/disconnected + the active connection's host; it's read-only display now — manage hosts in Settings → Connections

---

### Dual-Pane View

Toggle with the **Columns2** icon in the header. Shows two independent datapoint tables side by side — like a dual-pane file manager (FreeCommander style).

- **Active panel**: click a panel to activate it (blue top border); the sidebar search and tree navigation always target the active panel
- **Search pattern chip**: each panel's toolbar shows its own search pattern as a small chip (with a ✕ to clear it) whenever one is set — since the sidebar search box only ever shows the active panel's pattern, this is how you see (and clear) the other panel's search without switching to it
- **Tab** key (outside an input field) switches the active panel
- **Independent per panel**: search pattern, column filters, tree scope, visible columns, flat/grouped view — all saved independently in `localStorage`
- **Reduced default columns** in dual-pane: ID, Room, Function, Type, Role, Value, Unit (to save horizontal space); each panel's column selection is saved independently
- **Stretch to 100%** is automatically triggered when dual-pane is closed
- **Cross-panel**: right-click a row, or a folder/device/channel group row → **"Open in other panel"** navigates the other panel to that namespace; if dual-pane is off, it turns dual-pane on first
- **Cross-panel alias links**: with dual-pane on, clicking an alias's Source/Target sub-row link (see [Row Actions](#row-actions)) sets the *other* panel's ID column filter to that id and switches focus there, instead of searching the panel you clicked in — the panel you clicked stays exactly as it was, filter and all
- **Drag & drop** (opt-in) also works between the two panes — it is not limited to dual-pane, see [Drag & drop](#drag--drop)
- **Reset Filters** button resets both panels simultaneously
- **Hidden column tooltips**: when columns are hidden (e.g. Name, Ack, Timestamp), their values appear highlighted in blue at the top of the row hover tooltip
- **Object editor always opens as a dialog in dual-pane mode**: two lists plus a drawer would leave nothing usable of either, so `editorSurface` resolves to the dialog regardless of the "Open the object editor as a dialog" setting — the editor is a portal overlay and both panels stay exactly as they were underneath it. Exception: if the drawer was already open in single-pane mode when you turn dual-pane on, it stays open (taking the right slot, hiding the other panel) until you close it — the surface only re-resolves the next time the editor opens, so an in-progress edit is never dropped by the layout change

---

### Search & Filter

- **Pattern search** with wildcard support (e.g. `alias.0.*`, `0_userdata.0.*`)
- **Enum filter syntax**: add `room:"Living Room"` or `function:"Lights"` to the search pattern to filter by room or function
- **Quick search buttons** for frequently used namespaces in the sidebar
- **Configurable extra quick searches**: additional buttons can be added in Settings
- Empty input matches all objects (`*`)
- **History filter**: shows only datapoints with active history recording (badge with match count)
- **SmartName filter**: shows only datapoints with a configured SmartHome name (badge with match count)
- **Dangling Aliases filter**: shows only `alias.0.*` objects whose target datapoint no longer exists; count badge shows total affected — combine with bulk delete to clean up stale aliases
- Filters can be combined

---

### Object Tree (Sidebar)

- Hierarchical view of the ioBroker object structure (folder / device / channel / datapoint)
- Node types with distinct icons: folder (yellow), device (light blue), channel (indigo), datapoint without history (green), datapoint with history (blue)
- **SmartName indicator**: microphone icon on datapoints with a configured SmartName
- **Magnifier icon** on folders: sets the folder path as search filter and fully expands the tree
- **Copy icon**: copies the ID or pattern (e.g. `folder.*`) to clipboard with visual feedback
- **Expand / Collapse all**: buttons in the sidebar toolbar
- Responds live to history and SmartName filters
- **Right-click context menu**: copy ID, set as filter (datapoint nodes: sets the table's ID column filter, same as the table's own "Set as filter" — not the search pattern, unlike the folder magnifier icon above), edit object, rename, move, delete datapoint; on device/channel nodes: **"Auto-create aliases…"**; on `alias.*` nodes: **"Find & Replace in targets…"**

---

### Datapoint Table

#### Columns

| Column | Description |
|--------|-------------|
| **Checkbox** | Multi-select for bulk actions; show/hide via column picker (default: visible) |
| **+** | Button to create new datapoints (first column, always visible) |
| Write-protected | Lock icon for read-only datapoints |
| History | Clickable history icon — opens the History modal directly |
| SmartName | Microphone icon with SmartName value tooltip |
| Alias | Amber link icon when an alias points to this datapoint; multiple aliases show a count badge; clickable (opens the object editor's Alias tab for this row) |
| ID | Monospace; copy button on hover |
| Name | Inline-editable via pencil icon |
| Room | Derived from `enum.rooms.*`; editable on click (dropdown with all available rooms) |
| Function | Derived from `enum.functions.*`; editable on click (dropdown with all available functions) |
| Role | Inline-editable with autocomplete (portal dropdown) |
| Type | `common.type` (state/number/string/boolean/...); inline-editable dropdown |
| Value | Left-aligned; truncated to 20 chars (tooltip shows full value). Inline indicators: green ▲ / red ▼ trend arrow when a numeric value rose/fell since the last refresh; ⚠ triangle when the value is near (yellow) or outside (red) the `min`/`max` range; pencil (on hover) opens the value editor. Booleans show green (true) / red (false), `null` is greyed out. Editable datapoints with role `switch` render a toggle, role `button` a ⚡ trigger button (non-expert mode); `url` values render as clickable links |
| Unit | Unit of the value; inline-editable dropdown with autocomplete |
| Ack | Green (acknowledged) / yellow (unacknowledged) dot |
| Last Update | Timestamp `DD.MM.YYYY HH:MM:SS` |
| **Delete** | Trash icon with confirmation dialog (last column, always visible) |

All data columns (except + and Delete) can be toggled via the **column picker dropdown**. The selection is saved in `localStorage`.

Name, Room, Function, Role, Type, Value, and Unit are the seven inline-editable cells; **while the object editor drawer is open they lock** — pencil icons hide and clicks do nothing, since the drawer is already editing that row. The Value column's boolean switch and its ⚡ trigger button are exempt (they actuate the datapoint, not an editor), and the batch bar for checked rows is unaffected. Locking applies to the drawer surface only — with the dialog surface the table sits behind the overlay and is unreachable regardless. See [Object Editor](#object-editor-objecteditor).

#### Column Management

- **Resize columns**: drag the right edge of a column header (minimum 40 px)
- **Auto-fit**: double-click the column edge to fit to content
- **Stretch to 100%**: expands all content columns to fill the available container width; indicator columns keep their fixed width
- **Reset settings**: restores default widths, visibility, and filters — the button lives in **Settings → Danger zone**, not in the table toolbar
- Column widths are saved in `localStorage`

#### Sorting & Filtering

- Click a column header to sort ascending or descending (arrow indicator)
- **Column filter row** directly below headers: free-text filter for ID, Name, Room, Function, Role, Value, and Unit
- Icon columns (Write-protected, History, SmartName, Alias) filter by click toggle
- Active filters are highlighted with a blue border; clearable individually via X or all at once via the toolbar

#### Row Actions

- **Click row**: opens the object editor with live value, object metadata, and edit controls. By default it's a resizable drawer on the right — the table stays visible and ↑/↓ moves the selection with the drawer following immediately, though the row's own inline cell editors lock while the drawer is open (see the column table above). With the opt-in dialog surface (Settings → General), or whenever dual-pane view is on, it opens as a full-screen dialog instead and the table is not reachable while it's open
- **Right-click row**: opens context menu (see below)
- **History icon**: opens the History modal directly
- **Copy ID icon** (ID cell, on hover): copies the ID to clipboard with visual feedback
- **Rename icon** (ID cell, on hover): opens RenameDatapointModal directly, without going through the object editor
- **Move icon** (ID cell, on hover): opens MoveDatapointModal directly, without going through the object editor
- **Delete icon** (far right): shows confirmation dialog before irreversible deletion
- **Checkbox**: multi-select for bulk delete
- **Alias Source/Target sub-row link** (when alias sub-rows aren't hidden — see "Hide alias sub-rows" toggle): click the source or target id shown beneath an alias/aliased row to search the table for that id. In dual-pane view, this instead sets the *other* panel's ID column filter to that id and switches focus there — see [Dual-Pane View](#dual-pane-view)

#### Right-click Context Menu (Table)

| Entry | Action |
|-------|--------|
| Copy ID | Copy ID to clipboard |
| Copy name | Copy display name to clipboard |
| Copy value | Copy current value to clipboard |
| Show history | Open History modal |
| Set as filter | Set ID as the ID column filter |
| Set as filter & Optimize… | Set ID as filter and immediately open OptimizeModal for that path |
| Edit room | Open room dropdown directly |
| Edit function | Open function dropdown directly |
| Edit value | Open ValueEditModal |
| Edit object | Open the object editor (Details / JSON / Alias / Custom Settings) — drawer or dialog, per Settings → General |
| Open in other panel | Navigate the other panel to this datapoint's namespace; turns dual-pane on first if it's off |
| Copy datapoint | Open copy dialog |
| Rename datapoint | Open rename dialog |
| Move datapoint | Open move dialog |
| Create alias | Open alias dialog (non-`alias.0.*` datapoints only) |
| Find & Replace in targets… | Open Find & Replace in Alias Targets, pre-filled with this alias's target (`alias.*` datapoints only) |
| Delete datapoint | Confirmation dialog for deletion |

#### Right-click Context Menu (Folder / Device / Channel Group Row)

Right-clicking a group-separator row (grouped view) opens a menu scoped to that path prefix:

| Entry | Action |
|-------|--------|
| Copy path | Copy the group's path to clipboard |
| Set as filter | Set the path as the ID column filter |
| Expand group / Collapse group | Toggle that group's rows |
| Select all / Deselect all | Check or uncheck every datapoint in the group |
| Auto-create aliases… | Open AutoCreateAliasModal for all child states under this path |
| Find & Replace in targets… | Open Find & Replace in Alias Targets, pre-filled with this group's own alias target if it has one (`alias.*` groups only) |
| Open in other panel | Navigate the other panel to this group's namespace; turns dual-pane on first if it's off |
| Optimize… | Open OptimizeModal scoped to this path |
| Delete all datapoints (*n*) | Confirmation dialog to delete every datapoint in the group |

#### Toolbar

Left side (action buttons):

| Button | Icon | Description |
|--------|------|-------------|
| **New** | <img src="https://api.iconify.design/lucide:plus.svg?color=%236b7280" width="16"> | Opens dropdown: **New datapoint** (<img src="https://api.iconify.design/lucide:plus.svg?color=%236b7280" width="14">) or **New alias** (<img src="https://api.iconify.design/lucide:link-2.svg?color=%236b7280" width="14">); ID pre-filled from current search pattern |
| **Export** | <img src="https://api.iconify.design/lucide:download.svg?color=%236b7280" width="16"> | Dropdown: export filtered datapoints as **JSON file**, **CSV file**, or **JSON to clipboard**. JSON carries every field (empty ones as `null`) and is re-importable; CSV is nine flat columns for Excel — see [Export Datapoints](#export-datapoints) |
| **Import** | <img src="https://api.iconify.design/lucide:upload.svg?color=%236b7280" width="16"> | Opens ImportDatapointsModal to import datapoints from a JSON file |
| **Tools** | <img src="https://api.iconify.design/lucide:more-horizontal.svg?color=%236b7280" width="16"> | Overflow menu holding the seven analysis tools listed below; its footer points at Ctrl+K for everything else |
| **Alias Replace** | <img src="https://api.iconify.design/lucide:link-2.svg?color=%236b7280" width="16"> | Appears when at least one checked row starts with `alias.`; opens Find & Replace in Alias Targets modal pre-filled with the first selected alias target |
| **Auto Alias** | <img src="https://api.iconify.design/lucide:link-2.svg?color=%236b7280" width="16"> | Auto-creates aliases for the **checked rows** — the alias base path is the common ancestor of the checked IDs (`alias.*` rows are ignored); disabled while nothing is checked |
| **History** | <img src="https://api.iconify.design/lucide:history.svg?color=%236b7280" width="16"> | Opens HistoryModal for 1–2 checked datapoints with history (disabled otherwise) |
| **Delete N** | <img src="https://api.iconify.design/lucide:trash-2.svg?color=%236b7280" width="16"> | Appears when rows are checked; deletes all selected datapoints after confirmation |

Inside the **Tools** overflow menu:

| Entry | Icon | Description |
|--------|------|-------------|
| **Manage enums** | <img src="https://api.iconify.design/lucide:tag.svg?color=%236b7280" width="14"> | Opens the Enum Manager modal to manage rooms and functions |
| **Namespace statistics** | <img src="https://api.iconify.design/lucide:bar-chart-2.svg?color=%236b7280" width="14"> | Opens TreeStatsModal — namespace-level statistics table (total objects, states, structure nodes, history-enabled, smart, aliases, scripts) with subtree delete and namespace navigation |
| **Refresh script index** | <img src="https://api.iconify.design/lucide:rotate-ccw.svg?color=%236b7280" width="14"> | Rebuilds and shows the script-usage index — which datapoint IDs are referenced by `javascript.0` scripts; cached in `localStorage` for 1 h. Disabled while a scan runs; the tooltip carries the last update time |
| **Optimize** | <img src="https://api.iconify.design/lucide:wand-2.svg?color=%236b7280" width="14"> | Opens OptimizeModal — scans datapoints for missing metadata (room, function, role, name, description, unit, min/max, type) and allows bulk-fixing them inline with batch controls |
| **Find virtual folders** | <img src="https://api.iconify.design/lucide:folder-x.svg?color=%236b7280" width="14"> | Opens VirtualFoldersModal — folder paths that appear in the tree but have no ioBroker object behind them |
| **Database overview** | <img src="https://api.iconify.design/lucide:database.svg?color=%236b7280" width="14"> | Opens DbOverviewModal — lists all datapoints stored in the `sql.0` database (via `getDpOverview`), with per-row value count, DB-name rename, and history deletion — see [Database Overview](#database-overview-dboverviewmodal) |
| **Trash** | <img src="https://api.iconify.design/lucide:archive-restore.svg?color=%236b7280" width="14"> | Opens TrashModal — restore deleted objects and deleted history rows (also on Ctrl+K → *Trash*) |

Center: the active tree-filter chip (clearable via X) and, with full-text search on, the current search term.

Right side (view controls):

| Button | Icon | Description |
|--------|------|-------------|
| **Hide description** | <img src="https://api.iconify.design/lucide:captions-off.svg?color=%236b7280" width="16"> | Toggle `common.desc` below name in the Name column |
| **Hide alias sub-rows** | <img src="https://api.iconify.design/lucide:eye-off.svg?color=%236b7280" width="16"> | Toggle alias source/target sub-rows |
| **Flat / grouped view** | <img src="https://api.iconify.design/lucide:rows-3.svg?color=%236b7280" width="16"> | Toggle grouped-by-path vs. flat view. One fixed glyph in both states — direction lives in the tooltip, current state in the highlight |
| **Shorten paths** | <img src="https://api.iconify.design/lucide:indent.svg?color=%236b7280" width="16"> | Toggle abbreviated group headers. Present in both views, disabled in the flat one (no group paths to shorten) so the button row keeps its width across a grouping toggle |
| **Stretch 100%** | <img src="https://api.iconify.design/lucide:maximize-2.svg?color=%236b7280" width="16"> | Expand all columns to fill container width |
| **Column picker** | dropdown | Show/hide individual table columns |

The first four are toggles and share one highlight rule (`toggleClass()` in `StateListToolbar.tsx`): **blue means the setting deviates from its default**, compared against `getDefaultAppSettings()` rather than a hardcoded value. An untouched toolbar is therefore completely unlit, and every blue button marks something you changed — `showDesc`, `groupByPath` and `shortenGroupPaths` all default to `true`, so their lit state is the *off* one. The three menu buttons on the left (New, Export, Tools) use the same blue for something else: their menu is open.

Column widths and table layout are reset from **Settings → Danger zone**, not from this row.

#### Batch Editing

When one or more rows are checked via the checkbox column, a batch bar appears below the toolbar with combo controls for **Role**, **Unit**, **Room**, and **Function**. Selecting a value applies it to all checked datapoints at once.

#### Rendering

- No pagination — the table always shows every matching row
- Table uses **virtual rendering** (`@tanstack/react-virtual`) — only visible rows are in the DOM regardless of total row count
- Footer below the table shows the total row count

---

### Settings Modal

Opened via the gear icon in the header, or the "Manage connections..." link in the header's connection dropdown. Changes are applied only on **Save** (draft pattern). Exceptions: Expert mode, toolbar labels, and `groupByPath` take effect immediately; editing a **connection** applies as soon as you hit that row's own **Save** button (see below), independent of the modal's Save.

**Tab: Connections**

Manages multiple saved ioBroker instances — switching between them is also available from the Server-icon dropdown in the header (see [Layout & Navigation](#layout--navigation)).

- Each row shows the connection's name, host, an **Active** pill on the current one, and **Switch** / **Edit** (pencil) / **Delete** (trash) buttons. Deleting the active connection auto-switches to the next one in the list
- **Edit** expands an inline form: Name, REST API host (`host:port` of `ioBroker.rest-api`) with a **Test** button (probes `/v1/objects?limit=1`) and a Swagger UI link, Realtime transport (Long polling / Socket.IO, default Socket.IO), Socket.IO host override (shown only when transport is Socket.IO) with its own **Test** button, and Admin UI port (default 8081) with a direct ioBroker Admin link. Its **Save** button turns amber once the form is dirty
  - Saving the **active** connection with a changed host clears the IndexedDB objects cache and reloads the page; changing only the transport/socket host/admin port applies without a reload
- **Add Connection**: name + host inputs, no connectivity test required to add
- **First run / migration**: if no connections exist yet, the single legacy `ioBrokerHost` setting (or the Docker-injected `window.__CONFIG__.ioBrokerHost`) is auto-wrapped into one connection named "Default" — existing single-host setups keep working with no manual step
- **Data** group (applies regardless of how many connections you have): Auto-refresh objects (Off/30s/1m/5m/10m, default Off — periodic background re-fetch of the full object list), Reuse cache for up to N loads (Off/5/10/20/50, default 10 — how many page loads reuse the persisted IndexedDB objects/scripts payload before refetching), Max cache age (Off/1h/6h/24h/7d, default 24h — discards the cache once it's older than this regardless of the load counter; whichever of the two limits triggers first wins), Fetch state values for visible rows only (default off — restricts state-value fetching/polling to rows scrolled into view, reducing request size on large pages at the cost of a brief "loading" flicker for newly visible rows), Value fetch limit (200/500/1000/3000, default 200 — only used together with the visible-rows-only setting)

**Tab: General**

| Setting | Options | Default | Description |
|---------|---------|---------|-------------|
| Theme | Light / Dark / Abyss / Abyss Pro / Catppuccin Frappé / Macchiato / Mocha | Light | UI color scheme; saved immediately to `localStorage` |
| Language | EN / DE | EN | UI language for labels, dialogs, and tooltips |
| Date format | DD.MM.YYYY · MM/DD/YYYY · YYYY-MM-DD | DD.MM.YYYY | Timestamp display in the Value Last Update column |
| Table font size | S / M / L / XL | M | Row text size in the datapoint table |
| Sidebar tree font size | S / M / L / XL | M | Text size in the object tree |
| Toolbar button labels | on/off | on | Show/hide text labels next to toolbar icons |
| Expert mode button in header | on/off | on | Shows the wrench icon that toggles expert mode; off just hides the button — expert mode can still be toggled from here |
| ioBroker Admin link in header | on/off | on | Shows the external-link icon that opens ioBroker Admin on the active connection's admin port |
| Open the object editor as a dialog | on/off | off | Off puts the editor in a resizable column on the right and keeps the table visible (the drawer); on restores the full-screen dialog. Takes effect the next time the editor opens — changing it while the editor is open does nothing until you close and reopen it. With dual-pane view on, this toggle has no visible effect — dual-pane always forces the dialog either way |
| Default to alias.0.* filter on startup | on/off | on | When there's no saved search pattern yet, the app starts filtered to `alias.0.*` instead of `*`; off starts with all objects |

**Tab: Drag & Drop**

| Setting | Options | Default | Description |
|---------|---------|---------|-------------|
| Drag & drop | on/off | off | Lets you drag a datapoint row, group header, or tree folder onto another one to create an alias (non-alias source → `alias.0.*` target) or move/copy the datapoint (any other drop); off by default to avoid click latency from the native `draggable` attribute — see [Drag & drop](#drag--drop) |
| Drag & drop copies instead of moving | on/off | off | Only takes effect together with the setting above, for drops that don't create an alias. Off moves the datapoint to the drop target; on copies it there instead. Holding Ctrl/Cmd while dropping flips the mode for that one drop — see [Drag & drop](#drag--drop) |
| Auto-confirm alias from drag & drop | on/off | off | Only takes effect together with drag & drop above. Skips the Create Alias dialog and submits its pre-filled values immediately; falls back to the dialog with the error shown if they're invalid or the request fails — see [Drag & drop](#drag--drop) |
| Auto-confirm move/copy from drag & drop | on/off | off | Only takes effect together with drag & drop above, for drops that don't create an alias. Skips the Move/Copy dialog and submits its pre-filled values immediately; falls back to the dialog with the error shown if they're invalid or the request fails — see [Drag & drop](#drag--drop) |

**Tab: StateList**

| Setting | Options | Default | Description |
|---------|---------|---------|-------------|
| Row height | S / M / L / XL | M | Table row height, independent of font size |
| Group table by path | on/off | on | Groups rows by namespace path; uses virtual rendering |
| Description below name | on/off | on | Shows `common.desc` below the name in the Name column |
| Show object icons in Name column | on/off | off | Fetches and shows the adapter icon next to each object name |
| Show type icons | on/off | on | Shows a small type icon (state/device/channel/folder) in the table |
| Animate group expand/collapse | on/off | off | Smooth CSS animation when expanding/collapsing path groups |
| Hide alias source/target lines | on/off | off | Hides the extra sub-rows showing an alias's source/target datapoint beneath the alias row |
| Show unit in Value column | on/off | off | Appends the unit (e.g. "°C", "W") after the value — useful when the Unit column is hidden |
| Show ack in Value column | on/off | on | Shows the acknowledged indicator (green/yellow dot) inside the Value column, independent of the standalone Ack column |
| Show type in Value column | on/off | on | Shows the object-type icon inside the Value column, independent of the standalone Type column |

Below these: toggle visibility of each table column individually (at least one must remain visible), per-column width customization (default/min/max px, "Reset all" reverts to built-ins), and — under "Danger zone" when the table layout was customized — **"Reset table layout"**, which reverts visible columns and widths to their defaults (not registered in the command palette; reachable only from here).

**Tab: StateTree**

- **Tree count badge**: Off / Objects only / States only / Both, default Objects only — shows a small badge next to each tree node with the number of states and/or objects nested beneath it

**Tab: Database**

- **Back up database values before deleting** (on by default): downloads a JSON dump of the affected rows before delete-all, the 3-month purge, dedupe, orphan delete, and deleting a single row. If the export fails, nothing is deleted — see [Backup & Restore](#backup--restore-db-values)
- **Keep deleted data in the trash** (on by default): deleted objects and deleted history rows are kept in IndexedDB and restorable via the Trash toolbar button (opens `TrashModal`, also reachable via Ctrl+K → *Trash*). **Keep for (days)** (default 30) and **Max size (MB)** (default 200) control retention; independent of the backup-before-delete setting above
- **Show database warning banner** (on by default): the red reminder banner at the top of the database modals that changes act directly on the database; dismissible with its own X

**Tab: Quick Search**

- Add custom ID patterns (wildcards supported, e.g. `hm-rpc.0.*`) that appear as additional quick-search buttons in the sidebar
- Remove custom patterns individually; built-in quick searches (Aliases, SmartName, Custom, History, Script) are not affected

**Tab: Namespaces**

- **Included namespaces** (`includeIdPrefixes`, empty by default = fetch everything): when set, only objects whose ID starts with one of these prefixes are fetched from the REST API at all — reduces transfer size and processing on large installs. Enums (rooms/functions) are always fetched regardless. Example: `alias.0.` fetches only alias objects

---

### Object Editor (ObjectEditor)

Opened via **row click**, **right-click → "Edit object"**, the tree's folder pencil / context menu, or the palette command **"Toggle object editor"**. The editor itself (`ObjectEditor`) is the same component either way; which frame it renders in resolves from **Settings → General → "Open the object editor as a dialog"** (off by default) **or** from dual-pane view — either one being on selects the dialog:

- **Drawer** (default, `ObjectDrawer`) — a **resizable column on the right**; the table stays visible next to it. Only available in single-pane mode
  - **Divider**: drag to resize (25–70% of the content width); double-click resets to 40%. Width persists across sessions
  - **Follows the selection**: with the drawer open, ↑/↓ in the table moves the selection and the drawer swaps content immediately — no extra click needed
  - **Locks the table's inline cell editors**: while the drawer is open, the seven `Editable*` cells (Name, Role, Unit, Type, Value, Room, Function) render read-only — pencil icons hidden, clicks inert — so a stray click while paging with ↑/↓ can't pop a dropdown out from under the drawer. The Value column's boolean switch and ⚡ trigger button still work (they actuate the datapoint, not an editor), and the batch bar is unaffected. Only the drawer locks them; the dialog surface already makes the table unreachable
  - **Below 768 px viewport width**: the drawer takes the full content width and the list hides
  - The sidebar collapses automatically while the drawer is open and comes back on close, unless you toggled it yourself in the meantime
- **Dialog** (opt-in via the setting, or forced by dual-pane view, `ObjectEditModal`) — the pre-drawer full-screen dialog, a plain overlay. None of the drawer's layout behaviours apply: the table is unreachable while it's open, so ↑/↓ only move the focus ring (not the editor), no panel is hidden in dual-pane mode, and the sidebar does not auto-collapse — the overlay already covers it
- **Dual-pane view forces the dialog**: two lists plus a drawer would leave nothing usable of either, so turning on dual-pane view selects the dialog surface even with the setting off. See [Dual-Pane View](#dual-pane-view)
- **The surface is frozen for the lifetime of an editor session**: flipping the setting, or toggling dual-pane view, while the editor is open does nothing until you close and reopen it. This is deliberate — it stops the frame from being swapped out from under an unsaved draft. Concretely: opening the drawer in single-pane mode and then turning dual-pane on keeps the drawer mounted (coexisting with both panels) until you close it
- **Description under the title**: when the object has a `common.desc`, it is rendered read-only as a muted subtitle directly below the id — inside the header block, not in a band of its own — on both surfaces, so it stays readable on every tab instead of only on Details. Plain text — line breaks are kept, nothing is parsed as HTML or markdown, since the value comes from whichever adapter wrote the object. A multilingual `desc` (`{en, de}`) resolves through the UI language, a long one scrolls within a capped height so the tabs can't be pushed out of view, and an object with no description (or one of nothing but whitespace) renders nothing at all. The Details tab keeps the editable field — that is still the only place `desc` is written
- **Escape**: closes the editor, either surface (after a confirm if there are unsaved changes); Escape in the table (not focused in a filter input) clears every column filter set in that pane's header, on top of the focus ring; a filter input focused directly (ID/name) clears just that field
- **Tabs**: Details, JSON, Alias (only for `alias.*` ids), States (only for a `state` object whose `common.type` is `number` or `string`), Custom Settings, SmartName, Usage, and History (only when history is configured)
  - **Details**: editable fields (name, type, role, unit, description, min/max, read/write); live value with controls (switch/button/number/boolean/text based on type and role); expert mode (wrench icon) for free-form value input. Fields save individually as you leave them, like before
  - **JSON**: raw JSON editor with a line-number gutter and syntax error display; save via `PUT`. A parse error marks its line red in the gutter, so the reported position can be found without counting lines. **Tab** indents by two spaces (with lines selected: every line of the selection), **Shift+Tab** dedents, **Enter** keeps the indent of the line above and opens a block when pressed between `{` and `}`. Undo (Ctrl+Z) walks back through those edits one at a time. Shift+Tab on a line with nothing left to remove moves focus out of the editor instead, and Escape leaves it as well — so the keyboard is never stuck inside the text field
  - **Alias**: set or remove alias target; supports **separate read/write IDs** (`alias.id` as `{read, write}`); read/write JS conversion formulas (`alias.read`, `alias.write`) with inline formula tester
  - **States**: edit `common.states`, the value→label map for an enumerated datapoint, as rows of value + label; add/delete rows, and the row matching the datapoint's live value carries a read-only marker icon. An "Edit as JSON" toggle swaps the rows for a textarea of the same map, for pasting a whole enum at once — invalid JSON or a bad shape shows an error and blocks Save. Reads all three encodings ioBroker accepts (`{"0":"off"}`, `["off","on"]`, `"0:off;1:on"`) and always saves the object form; an empty list removes `common.states` entirely. Setting a value stays on the Details tab / value dialog
  - **Custom Settings**: edit `common.custom` adapter-specific settings as JSON
  - **SmartName**: smart-home name configuration
  - **Usage**: everything referencing the current datapoint — incoming alias references, `common.custom` mentions on other objects, and javascript.0 scripts (text-match search, so false positives are possible for the custom and script sections; VIS views, Node-RED flows, and Blockly aren't covered — not visible through the REST API)
  - **History**: the history chart, shown only when history is configured (sql.0)
- **Saving**: JSON / Alias / States / Custom Settings / SmartName have an explicit Save button and a "Saved" toast — the editor stays open afterward, so you can keep working on the same or the next datapoint
- **Rename / Move**: the editor follows the object to its new id instead of closing
- **Delete**: closes the editor; if the object disappears out from under it for another reason (e.g. deleted elsewhere, or a trash restore), it also closes
- **Header buttons**: expert mode toggle (wrench), delete datapoint (trash), close (X)
- A tree folder node with no backing object yet (an intermediate path segment with no real ioBroker object — see `docs/features.md` → Virtual Folders) still opens the editor with a synthesised skeleton — saving materialises the object

---

### Create Alias

Opened via **right-click → "Create alias"** (non-`alias.0.*` datapoints only).

- Automatically suggests an alias ID (`alias.0.<source-id-without-adapter-prefix>`)
- Copies type, role, unit, read/write permissions from the source datapoint
- Sets `common.alias.id` to the source ID
- Alias ID must start with `alias.0.` (validated)

#### Drag & drop

Enable **"Drag & drop"** in Settings → **Drag & Drop** tab (**off by default**). Works within a single pane, onto the sidebar tree, and — in dual-pane view — across the two panes:

- Drag a source datapoint row, group header, or tree folder and drop it onto another row, group header, or tree folder
- The drop target is highlighted in green while hovering
- Dropping a **non-alias** datapoint onto an `alias.0.*` row, or (in grouped view) a **folder / device / channel** header below `alias.0`, opens the Create Alias dialog **pre-filled**: target path + the source's leaf name, e.g. dragging `0_userdata.0.test-2` onto `alias.0.test1` suggests `alias.0.test1.test-2`
- Any **other** drop — including an `alias.0.*` datapoint dropped onto another `alias.0.*` target — instead opens the **Move** or **Copy** datapoint dialog, pre-filled with the drop target as the new path/id. Which one opens is controlled by **"Drag & drop copies instead of moving"**, same tab (off by default, i.e. move). Hold **Ctrl** (**Cmd** on macOS) while dropping to use the opposite mode for that single drop
- Dropping a datapoint back onto its own current folder does nothing
- Off by default because the native `draggable` attribute can add a slight delay to row clicks
- **"Auto-confirm alias from drag & drop"** and **"Auto-confirm move/copy from drag & drop"** (both in the same tab, off by default) skip their respective dialog and submit its pre-filled values immediately. Each falls back to showing the dialog, pre-filled with the error, if the suggested id already exists or the request fails. A success toast offers an **Edit** shortcut straight to the result

---

### Auto-Create Aliases from Device

Opened via **right-click on a device or channel node → "Auto-create aliases…"** in the tree or in a separator row, or via the **Auto Alias** toolbar button with rows checked.

- **Scope**: from the toolbar it lists exactly the checked rows, and the base path is derived from their common ancestor. From a context menu it lists *all* child states of the clicked path (`sourceIds` is `null` there)
- Enter a **base path** (e.g. `alias.0.Wohnzimmer.Heizung`) — the source datapoints are listed below it with their suggested alias IDs
- Each row is pre-filled with the source name, type, role, and unit
- Check/uncheck individual datapoints; **All** / **None** buttons for quick selection
- Optionally assign a **Room** and **Function** enum to all created aliases at once
- Creates all selected aliases in sequence; live progress counter; cache invalidated once after all creates

---

### Find & Replace in Alias Targets

Opened via **right-click on an `alias.*` tree node**, an `alias.*` table row, or an `alias.*` group row → **"Find & Replace in targets…"**.

- Enter an **old string** and a **new string** — all `alias.0.*` objects whose `common.alias.id` contains the old string are shown in a preview table
- Supports both simple string targets (`alias.id`) and dual read/write targets (`alias.id.read` / `alias.id.write`)
- Preview rows show old target in red, new target in green
- **Apply** button updates all affected aliases in sequence with live progress counter
- Useful when replacing a device (e.g. after a HomeMatic device swap: replace `hm-rpc.0.JEQ0698034` → `hm-rpc.0.NEWDEVICE`)

---

### Copy Datapoint

Opened via **right-click → "Copy datapoint"**.

- New ID pre-filled as `<source-id>_copy`; name as `<name> (Copy)`
- Copies: type, role, unit, read/write, min/max, description, states mapping
- **Alias target replacement** (shown automatically for `alias.0.*` sources): enter a find/replace string to rewrite the `common.alias.id` of the copy — live preview of the resulting target ID

---

### Rename Datapoint

Opened via **right-click → "Rename datapoint"**.

- Input pre-selects the last segment of the ID for quick editing
- Validates against existing IDs to prevent duplicates
- Renames both the object and its state

---

### Move Datapoint

Opened via **right-click → "Move datapoint"**.

- Separate inputs for path and name (last segment)
- Validates path format and target ID for conflicts
- Moves both the object and its state

---

### Export Datapoints

Opened via the **Export button** in the toolbar (or per row / per subtree from the context menus). Two formats with different jobs — pick by what you want to do with the file:

| | **JSON** | **CSV** |
|---|---|---|
| Purpose | Complete backup, hand-editing, re-import | Viewing and sorting in Excel / Sheets |
| Fields | Every field an ioBroker object can have — `_id`, `type`, `common` (all 20 keys), `native`, `from`, `user`, `ts`, plus any extra fields the object carries (`acl`, `common.def`, …) | Nine fixed columns: `id`, `name`, `type`, `role`, `unit`, `room`, `function`, `read`, `write` |
| Empty fields | Written as `null`, so the structure is always complete and you can see what there is to fill in | Written as an empty string |
| Nested values | `common.states`, `common.custom`, `common.alias`, `native` come through as real nested objects | Not included — they don't fit a flat table |
| Room / Function | Not included (they live in `enum.rooms.*` / `enum.functions.*`, not on the object) | Included, resolved from the enums |
| Re-importable | Yes, via the Import button — `null` fields are ignored, so a round-trip changes nothing | No, there is no CSV import |

So: **JSON is the lossless format**, CSV is the readable one. If you want to edit datapoints outside the app and load them back, use JSON.

---

### Import Datapoints

Opened via the **Import button** in the toolbar.

- Accepts a JSON file with one object per datapoint, keyed by ID (`{ "<id>": { … } }`) — the same shape the JSON export writes
- Preview with syntax-highlighted JSON before import
- `null` fields are ignored, so an export file can be re-imported unchanged instead of writing empty values into ioBroker
- Reports success/error per datapoint after import

---

### Optimize Datapoints (OptimizeModal)

Opened via **toolbar → Optimize** or **right-click → "Set as filter & Optimize…"**.

- Scans all datapoints under the current filter path and checks for missing metadata
- **Checks performed**: Room missing, Function missing, Role missing, Name missing, Description missing, Unit missing (number types only), Min/Max missing (number types only), Type not set
- Results shown in a table grouped by check type with total and per-check counts
- **Inline batch editing**: select failing datapoints and apply correct values via BatchComboControl (Role, Unit, Room, Function)
- Click a datapoint row to open the object editor drawer for manual editing
- Re-run the scan after fixes to verify progress

---

### Statistics (TreeStatsModal)

Opened via **toolbar → Statistics**.

- Namespace-level overview table: adapter instance → total objects, states, structure nodes (folders/devices/channels), history-enabled states, SmartName states, aliases, script-referenced IDs
- **Sortable** by any column
- **Click a namespace row** to navigate directly to that namespace in the main table
- **Script Index** toggle: includes or excludes script-referenced ID counts; requires a script index scan (cached 1 h in `localStorage`)
- **Delete subtree**: select a namespace and delete all objects under it with a confirmation dialog and progress indicator

---

### Database Overview (DbOverviewModal)

Opened via **toolbar → Database**.

Lists all datapoints that actually have data stored in the **`sql.0` database** — independent of whether history recording is currently enabled on the object. Useful for spotting orphaned history (values kept for datapoints whose object was renamed or deleted).

- **Header stats**: approximate total value rows across all history tables and total database size (data + index), read instantly from `information_schema.TABLES` (no full-table `COUNT`)
- **Data source**: `sql.0` `getDpOverview` sendTo command; returns each stored datapoint's `id`, `type`, and last-value timestamp (`ts`, shown as local date/time)
- **Type colors**: the `type` column uses the same color coding as the main datapoint table (`getTypeColor`)
- **Stored values** (click an ID): opens DpValuesModal showing the raw value rows for that datapoint (timestamp, value, ack, quality, source), newest first, paginated 20 rows/page. A **from/to timestamp filter** (datetime pickers) narrows the range (`WHERE ts BETWEEN …`). The **value is editable inline** (pencil on hover → raw `UPDATE ts_* SET val WHERE id AND ts`, type-coerced), and single rows can be **deleted** (trash on hover → `delete` by ts). Fast even for large datapoints — resolves the numeric `datapoints.id` first, then a PK-indexed scan on the `ts_*` table (no filesort). **Header badges** show the stored row count and the oldest timestamp (`since …`), both from a single `getDpValueSpan()` query (`COUNT(*)`, `MIN(ts)`, `MAX(ts)` in one indexed pass); they honour the active timestamp filter and the Raw ts toggle, hide when the datapoint has no rows, and reload after every mutation
- **Dynamic columns**: derived from the adapter response (robust across adapter versions); `id` first, sortable by any column
- **Per-column filters** (row of inputs under the header): text columns match a substring of the *formatted* cell value; the status column is a select over the four `DpStatus` values (`ok`, `logging-off`, `orphan`, `unknown`); `ts`/`*Ts` columns offer relative age buckets compared against a `Date.now()` cutoff (rows with a missing or non-numeric timestamp never match); the count column filters only rows already counted. Filters combine with AND, the header shows `filtered / total`, and **Clear filters** resets them
- **Value count** (on demand): the **Values** column shows a `#` button per row — click to count that datapoint's stored values (fast, type-specific indexed query on `ts_number`/`ts_string`/`ts_bool`). Header **Count** button counts all currently shown rows sequentially. Full-table counting is intentionally *not* automatic — a `GROUP BY` over the whole `ts_number` table is too slow on large databases (single-datapoint lookups stay fast)
- **Rename in DB** (pencil on row hover): updates `datapoints.name` via a raw `query` `UPDATE`. History is preserved (the `ts_*` tables reference the numeric `datapoints.id`, not the name), and existing target names are rejected. This touches **only the database** — it does not rename the ioBroker object (use [Rename Datapoint](#rename-datapoint) for that)
- **Refresh** (header): invalidates the `dpOverview` query key prefix — the numeric-id and table-stats child queries come along — and clears the on-demand row counts, which live in component state and would otherwise keep showing pre-change numbers after a delete or rename
- **Clear DB values** (eraser on row hover): removes all stored values via `deleteAll`, which acts on the datapoint's current type table and leaves the `datapoints` row standing (irreversible, with inline confirmation)
- **Remove from DB entirely** (trash on row hover): `deleteDpCompletely()` clears every value table — a datapoint whose type changed keeps rows in its previous table — then drops the `datapoints` row. Deletes chunk-wise so a large datapoint does not become one long-locking statement
- **Export** (download on row hover): downloads a JSON dump of that datapoint's values without deleting anything — see [Backup & Restore](#backup--restore-db-values)

> **⚠️ Raw SQL:** Rename and count use the `sql.0` `query` command against the configured database (name defaults to `iobroker`, set in `src/api/iobroker.ts` → `SQL_DB_NAME`). Single quotes in IDs are escaped.

#### Orphan Value Rows (OrphanValuesModal)

Opened via the **Orphan rows** button in the Database Overview header.

Finds value rows in `ts_number` / `ts_string` / `ts_bool` whose numeric `id` no longer has a row in `datapoints`. The adapter always joins via `datapoints`, so these rows are unreachable through it and only consume space — typically left behind when a datapoint was deleted or renamed directly in the database.

- **Scan on open**: starts automatically when the modal opens and reports `done/total` progress; the header button re-runs it (e.g. after deleting a group)
- **Gap probing, not a join**: rather than a `LEFT JOIN` across every value table, the scan probes the id gaps in `datapoints` in chunks of `ORPHAN_CHUNK` (500) and gives up after `ORPHAN_MAX_CANDIDATES` (20 000) candidates — this is what makes an unprompted scan affordable on a large database
- **Results**: grouped by table and DB id with a per-group row count
- **Copy SQL**: `buildOrphanValuesSql()` yields a *readable equivalent* of the query — not the chunked probing the scan actually executes
- **Per-group delete**: re-checks with `NOT EXISTS` at delete time and restricts the target to the `TS_TABLES` whitelist. Irreversible

> ⚠️ Distinct from the `orphan` **status** in the overview table, which marks a datapoint that has no ioBroker object. Here it is the DB row that has no datapoint.

- **Per-group export** (download on group hover): dumps that orphan series to JSON without deleting it

#### Backup & Restore DB values

**Backup before delete** — Settings → Database → **"Back up database values before deleting"** (`dbBackupBeforeDelete`, **on** by default). The four destructive DB actions — clear/remove a datapoint in the overview, the 3-month purge and dedupe in DpValuesModal, and the orphan-group delete — first download a JSON dump of exactly the affected rows. **A failed export aborts the delete**; a dump written after the delete would be worthless, and one that fails silently is worse than none.

- **Format** (`src/api/dbBackup.ts`, deliberately IO-free and unit-tested): `{ format: 'iobroker-object-explorer/db-dump', version: 1, createdAt, source: { db, host }, trigger, truncated, series[] }`. A series is `named` (has an `id`) or `orphan` (has a numeric `dbId`), carries its `table` / `type` / `range` / `count`, and stores rows as `[ts, val, ack, q, sourceName]` tuples — array-of-arrays rather than objects, roughly 60 % smaller at 500 k rows. The column order is pinned by `DUMP_VERSION`
- **Row cap**: `DB_DUMP_MAX_ROWS` = 5 000 000 (~220 MB of JSON, ~715 MB heap; V8 caps strings at ~536 M chars ≈ 12 M rows). Above the cap the UI stops and asks — export the newest `cap` rows or cancel — rather than silently dropping the oldest ones. Fetching runs in `sendTo` batches with an abort button
- **Trigger** is recorded in the dump (`delete-all`, `purge`, `dedupe`, `orphan-delete`, `manual`) and appears in the filename (`iobroker-dbdump-<trigger>-<subject>-<date>.json`)
- **A full remove** exports via `exportAllTables()` (one series per value table) instead of the single-table path — otherwise the dump would sign off on rows it never captured

**Manual export** (trigger `manual`, no delete): download icon per row in DbOverviewModal, **Export** button in the DpValuesModal toolbar (honours the active timestamp filter), download icon per group in OrphanValuesModal.

**Restore** — **Restore** button in the Database Overview header opens `DbBackupModal`: pick a dump file, and every series is classified against the live `datapoints` table before anything is written.

| Status | Meaning |
|---|---|
| `ok` | writable, preselected |
| `missing` | a named series whose `id` is gone from `datapoints` — the restore never creates datapoints, that is the adapter's job |
| `blocked` | an orphan series whose numeric `dbId` is in use again (MariaDB reuses `AUTO_INCREMENT` gaps), so writing would inject foreign values into a live series |

- Nothing outside `DUMP_TABLES` (`ts_number` / `ts_string` / `ts_bool`) is accepted — a dump is a user-picked file, and its table name and numeric ids end up in SQL, so `validateDump()` rejects on the first problem with a message shown verbatim
- Writes are batched **`INSERT IGNORE`**, so re-running the same file is safe and an aborted run can simply be repeated; the report counts `inserted` / already present / `missing` / `blocked`
- A dump flagged `truncated` is called out before restore; rows whose `sourceName` no longer resolves are written with no source and reported

---

### Enum Manager (EnumManagerModal)

Opened via **toolbar → Enums**.

- View and edit all `enum.rooms.*` and `enum.functions.*` objects
- Add new rooms or functions; rename or delete existing ones
- Add/remove datapoint members from any enum directly

---

### History Chart

> **Note:** Only the **`sql.0` adapter** is currently supported for history queries and deletion. Datapoints without an active `sql.0` recording will not show a history icon.

**Time range**
- Presets: 1 h, 6 h, 24 h, 7 d, 30 d, 1 year
- Manual mode: two datetime pickers for a custom range

**Chart types**
- Line (default), Area (with gradient), Bar — switchable via button group

**Display options**
- Toggle data points on/off
- Aggregation: None / Average / Min+Max / Min / Max

**Multi-series comparison**
- Up to 4 additional history-enabled datapoints overlaid on the same time axis
- Each extra series shown in a distinct color with its own legend entry

**Periodic comparison**
- Overlay the same datapoint's values from **1 week ago** or **1 month ago** on the same chart

**Statistics panel**
- Min / Max / Average / Last value shown as badges above the chart

**Zoom & pan**
- **Mouse wheel** zooms the visible time range (centered on cursor)
- **Drag** pans the visible window along the time axis

**Export**
- **PNG export** button downloads the chart as an image file

**Interaction**
- Responsive (fills available width/height)
- Dark/light theme aware
- X-axis: time for ≤ 24 h, otherwise date + time
- Y-axis with unit; hover tooltip with timestamp and value

**Deleting history data**
- **Single value**: activation mode highlights points red; click a point to delete that entry
- **Time range**: deletes all entries in the currently visible time range
- **All**: deletes the entire history for the datapoint
- All actions require confirmation

---

### History Modal

- Large modal (80 vw × 75 vh) with a full-size history chart
- Opened by clicking the history icon in the table
- Header shows the datapoint ID (monospace) + close button
- Close with ESC or click outside

---

### Create New Datapoint

| Field | Required | Description |
|-------|----------|-------------|
| ID | Yes | Pre-filled from search pattern (e.g. `javascript.0.` from `javascript.0.*`); duplicate validation |
| Name | Yes | Display name |
| Type | Yes | number / string / boolean / mixed |
| Unit | No | Free text |
| Role | No | Autocomplete from all known roles |
| Initial value | No | Sets the value immediately after creation |
| Min / Max | No | Number type only |
| Readable / Writable | No | Checkboxes, both enabled by default |

---

### Delete Datapoints

- Trash icon in the last table column (single delete)
- **Bulk delete**: select datapoints via checkbox → delete all with progress indicator
- Confirmation dialog shows the ID(s) to be deleted
- Deletes both the object and state irreversibly via `DELETE /v1/object/:id`

---

### Toast Notifications

Operation feedback (success/error) is displayed as toast messages in the bottom-right corner and auto-dismiss after a few seconds.

---

### Progressive Web App (PWA)

The app is installable and works offline. Configured via `vite-plugin-pwa` in `vite.config.ts` (`generateSW` strategy, service worker emitted as `sw.js`, `registerType: 'autoUpdate'`, no dev-mode service worker).

| Aspect | Behavior |
|---|---|
| Install | `useInstallPrompt` captures `beforeinstallprompt`; a download button appears in the header (`Layout.tsx`, hidden below the `sm` breakpoint) |
| Precache | `**/*.{js,css,html,png,svg,ico,webmanifest}` — `config.js` is excluded so the injected host config is never cached |
| Runtime cache | `/v1/objects` and `/v1/states` via `NetworkFirst`, 3 s network timeout, caches `iobroker-objects-v1` / `iobroker-states-v1`, cacheable statuses `[0, 200]` |
| Update | `PwaManager` shows a toast with a reload action when a new service worker is waiting; reload calls `triggerSwUpdate()` |
| Offline ready | A one-off success toast once precaching completes |

Because both API caches are `NetworkFirst`, an online client always sees live data — the cache only serves after the 3 s timeout or an outright failure. Offline the UI and the last-seen objects/states remain readable; writes fail.

`manifest: false` — the web app manifest is served from `public/` rather than generated by the plugin.

Both `PwaManager` toasts follow the UI language; the callbacks are re-registered when `appSettings.language` changes.

---

### Keyboard Shortcuts

Press **`?`** to open the keyboard shortcuts overview.

| Shortcut | Scope | Action |
|----------|-------|--------|
| `Ctrl B` / `Cmd B` | Global | Toggle sidebar |
| `?` | Global | Show keyboard shortcuts modal |
| `Esc` | Global | Close open modal / deselect row |
| `Esc` | Object editor open | Close the editor (confirms first if there are unsaved changes); both surfaces |
| `↑` / `↓` | Table focused, drawer surface open | Move the selection; the drawer follows immediately |
| `↑` / `↓` | Table focused, editor closed or dialog surface open | Move the focus ring only — the dialog covers the table |
| `Enter` | Table focused | Open the focused row in the object editor |
| `Esc` | Column filter | Clear focused column filter input |

---

## Architecture

```mermaid
graph TD
    subgraph Browser
        UI[React UI Layer]
        QC[TanStack Query Cache]
        RT["Realtime Transport<br/>Long Polling / Socket.io<br/>(selectable in Settings)"]
        LS[localStorage Settings]
    end

    subgraph "API Layer (src/api/)"
        OC[Object Cache<br/>getAllObjects]
        SC[State API<br/>getStatesBatch]
        WR[Write API<br/>setState / putObject]
    end

    subgraph ioBroker
        REST[REST API :8093]
        WS[Socket.io adapter :8084<br/>optional, opt-in]
    end

    UI -->|useQuery hooks| QC
    QC -->|staleTime:Infinity| OC
    QC -->|refetch 30s fallback| SC
    RT -->|push state/object updates| QC
    OC -->|GET /objects| REST
    SC -->|GET /states?ids=| REST
    WR -->|PUT/PATCH/DELETE| REST
    RT -->|GET /polling, POST /states/subscribe| REST
    RT -.->|subscribe / subscribeObjects| WS
    LS -.->|persisted AppSettings| UI
```

Realtime updates default to **Socket.io** for low-latency push (requires the `socketio` adapter, port 8084). If the adapter is unreachable, the app automatically falls back to long polling against the standard REST adapter. Long polling can also be selected manually in Settings as the sole transport. See [`CLAUDE.md`](CLAUDE.md) for details on both transports.

---

## Data Flow

```
SearchBar (pattern input)
  → useAllObjects()         — objects loaded once, filtered client-side
  → useStateValues(ids)     — push via targeted long-poll (visible namespaces only); 10 s batch fallback
  → StateList               — paginated, sorted, filtered
  → StateTree               — hierarchical navigation

Row click / Right-click → Edit object
  → ObjectDrawer (default) or ObjectEditModal (opt-in setting), frozen for the editor session
     → ObjectEditor         — Details / JSON / Alias / Custom Settings / SmartName / Usage / History tabs

History icon / menu entry
  → HistoryModal            — multi-series chart with zoom, pan, export, comparison

Right-click → Create alias
  → CreateAliasModal        — creates alias.0.* object

Right-click (device/channel) → Auto-create aliases
  → AutoCreateAliasModal    — batch-creates alias.0.* objects for all child states

Right-click (alias.* node) → Find & Replace in targets
  → AliasReplaceModal       — bulk-replaces strings in alias.id across all aliases

Right-click → Copy datapoint
  → CopyDatapointModal      — duplicates datapoint with new ID; alias.0.* sources get optional target path replacement

Right-click → Rename datapoint
  → RenameDatapointModal    — renames object + state to new ID

Right-click → Move datapoint
  → MoveDatapointModal      — moves object + state to new path

Import button
  → ImportDatapointsModal   — imports datapoints from JSON file
```

---

## API Communication

Base URL: `/api/v1` (via Vite dev proxy or Nginx) or `http://{host}/v1` (direct browser connection).

All communication goes through the [ioBroker REST API adapter](https://github.com/ioBroker/ioBroker.rest-api). The app never holds a persistent server-side session — every tab is stateless except for the long-poll `sid` token and the in-memory object cache.

---

### Object Loading Strategy

Objects (the metadata layer — type, name, role, unit, alias, enum membership) are loaded **once at startup** and cached in-memory for the lifetime of the page. They are never re-fetched automatically unless the user triggers a manual refresh or the configurable objects-refresh interval fires.

**Startup sequence (two-phase):**

1. **Phase 1 — fast bootstrap** (`/objects?type=state`): fetches only state objects immediately. The table populates as soon as this returns — typically within a few hundred milliseconds.
2. **Phase 2 — full load** (5 parallel requests): runs right after Phase 1. Merges states + enums + folders + devices + channels into a single in-memory map. The tree and all enum columns become available once this completes.

```
App start
  ├─ GET /objects?type=state          → Phase 1: table visible immediately
  └─ GET /objects                     ┐
     GET /objects?type=enum           │ Phase 2: parallel, merged into
     GET /objects?type=folder         │ global object cache
     GET /objects?type=device         │
     GET /objects?type=channel        ┘
```

All subsequent filtering (search pattern, fulltext, column filters, room/function filters) runs **client-side** against the cached object map — no extra API calls per keystroke or filter change.

| Method | Path | When | Notes |
|--------|------|------|-------|
| GET | `/objects?type=state` | App start (immediately) | Fast bootstrap; populates table before full load |
| GET | `/objects` | App start (parallel with enums/folders/devices/channels) | Full object set |
| GET | `/objects?type=enum` | App start (parallel) | Room and function enums |
| GET | `/objects?type=folder` | App start (parallel) | Folder nodes for the tree |
| GET | `/objects?type=device` | App start (parallel) | Device nodes |
| GET | `/objects?type=channel` | App start (parallel) | Channel nodes |
| GET | `/objects?type=script` | Scripts column active / Scripts modal tab | Script sources for datapoint usage search |
| GET | `/objects?type=instance` | Custom Settings tab open | Instances where `supportCustoms=true` |
| GET | `/object/:id` | Object editor — Custom tab / fresh fetch | Single object, bypasses cache |
| PUT | `/object/:id` | Save edits, enum membership, rename, import | Full object replace (`PUT` semantics) |
| DELETE | `/object/:id` | Delete single or bulk (up to 8 parallel) | Permanent — no undo |

---

### State Value Loading Strategy

State values (the runtime layer — current value, `ack`, timestamp) are fetched **only for the currently visible page** (default 50 rows). No values are fetched for hidden rows, collapsed tree nodes, or other pages.

**Three-tier fallback** (`getStatesBatch`):

```
Tier 1  GET /states?ids=a,b,...     Single request, ≤ 200 IDs in URL
        ↓ (404 or URL too long)
Tier 2  GET /command/getStates?pattern=*   All states in one call, filtered client-side
        ↓ (not supported)
Tier 3  GET /state/:id × N          Parallel batches of 50 — last resort
```

The app probes Tier 1 on the first call and caches the result (`_bulkStatesSupported`). If the REST API adapter is too old to support `/states?ids=…`, it permanently switches to Tier 2 or 3 for the session — no repeated probing.

| Method | Path | When | Notes |
|--------|------|------|-------|
| GET | `/states?ids=a,b,...` | Fallback poll / visible page | Max 200 IDs per request (URL length limit) |
| GET | `/command/getStates?pattern=*` | Tier 2 fallback | Fetches all states; app filters to requested IDs client-side |
| GET | `/state/:id` | Tier 3 fallback / Edit modal (5 s interval) | 50 parallel per batch |
| PATCH | `/state/:id` | Write value (edit modal, value editor) | Body: `{ val, ack }` |

---

### Realtime Updates — Long-Polling & Socket.io

The app supports two interchangeable push transports for live state/object updates, selectable per connection in **Settings → Connections → (edit a connection) → Realtime transport**:

- **Socket.io** (default) — connects to a separate `socketio` adapter instance (default port `8084`, requires `socket.io-client@2`/v2.x server) for low-latency push; subscribes per-pattern to both state and object changes (`stateChange`/`objectChange`), live-patching the React Query caches directly. If the adapter is unreachable, the app automatically activates long-polling as a fallback and reflects the *effective* transport in the connection-status badge (amber fallback marker), recovering automatically once Socket.io reconnects.
- **Long Polling** (fallback / manual) — HTTP long-hold against the standard REST API adapter, always available, no extra setup. Activates automatically when Socket.io is unreachable, or can be selected explicitly in Settings.

Both transports share the same `{ supported, connected }` status shape, so the rest of the app (subscription scoping, cache patching, status display) is transport-agnostic. The long-polling path is documented in detail below.

**Long-polling protocol overview:**

```
Browser                                 ioBroker REST API
   │                                          │
   │─ POST /states/subscribe?sid=…  ─────────►│  Register pattern subscriptions
   │◄─ 200 OK ───────────────────────────────│
   │                                          │
   │─ GET /polling?sid=…&connect ────────────►│  Open long-hold connection
   │◄─ "_" (heartbeat, connection ready) ────│
   │                                          │
   │─ GET /polling?sid=… ────────────────────►│  Wait for next event (up to 30 s)
   │◄─ {"id":"…","state":{…}} ───────────────│  Push on state change
   │◄─ "_" (heartbeat, no change in 30 s) ──│  Reconnect immediately
   │                                          │
   │  [page changes]                          │
   │─ POST /states/unsubscribe?sid=… ────────►│  Unsubscribe old patterns
   │─ POST /states/subscribe?sid=… ──────────►│  Subscribe new patterns
   └─ GET /polling?sid=… ────────────────────►│  Continue loop
```

**Targeted subscription — no global `*`:**

Subscriptions are scoped to the `adapter.instance` namespace of each ID currently visible on the page. Given visible IDs like `hm-rpc.0.MEQ1234567.1.STATE` and `alias.0.heating.temp`, the app subscribes `hm-rpc.0.*` and `alias.0.*` — not `*`. This means the ioBroker adapter only forwards changes for those namespaces instead of broadcasting all state changes across the entire installation.

```
Visible IDs on page          →  Subscribe patterns
─────────────────────────────────────────────────
hm-rpc.0.MEQ1234567.1.STATE  →  hm-rpc.0.*
hm-rpc.0.MEQ1234567.1.LOWBAT →  (already covered by hm-rpc.0.*)
alias.0.heating.temp          →  alias.0.*
0_userdata.0.myvar            →  0_userdata.0.*
```

The first pattern is probed sequentially (to detect a 404 unsupported response); remaining patterns are subscribed in parallel. On page change or unmount, all subscribed patterns are unsubscribed in parallel before the new subscribe runs.

**Cache update on push event:**

When the server pushes a state change event, the app updates all active React Query batch caches that contain that ID — the table row updates immediately without a round-trip. The detail modal query (`useStateDetail`) is also updated if that ID is currently open.

**Reconnect on disconnect:**

If the server sends `{ "disconnect": true }` or the connection drops, the app waits 5 s and then restarts the full subscribe → poll loop with a new `sid`.

| Method | Path | When | Notes |
|--------|------|------|-------|
| POST | `/states/subscribe?sid=…&method=polling` | Page load / page change | One call per pattern; first sequential, rest parallel |
| POST | `/states/unsubscribe?sid=…` | Page change / unmount | All old patterns in parallel |
| GET | `/polling?sid=…&connect&timeout=30000` | After subscribe | `&connect` signals first call; server responds with `_` when ready |
| GET | `/polling?sid=…&timeout=30000` | Continuous loop | Server blocks up to 30 s; responds with JSON event or `_` heartbeat |

**Fallback behavior:**

If the REST API adapter returns HTTP 404 on `/states/subscribe` (older adapter versions, or running as a web extension), the long-poll path is disabled for the session. The app falls back to **interval polling every 10 s** using `getStatesBatch` for the visible page IDs only.

| Mode | Trigger | State refresh |
|------|---------|---------------|
| Long-poll active | Subscribe succeeds | Push (sub-second latency); no periodic batch fetch |
| Long-poll unsupported | 404 on subscribe | Batch fetch every 10 s, visible IDs only |

---

### History Queries

History is fetched exclusively from the **`sql.0` adapter** via ioBroker's `sendTo` command mechanism. The History and InfluxDB adapters are not supported.

```
POST /command/sendTo
Body: { "adapterInstance": "sql.0", "command": "getHistory", "message": { "id": "…", "options": { … } } }
```

All history data is treated as immutable once fetched (`staleTime: Infinity`). Re-fetching only happens when the user changes the time range or aggregation in the modal.

| Method | Path | Command | Purpose |
|--------|------|---------|---------|
| POST | `/command/sendTo` | `getHistory` | Fetch time-series data for the selected range and aggregation |
| POST | `/command/sendTo` | `delete` | Delete a single history entry by timestamp |
| POST | `/command/sendTo` | `deleteRange` | Delete all entries in the visible time window |
| POST | `/command/sendTo` | `deleteAll` | Delete entire history for the datapoint |
| POST | `/command/sendTo` | `getDpOverview` | List all datapoints stored in the DB (Database Overview modal) |
| POST | `/command/sendTo` | `query` | Raw SQL — value count per datapoint and DB-name rename (`UPDATE datapoints`) |

---

### Write Operations

All writes go directly to the REST API. React Query optimistic updates (`onMutate`) apply the new value to the cache immediately — the table row reflects the change before the server confirms. On error the cache is rolled back to the previous value.

| Operation | Method | Path | Notes |
|-----------|--------|------|-------|
| Write state value | PATCH | `/state/:id` | `{ val, ack }` — optimistic update in table |
| Create / update object | PUT | `/object/:id` | Full object replace; cache invalidated after |
| Delete object | DELETE | `/object/:id` | Single or batch of 8 parallel; both object and state deleted |
| Rename / move | PUT old + DELETE old | `/object/:id` | New ID created, old ID deleted; state copied |

---

## Local Storage

| Key | Contents |
|-----|----------|
| `iobroker-app-settings` | Full `AppSettings` object: language, dateFormat, visibleCols, extraQuickFilters, toolbarLabels, pageSize, tableFontSize, treeFontSize, treeCountMode, showDesc, groupByPath, treeViewMode, adminPort, customDefaultWidths, customMinWidths, customMaxWidths, objectsRefreshInterval, includeScripts, shortenGroupPaths, showObjectIcons, showObjectTypeIcons, animateGroupExpand, showUnitInValue, showAckInValue, showTypeInValue |
| `iobroker-expert-mode` | Expert mode on/off (`"true"` / `"false"`) |
| `iobroker-col-widths` | Column widths in px per column key |
| `iobroker-filter-state` | Last active filter state (pattern, historyOnly, smartOnly, page, colFilters, roomFilters, functionFilters, quickPatterns, treeFilter, …) — restored on reload |
| `iobroker-saved-filters` | Array of named saved filter snapshots (name + full filter state) |
| `iobroker-explorer-sidebar-width` | Sidebar width in px |
| `iobroker-explorer-sidebar-collapsed` | Sidebar collapsed state (`"true"` / `"false"`) |
| `ioBrokerHost` | Last configured ioBroker host string (`ip:port`) |
| `iob-script-used-ids-v1` | JSON array of datapoint IDs referenced in javascript.0 scripts (script index cache) |
| `iob-script-used-ids-ts` | Unix timestamp of when the script index was last built (1 h TTL) |
| `theme` | `"light"`, `"dark"`, `"abyss"`, `"catppuccin-frappe"`, `"catppuccin-macchiato"`, or `"catppuccin-mocha"` (legacy `"obsidian"` migrates to `"catppuccin-mocha"`) |

---

## Project Structure

| Path | Contents |
|------|----------|
| `src/types/iobroker.ts` | TypeScript interfaces (IoBrokerState, IoBrokerObject, …) |
| `src/api/iobroker.ts` | REST API client with global object cache, alias reverse map, enum helpers, saved-connection management (`SavedConnection`, `switchToConnection`) |
| `src/api/dbBackup.ts` | IO-free dump format: build / serialize / validate / parse, restore classification, filename |
| `src/hooks/useStates.ts` | Re-export barrel (useObjectMutations + useEnumMutations) |
| `src/hooks/useObjectQueries.ts` | React Query hooks (objects, states, history, room/function enums, CRUD) |
| `src/hooks/useObjectMutations.ts` | Mutation hooks for object CRUD (create, update, delete, rename, move) |
| `src/hooks/useEnumMutations.ts` | Mutation hooks for enum membership (room/function add/remove) |
| `src/hooks/useSocketIO.ts` | Socket.io realtime transport (state + object change subscriptions, diff-based resubscribe) |
| `src/hooks/useLongPolling.ts` | Targeted long-poll subscribe/unsubscribe loop; `derivePatterns()` helper |
| `src/hooks/useStateListModals.ts` | State and handlers for all modals opened from StateList/StateTree |
| `src/hooks/useStateListView.ts` | Sorting, filtering and grouping logic extracted from StateList |
| `src/hooks/useTreeState.ts` | Tree expand/collapse state and logic for StateTree |
| `src/hooks/useColumnResize.ts` | Drag-to-resize column logic with `localStorage` persistence |
| `src/hooks/useBatchEdit.ts` | Batch edit state and mutation logic for checked rows |
| `src/hooks/useApiConnectivity.ts` | Online/offline detection and periodic connectivity probe |
| `src/hooks/useDbBackup.ts` | Runs export and restore of `ts_*` rows: batched fetch with progress/abort, row cap, `INSERT IGNORE` writes |
| `src/hooks/useEscapeKey.ts` | Shared ESC key handler for modals |
| `src/hooks/useInstallPrompt.ts` | Captures `beforeinstallprompt`; exposes `canInstall` / `install` for the header install button |
| `src/pwa.ts` | Service worker registration; `setPwaCallbacks()` / `triggerSwUpdate()` |
| `src/components/PwaManager.tsx` | Renders nothing; wires the PWA update / offline-ready callbacks to toasts |
| `src/hooks/queryKeys.ts` | Centralized React Query key factory |
| `src/context/ThemeContext.tsx` | Light/dark mode context with localStorage persistence |
| `src/context/ToastContext.tsx` | Toast notification context |
| `src/context/FilterContext.tsx` | Search pattern, filters, saved filters, filter history |
| `src/context/SelectionContext.tsx` | Selected ID, open modal tracking |
| `src/context/UIContext.tsx` | AppSettings, expert mode, script index state; persists to `localStorage` |
| `src/context/PanelContext.tsx` | Per-panel context for dual-pane mode (colFilters, pattern, treeFilter, fulltextEnabled) |
| `src/components/Layout.tsx` | App shell: header, collapsible sidebar, drag-resize |
| `src/components/SearchBar.tsx` | Pattern search input with wildcard support |
| `src/components/StateTree.tsx` | Hierarchical object tree with context menu |
| `src/components/HostConnectedButton.tsx` | Read-only connection status badge in header (connected/disconnected, active host, realtime transport) |
| `src/components/LanguageDropdown.tsx` | EN/DE language selector |
| `src/components/TypeIcon.tsx` | Object type icon component |
| `src/components/statelist/StateList.tsx` | Main table: columns, sorting, filters, context menu, batch edit bar, threshold highlighting |
| `src/components/statelist/StateListToolbar.tsx` | Toolbar extracted from StateList (New, Export, Import, Enums, Statistics, Optimize, Database, Script Index) |
| `src/components/statelist/StateRow.tsx` | Individual virtualized table row |
| `src/components/statelist/BatchComboControl.tsx` | Combo dropdown used in batch edit bar and OptimizeModal |
| `src/components/statelist/StateListColumns.ts` | Column definitions, keys, labels, default widths |
| `src/components/statelist/StateListConstants.ts` | Virtual row height, overscan, fixed column widths |
| `src/components/statelist/StateListUtils.ts` | Pure utility functions (name extraction, threshold check, …) |
| `src/components/history/HistoryChart.tsx` | Recharts chart with time range, aggregation, multi-series, zoom/pan, periodic comparison, stats, export PNG, delete functions |
| `src/components/history/HistoryChartUtils.ts` | Chart helper utilities (aggregation, data processing) |
| `src/components/editor/ObjectDrawer.tsx` | Resizable right-hand drawer frame (default surface): width (`AppSettings.drawerWidth`), scoped Escape handler, divider drag; selection-following and the dirty gate come from `useEditorSelection` |
| `src/components/editor/ObjectEditModal.tsx` | Full-screen dialog frame (opt-in via `AppSettings.editorAsModal`), the pre-drawer behavior; same `useEditorSelection` hook, renders through the shared `ui/Modal` shell |
| `src/components/editor/useEditorSelection.ts` | Shared selection-following + dirty-gate hook consumed by both frames: `shownId` (lags the selection while a draft is dirty), the discard-changes prompt, rename/move follow, delete-elsewhere close |
| `src/components/editor/ObjectEditor.tsx` | Editor body (tabs: Details, JSON, Alias, Custom Settings, SmartName, Usage, History), frame-agnostic; opened on row click, context menu, tree folder pencil, or the "Toggle object editor" palette command |
| `src/utils/panelSlots.ts` | IO-free `panelSlotClasses()`: which pane gets `order`/`hidden` classes when the drawer surface is open in dual-pane mode (a no-op when the dialog surface is active) |
| `src/components/modals/HistoryModal.tsx` | Full-size history modal with extra series management (up to 4 additional datapoints) |
| `src/components/modals/NewDatapointModal.tsx` | Form for creating new datapoints |
| `src/components/modals/CreateAliasModal.tsx` | Dialog for creating a single alias datapoint |
| `src/components/modals/AutoCreateAliasModal.tsx` | Batch-create aliases for all child states of a device/channel |
| `src/components/modals/AliasReplaceModal.tsx` | Find & Replace in alias target IDs across all `alias.0.*` objects |
| `src/components/modals/CopyDatapointModal.tsx` | Dialog for copying datapoints; includes alias target replacement for `alias.0.*` sources |
| `src/components/modals/RenameDatapointModal.tsx` | Dialog for renaming a datapoint ID |
| `src/components/modals/MoveDatapointModal.tsx` | Dialog for moving a datapoint to a new path |
| `src/components/modals/ImportDatapointsModal.tsx` | Dialog for importing datapoints from JSON |
| `src/components/modals/ValueEditModal.tsx` | Standalone modal for editing a datapoint value |
| `src/components/modals/ConfirmDialog.tsx` | Generic confirmation dialog |
| `src/components/modals/MultiDeleteDialog.tsx` | Bulk delete dialog with progress |
| `src/components/modals/EnumManagerModal.tsx` | Room and function enum manager |
| `src/components/modals/OptimizeModal.tsx` | Metadata quality scanner with inline batch fix controls |
| `src/components/modals/TreeStatsModal.tsx` | Namespace statistics table with subtree delete and script index |
| `src/components/modals/DbOverviewModal.tsx` | Lists datapoints stored in the `sql.0` database (getDpOverview); per-column filters, per-row value count, DB rename, refresh, per-row clear / full remove / JSON export |
| `src/components/modals/DpValuesModal.tsx` | Stored value rows for one datapoint; row count + oldest-value badges, inline edit, dedupe, 3-month purge, JSON export |
| `src/components/modals/OrphanValuesModal.tsx` | Scans `ts_*` for value rows whose id is gone from `datapoints`; per-group export and delete with SQL preview |
| `src/components/modals/DbBackupModal.tsx` | Restores a JSON dump: file picker, per-series ok/missing/blocked status, batched `INSERT IGNORE` |
| `src/components/modals/HelpModal.tsx` | In-app help / feature overview |
| `src/components/modals/SettingsModal.tsx` | All settings tabs (Connection, Display, Columns, Filters) |
| `src/components/modals/StateListModals.tsx` | Modal container rendered within StateList context |
| `src/components/tabs/DetailsTab.tsx` | Details tab of the object editor (editable fields + live value + mini history chart) |
| `src/components/tabs/AliasTab.tsx` | Alias tab; supports separate read/write IDs and JS conversion formulas with inline tester |
| `src/components/tabs/JsonTab.tsx` | Raw JSON editor tab |
| `src/components/tabs/CustomTab.tsx` | `common.custom` adapter settings tab |
| `src/components/tabs/UsageTab.tsx` | Usage tab: incoming alias references, `common.custom` mentions on other objects, javascript.0 scripts that reference the current datapoint ID |
| `src/components/ui/ContextMenu.tsx` | Portal-based right-click menu |
| `src/components/ui/ColPicker.tsx` | Column visibility picker dropdown |
| `src/components/ui/SortHeader.tsx` | Sortable column header with resize handle |
| `src/components/ui/StyledCheckbox.tsx` | Styled checkbox used in table rows and batch bar |
| `src/components/ui/TsRangeFilterControl.tsx` | Timestamp range filter input for the Last Update column |
| `src/components/ui/ToastContainer.tsx` | Toast notification renderer |
| `src/components/ui/IdSuggestInput.tsx` | ID input with autocomplete suggestions from known object IDs |
| `src/components/cells/EditableNameCell.tsx` | Inline-editable Name cell |
| `src/components/cells/EditableRoleCell.tsx` | Role cell with autocomplete portal dropdown |
| `src/components/cells/EditableRoomCell.tsx` | Room cell with portal dropdown |
| `src/components/cells/EditableFunctionCell.tsx` | Function cell with portal dropdown |
| `src/components/cells/EditableValueCell.tsx` | Value cell with inline editor |
| `src/components/cells/EditableUnitCell.tsx` | Unit cell (searchable dropdown) |
| `src/components/cells/EditableTypeCell.tsx` | Type cell |
| `src/components/cells/CopyIdButton.tsx` | Copy-to-clipboard button for ID cells |
| `vite.config.ts` | Dev server + API proxy; reads `VITE_IOBROKER_TARGET` from `.env.local` |
| `nginx.conf` | Nginx config for Docker (SPA fallback, REST API proxy, Socket.io proxy on `/socket.io/`) |
| `Dockerfile` | Multi-stage build (Node 22 → Nginx Alpine) |
| `docker/entrypoint.sh` | Generates `/config.js` from `IOBROKER_HOST` / `IOBROKER_PORT` on container start; exits if `IOBROKER_HOST` is missing |
