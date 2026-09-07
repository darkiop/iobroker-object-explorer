# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-09-07

First stable release. React 18 + TypeScript SPA for browsing and editing
ioBroker objects and states over the REST API.

### Search & Filters
- Pattern search with wildcards, full-text and exact-match modes, ID autocomplete.
- Type / room / function filters, quick-filter buttons, history / SmartName / dangling-alias filters.
- Combinable filters, folder scoping, saved filter sets, filter history, session restore.

### Object Tree
- Hierarchical adapter and path views with per-type icons, object counters and indicators.
- Collapsible drag-resizable sidebar, independent font size, hover actions and context menu.

### Table
- Virtualized, sortable, resizable, groupable table with per-column filters and column picker.
- Threshold highlighting, value/room/function color coding, configurable font size and density.
- Value column: toggle unit, ack indicator and object-type icon inside the cell
  (`showUnitInValue`, `showAckInValue`, `showTypeInValue`), each independent of the
  standalone Unit / Ack / Type column.
- All layout state persisted to localStorage.

### Object Editor
- Two frames: resizable drawer (default) or full-screen dialog (`editorAsModal`).
- Tabs: Details (live value + mini chart), JSON, Alias (read/write formulas + tester),
  Custom, Scripts, SmartName, History.
- Inline cell editors for name, role, room, function, type, unit and value; batch editing across checked rows.

### Datapoint Operations
- Create, copy, rename, move, import and delete datapoints.
- Alias tooling: create, auto-create for a device/channel, find & replace across targets.
- Trash bin (Papierkorb) with per-entry restore and backup-before-delete for destructive actions.

### History & Database (sql.0)
- History charts with up to 4 extra series, periodic comparison, stats, zoom/pan and PNG export.
- SQL database overview, per-datapoint value inspection, orphan-row scan, JSON backup and restore.

### Analysis
- Metadata quality scanner with inline batch fixes, namespace stats, virtual-folder enumeration.

### Realtime & Connection
- socket.io (default) with long-polling fallback; live cache patching, no auth (trusted networks only).
- Configurable connection: Vite proxy, direct connect, or nginx / Docker single-port setup.

### UI & Platform
- 6 themes (light, dark, abyss, 3× catppuccin), EN/DE i18n.
- Command palette (Ctrl+K), dual-pane mode, drag-and-drop alias prefill, PWA support.
- Docker image and docker-compose deployment.

[1.0.0]: https://github.com/darkiop/iobroker-object-explorer/releases/tag/v1.0.0
