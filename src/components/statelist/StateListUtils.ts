import type { IoBrokerObject } from '../../types/iobroker';

export function getThresholdStatus(
  val: unknown,
  min: number | undefined,
  max: number | undefined,
): 'exceeded' | 'warn' | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  if (min === undefined && max === undefined) return null;

  if ((max !== undefined && val > max) || (min !== undefined && val < min)) return 'exceeded';

  if (min !== undefined && max !== undefined && max > min) {
    const warnZone = (max - min) * 0.1;
    if (val <= min + warnZone || val >= max - warnZone) return 'warn';
  }

  return null;
}

export function getObjectName(obj: IoBrokerObject | undefined): string {
  if (!obj?.common?.name) return '';
  if (typeof obj.common.name === 'string') return obj.common.name;
  return obj.common.name.de || obj.common.name.en || Object.values(obj.common.name)[0] || '';
}

/**
 * IDs that a group delete removes.
 *
 * Non-recursive: only the direct children visible in `filteredIds`, plus the
 * prefix object itself when it is a container (channel/device/folder).
 * Recursive: every descendant known in `allObjects` regardless of the current
 * filter, plus the prefix object itself if it exists.
 *
 * The root group (empty prefix) is never treated as recursive — that would
 * match the whole installation.
 */
export function collectGroupDeleteIds(
  prefix: string,
  filteredIds: string[],
  allObjects: Record<string, IoBrokerObject>,
  recursive: boolean,
): string[] {
  if (recursive && prefix) {
    const ids = Object.keys(allObjects).filter((id) => id.startsWith(`${prefix}.`));
    if (allObjects[prefix]) ids.push(prefix);
    return ids.sort();
  }

  const groupIds = filteredIds.filter((id) => {
    const p = id.split('.');
    return (p.length > 1 ? p.slice(0, -1).join('.') : '') === prefix;
  });
  const prefixType = allObjects[prefix]?.type;
  const prefixIsContainer = prefixType === 'channel' || prefixType === 'device' || prefixType === 'folder';
  return prefixIsContainer ? [...groupIds, prefix] : groupIds;
}

export function resolveI18n(val: string | Record<string, string> | undefined): string | undefined {
  if (!val) return undefined;
  if (typeof val === 'string') return val;
  return val.de || val.en || Object.values(val)[0] || undefined;
}

export interface ArrowNavInput {
  key: 'ArrowUp' | 'ArrowDown';
  focusedId: string | null;
  /** Where to continue from when no row carries the focus ring yet. A click,
   *  the sep-row pencil, the context menu and the tree all set the selection
   *  without touching `focusedId`, and without this the first arrow key after
   *  one of them would restart at the top of the list. Ignored once
   *  `focusedId` is set, and irrelevant when the selection sits outside the
   *  current filter — `indexOf` misses and the move starts at the top, which
   *  is the right answer there. */
  selectedId?: string | null;
  orderedIds: string[];
  editorOpen: boolean;
  /** The full-screen dialog covers the table, so it is unreachable while
   *  arrow keys are pressed — only the drawer can page through datapoints. */
  editorAsModal: boolean;
}

export interface ArrowNavResult {
  nextId: string | null;
  nextIndex: number;
  /** Whether the move should also change the app-wide selection. True only
   *  with the drawer open, where the arrow keys are how you page through
   *  datapoints; closed (or the dialog surface), they stay a pure focus move
   *  and Enter selects. */
  select: boolean;
}

export function nextArrowSelection({ key, focusedId, selectedId = null, orderedIds, editorOpen, editorAsModal }: ArrowNavInput): ArrowNavResult {
  const anchorId = focusedId ?? selectedId;
  const currentIndex = anchorId !== null ? orderedIds.indexOf(anchorId) : -1;
  const nextIndex = key === 'ArrowDown'
    ? Math.min(orderedIds.length - 1, currentIndex + 1)
    : Math.max(0, currentIndex > 0 ? currentIndex - 1 : 0);
  const nextId = orderedIds[nextIndex] ?? null;
  return { nextId, nextIndex, select: editorOpen && !editorAsModal && nextId !== null };
}

/**
 * Ancestor group prefixes of `id` that are currently collapsed and therefore
 * hide its row in `displayItems` (StateList.tsx) — the ones that must be
 * removed from the collapsed set for `id`'s row to actually render.
 *
 * `collapsedPrefixes === null` is the "everything collapsed" sentinel used by
 * `useStateListView` (new Set() means "all expanded", null means "all
 * collapsed"). In that case every ancestor that is itself a known group
 * prefix (present in `allSepPrefixes`) counts as collapsed.
 */
export function ancestorPrefixesToExpand(
  id: string,
  collapsedPrefixes: Set<string> | null,
  allSepPrefixes: Set<string>,
): string[] {
  const parts = id.split('.');
  const ancestors: string[] = [];
  for (let i = 1; i < parts.length; i++) {
    ancestors.push(parts.slice(0, i).join('.'));
  }
  if (collapsedPrefixes === null) {
    return ancestors.filter((p) => allSepPrefixes.has(p));
  }
  return ancestors.filter((p) => collapsedPrefixes.has(p));
}

export type DisplayItem =
  | { kind: 'row'; id: string; depth: number; parentPrefix?: string }
  | { kind: 'sep'; prefix: string; isState: boolean; depth: number; parentPrefix?: string };

export interface BuildDisplayItemsInput {
  filteredIds: string[];
  groupByPath: boolean;
  /** Every ancestor prefix at every level, plus every folder/device/channel id. */
  allSepPrefixes: Set<string>;
  /** `null` is the "everything collapsed" sentinel from `useStateListView`. */
  collapsedPrefixes: Set<string> | null;
  /** Prefixes mid collapse animation — still drawn expanded. */
  collapsingPrefixes: Set<string>;
}

/**
 * The rows the table draws, in draw order: one separator row per group prefix,
 * then that group's subgroups, then its own leaves. Leaves keep the order of
 * `filteredIds` (i.e. the active sort), subgroups sort alphabetically.
 *
 * Pure so both the table and the arrow-key walk can share it — see
 * `navigationOrder`, which needs the same order with nothing collapsed.
 */
export function buildDisplayItems({
  filteredIds,
  groupByPath,
  allSepPrefixes,
  collapsedPrefixes,
  collapsingPrefixes,
}: BuildDisplayItemsInput): DisplayItem[] {
  if (!groupByPath) return filteredIds.map((id) => ({ kind: 'row' as const, id, depth: 0 }));

  const filteredIdSet = new Set(filteredIds);

  // Build parent→childPrefixes and parent→directLeaves maps from allSepPrefixes
  const childPrefixesMap = new Map<string, Set<string>>();
  const rootPrefixes = new Set<string>();
  for (const prefix of allSepPrefixes) {
    const parts = prefix.split('.');
    if (parts.length === 1) {
      rootPrefixes.add(prefix);
    } else {
      const parent = parts.slice(0, -1).join('.');
      if (allSepPrefixes.has(parent)) {
        if (!childPrefixesMap.has(parent)) childPrefixesMap.set(parent, new Set());
        childPrefixesMap.get(parent)!.add(prefix);
      } else {
        rootPrefixes.add(prefix);
      }
    }
  }

  const directLeavesMap = new Map<string, string[]>();
  for (const id of filteredIds) {
    if (allSepPrefixes.has(id)) continue; // appears as sep row, not a leaf
    const parts = id.split('.');
    const parent = parts.length > 1 ? parts.slice(0, -1).join('.') : '';
    if (!directLeavesMap.has(parent)) directLeavesMap.set(parent, []);
    directLeavesMap.get(parent)!.push(id);
  }

  const items: DisplayItem[] = [];
  function visit(prefix: string, depth: number, parentPrefix?: string) {
    items.push({ kind: 'sep', prefix, depth, isState: filteredIdSet.has(prefix), parentPrefix });
    const isCollapsed = (collapsedPrefixes === null || collapsedPrefixes.has(prefix)) && !collapsingPrefixes.has(prefix);
    if (!isCollapsed) {
      const children = [...(childPrefixesMap.get(prefix) ?? [])].sort((a, b) =>
        a.localeCompare(b, undefined, { sensitivity: 'base' })
      );
      for (const child of children) visit(child, depth + 1, prefix);
      for (const id of (directLeavesMap.get(prefix) ?? [])) {
        items.push({ kind: 'row', id, depth: depth + 1, parentPrefix: prefix });
      }
    }
  }

  const sortedRoots = [...rootPrefixes].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' })
  );
  for (const root of sortedRoots) visit(root, 0);

  // Leaves with no ancestor prefix (edge case: single-part IDs)
  for (const id of (directLeavesMap.get('') ?? [])) {
    items.push({ kind: 'row', id, depth: 0 });
  }

  return items;
}

/**
 * The ids ↑/↓ may land on, in the order their rows appear on screen.
 *
 * Not `filteredIds`: that is the flat sort order, and grouping draws every
 * subgroup of a prefix *before* that prefix's own leaves, so stepping through
 * `filteredIds` jumps into and out of folders that sit somewhere else on
 * screen (B-20). Separator rows are included only when they have an object of
 * their own (`isState`) — a pure grouping prefix isn't in `filteredIds` and
 * can't be the selection, see `getSepRowHighlight`.
 *
 * Collapsed groups are deliberately ignored: a hidden row stays reachable and
 * the caller expands its ancestors on arrival (`ancestorPrefixesToExpand`),
 * which is what makes arrowing into a collapsed group open it.
 */
export function navigationOrder(
  filteredIds: string[],
  groupByPath: boolean,
  allSepPrefixes: Set<string>,
): string[] {
  const items = buildDisplayItems({
    filteredIds,
    groupByPath,
    allSepPrefixes,
    collapsedPrefixes: new Set(),
    collapsingPrefixes: new Set(),
  });
  const ids: string[] = [];
  for (const item of items) {
    if (item.kind === 'row') ids.push(item.id);
    else if (item.isState) ids.push(item.prefix);
  }
  return ids;
}

/**
 * A folder/channel/device (`common.type` folder|channel|device) that matches
 * the current filter renders as a separator row (StateList.tsx `visit()`),
 * never as a `StateRow` — so it needs its own selected/focused highlight
 * instead of the one `StateRow` applies per-row. Only a separator row with
 * `isState` true has a real object behind it and can be the selection; a
 * pure grouping prefix (`isState` false) is never in `filteredIds` and must
 * never highlight, no matter what `selectedId`/`focusedId` are.
 *
 * Mirrors `StateRow`'s precedence: selected wins over focused-only.
 */
export type SepRowHighlight = 'selected' | 'focused' | null;

export function getSepRowHighlight(
  isState: boolean,
  prefix: string,
  selectedId: string | null,
  focusedId: string | null,
): SepRowHighlight {
  if (!isState) return null;
  if (selectedId === prefix) return 'selected';
  if (focusedId === prefix) return 'focused';
  return null;
}

/**
 * Heights of the two filler rows that stand in for the rows the virtualizer did
 * not render, above and below the visible window.
 *
 * `scrollMargin` is the height of everything that sits between the top of the
 * scroll container and the first row — here the `<thead>`, which is sticky but
 * still occupies its space in the flow. Telling the virtualizer about it makes
 * every `start`/`end` a real scroll-container coordinate, which is what
 * `scrollToIndex` needs (without it, scrolling to a row landed one header height
 * short and the row stayed under the bottom edge — B-19).
 *
 * The spacers then have to convert back: they live *inside* the `<tbody>`, below
 * the header, so the header's height must not be counted a second time.
 * `getTotalSize()` already excludes it, hence the asymmetry between the two.
 */
export function virtualSpacers(input: {
  firstStart: number;
  lastEnd: number;
  totalSize: number;
  scrollMargin: number;
  /** No rows rendered — the whole list collapses into the bottom spacer. */
  empty?: boolean;
}): { top: number; bottom: number } {
  const { firstStart, lastEnd, totalSize, scrollMargin, empty } = input;
  if (empty) return { top: 0, bottom: totalSize };
  return {
    top: Math.max(0, firstStart - scrollMargin),
    bottom: Math.max(0, totalSize - lastEnd + scrollMargin),
  };
}
