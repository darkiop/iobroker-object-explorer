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
<tr><td><a href="#r--one-cursor-instead-of-selection-plus-focus-ring">R</a></td><td>One cursor instead of selection plus focus ring</td><td>↑/↓ move the selection whether or not the editor is open, instead of moving a bare focus ring while the old selection stays lit somewhere else</td><td>Reported from test <strong>E6</strong> in <a href="manuel-tests.md">manuel-tests.md</a>: after closing the drawer the arrows visibly move a ring, not the highlight. Split lives in <code>nextArrowSelection()</code> (<code>src/components/statelist/StateListUtils.ts</code>, <code>select: false</code> while the editor is closed) and <code>focusedId</code> in <code>StateList.tsx</code></td><td>⬜</td></tr>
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
<tr><td><a href="#h--line-numbers-in-the-json-editor">H</a></td><td>Line numbers in the JSON editor</td><td>A gutter next to the JSON tab’s editor, so a parse error’s line can be located — shipped always-on, without the tab header or the setting the first design wanted</td><td>Gutter column + <code>GUTTER</code> metrics in <code>src/components/tabs/JsonTab.tsx</code>, error line from <code>src/utils/jsonErrorLine.ts</code></td><td>✅ 2026-09-28</td></tr>
<tr><td><a href="#y--indentation-keys-in-the-json-editor">Y</a></td><td>Indentation keys in the JSON editor</td><td>Tab / Shift+Tab indent and dedent in the JSON tab instead of moving focus, and Enter keeps the current indent and opens a brace pair</td><td><code>src/utils/textIndent.ts</code> (pure edits) behind the <code>onKeyDown</code> of <code>src/components/tabs/JsonTab.tsx</code>; written through <code>execCommand('insertText')</code> so the textarea keeps its native undo</td><td>✅ 2026-09-28</td></tr>
<tr><td><a href="#o--make-every-statelist-font-size-settable">O</a></td><td>Make every StateList font size settable</td><td><code>tableFontSize</code> currently resizes only the <code>td</code>/<code>th</code> text; badges, icons, group separators and the header keep their hardcoded sizes. Put all of them under the setting</td><td>The setting reaches the table as <code>data-table-fontsize</code> on the scroll container (<a href="../src/components/statelist/StateList.tsx#L982">StateList.tsx:982</a>) and three CSS rules that hit <code>td</code>/<code>th</code> only (<a href="../src/styles/table.css#L21">styles/table.css:21-26</a>); 85 hardcoded <code>text-*</code> utilities inside <code>statelist/</code> + <code>cells/</code> (70× <code>text-xs</code>, 8× <code>text-sm</code>, 4× <code>text-[10px]</code>, 2× <code>text-[8px]</code>, 1× <code>text-[11px]</code>) sit on child elements and so never inherit it</td><td>✅ 2026-08-14</td></tr>
<tr><td><a href="#q--expand-the-drawer-into-the-full-screen-dialog">Q</a></td><td>Expand the drawer into the full-screen dialog</td><td>A button in the drawer header that reopens the same object in the full-screen editor dialog and closes the drawer — per object, without going through Settings</td><td>The drawer header holds exactly one control, the close <code>X</code> (<a href="../src/components/editor/ObjectDrawer.tsx#L122">ObjectDrawer.tsx:122</a>); <code>editorSurface</code> is state that re-resolves <em>only while the editor is closed</em> (<a href="../src/context/SelectionContext.tsx#L80">SelectionContext.tsx:80-85</a>) and its setter is deliberately not exported (<a href="../src/context/SelectionContext.tsx#L88">SelectionContext.tsx:88-91</a>)</td><td>⬜</td></tr>
<tr><td><a href="#u--expand-to-level-controls-in-the-toolbar">U</a></td><td>Expand-to-level controls in the toolbar</td><td>Quick controls that expand the grouped table down to level 1 / 2 / 3 / all, instead of the single all-or-nothing toggle buried in the header checkbox cell</td><td>The only bulk control is one button in the <code>th</code> that flips <code>collapsedPrefixes</code> between <code>null</code> (all collapsed) and <code>new Set()</code> (all expanded) — <a href="../src/components/statelist/StateList.tsx#L1036">StateList.tsx:1036-1045</a>. Per-level sets are one filter away: <code>allSepPrefixes</code> already holds every ancestor prefix at every depth (<a href="../src/components/statelist/StateList.tsx#L492">StateList.tsx:492-506</a>)</td><td>⬜</td></tr>
<tr><td><a href="#l--mobile-view--responsive-ui">L</a></td><td>Mobile view / responsive UI</td><td>Make the app usable on a phone and a tablet: a layout below the 17-column table, touch-capable drag handles, and a replacement for the right-click context menu</td><td>19 breakpoint utilities in the whole <code>src/</code> tree (17× <code>sm:</code>, 1× <code>md:</code>, 1× <code>lg:</code>) across 3 files; the only mobile logic is the sidebar auto-collapse at &lt;768 px (<a href="../src/components/Layout.tsx#L59">Layout.tsx:59</a>) and <code>max-md:w-full!</code> on the drawer (<a href="../src/components/editor/ObjectDrawer.tsx#L120">ObjectDrawer.tsx:120</a>); dividers are <code>onMouseDown</code>-only (<a href="../src/components/Layout.tsx#L470">Layout.tsx:470</a>, <a href="../src/components/editor/ObjectDrawer.tsx#L113">ObjectDrawer.tsx:113</a>), row actions hang off <code>onContextMenu</code> (<a href="../src/components/statelist/StateRow.tsx#L213">StateRow.tsx:213</a>)</td><td>⬜</td></tr>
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
<tr><td><a href="#f--toast-coverage">F</a></td><td>Toast coverage</td><td>Wire the existing toast system into every mutation, not only some</td><td>Wired in <code>StateList</code> (single + multi delete), the editable cells, <code>useBatchEdit</code>, <code>OptimizeModal</code>, <code>TrashModal</code>, the DB modals, <code>UsageTab</code>, <code>StateTree</code>. Still silent: <code>RenameDatapointModal</code>, <code>MoveDatapointModal</code>, <code>CopyDatapointModal</code>, <code>CreateAliasModal</code>, <code>ImportDatapointsModal</code></td><td>🔧</td></tr>
<tr><td><a href="#p--move-the-toasts-to-the-bottom-left">P</a></td><td>Move the toasts to the bottom left</td><td>Toasts stack in the bottom-<em>right</em> corner, which is exactly where the editor drawer is — the surface whose saves produce most of the toasts. Move them to the bottom left</td><td><code>fixed bottom-4 right-4 z-9999</code> in <a href="../src/components/ui/ToastContainer.tsx#L10">ToastContainer.tsx:10</a>; the drawer owns the right column at 25–70 % width (<code>AppSettings.drawerWidth</code>)</td><td>⬜</td></tr>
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
<tr><td><a href="#t--rethink-and-define-expert-mode">T</a></td><td>Rethink and define expert mode</td><td>Decide what expert mode <em>is</em>. Today there are two unrelated flags with the same name, the global one changes exactly one widget, and out of the box it cannot be toggled at all</td><td>Global <code>expertMode</code> lives outside <code>AppSettings</code> in its own <code>localStorage</code> key (<a href="../src/context/UIContext.tsx#L352">UIContext.tsx:352</a>), reaches only <a href="../src/components/cells/EditableValueCell.tsx#L67">EditableValueCell.tsx:67</a>, and its one toggle is the header wrench (<a href="../src/App.tsx#L581">App.tsx:581</a>) behind <code>showExpertButton</code>, which defaults to <strong>false</strong>. A second, unrelated <code>useState(false)</code> named <code>expertMode</code> sits in <a href="../src/components/editor/ObjectEditor.tsx#L69">ObjectEditor.tsx:69</a></td><td>⬜</td></tr>
<tr><td><a href="#w--device-type-templates-when-creating-a-device">W</a></td><td>Device type templates when creating a device</td><td>Creating a <code>device</code> or <code>channel</code> can apply one of 37 ioBroker device types and create its states in one submit, instead of nine trips through the dialog</td><td><code>src/utils/deviceTemplatesData.ts</code> (generated from <code>iobroker.type-detector@3.0.5</code> by <code>scripts/gen-device-templates.mjs</code>) behind <code>src/utils/deviceTemplates.ts</code>, rules in <code>src/utils/templateSelection.ts</code>, UI in <code>src/components/modals/DeviceTemplatePicker.tsx</code>, write path <code>useCreateObjectsMany</code> in <code>src/hooks/useObjectMutations.ts</code></td><td>✅ 2026-09-20</td></tr>
<tr><td><a href="#x--edit-commonstates-in-the-object-editor">X</a></td><td>Edit <code>common.states</code> in the object editor</td><td>A <strong>States</strong> tab that edits the value→label map as rows instead of raw JSON, reads all three ioBroker encodings and saves the object form</td><td><code>src/utils/commonStates.ts</code> (<code>parseStates</code>/<code>statesToValue</code>/<code>validateStates</code>/<code>lookupStateLabel</code>) behind <code>src/components/tabs/StatesTab.tsx</code>, wired into <code>src/components/editor/ObjectEditor.tsx</code>; <code>src/components/cells/EditableValueCell.tsx</code> and <code>src/components/modals/ValueEditModal.tsx</code> now read through it, so the array and string encodings render labels too</td><td>✅ 2026-09-27</td></tr>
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
<tr><td><a href="#v--usage-tab">V</a></td><td>Usage tab</td><td>The object editor's Scripts tab became a Usage tab: alias-reverse references and <code>common.custom</code> mentions on other objects now sit alongside the existing script-source search, all reusing already-cached data (no new REST calls)</td><td><code>src/api/iobroker.ts</code> <code>findCustomReferences</code>; <code>src/components/tabs/UsageTab.tsx</code> (renamed from <code>ScriptsTab.tsx</code>); wired in <a href="../src/components/editor/ObjectEditor.tsx">ObjectEditor.tsx</a></td><td>✅</td></tr>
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

## 8 · Import &amp; export

What leaves the app in a file, and whether it can come back in.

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
<tr><td><a href="#s--redefine-what-an-export-contains">S</a></td><td>Redefine what an export contains</td><td>Decide per format what it is <em>for</em> and hold it to that — today neither JSON nor CSV is a superset of the other, neither carries state values, and CSV ignores the configured columns</td><td>JSON goes through <code>buildExportPayload()</code> at six call sites; CSV is hand-rolled inline with nine fixed columns in <a href="../src/components/statelist/StateList.tsx#L646">StateList.tsx:646-682</a>, has no test and no import path. Room/function exist only in the CSV, everything else only in the JSON (<code>enums</code> is dropped by <a href="../src/utils/exportSchema.ts#L36">exportSchema.ts</a>)</td><td>⬜</td></tr>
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

Open points at the time: the tab has **no** header row — the editor fills the whole tab body — so a header would have to be introduced along with the checkbox, and it would have to look the same on the drawer and dialog surfaces. Where the flag lives was undecided: `AppSettings` (persisted, shared with the Settings modal) is the obvious home, but a purely local `useState` would keep the settings surface from growing for a per-view toggle. Wrapping is not a problem here — `MONO` sets `whiteSpace: 'pre'`, so one source line is one visual row and the gutter stays aligned.

**➖ Dropped 2026-08-13, then shipped — see below.** A design was brainstormed to the point of a written spec — gutter as a sibling flex column, error line derived from the `JSON.parse` position, flag in `AppSettings` without a Settings-modal row — and then discarded before implementation. The cost is a header row the tab does not otherwise need, a persisted setting, and a second scroll-sync target, all to serve an error that only appears on a failed Save. Reopen as a new idea if the JSON tab grows into a real editing surface.

### Y · Indentation keys in the JSON editor

The other half of [H](#h--line-numbers-in-the-json-editor): the JSON tab was a `<textarea>` with no key handling at all, so `Tab` moved focus out of the editor and `Enter` dropped the caret to column 0. Hand-editing a `JSON.stringify(obj, null, 2)` document meant retyping the indentation of every new line by hand.

Shipped: `src/utils/textIndent.ts` returns a single contiguous `TextEdit` (`{ start, end, text, selStart, selEnd }`) per key, and `JsonEditor`'s `onKeyDown` writes it.

- `Tab` pads to the next two-space tab stop from the caret's column; a selection spanning lines indents each of them and leaves blank lines blank.
- `Shift+Tab` removes up to one level (or a single tab) per touched line, and **returns `null` when there is nothing to remove** — the handler then skips `preventDefault()`, so the key still moves focus backwards out of the editor. That is the deliberate keyboard escape hatch from the Tab trap; forwards, Escape already leaves the editor (the drawer hands focus back to the table, the dialog closes).
- `Enter` carries the current line's leading whitespace over, adds a level after an opening `{`/`[`, and pushes a directly following `}`/`]` onto its own line at the outer level.

Why one replacement rather than a new document: the edit goes through `document.execCommand('insertText', …)`, which keeps the textarea's **native undo stack** alive, so Ctrl+Z still walks back through Tab presses. A plain `onChange(newValue)` would have silently killed undo for the whole editor. The `onChange` path is kept as a fallback for environments without `execCommand` (jsdom, so the component test exercises exactly that branch), and the post-edit selection is applied in a `useLayoutEffect` keyed on `value` because the fallback only reaches the DOM after React commits.

Not included here: the line-number gutter of [H](#h--line-numbers-in-the-json-editor) — which this idea reopened, and which shipped right after. Neither needs a tab header row or a persisted setting.

**✅ Shipped 2026-09-28**, after [Y](#y--indentation-keys-in-the-json-editor) turned the tab into a real editing surface — exactly the condition the drop note named. What was built is the cheap half of the 2026-08-13 spec:

- **Always on, no setting and no tab header.** Both costs the drop note weighed are simply not paid: nothing was added to `AppSettings`, the Settings modal is untouched, and the tab body still has no header row. The gutter is 2–3 characters wide plus 16 px of padding, which the 25 % drawer absorbs.
- **Alignment is metric sharing, not guessing.** `GUTTER` in `JsonTab.tsx` derives `fontFamily`, `fontSize`, `lineHeight` and `paddingTop` from `MONO`, so a number sits on its line's baseline; one number per line is a block `<div>`, which inherits that line height. `whiteSpace: 'pre'` on the editor means one source line is one visual row, so nothing can drift (the drop note already established this).
- **The second scroll-sync target is one line.** `syncScroll()` sets the gutter's `translateY` from the same `scrollTop` it already read for the `<pre>`. Vertically only — the numbers must not scroll sideways out of view.
- **The error line is derived, not counted by hand.** `src/utils/jsonErrorLine.ts` reads `line N` when the engine gives one and falls back to counting newlines up to `position N`, because the `JSON.parse` message differs per engine: V8 appends `(line 3 column 5)` to a position, older V8 has only the position, SpiderMonkey has only the line. A message with neither — a save failure, say — marks nothing. The line is clamped to the document.
- The gutter is `aria-hidden`, like the highlight `<pre>` it sits next to; the textarea stays the only thing in the a11y tree.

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

### V · Usage tab

The editor's `ScriptsTab` only answered "does a script reference this id?" — the alias-reverse map and `common.custom` were both already computed/cached elsewhere in the app (`StateList`'s Alias column, nowhere for custom) but never surfaced per-object. Renamed to `UsageTab` and extended with two more independent sections, no new network calls since both new sources reuse data the editor already had cached.

Explicit non-goal: no `StateList` table column or bulk used/unused indicator — this stays a per-object lookup tool, like the script search it grew out of. VIS views, Node-RED flows, and Blockly configuration live outside the ioBroker object tree and aren't reachable through the REST API — stated as a known limitation in the tab itself rather than worked around.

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

What exists today is not nothing, but it is close to it: 19 responsive utilities in the whole `src/` tree (17× `sm:`, 1× `md:`, 1× `lg:`) spread over three files. The only real logic is `Layout.tsx` — `isMobile` at `< 768 px` forces the sidebar collapsed and renders it as an overlay instead of a column — plus `max-md:w-full!` on `ObjectDrawer`, which makes the drawer take the full width below `md`. Everything else assumes a mouse and ≥ 1200 px.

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

### O · Make every StateList font size settable

**✅ Done 2026-08-14** ([spec](superpowers/specs/2026-08-14-statelist-font-sizes-design.md) · [plan](superpowers/plans/2026-08-14-statelist-font-sizes.md)). Shipped as a CSS custom-property ladder (`--oe-fs` / `--oe-tree-fs` + derived `--oe-fs-*` / `--oe-icon*`) keyed off `data-table-fontsize` / `data-tree-fontsize` stamped on `<html>`, with cells using `text-(length:--oe-fs*)` and icons scaling via `.oe-fs-scope svg` buckets. Resolutions to the open points below: **one master knob** per surface (no per-role knobs); **row height stays independent** (rows are content-height, the virtualizer re-measures on a font change, plus a small `FONT_ROW_BONUS_PX` estimate nudge); **tree unified** onto the same ladder (`--oe-tree-fs`, `nodeFontClass` threading removed); toolbar / batch bar / column picker deliberately **left fixed** (chrome). `normal` renders pixel-identical to before.

`tableFontSize` exists and has four steps (`small` / `normal` / `large` / `xl`, `UiFontSize` in `UIContext.tsx:6`), but it reaches almost nothing. `StateList` puts `data-table-fontsize` on the scroll container (`StateList.tsx:982`) and `src/styles/table.css:21-26` turns that into three rules — `font-size` on `td` and `th`, `!important`, and nothing for `normal` at all. Everything nested inside a cell carries its own Tailwind size utility, which sets its own `font-size` and therefore never inherits the cell's: 85 of them across `statelist/` and `cells/` (70× `text-xs`, 8× `text-sm`, 4× `text-[10px]`, 2× `text-[8px]`, 1× `text-[11px]`). So the badges, the role and type chips, the group separator rows, the alias sub-rows and the column header labels all stay put while the setting is dragged from `small` to `xl` — which is what makes the setting feel broken rather than subtle.

The fix is to make the hardcoded sizes *relative* to one value the setting controls, instead of adding more absolute steps:

- **A CSS custom property on the container.** `data-table-fontsize` sets `--oe-table-font` (including a rule for `normal`, so the scale is complete), and the cells' own utilities become `em`-based — a badge that is `text-[10px]` today becomes ~`0.8em` of the cell size. Deliberately-smaller elements stay proportionally smaller at every step, which is the behaviour a user expects from a font-size control.
- **Drop the `!important`.** It exists to beat the utilities; once the utilities are relative it is no longer needed, and it currently makes the whole area hard to override anywhere else.

Open points:

- **One knob or several.** "All font sizes settable" can mean one master size that everything scales from, or separate knobs for rows / header / badges / group separators. One master with fixed proportions is far less surface — worth confirming which is meant before building.
- **Row height has to follow.** The virtualizer measures with `estimateSize: () => ROW_HEIGHT_PX[appSettings.rowHeight]` (`StateList.tsx:709`) — a fixed pixel height per row from a *separate* setting. Enlarge the text without touching `rowHeight` and the text clips. Either the two settings get coupled (font size picks a minimum row height) or `xl` text has to stay inside the largest row height.
- **Unify with the tree.** `treeFontSize` is the same concept implemented differently — a class mapping at `StateTree.tsx:501` (`text-xs` / `text-sm` / `text-base` / `text-lg`) rather than a data attribute plus CSS. Whichever mechanism wins here should be the one the tree uses too, otherwise the same setting behaves differently in two places.
- **Where it stops.** The toolbar, batch bar and column picker sit outside the scroll container. They are part of "the StateList" to a user but outside the current attribute's reach.

### P · Move the toasts to the bottom left

`ToastContainer` is a portal fixed at `bottom-4 right-4` (`ToastContainer.tsx:10`). That corner stopped being free when the drawer shipped: `ObjectDrawer` owns the right column at 25–70 % of the window, and the drawer is precisely the surface that emits the toasts — idea [E](#e--detail-drawer-instead-of-modal) made saving on JSON/Alias/Custom/SmartName *keep the editor open and confirm with a toast* instead of closing it. So the confirmation lands on top of the thing it is confirming. Same for the full-screen dialog surface and for the wide table-shaped modals.

The change itself is one class swap plus the animation: `right-4` → `left-4`, and `slide-in-from-bottom-2` reads better as a slide from the left once the stack sits there.

Open points:

- **The left corner is not empty either.** The sidebar is the left column (`Layout.tsx`, 360 px default, resizable 180–600, collapsible). Bottom-left covers the bottom of the tree instead of the editor. The trade is deliberate — the tree is a navigation surface you are not looking at while a save completes, the editor is — but it is a trade, not a free win.
- **Fixed or settable.** An `AppSettings.toastPosition` with the four corners removes the argument entirely and costs one setting; against it, the settings surface is already 43 fields (see [M](#m--search-in-the-settings-modal)), and a corner is the kind of thing that should just be right.
- **Follow the sidebar instead of the viewport.** A third option: anchor the stack to the *table* area rather than the window, so it never covers either side panel. More correct, more layout coupling — the container currently portals to `document.body` and knows nothing about the layout.
- **Not a bug entry.** The current position is a defensible pre-drawer choice rather than a defect, which is why this is an idea and not a `bugs.md` row — but it is small enough to fold into any other toast work, e.g. the remaining silent modals of [F](#f--toast-coverage).

### Q · Expand the drawer into the full-screen dialog

The two editor frames are chosen once, by `AppSettings.editorAsModal` (or forced to the dialog by `panel2Open`). Switching means opening Settings, flipping a toggle, and closing and reopening the editor — because `editorSurface` is frozen for the lifetime of an open editor. But the choice is often per *object*: the Details tab is comfortable in a 40 % drawer, a deep JSON document or the History tab wants the whole window. A button in the drawer header — the header currently holds nothing but the close `X` (`ObjectDrawer.tsx:122`) — that reopens the current object in the dialog and closes the drawer covers that without touching the setting.

**This is a deliberate exception to the freeze, and has to be built as one.** `SelectionContext` re-resolves `editorSurface` only while `editorOpen` is false (`SelectionContext.tsx:80-85`), and `setEditorSurface` is not part of the context value (`:88-91`) precisely so nothing can swap the frame mid-edit. The reason is the draft: swapping frames unmounts `ObjectEditor`, and with it the JSON / Alias / Custom / SmartName drafts and the dirty gate that protects them. So the button needs an explicit, narrow escape hatch rather than the general setter being exported.

What the button has to carry across:

- **The draft.** Three options, in rising order of cost: reuse the existing discard confirm (`useEditorSelection`'s `pending` already renders a "Discard changes?" dialog for the switch and close cases — the swap is a third case of the same kind); disable the button while `isDirty`; or lift the drafts out of `ObjectEditor` so they survive the remount. The first is honest and cheap, the third is the only one that makes the button feel free.
- **The active tab.** `editInitialTab` already exists in the context and is how other call sites open the editor on a given tab. The tab is `ObjectEditor`-internal state though, so it has to be reported upward — `onDirtyChange` is the precedent for that shape.
- **Scroll position and the id.** `shownId` may lag `selectedId` while dirty; the swap must carry `shownId`, not `selectedId`, or it silently reopens a different object.

Open points:

- **One-way or both ways.** The symmetric button in `ObjectEditModal` ("collapse into the drawer") is the obvious counterpart, but it is only legal when `panel2Open` is false — dual-pane always forces the dialog. So the expand direction is unconditional and the collapse direction is conditional, which is an asymmetry worth deciding on rather than discovering.
- **Whether it persists.** One-shot for this object (the setting stays untouched, the next object opens in the drawer again) versus writing `editorAsModal`. One-shot matches the ask; persisting would make a per-object action silently change a global preference.
- **Where the affordance sits.** Next to the `X` is the natural place, and it is also the only place — but two icon buttons in a bare header start to want a real toolbar row, which the drawer does not have yet. Related to [H](#h--line-numbers-in-the-json-editor), which also wants a header row it has to invent first.

---

### R · One cursor instead of selection plus focus ring

The table draws two positions. With the editor open, ↑/↓ move the **selection** — the blue row — and the editor follows. With it closed, they move only a **focus ring**, and the previously selected row keeps its blue fill wherever it happens to be; Enter turns the ring into a selection and opens the editor. That split is deliberate: `nextArrowSelection()` returns `select: false` while the editor is closed, and B-20 rejected an effect that would drag `focusedId` along with every `selectedId` change, because selections also arrive from the tree, the palette and the context menu, where no table cursor should move.

Reported from E6: after closing the drawer the arrows keep working, but what moves is the ring, and the expectation was the highlight. The complaint is not that the ring exists — it is that **two markers are visible at once and they disagree**, one saying "this is where you are", the other "this is what you picked".

Directions, cheapest first:

- **Make the two agree visually.** Keep the model, drop the divergence: while the editor is closed, either the ring subsumes the old selection (the previously selected row loses its fill once the ring moves off it) or the ring is drawn as a faint version of the selection so the pair reads as one cursor and its trail. No behaviour change, so no risk to the tree/palette entry points.
- **Move the selection always, keep the editor's opening separate.** ↑/↓ set `selectedId`, `editorOpen` stays what it was. This is what E6 expected. The cost is that "selected" stops meaning "the editor is showing this" — every consumer of `selectedId` (the drawer's follow logic, the sidebar auto-collapse, the commands that act on the selection) has to be checked, and B-18's Enter branch loses its purpose.
- **One state instead of two.** Collapse `focusedId` into `selectedId` and let a separate flag carry "the editor is open". Cleanest model, largest diff, and it has to answer B-20's objection: an id selected from the tree would then become the arrow anchor, which is arguably right but changes where ↓ goes after a tree click.

Whichever wins, B5 and E5/E6 in [manuel-tests.md](manuel-tests.md) describe today's behaviour and would have to be rewritten with it — they are the only written record of the split.

### S · Redefine what an export contains

The export grew one path at a time and was never given a contract. What exists today:

- **JSON** — `buildExportPayload()` in `exportSchema.ts`, reached from six call sites (`StateList` toolbar file / clipboard / row context menu, `StateTree` subtree, `StateListModals` copy-as-JSON, `TrashModal`). Emits all 21 `common` keys and all 7 object keys in a fixed order, `null` for missing ones, unknown fields preserved behind the schema keys, `enums` dropped. `importDatapoints()` runs it back through `stripNulls()`, so JSON round-trips losslessly. Tested (`exportSchema.test.ts`), including the `__proto__` cases.
- **CSV** — hand-rolled inline in `handleExport` (`StateList.tsx:646-682`), nine fixed columns (`id, name, type, role, unit, room, function, read, write`), `;`-separated, CRLF, `"`-escaped. One call site, no shared module, no test, no import.

The problems are not bugs so much as an undecided contract:

- **Neither format is a superset.** CSV carries `room` and `function`, which the JSON does not — they live in the enum members, not on the object, and `exportSchema` drops `enums` on purpose. JSON carries everything else. So "export everything" is not available in either file.
- **Neither carries a value.** No `val`, `ts`, `ack` or `q` in either format, although the value column is what the table is for. Whether an export is a *structure* export or may also be a *data* export has never been decided — the DB dump (`api/dbBackup.ts`, `Dump`) is a third, separate world that exports raw `ts_*` history rows and does not know about objects at all.
- **CSV ignores the user's columns.** The nine columns are fixed regardless of `visibleCols`, the column order, or the sort. A user who configured the table and then exports gets something else.
- **CSV asserts defaults as facts.** `read: obj?.common?.read !== false ? 'true' : 'false'` and `write: obj?.common?.write === true ? 'true' : 'false'` — a *missing* flag is written as a definite `true`/`false`. Fine for reading, wrong the moment anyone treats the file as a source of truth.
- **CSV has no BOM.** `;` was chosen for Excel-DE, but without a UTF-8 BOM Excel still mis-decodes umlauts — so the one format that exists for Excel fails at the one thing it exists for.
- **Small inconsistencies.** The scope rule `checkedIds.size > 0 ? [...checkedIds] : (exportIds ?? ids)` is duplicated (`StateList.tsx:647` and `:686`); filenames disagree (`iobroker-export-<date>`, `iobroker-datenpunkt-<date>` — German, in an English codebase — and `iobroker-export-<path>-<date>`).

What has to be decided before anything is built:

- **A stated purpose per format.** The honest split is JSON = lossless machine round-trip, CSV = human/Excel view. Then hold each to it: JSON's only lossy spot is the enums, CSV's job is readability and it should follow the visible columns and get a BOM.
- **Whether room/function belong in the JSON.** They are not object fields, so putting them inline would stop the file from being a plain ioBroker object and break import. A sibling block next to the objects (`{ objects: {...}, enums: {...} }`) is the version that keeps import working — but it changes the top-level shape, which is the one thing all six call sites and the importer agree on today.
- **Whether values are exportable at all.** If yes, it is a third mode ("export with current values") and explicitly not re-importable, because writing values back is `setState`, not `PUT /object`.
- **One entry point or six.** The scope rule and the filename convention should live in one place; `exportSchema.ts` is the obvious home, and the CSV builder belongs there too, with the tests the JSON path already has.
- **CSV import.** Currently absent. Deciding the CSV is a *view* rather than a format settles it: no import, and the help text says so (it already does).

### T · Rethink and define expert mode

Expert mode is the app's only *mode*, and nothing about it is defined. What is actually there:

- **Two different flags with the same name.** The global one is `useState` in `UIContext` backed by `localStorage['iobroker-expert-mode']` (`UIContext.tsx:122`/`:352`). The other is a plain `useState(false)` inside `ObjectEditor` (`:69`) with its own wrench button (`:391`), unrelated to the first, not persisted, and reset on every remount — and `ObjectEditor` is keyed by `shownId`, so paging to the next row silently turns it back off.
- **The global one changes exactly one thing.** It reaches `StateRow` → `EditableValueCell:67`, where `!expertMode && (isSwitch || isButton)` decides whether a `role: switch` / `role: button` datapoint renders its toggle/trigger widget or a raw input. That is the entire effect.
- **The editor-local one changes two.** `DetailsTab` swaps the typed value control for `ExpertControl` (`:249`), and — the genuinely expert part — reveals the "Set" affordance for datapoints that are *not writable*: `isWritable || expertMode || isButton` (`:280`).
- **Out of the box it cannot be toggled.** The only toggle for the global flag is the header wrench (`App.tsx:581`), rendered only when `showExpertButton` is true, which defaults to **false**. There is no palette command and no toggle in the Settings modal — although the Settings text next to that switch says "Off by default — expert mode can still be toggled here", which is not true: the toggle beside it controls the *button's visibility*, not the mode.
- **It is the one user-facing mode outside `AppSettings`.** Own key, own handler, so it misses everything settings get — the draft/apply flow, the reset, and any future settings search ([M](#m--search-in-the-settings-modal)). (CLAUDE.md lists `expertMode` among the settings that "save immediately *and* update the draft", which does not match the code — it is not a setting at all.)
- **`HelpModal:181` promises more than exists** — "enables free-form value input and raw editing"; "raw editing" corresponds to nothing in the global flag.

So the question is not how to fix a bug, it is what the mode should mean. Candidate definitions, which are not the same idea:

1. **Raw instead of assisted.** Show values and inputs unmediated — no switch, no trigger button, no typed control. Purely presentational, no new power. This is what the code does today, minus the naming.
2. **Bypass the object's own guards.** Write to a datapoint whose `common.write` is `false`, set a value outside `min`/`max`, edit `_id`-adjacent fields. This is the only reading under which "expert" means anything, and it is a data-safety decision, not a display one.
3. **Reveal advanced surfaces.** Unhide the JSON / Custom tabs, `native`, `acl`, the orphan and DB tooling — a complexity gate rather than a capability gate.
4. **What ioBroker Admin means by it.** Admin has its own expert-mode concept that reveals system internals, and users arrive with that expectation. Worth checking what it actually unhides before picking a meaning that contradicts it.

Open points:

- **One flag or two.** If the editor's local flag stays, it needs an honest name (`rawValueInput`) so two things called expert mode cannot drift. If it goes, its two behaviours move under the global flag and become persistent, which is a behaviour change in the editor.
- **Where it lives.** Moving it into `AppSettings` is the consistent choice and costs a migration from the old `localStorage` key. Keeping it out is defensible only if it is meant to be session-scoped — which the current `localStorage` persistence already contradicts.
- **Reachability.** At minimum a palette command (`toggle-expert-mode`) and a Settings toggle that matches its own description. Whether the wrench stays optional is then cosmetic.
- **Definition 2 needs its own guard rails.** Writing to a read-only datapoint from the table (rather than from the editor, where it exists today) is exactly the kind of action that should not be one click behind a mode the user may have left on days ago.

### U · Expand-to-level controls in the toolbar

With `groupByPath` on, the table's only bulk control over the group tree is a single button in the header's checkbox cell (`StateList.tsx:1036-1045`): all collapsed ↔ all expanded, nothing between. On a namespace like `alias.0.haus.eg.wohnzimmer.*` those are the two least useful states — what you want is "show me two levels" and then drill in by hand.

The state model already supports it. `collapsedPrefixes` is `Set<string> | null` (`useStateListView.ts:12`), where `null` is the all-collapsed sentinel and `new Set()` means all expanded, and `allSepPrefixes` (`StateList.tsx:492-506`) holds every ancestor prefix at every depth plus every folder/device/channel id. "Expand down to level N" is therefore one filter — collapse the prefixes at depth ≥ N, leave the shallower ones expanded — with no new state and no change to `buildDisplayItems`.

Open points:

- **Where they go without re-crowding the toolbar.** Idea [B](#b--toolbar-restructure) shrank the toolbar to grouped dropdowns plus a `MoreHorizontal` overflow; four flat level buttons would undo part of that. A small segmented `1 · 2 · 3 · ∞` control reads as one item and is probably the right shape — but it also does not fit the toolbar's existing "lit = deviates from the default" rule (`SETTING_DEFAULTS` / `toggleClass`, `StateListToolbar.tsx:19-28`), because a level is a transient view state with no default to deviate from. Either the rule gets an explicit exception or the control gets a visually distinct treatment.
- **What "level 1" means.** IDs start with the adapter namespace, so depth 1 is `alias` and depth 2 is `alias.0` — expanding "to level 1" would show nothing useful. The same depth ≤ 2 floor that virtual folders use (idea [J](#j--materialise-virtual-ancestors-from-the-editor)) probably applies, i.e. levels are counted from the first user-meaningful segment. This has to be pinned down before the buttons mean anything.
- **How many levels.** Fixed 1–3 plus "all" covers most namespaces; a stepper (`−` / `+` around a depth number) generalises without adding buttons and also answers the previous point less well. Depth beyond ~4 is rare enough that fixed buttons are defensible.
- **Only meaningful while grouping is on.** The header button is rendered behind `{groupByPath && …}`; the toolbar version needs the same gate or a disabled state, not a button that silently does nothing.
- **Palette commands too.** `StateList` already registers its actions as commands through `cmdHandlersRef`, so `expand-level-1..3` cost almost nothing extra and cover the same ground for keyboard users — and unlike the destructive actions, a view toggle is safe to expose there.
- **Keep or replace the header button.** Two controls for the same state in two places is how the old toolbar got confusing. If the levels move to the toolbar, the header button should either go or become the "all" end of the same control.

---

### W — Device type templates when creating a device

ioBroker Admin offers a device type when creating a device and materialises the
matching states from it. This app created exactly one object per dialog, so a
dimmer meant nine trips through it with the roles remembered by hand.

- **Why the catalog is generated and committed, not a dependency.**
  `iobroker.type-detector` exports only `Types` and `ChannelDetector`; the
  `patterns` object holding the states is a `var` inside the `ChannelDetector()`
  function body and cannot be imported. `scripts/gen-device-templates.mjs`
  slices that source range out and sandbox-evaluates it. A runtime dependency
  would buy nothing: the package is a *detector*, its `role` entries are
  RegExps, and only the fields upstream marks "for detection irrelevant … used
  by iobroker.devices" (`defaultRole`, `defaultUnit`, `defaultStates`,
  `defaultType`) can create an object at all.
- **Why the catalog is two files.** The generator rewrites its output wholesale,
  so hand-written helpers could not live in it — `deviceTemplatesData.ts` is
  generated, `deviceTemplates.ts` is the hand-written import surface.
- **Why 37 and not 39.** States without a `defaultRole` are dropped (upstream:
  "only states WITH defaultRole will show up in UI"), which empties `chart`
  entirely. A pattern whose surviving states are *all* indicators is dropped
  too, because it could only create maintenance flags and never a value — that
  removes `image`, whose substance is a `URL` state carrying no `defaultRole`.
  What is left has, by construction, at least one required and one non-indicator
  state, which is what lets the picker have no empty-selection case.
- **`airCondition.SWING` exists twice upstream** — a numeric multi-position
  swing and a boolean toggle, both with a `defaultRole`. The generator throws on
  a conflicting duplicate rather than silently keeping the first; this one is
  resolved by a curated exception that keeps the numeric variant.
- **Known and deferred:** the catalog is sorted by `label.en`, so the dropdown
  is not alphabetical in German.
- **Left out of scope:** applying a template to an *existing* device. It needs a
  merge rule for states that already exist and a second entry point; neither
  question was answered here.

Planned in: [superpowers/plans/2026-09-20-device-type-templates.md](superpowers/plans/2026-09-20-device-type-templates.md) — design: [superpowers/specs/2026-09-20-device-type-templates-design.md](superpowers/specs/2026-09-20-device-type-templates-design.md)

### X — Edit `common.states` in the object editor

`common.states` is the value→label map that makes an enumerated datapoint
readable (`{"0":"off","1":"on"}`). The app reads it in two places
(`EditableValueCell.tsx:166` for the Value column's label,
`ValueEditModal.tsx:176-312` for the value dropdown) and writes it in exactly
one (`templateCommon()`, when a device template creates a state — idea W).
Nothing edits an existing map; that means hand-editing raw JSON in the editor's
JSON tab.

- **Three encodings, one assumption.** `src/types/iobroker.ts:23` declares
  `Record<string, string>`, but ioBroker also accepts `["off","on"]` (index is
  the value) and `"0:off;1:on"`. Both read sites index the object form
  directly, so a legacy map renders no labels at all — widening the type and
  routing both through one parser fixes that as a side effect.
- **Why its own tab and not a Details field.** The map is a list of unknown
  length with two fields per entry; the Details tab is a fixed grid of
  single-value fields that writes per field on change. A draft tab with one Save
  is the shape the Alias, Custom and SmartName tabs already have.
- **Why the object form on save.** The two legacy encodings are lossless to
  convert (an array's index becomes the key) and nothing in the app or in
  ioBroker prefers them. Keeping the source encoding would mean three
  serializers, three test paths, and legacy maps staying unreadable in the Value
  column.
- **Left out of scope:** setting a value from the tab (`DetailsTab` and
  `ValueEditModal` own that), manual reordering (JS objects sort integer-like
  keys ascending, so a hand order cannot survive a save), and applying one map
  to sibling datapoints. A `boolean` state that already carries a map keeps the
  JSON tab as its only editor — the type gate is what keeps the tab off folders
  and devices.

Planned in: [superpowers/plans/2026-09-27-common-states-tab.md](superpowers/plans/2026-09-27-common-states-tab.md) — design: [superpowers/specs/2026-09-27-common-states-tab-design.md](superpowers/specs/2026-09-27-common-states-tab-design.md)

## 2026-07-21 observations

The original snapshot that produced ideas A–F. Kept as the rationale; most points no longer describe the current code. Superseded ones are struck through.

- ~~**Toolbar is flat and crowded.**~~ *(resolved — B)* `StateListToolbar.tsx` rendered 12 always-visible buttons with no grouping and no overflow handling. In icon-only mode (`showToolbarLabels: false`) discoverability dropped to zero — the only affordance was a `title` tooltip.
- ~~**Icon collision.**~~ *(resolved — B)* `RotateCcw` was used twice with different meanings: script index refresh (harmless, repeatable) and settings reset / clear localStorage (destructive). The destructive one also sat directly next to “Fit columns to container”, which is harmless.
- ~~**No shared modal shell.**~~ *(resolved — C)* 23 modal components each hand-rolled their own `fixed inset-0` overlay markup. A `useEscapeKey` hook existed and 19 dialogs used it, so Escape was largely handled — but backdrop opacity and blur, entry animations, and z-index were inconsistent (`bg-black/60` vs `bg-black/50`; `z-50` vs `z-60` vs `z-9998`; `VirtualFoldersModal` had no backdrop click-to-close at all). No dialog anywhere set `role="dialog"`, `aria-modal`, or trapped focus.
- ~~**No global command entry point.**~~ *(resolved — A)* Three global shortcuts existed in `Layout.tsx`: `Ctrl+B` (sidebar), `Ctrl+.` (settings), `Ctrl+F` (search). Row-level navigation (↑/↓, Enter, Tab to switch panels) already existed per `HelpModal`'s `SHORTCUTS` list. What was missing was a single searchable entry point to the dialogs and toolbar actions.
- **Search syntax is powerful but hidden.** *(still open — G)* The palette now surfaces search tokens, but the search box itself still advertises nothing.
- **Toasts exist but are barely wired.** *(partly resolved — F)* `ToastContext` / `ToastContainer` were mounted in `App.tsx` with `OptimizeModal` the only consumer. Rename, move, copy, create-alias and import are still silent.

## Recommendation

**A, B, C and E shipped.** What is left: finish F in the five silent modals, fold D's two shortcuts into the next keyboard-touching change, decide on a form for G, and decide where H's and I's toggles live before building either — both face the same `AppSettings`-vs-local question, so decide them together. J is the cheapest of the open set: the enumeration and the create call both already exist in `VirtualFoldersModal`, only the placement is new. K stands apart from all of them — no user-visible effect, no design decision, just a dependency bump whose only real cost is re-verifying the realtime path in a browser. L is the opposite end of the scale — the largest open item by far, and its first decision (tablet only, or phone too) splits it into a plan of a very different size either way. M is small in its visible part and mostly a refactor underneath: decide whether the settings manifest feeds the modal, the palette, or both before writing any of it. N's first half (empty alias → wire it) is cheap and reuses an existing predicate; its second half (make list rows drop targets) is a separate, larger piece and should be scoped as one. O is a bounded mechanical diff — 85 utilities converted to `em` — but it needs the one-knob-or-several question answered and the `rowHeight` coupling decided first. P is a one-line change with one question attached (fixed corner or a setting) and should ride along with the rest of F. Q looks like a button and is really a hole punched in the `editorSurface` freeze — decide how the draft survives the swap before anything else about it. S is a decision before it is a change: nothing there should be touched until each format has a stated purpose, because the cheap fixes (BOM, visible columns, shared scope rule) and the expensive one (a top-level shape that can carry enums) point in different directions. T is the same shape of problem one level up: pick a meaning first, and note that the smallest honest fix — a Settings toggle that does what its own description claims, plus a palette command — is worth doing whichever meaning wins. U is the cheapest open item now that J has company: the per-level sets fall out of `allSepPrefixes` with a filter, and the only real question is where the control sits without undoing B.

Planned in:
- [superpowers/done/2026-07-21-modal-shell.md](superpowers/done/2026-07-21-modal-shell.md) — idea C, done
- [superpowers/done/2026-07-21-command-palette.md](superpowers/done/2026-07-21-command-palette.md) — ideas A and B, B in full as Task 9 (depends on the shell), done
- [superpowers/done/2026-07-31-object-drawer.md](superpowers/done/2026-07-31-object-drawer.md) — idea E, done (design: [superpowers/done/2026-07-31-object-drawer-design.md](superpowers/done/2026-07-31-object-drawer-design.md))

Cross-check: [superpowers/plan-implementation-status.md](superpowers/plan-implementation-status.md)
