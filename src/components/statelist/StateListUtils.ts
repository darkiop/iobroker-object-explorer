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
  filteredIds: string[];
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

export function nextArrowSelection({ key, focusedId, filteredIds, editorOpen, editorAsModal }: ArrowNavInput): ArrowNavResult {
  const currentIndex = focusedId !== null ? filteredIds.indexOf(focusedId) : -1;
  const nextIndex = key === 'ArrowDown'
    ? Math.min(filteredIds.length - 1, currentIndex + 1)
    : Math.max(0, currentIndex > 0 ? currentIndex - 1 : 0);
  const nextId = filteredIds[nextIndex] ?? null;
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
