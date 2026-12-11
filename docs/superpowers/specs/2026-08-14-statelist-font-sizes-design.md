# Make every StateList font size settable

**Idea:** [docs/ideas.md § O](../../ideas.md#o--make-every-statelist-font-size-settable)
**Date:** 2026-08-14
**Status:** design approved, ready for implementation plan

## Problem

`tableFontSize` (`UiFontSize` in `src/context/UIContext.tsx:6`) has four steps — `small` / `normal` / `large` / `xl` — but reaches almost nothing. `StateList` sets `data-table-fontsize` on the scroll container (`StateList.tsx:1046`) and `src/styles/table.css:21-26` turns that into three rules that set `font-size` on `td` / `th` with `!important` and define nothing for `normal`. Everything nested inside a cell carries its own Tailwind `text-*` utility, which sets its own `font-size` and therefore never inherits the cell's. So badges, role/type chips, group separator rows, alias sub-rows and column header labels stay fixed while the setting is dragged from `small` to `xl` — which makes the setting feel broken rather than subtle.

`treeFontSize` is the same concept implemented differently: a class mapping at `StateTree.tsx:506` (`text-xs` / `text-sm` / `text-base` / `text-lg`) rather than a data attribute plus CSS. The two behave differently in two places.

## Goal

One master font-size control per surface (`tableFontSize` for the table, `treeFontSize` for the tree) that scales **everything** inside that surface proportionally — text of every role, badges, chips, separators, alias sub-rows, header labels, the Editable-cell portal dropdowns, and the Lucide icons — with fixed proportions between roles. `normal` renders pixel-identical to today so existing users see no jump.

## Non-goals

- No separate knobs for rows / header / badges / separators. One master per surface.
- No coupling between `tableFontSize` and `rowHeight` — they stay independent settings.
- No scaling of the toolbar, batch bar, `BatchComboControl` or `ColPicker` — those are chrome (control text), not data text.
- No merging of `tableFontSize` and `treeFontSize` into one shared value.
- No `em`-based utilities (they compound across the non-flat nesting inside `StateRow`).

## Approach

### 1. A CSS custom-property ladder, stamped on `<html>`

The ladder is defined against a data attribute on `document.documentElement`, **not** on the scroll container. Reason: the Editable-cell dropdowns are portal-rendered onto `document.body` (`cells/Editable*.tsx`, e.g. `EditableRoomCell.tsx:95`), outside any cascade rooted at the container. Stamping the attribute on `<html>` lets both the in-container cells and the out-of-container portals inherit the same ladder with no prop-drilling and no new context subscription inside `StateRow`'s children (which would defeat the `StateRow` memo comparator — see the `locked`-prop note in CLAUDE.md).

`UIProvider` stamps `data-table-fontsize` and `data-tree-fontsize` on `document.documentElement` from an effect that runs on those settings. `StateList` keeps its own `data-table-fontsize={tableFontSize}` on the scroll container as the `.oe-fs-scope` marker for the icon rules (see §3); the ladder itself resolves from `<html>`.

`src/styles/table.css`:

```css
[data-table-fontsize="small"]  { --oe-fs: 0.65rem; }
[data-table-fontsize="normal"] { --oe-fs: 0.75rem; }   /* = today's text-xs */
[data-table-fontsize="large"]  { --oe-fs: 0.875rem; }
[data-table-fontsize="xl"]     { --oe-fs: 1.05rem; }

:root {
  --oe-fs-2xs: calc(var(--oe-fs, 0.75rem) * 0.667);  /* was text-[8px]  */
  --oe-fs-xs:  calc(var(--oe-fs, 0.75rem) * 0.833);  /* was text-[10px] */
  --oe-fs-s:   calc(var(--oe-fs, 0.75rem) * 0.917);  /* was text-[11px] */
  --oe-fs-lg:  calc(var(--oe-fs, 0.75rem) * 1.167);  /* was text-sm     */
}
```

- Base values are the current ones (0.65 / 0.875 / 1.05 rem); `normal` = 0.75 rem = today's `text-xs`, so the default view is pixel-identical to today.
- Every `calc()` carries the `0.75rem` fallback, so with no attribute stamped (tests, jsdom, first paint) everything renders at today's default.
- The `!important` in `table.css:21-26` is removed — once the utilities are relative there is nothing left to beat, and the `!important` currently makes the area hard to override elsewhere.
- The tree gets its own parallel ladder keyed on `data-tree-fontsize` with `--oe-tree-fs` and the same derived roles.

### 2. Cells consume the ladder via `text-(length:--var)`

Each hardcoded `text-*` utility on an in-surface element is swapped for the Tailwind v4 arbitrary-value form `text-(length:--oe-fs-*)`. This mirrors the existing `py-(--row-py)` pattern already in use across `cells/Editable*.tsx` (e.g. `EditableRoleCell.tsx:50`), so it is the project's own idiom, not a new one.

Mapping from today's utility to the new class:

| Today | New class | Var |
|---|---|---|
| `text-[8px]` | `text-(length:--oe-fs-2xs)` | `--oe-fs-2xs` |
| `text-[10px]` | `text-(length:--oe-fs-xs)` | `--oe-fs-xs` |
| `text-[11px]` | `text-(length:--oe-fs-s)` | `--oe-fs-s` |
| `text-xs` (cell/row body) | `text-(length:--oe-fs)` | `--oe-fs` |
| `text-sm` (larger cell text) | `text-(length:--oe-fs-lg)` | `--oe-fs-lg` |

**In scope** (swap): `td` / `th`, group separator rows, alias sub-rows, badges, role/type chips, column header labels, and the portal dropdowns of the seven Editable cells. Files: `statelist/StateList.tsx`, `statelist/StateRow.tsx`, `cells/EditableNameCell.tsx`, `cells/EditableRoleCell.tsx`, `cells/EditableRoomCell.tsx`, `cells/EditableFunctionCell.tsx`, `cells/EditableTypeCell.tsx`, `cells/EditableUnitCell.tsx`, `cells/EditableValueCell.tsx`.

**Out of scope** (leave as literal `text-*`): `statelist/StateListToolbar.tsx` (20× `text-xs`, 2× `text-sm`, 1× `text-[11px]`), `statelist/StateListBatchBar.tsx` (6× `text-xs`), `statelist/BatchComboControl.tsx` (4× `text-xs`). Those sit outside the scroll container and are chrome.

Per-site judgement, not a blanket sed: a few `text-*` in `StateList.tsx` belong to empty-state / chrome elements rather than table cells. The implementer decides per occurrence whether it is data text (swap) or chrome (leave). The count in the idea (85) is the ceiling, not a target.

### 3. Icons scale via a scoped CSS rule with size buckets

Lucide icons in `statelist/` + `cells/` carry fixed pixel sizes (30× `size={12}`, 16× `size={13}`, 15× `size={14}`, 12× `size={10}`, 8× `size={15}`, 8× `size={11}`, 5× `size={17}`, 4× `size={16}`). Today different sizes sit side by side in the same 12px text, so a blanket `svg { width: 1em }` rule would collapse them onto one size and change `normal`. Instead: four buckets keyed by class, scoped so the rule never touches SVGs elsewhere in the app.

```css
.oe-fs-scope svg            { width: var(--oe-icon);    height: var(--oe-icon);    }  /* 12/13px bucket, default */
.oe-fs-scope svg.oe-i-sm    { width: var(--oe-icon-sm); height: var(--oe-icon-sm); }  /* 10/11px */
.oe-fs-scope svg.oe-i-lg    { width: var(--oe-icon-lg); height: var(--oe-icon-lg); }  /* 14/15px */
.oe-fs-scope svg.oe-i-xl    { width: var(--oe-icon-xl); height: var(--oe-icon-xl); }  /* 16/17px */
```

with the four `--oe-icon*` vars derived from `--oe-fs` alongside the text ladder in §1.

- `.oe-fs-scope` sits on the scroll container, the tree root, and the portal roots — so the rule is confined to the surfaces that scale.
- The ~46 default-bucket icons (`size={12}` / `size={13}`) need **no edit**; the CSS default catches them.
- The ~48 off-default icons each get one class (`oe-i-sm` / `oe-i-lg` / `oe-i-xl`). No props, no component-tree threading.
- The `size` prop stays on every call site as the no-CSS fallback (tests, jsdom).

### 4. Tree unifies onto the same mechanism

`StateTree` drops the `nodeFontClass` string mapping (`StateTree.tsx:506`) and the `nodeFontClass` prop threaded through `TreeNodeComponent` (default at `:50`, type at `:76`, passes at `:213` / `:449` / `:626`, memo comparator at `:480`). Nodes read the `--oe-tree-fs` ladder instead. This is net code removal. `treeFontSize` stays a separate setting value.

### 5. Virtualizer follows the font

Two small changes in `StateList.tsx`:

- **Measure reset.** The `lastRowHeightRef` effect (`StateList.tsx:768-775`) drops cached row heights when `rowHeight` changes. `tableFontSize` needs the same reset — otherwise every cached measurement describes the old font. Extend that effect to watch the pair `[rowHeight, tableFontSize]` rather than duplicating it.
- **Estimate nudge.** `estimateSize` returns only `ROW_HEIGHT_PX[rowHeight]` (`StateList.tsx:750`). At `xl` the real rows are taller until `measureElement` corrects them. Add a `FONT_ROW_BONUS_PX` record next to `ROW_HEIGHT_PX` in `UIContext.tsx` — `{ small: -2, normal: 0, large: 2, xl: 5 }` — and add it into the estimate so the scrollbar stays steady across a step change. This is a hint, not a fix; `measureElement` remains the source of truth.

No clipping: `<tr>` height is content-driven (padding via `--row-py`), not fixed, so taller text grows the row and `measureElement` reads it back. The `rowHeight` ↔ `tableFontSize` coupling that the idea lists as an open point is thereby resolved by keeping them **independent** — no new dependency between the two settings.

## Testing

### Automated (Vitest + jsdom)

jsdom does not resolve `calc()` / `var()`, so tests assert class strings and attributes, not computed pixels.

| Test | File (exists) | Guards |
|---|---|---|
| `UIProvider` stamps `data-table-fontsize` / `data-tree-fontsize` on `documentElement`, updates on setting change | `src/context/UIContext.test.ts` | Portals receive the ladder at all |
| An Editable cell renders the `text-(length:--oe-fs*)` class, not a literal `text-xs` | `src/components/cells/EditableEnumCells.test.tsx` | Regression back to a hardcoded size |
| Changing `tableFontSize` triggers `rowVirtualizer.measure()` | `src/components/statelist/StateList.test.tsx` | Stale measured heights after a step change |
| `--row-py` is unchanged by the font work | `src/components/statelist/StateRow.test.tsx:255` | The padding path is not swept up in the font path |

### Manual (browser, against a real instance)

Not added to `docs/manuel-tests.md` — that file is explicitly the acceptance list for the object-editor rebuild, not a general checklist. Kept here instead:

- All four `tableFontSize` steps × `groupByPath` on/off × alias sub-rows visible × one Editable dropdown open × the tree beside it — everything scales together, icons stay proportional to their text.
- `normal` looks pixel-identical to the current build (compare before/after screenshots).
- Toolbar / batch bar / column picker stay fixed size across all four steps.
- Repeat the four steps for `treeFontSize` on the tree.

## Docs to update

- `docs/ideas.md` § O → status ✅ with date 2026-08-14.
- `CLAUDE.md` → one paragraph on the `--oe-fs` ladder next to the existing `--row-py` note, including the warning that a new hardcoded `text-*` utility added under `statelist/` or `cells/` silently un-scales itself again.
- `docs/features.md` → unchanged (no new setting, an existing one made to work).

## Rollout / risk

- **Theme coupling:** the six theme files in `src/styles/themes/` override Tailwind's generated class names but touch **no** `text-*` size utilities (verified), so the ladder does not collide with theming.
- **Fallback safety:** the `0.75rem` fallback in every `calc()` means a missing attribute degrades to today's default rather than to `0`.
- **Biggest ongoing risk:** a future `text-*` added in `statelist/` / `cells/` bypasses the ladder. Mitigated by the CLAUDE.md note, not enforced in code.
