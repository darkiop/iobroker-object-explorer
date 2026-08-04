# Ideas

**Collection point for new ideas.** Anything that is a *direction* rather than a defect lands here first — UI reworks, new features, workflow changes. Concrete small defects go to [bugs.md](bugs.md), audit findings to [findings.md](findings.md). Once an idea grows into a plan, the plan file is linked from its row and the idea stays as the record of *why*.

**Status:** ⬜ open · 🔧 partial · ✅ done · ➖ dropped

Each idea keeps a stable letter ID (`A`, `B`, …) for its lifetime — plans, commits and bug entries refer to it. A new idea gets the next free letter, appended to the section it fits; sections group by theme, not by age.

The status column carries the date of the check. A later pass gets a **new** column to its right, the old one stays — so it is readable what shipped when and what quietly regressed. Add a matching `<col>` to the `<colgroup>` when doing so.

The column **What it changes** is the one-line pitch. Longer rationale, shipped notes and follow-ups live in [Details](#details) below, linked from the ID.

The tables are HTML rather than Markdown because Markdown has no column widths: columns 1 and 2 fixed, the rest grow. The widths apply in the VS Code preview; GitHub strips `style` attributes and renders a plain table.

---

## 1 · Navigation & discoverability

Getting to an action at all. The app has 25 dialogs and a token search syntax, and neither advertised itself before the palette landed.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Idea</th><th align="left">What it changes</th><th align="left">Evidence</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td><a href="#a--command-palette-ctrlk">A</a></td><td>Command palette (<code>Ctrl+K</code>)</td><td>One searchable entry point to every dialog, every toolbar action and jump-to-ID — lets the toolbar shrink to the frequent actions</td><td><code>src/context/CommandContext.tsx</code>, <code>src/components/ui/CommandPalette.tsx</code>, <code>src/utils/commandMatch.ts</code>; <code>Ctrl+K</code> in <a href="../src/components/Layout.tsx#L135">Layout.tsx:135</a></td><td>✅</td></tr>
<tr><td><a href="#d--keyboard-navigation-gaps">D</a></td><td>Keyboard navigation gaps</td><td>Space toggles a row checkbox, <code>/</code> focuses the search box</td><td>↑/↓/Enter/Escape in <a href="../src/components/statelist/StateList.tsx#L771">StateList.tsx:771</a>; <code>Ctrl+B</code> / <code>Ctrl+K</code> / <code>Ctrl+.</code> / <code>Ctrl+F</code> / <code>?</code> in <code>Layout.tsx</code>. Both remaining shortcuts still missing</td><td>🔧</td></tr>
<tr><td><a href="#g--advertise-the-search-syntax">G</a></td><td>Advertise the search syntax</td><td>Make the <code>room:</code> / <code>function:</code> / <code>type:</code> / <code>role:</code> / <code>id:</code> / <code>name:</code> / <code>desc:</code> tokens visible without typing into the box first</td><td><code>src/components/SearchBar.tsx</code> supports them with autocomplete; the palette surfaces them, the search box itself still advertises nothing</td><td>⬜</td></tr>
<tr><td><a href="#m--search-in-the-settings-modal">M</a></td><td>Search in the Settings modal</td><td>A filter box in the Settings header that finds a setting by its label across all six tabs, so a known option does not have to be hunted tab by tab</td><td>43 fields in <code>AppSettings</code> spread over the six tabs of <code>settingsTab</code> (<a href="../src/components/modals/SettingsModal.tsx#L84">SettingsModal.tsx:84</a>) in a 1385-line component; labels are 89 inline <code>isEn ? …</code> ternaries, so no list of them exists to search. Matcher reusable from <code>src/utils/commandMatch.ts</code></td><td>⬜</td></tr>
</tbody>
</table>

## 2 · Layout & surfaces

Where things are drawn: toolbar density, the dialog layer, and whether editing takes a modal or a column.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Idea</th><th align="left">What it changes</th><th align="left">Evidence</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td><a href="#b--toolbar-restructure">B</a></td><td>Toolbar restructure</td><td>Cluster the 12 flat buttons into groups, add an overflow menu, deduplicate the <code>RotateCcw</code> icon, move the destructive reset into Settings</td><td>Create / Export / Analyze groups + <code>MoreHorizontal</code> overflow in <a href="../src/components/statelist/StateListToolbar.tsx#L185">StateListToolbar.tsx:185</a>; reset now in the SettingsModal “Danger zone” (<a href="../src/components/modals/SettingsModal.tsx#L723">SettingsModal.tsx:723</a>)</td><td>✅</td></tr>
<tr><td><a href="#c--shared-modal-shell">C</a></td><td>Shared modal shell</td><td>One <code>&lt;Modal&gt;</code> primitive for portal, backdrop, animation, z-layering, focus trap and <code>role="dialog"</code>, plus a stack so Escape reaches only the topmost dialog</td><td><code>ui/Modal.tsx</code> + <code>useFocusTrap.ts</code> + <code>useModalStack.ts</code>; 25 components render through it, only the documented opt-outs still hand-roll <code>fixed inset-0</code></td><td>✅</td></tr>
<tr><td><a href="#e--detail-drawer-instead-of-modal">E</a></td><td>Detail drawer instead of modal</td><td>Row click opens a resizable right-hand column instead of a modal, so the table stays visible while editing</td><td><code>src/components/editor/ObjectDrawer.tsx</code>, <code>ObjectEditor.tsx</code>, <code>src/utils/panelSlots.ts</code>; design in <a href="superpowers/done/2026-07-31-object-drawer-design.md">2026-07-31-object-drawer-design.md</a></td><td>✅</td></tr>
<tr><td><a href="#h--line-numbers-in-the-json-editor">H</a></td><td>Line numbers in the JSON editor</td><td>A gutter next to the JSON tab’s editor, so a parse error’s line can be located; switchable off via a checkbox in the tab header</td><td><code>src/components/tabs/JsonTab.tsx</code> — the <code>&lt;pre&gt;</code>/<code>&lt;textarea&gt;</code> overlay has no gutter and the tab has no header row at all</td><td>⬜</td></tr>
<tr><td><a href="#l--mobile-view--responsive-ui">L</a></td><td>Mobile view / responsive UI</td><td>Make the app usable on a phone and a tablet: a layout below the 17-column table, touch-capable drag handles, and a replacement for the right-click context menu</td><td>19 breakpoint utilities in the whole <code>src/</code> tree (17× <code>sm:</code>, 1× <code>md:</code>, 1× <code>lg:</code>) across 3 files; the only mobile logic is the sidebar auto-collapse at &lt;768 px (<a href="../src/components/Layout.tsx#L59">Layout.tsx:59</a>) and <code>max-md:!w-full</code> on the drawer (<a href="../src/components/editor/ObjectDrawer.tsx#L120">ObjectDrawer.tsx:120</a>); dividers are <code>onMouseDown</code>-only (<a href="../src/components/Layout.tsx#L470">Layout.tsx:470</a>, <a href="../src/components/editor/ObjectDrawer.tsx#L113">ObjectDrawer.tsx:113</a>), row actions hang off <code>onContextMenu</code> (<a href="../src/components/statelist/StateRow.tsx#L213">StateRow.tsx:213</a>)</td><td>⬜</td></tr>
</tbody>
</table>

## 3 · Feedback

Whether a mutation tells the user it happened.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Idea</th><th align="left">What it changes</th><th align="left">Evidence</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td><a href="#f--toast-coverage">F</a></td><td>Toast coverage</td><td>Wire the existing toast system into every mutation, not only some</td><td>Wired in <code>StateList</code> (single + multi delete), the editable cells, <code>useBatchEdit</code>, <code>OptimizeModal</code>, <code>TrashModal</code>, the DB modals, <code>ScriptsTab</code>, <code>StateTree</code>. Still silent: <code>RenameDatapointModal</code>, <code>MoveDatapointModal</code>, <code>CopyDatapointModal</code>, <code>CreateAliasModal</code>, <code>ImportDatapointsModal</code></td><td>🔧</td></tr>
</tbody>
</table>

## 4 · Editing behaviour

When a change is written back to ioBroker — immediately or on an explicit Save.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Idea</th><th align="left">What it changes</th><th align="left">Evidence</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td><a href="#i--autosave-toggle-in-the-details-tab">I</a></td><td>Autosave toggle in the Details tab</td><td>A checkbox in the Details tab that turns the tab’s write-on-change behaviour off, collecting the fields into a draft that an explicit Save button commits</td><td><code>src/components/tabs/DetailsTab.tsx</code> — <code>saveField()</code> fires from <code>onChange</code>/<code>onBlur</code> per field (<a href="../src/components/tabs/DetailsTab.tsx#L229">DetailsTab.tsx:229</a>); the tab has no draft and never reports dirty, so <code>ObjectEditor</code>’s <code>isDirty</code>/<code>handleSave</code> skip it entirely (<a href="../src/components/editor/ObjectEditor.tsx#L135">ObjectEditor.tsx:135</a>)</td><td>⬜</td></tr>
</tbody>
</table>

## 5 · Object hygiene

Gaps in the object tree that the app can see but currently only reports in a dedicated dialog.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Idea</th><th align="left">What it changes</th><th align="left">Evidence</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td><a href="#j--materialise-virtual-ancestors-from-the-editor">J</a></td><td>Materialise virtual ancestors from the editor</td><td>When the open datapoint has a virtual (object-less) ancestor, the editor offers to create it as folder / device / channel — the same action <code>VirtualFoldersModal</code> already has, but in context instead of in a separate dialog</td><td>Enumeration + create in <a href="../src/components/modals/VirtualFoldersModal.tsx#L25">VirtualFoldersModal.tsx:25</a> and <a href="../src/components/modals/VirtualFoldersModal.tsx#L43">:43</a>; the editor already synthesises a folder skeleton for a virtual folder that is opened <em>directly</em> (<a href="../src/components/editor/useEditorSelection.ts#L135">useEditorSelection.ts:135</a>) but never looks at the ancestors of a state</td><td>⬜</td></tr>
</tbody>
</table>

## 6 · Platform & dependencies

The runtime the app is built on, rather than anything a user can see.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Idea</th><th align="left">What it changes</th><th align="left">Evidence</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td><a href="#k--react-19-upgrade">K</a></td><td>React 19 upgrade</td><td>Move <code>react</code> / <code>react-dom</code> from 18.3.1 to 19.x and the matching <code>@types/*</code> — a maintenance step, no user-visible feature</td><td>Every React-consuming dependency already declares <code>^18 || ^19</code>; the code has no removed API (<code>defaultProps</code>, <code>propTypes</code>, string refs, <code>findDOMNode</code>, <code>ReactDOM.render</code>, <code>useRef&lt;T&gt;()</code> without an argument, global <code>JSX.Element</code>) and both ref callbacks use block bodies</td><td>⬜</td></tr>
</tbody>
</table>

## 7 · Alias workflows

Creating and wiring `alias.0.*` objects — the app's most-used editing path after the inline cells.

<table width="100%">
<colgroup>
<col style="width: 4.5rem">
<col style="width: 16rem">
<col>
<col>
<col>
</colgroup>
<thead><tr><th align="left">#</th><th align="left">Idea</th><th align="left">What it changes</th><th align="left">Evidence</th><th align="left">2026-08-04</th></tr></thead>
<tbody>
<tr><td><a href="#n--drop-target-aware-alias-drag--drop">N</a></td><td>Drop-target-aware alias drag &amp; drop</td><td>Dropping a row on an <em>empty</em> alias wires that alias to the source instead of creating a second one; dropping on a folder / device / channel creates a new alias inside it, as today</td><td>Drop targets are container nodes only — <code>!node.isLeaf &amp;&amp; fullPath.startsWith('alias.')</code> (<a href="../src/components/StateTree.tsx#L116">StateTree.tsx:116</a>), so an existing alias state can't be a target; every drop routes to <code>CreateAliasModal</code> with a synthesised new id (<a href="../src/App.tsx#L895">App.tsx:895</a>). The “alias without any target defined” predicate already exists in <a href="../src/utils/filterObjectIds.ts#L132">filterObjectIds.ts:132</a></td><td>⬜</td></tr>
</tbody>
</table>

---

## Details

### A · Command palette (Ctrl+K)

Single entry point to all dialogs, all toolbar actions, and jump-to-ID navigation. Lets the toolbar shrink to only frequent actions. Reuses the suggestion-building machinery from `SearchBar.tsx`.

Highest leverage of the list: fixed discoverability and toolbar crowding in one move.

### B · Toolbar restructure

Cluster buttons into Create / Data / Analyze / View groups, add an overflow menu at narrow widths, deduplicate the `RotateCcw` icon, and move the destructive settings reset into the Settings modal where it belongs.

Cheap, introduced no new concepts.

Shipped as Task 9 of the command-palette plan: Create and Export are dropdown menus, Analyze became the `MoreHorizontal` overflow menu, and the settings reset moved into the SettingsModal “Danger zone” (it reaches the hidden table-layout-reset command via `findCommand`).

### C · Shared modal shell

Extract one `<Modal>` primitive handling portal, backdrop, animation, z-layering, focus trap, and `role="dialog"`. All modal files shrink and their behavior becomes consistent. A modal stack makes Escape reach only the topmost dialog, fixing the nested-confirm collisions that four dialogs worked around with inline ternaries.

Mostly a refactor, but it closed a real accessibility gap — no dialog trapped focus before.

Shipped: `ui/Modal.tsx` owns portal, backdrop, animation, z-layering (`base` / `nested` / `top`), focus trap, `role="dialog"`, and Escape via the module-level `useModalStack`. Opt-outs are deliberate and documented in CLAUDE.md — the non-dismissible `batchProgress` overlay in `StateListModals.tsx`, plus the portal-positioned cell dropdowns and `TsRangeFilterControl`, which are not dialogs.

### D · Keyboard navigation gaps

Largely already done: ↑/↓ row navigation, Enter to open, and Tab to switch panels all exist. Remaining gaps are small — Space to toggle a row checkbox, `/` to focus search. Low value on its own; fold into another keyboard-touching change rather than planning separately.

`Ctrl+K` joined the global set in the meantime, which makes `/` less urgent.

### E · Detail drawer instead of modal

Row click opens a right-side panel rather than a modal, so the table stays visible and values can be compared while editing. Larger change, and it overlaps with dual-pane mode — got its own design pass.

Shipped: the editor renders as a resizable drawer (`AppSettings.drawerWidth`, 25–70 %) on the right, driven by one app-level instance off `SelectionContext` instead of the three render sites the old modal had (`App.tsx`, `StateListModals`, `StateTree`). ↑/↓ in the table follows the drawer when it is open; Escape closes it via a scoped handler rather than joining `useModalStack`. In dual-pane mode the drawer takes the right slot and the inactive panel hides through `panelSlotClasses()` without unmounting, so its column widths and scroll position survive. Saving on JSON/Alias/Custom/SmartName no longer closes the editor — a toast confirms and it stays open, which was the actual point of the change.

Acceptance for the drawer/dialog rework is tracked in [manuel-tests.md](manuel-tests.md).

### F · Toast coverage

Wire the existing toast system into all mutations (rename, move, delete, batch edit). Small change, large gain in perceived quality.

Done for delete (single and multi), batch edit, the editable cells, and the DB / trash / optimize modals. Rename, move, copy, create-alias, and import still complete silently — the cheapest remaining item on this list.

### G · Advertise the search syntax

`SearchBar.tsx` supports `room:`, `function:`, `type:`, `role:`, `id:`, `name:`, `desc:` tokens with autocomplete. Nothing in the UI advertises this — a user has to type into the box to discover it. The command palette surfaces the tokens as entries, which covers part of it, but the box itself still shows a bare placeholder.

Options not yet decided: a hint row under the focused box, a `?` affordance in the box, or a line in `HelpModal`.

### H · Line numbers in the JSON editor

The JSON tab is a transparent `<textarea>` over a syntax-highlighted `<pre>` (`JsonTab.tsx`), scroll-synced by a transform. It has no line numbers, so `jsonError` — which reports a position — cannot be followed to a place in the document without counting lines by hand. A gutter column left of the editor, sharing the `MONO` metrics and the same scroll sync, closes that.

Optional rather than always-on: the gutter costs horizontal width, and the drawer surface can be narrow (`drawerWidth` goes down to 25 %). A checkbox in the tab header turns it off.

Open points: the tab currently has **no** header row — the editor fills the whole tab body — so a header has to be introduced along with the checkbox, and it should look the same on the drawer and dialog surfaces. Where the flag lives is also undecided: `AppSettings` (persisted, shared with the Settings modal) is the obvious home, but a purely local `useState` would keep the settings surface from growing for a per-view toggle. Wrapping is not a problem here — `MONO` sets `whiteSpace: 'pre'`, so one source line is one visual row and the gutter stays aligned.

### I · Autosave toggle in the Details tab

The Details tab writes every field back the moment it changes: `saveField()` calls `onExtend` from a select's `onChange` and from a text input's `onBlur`, and Min/Max/Step do the same. There is no draft and no Save — the tab is invisible to `ObjectEditor`'s `isDirty`/`handleSave`, which only know the four draft tabs (JSON / Alias / Custom / SmartName). Consequence: tabbing through the fields of a live datapoint fires one PUT per field, a mistyped role is already committed before it can be corrected, and the dirty gate in `useEditorSelection` never protects Details edits because there is nothing dirty to protect.

The proposal is a checkbox in the Details tab that makes this explicit. Autosave on = today's behaviour, unchanged, and the default. Autosave off = the fields feed a local draft, the tab reports dirty like the others, and a Save button commits all changed fields in one `onExtend`.

Open points:

- **Where the flag lives.** Same question as H: `AppSettings` (persisted, one more row in the Settings modal) versus a local `useState` per editor instance. Unlike H this one changes *write* semantics rather than a view detail, which argues for persisted — a user who wants the safety wants it every session.
- **Scope.** Details only, or also the inline cell editors in the table and the batch bar? Those have the same write-on-change shape. Keeping it to Details is the small version; a global "confirm before writing" is a different, larger idea.
- **Interaction with the dirty gate.** Once Details participates in `isDirty`, the discard prompt in `useEditorSelection` starts firing for it — which is the point, but it means the "unsaved changes" wording and the switch/close prompts need to cover a tab that previously could not be dirty.
- **Live value vs. metadata.** The tab also shows the current value and a mini chart; those are reads, not edits, and stay unaffected.

### J · Materialise virtual ancestors from the editor

A datapoint like `alias.0.haus.eg.wohnzimmer.temperatur` can exist while `alias.0.haus`, `alias.0.haus.eg` and `alias.0.haus.eg.wohnzimmer` have no object at all — ioBroker never requires the intermediate levels. `VirtualFoldersModal` already finds them (walk every id's intermediate segments, keep the prefixes with no `allObjects` entry, depth ≥ 3) and already creates them with one click as folder / device / channel via `useCreateDatapoint`. But it is a separate dialog that has to be opened deliberately, with a filter box over the whole install — the user has to already suspect the problem.

The idea puts the same offer where the problem is noticed: while editing an object, whether on the drawer or the dialog surface. The editor knows the id; splitting it and checking `allObjects` for each ancestor is the same three lines `VirtualFoldersModal` uses. If any ancestor is missing, show a hint with the missing ids and the folder / device / channel buttons per level. Reuse `useCreateDatapoint` so both paths create identical objects — the name defaults to the last segment, as in the modal.

Note the editor already handles the *direct* case: open a virtual folder node from the tree and `useEditorSelection` synthesises a folder skeleton, so saving materialises it. What is missing is the *ancestor* case — nothing looks upward from the object being edited.

Open points:

- **Where the hint sits.** Details tab (next to the id) versus a strip in the editor header shown for every tab. The header is the honest place — it is a property of the id, not of the Details fields — but it costs vertical space on a narrow drawer.
- **Which type to default to.** The modal offers all three with no default. In the editor a single "create as folder" primary with the other two behind it would keep the hint to one line; folder is the safe choice for a pure grouping level.
- **How many levels at once.** Three missing ancestors means either three buttons or a "create all missing levels as folder" action. The bulk version is what most users want, but it also creates objects the user never looked at.
- **Depth floor.** Same rule as the modal and the separator rows: skip depth ≤ 2 (`alias`, `alias.0`) — those are adapter namespaces, not user folders, and are legitimately object-less.
- **Read-only case.** The hint must not appear for a datapoint whose ancestors exist as `device`/`channel` — only for genuinely absent ones.

### K · React 19 upgrade

The app pins `react` / `react-dom` at `^18.3.1` (18.3.1 installed). React 19 is the current line (19.2.8 as of 2026-08-04); 18.x gets no new work. Nothing in the app *wants* React 19 — `use`, Actions, `useOptimistic` and the compiler are all unused, `ref`-as-prop would only retire two `forwardRef` call sites, and the improved hydration errors are irrelevant for an SPA with no SSR. So this is a maintenance step: stay on a supported branch, keep the `@types` in sync with what the ecosystem ships against.

**Dependencies are not the blocker.** Every React-consuming package already lists 19 in its peer range: `recharts` 3.8.1, `@tanstack/react-query` 5.100, `@tanstack/react-virtual` 3.13, `lucide-react` 0.575, `react-error-boundary` 6.1, and `@testing-library/react` 16.3 (whose `@testing-library/dom` 10.4.1 peer is installed). Vite 5 and `@vitejs/plugin-react` 4 don't care which React version is resolved. TypeScript 5.6 is new enough for `@types/react` 19.

**The code has no removed-API surface either.** A scan for the usual 19 breakages found nothing: no `defaultProps` or `propTypes`, no string refs, no `ReactDOM.render` or `findDOMNode`, no `react-dom/test-utils`, no global `JSX.Element` (only `React.ReactElement` in `Tooltip.tsx`), no `useRef<T>()` without an argument (an error under the 19 types), and no `element.ref` access. `main.tsx` already uses `createRoot`. The two ref callbacks — `StyledCheckbox.tsx:16` and `StateList.tsx:1227` — both have block bodies with no return value, so 19's ref-cleanup semantics can't misread them.

The mechanical part is therefore small:

```
npm i react@^19 react-dom@^19
npm i -D @types/react@^19 @types/react-dom@^19
npx tsc --noEmit -p tsconfig.app.json && npm test && npm run build
```

Open points — all runtime, none of them type-level:

- **Realtime patching under the new scheduler.** 19 changes batching and scheduling details, and `realtimePatch.ts` is exactly the code that has already frozen the UI once on 18. The 100 ms flush window, the `setQueriesData` scan cost and the `states.detail` write suppression were all tuned against 18's behaviour. Verification is the existing tooling, not the test suite: run `scripts/freeze-probe.js`, compare `statesDetail`, `cacheEventsPerSec`, `valuesKeyKB` and `blockedMs` against a pre-upgrade baseline on a large install.
- **StrictMode ref cleanup in the virtualized table.** `main.tsx` renders under `StrictMode`, and 19 double-invokes ref cleanups. `StateList`, the portal-positioned cell dropdowns (`cells/Editable*.tsx`) and `ui/ContextMenu.tsx` all position themselves from `getBoundingClientRect()` inside effects — the class of code most likely to notice. jsdom won't catch it; this is browser work, so it belongs on [manuel-tests.md](manuel-tests.md).
- **Whether to take it at all right now.** The upside is supportability, not capability. Reasonable to hold until something in the list above actually needs a 19 feature, or until a dependency drops 18 — the argument for doing it early is only that the diff is this small today and grows once the drawer work settles into more code.

### L · Mobile view / responsive UI

The app is a desktop app that happens to render in a browser. `index.html` sets the viewport meta and ships a PWA manifest, so a phone can install it — and then gets a 17-column table with pixel column widths, a 360 px sidebar, and a right-hand editor drawer sized in percent of a window that is 390 px wide.

What exists today is not nothing, but it is close to it: 19 responsive utilities in the whole `src/` tree (17× `sm:`, 1× `md:`, 1× `lg:`) spread over three files. The only real logic is `Layout.tsx` — `isMobile` at `< 768 px` forces the sidebar collapsed and renders it as an overlay instead of a column — plus `max-md:!w-full` on `ObjectDrawer`, which makes the drawer take the full width below `md`. Everything else assumes a mouse and ≥ 1200 px.

The gaps, roughly in order of how much they block actual use:

- **The table.** 17 columns (`ALL_COLUMNS` in `StateListColumns.ts`) with resizable pixel widths and a virtualizer. On a phone this is a horizontal scroll container with no useful default. Options: a breakpoint-driven column subset (id + value + a chevron), or a genuinely different card row below `md` — the virtualizer supports a different row renderer, so this is not a rewrite.
- **Touch on the drag handles.** Both dividers are `onMouseDown`-only (`Layout.tsx:470` sidebar, `ObjectDrawer.tsx:113` drawer), as is column resizing via `useColumnResize`. Touch never fires `mousedown` reliably for a drag. Migrating the three to `onPointerDown` + `setPointerCapture` is mechanical and would also simplify the current `mousemove`/`mouseup`-on-window bookkeeping.
- **The context menu.** `StateRow` hangs every row action off `onContextMenu` (`StateRow.tsx:213`). There is no right-click on touch. Long-press is the conventional answer, but it collides with text selection and with scroll-start; an explicit "⋮" affordance per row is duller and works.
- **Dual-pane and the drawer.** Both split an already-narrow width. Below `md` dual-pane should be unavailable rather than merely cramped, and the editor surface should force to the dialog (full-screen) frame — note `editorSurface` freezes for the lifetime of an open editor, so a rotation mid-edit must not swap the frame.
- **The dialogs.** They size in `max-w-*` + `max-h-[80vh]`, which degrades acceptably, but the wide ones (`HistoryModal`, `DbOverviewModal`, `OptimizeModal`) are table-shaped inside and hit the same problem as the main table.
- **Hover-only affordances.** The pencil icons in the editable cells, the row action icons and `Tooltip` all appear on hover. On touch there is no hover state, so these are invisible until tapped.

Open points:

- **Target device.** Tablet (≥ 768 px landscape) is a much smaller job than phone (390 px) — the tablet case is mostly "make the drag handles work and stop opening two panes". Deciding whether the phone is in scope at all determines whether this is one plan or three.
- **Same components or a mobile route.** A breakpoint-driven variant inside the existing components keeps one code path but pushes conditionals into `StateList`; a separate mobile shell duplicates state wiring. Given `PanelContext` / `SelectionContext` already carry the state, the variant approach looks right.
- **Scope of the PWA claim.** The manifest is already shipped and `PwaManager` handles the install prompt, so an installed app that is unusable on the device it installed to is the current state — that is the strongest argument for doing at least the tablet half.

### M · Search in the Settings modal

`AppSettings` has 43 fields, and `SettingsModal.tsx` is 1385 lines rendering them across six tabs (`connections` / `display` / `columns` / `database` / `filters` / `namespaces`, `settingsTab` at line 84). Finding a setting whose name you remember — `includeIdPrefixes`, "show unit in value", the trash retention — means clicking through tabs and scanning. A filter box in the modal header that matches labels across *all* tabs and shows the hits with their tab as context fixes that, the same way the command palette fixed dialog discoverability (idea A).

The matching itself is solved: `utils/commandMatch.ts` already does the fuzzy scoring for the palette and is not coupled to commands.

**The actual work is that no list of settings exists.** Labels are 89 inline `isEn ? 'Show unit' : 'Einheit anzeigen'` ternaries in JSX — there is no registry mapping a setting to its label, its tab and its position. Nothing can search that. So this idea is mostly the refactor that produces such a manifest, and only then a box on top of it.

Approaches, in rising order of effort and payoff:

- **DOM filter.** Give each setting row a `data-search` attribute with its labels, and hide non-matching rows with CSS while showing all six tabs' contents at once. Cheap, needs no manifest — but "show all tabs" fights the current single-tab render, and the strings are still duplicated into the attribute.
- **Manifest + jump.** A `SETTINGS_INDEX` array of `{ key, labelEn, labelDe, tab, anchor }` next to the modal. Search renders a result list; picking one switches `settingsTab` and scrolls the row into view with a brief highlight. The labels stay where they are, so the manifest can drift out of sync with the JSX — a test that asserts every `AppSettings` key appears in the index keeps at least the coverage honest.
- **Extract the labels first.** Move the 89 ternaries into `utils/i18n.ts` like the rest of the user-facing text, then derive the manifest from the keys. Correct, removes the drift risk, and is a large mechanical diff in a file nobody wants to touch twice.

Open points:

- **Which of the three.** The middle one is the honest default; the third is the middle one plus an i18n cleanup that is worth doing on its own merits but should not be smuggled in under a search feature.
- **Reach beyond labels.** Should the search also match the `AppSettings` key itself (`drawerWidth`) and the help text under a row? Matching keys is what makes it useful when the docs or CLAUDE.md name a setting; it costs nothing once the manifest exists.
- **Relation to the palette.** The palette could surface individual settings as entries ("Settings → Trash retention") instead of the modal growing its own box. That is a different shape — global rather than in-context — and cheaper if the manifest exists. Worth deciding before building, because both consume the same manifest and only one needs to be built first.

### N · Drop-target-aware alias drag & drop

Today drag & drop has exactly one outcome. `StateTree` marks a node droppable when `!node.isLeaf && node.fullPath.startsWith('alias.')` (`StateTree.tsx:116`) — a *container* under `alias.`, tested by tree shape, not by object type. The drop handler reads `application/iobroker-id`, rejects sources that are themselves aliases, and calls `onDropAlias(sourceId, fullPath)`; `App.tsx` stores that and opens `CreateAliasModal` with `initialAliasId = targetPath + '.' + <last segment of the source>`. So every drop means "create a new alias here", and an existing alias state — a leaf — cannot be a drop target at all.

Two outcomes instead of one, chosen from what was dropped on:

- **Empty alias → use it as the target.** An `alias.0.*` state that exists but has no `common.alias.id` is a shell waiting to be wired. Dropping a source on it should set that source as its target rather than creating a sibling alias next to it. The predicate is already written: `filterObjectIds.ts:132` treats "no target defined" as dangling for the dangling-alias filter. Extract it to a shared helper so the drop test and the filter cannot drift apart.
- **Folder / device / channel → create inside.** What happens today, but decided by `obj.type` instead of by `!node.isLeaf`. The two disagree on virtual folders — a tree node with no object at all is currently a valid drop target, which is idea [J](#j--materialise-virtual-ancestors-from-the-editor)'s territory: either refuse the drop or materialise the folder as part of it.

Open points:

- **Aliases that are already wired.** A leaf alias *with* a target is the dangerous case — silently repointing it is data loss. Refusing the drop is the safe default; an explicit overwrite confirmation naming the old and the new target is the useful one. Not the same decision as the empty case, and it should not be smuggled in with it.
- **Which surface handles the wiring.** `CreateAliasModal` is create-shaped: it takes an alias id, checks `existingIds` for collisions, and creates. Wiring an existing object is an edit, so the natural target is the editor's Alias tab prefilled with the source, or a small confirm dialog. Reusing `CreateAliasModal` would mean teaching it a second mode.
- **`read` / `write` split.** `common.alias.id` is either a string or `{ read, write }` — `filterObjectIds` already handles both. A drop sets the plain string; what a drop should do to an alias that has separate read/write ids is undecided (leave alone and open the Alias tab, most likely).
- **Where you can drop.** Drop targets are `StateTree` nodes only; the lists are drag *sources* (`dragEnabled` in `App.tsx:984`/`:1040`). Empty aliases show up as *rows* in the other pane, which is where a user would try to drop them — so this idea probably implies making `StateList` rows drop targets too, which is the larger half of the work.
- **Telling the two apart while dragging.** Container nodes currently get one `isDragOver` highlight. With two outcomes the affordance has to distinguish them — `dropEffect = 'link'` for wiring versus `'copy'` for creating is the free part, a distinct highlight colour the visible one.

---

## 2026-07-21 observations

The original snapshot that produced ideas A–F. Kept as the rationale; most points no longer describe the current code. Superseded ones are struck through.

- ~~**Toolbar is flat and crowded.**~~ *(resolved — B)* `StateListToolbar.tsx` rendered 12 always-visible buttons with no grouping and no overflow handling. In icon-only mode (`showToolbarLabels: false`) discoverability dropped to zero — the only affordance was a `title` tooltip.
- ~~**Icon collision.**~~ *(resolved — B)* `RotateCcw` was used twice with different meanings: script index refresh (harmless, repeatable) and settings reset / clear localStorage (destructive). The destructive one also sat directly next to “Fit columns to container”, which is harmless.
- ~~**No shared modal shell.**~~ *(resolved — C)* 23 modal components each hand-rolled their own `fixed inset-0` overlay markup. A `useEscapeKey` hook existed and 19 dialogs used it, so Escape was largely handled — but backdrop opacity and blur, entry animations, and z-index were inconsistent (`bg-black/60` vs `bg-black/50`; `z-50` vs `z-[60]` vs `z-[9998]`; `VirtualFoldersModal` had no backdrop click-to-close at all). No dialog anywhere set `role="dialog"`, `aria-modal`, or trapped focus.
- ~~**No global command entry point.**~~ *(resolved — A)* Three global shortcuts existed in `Layout.tsx`: `Ctrl+B` (sidebar), `Ctrl+.` (settings), `Ctrl+F` (search). Row-level navigation (↑/↓, Enter, Tab to switch panels) already existed per `HelpModal`'s `SHORTCUTS` list. What was missing was a single searchable entry point to the dialogs and toolbar actions.
- **Search syntax is powerful but hidden.** *(still open — G)* The palette now surfaces search tokens, but the search box itself still advertises nothing.
- **Toasts exist but are barely wired.** *(partly resolved — F)* `ToastContext` / `ToastContainer` were mounted in `App.tsx` with `OptimizeModal` the only consumer. Rename, move, copy, create-alias and import are still silent.

## Recommendation

**A, B, C and E shipped.** What is left: finish F in the five silent modals, fold D's two shortcuts into the next keyboard-touching change, decide on a form for G, and decide where H's and I's toggles live before building either — both face the same `AppSettings`-vs-local question, so decide them together. J is the cheapest of the open set: the enumeration and the create call both already exist in `VirtualFoldersModal`, only the placement is new. K stands apart from all of them — no user-visible effect, no design decision, just a dependency bump whose only real cost is re-verifying the realtime path in a browser. L is the opposite end of the scale — the largest open item by far, and its first decision (tablet only, or phone too) splits it into a plan of a very different size either way. M is small in its visible part and mostly a refactor underneath: decide whether the settings manifest feeds the modal, the palette, or both before writing any of it. N's first half (empty alias → wire it) is cheap and reuses an existing predicate; its second half (make list rows drop targets) is a separate, larger piece and should be scoped as one.

Planned in:
- [superpowers/done/2026-07-21-modal-shell.md](superpowers/done/2026-07-21-modal-shell.md) — idea C, done
- [superpowers/done/2026-07-21-command-palette.md](superpowers/done/2026-07-21-command-palette.md) — ideas A and B, B in full as Task 9 (depends on the shell), done
- [superpowers/done/2026-07-31-object-drawer.md](superpowers/done/2026-07-31-object-drawer.md) — idea E, done (design: [superpowers/done/2026-07-31-object-drawer-design.md](superpowers/done/2026-07-31-object-drawer-design.md))

Cross-check: [superpowers/plan-implementation-status.md](superpowers/plan-implementation-status.md)
