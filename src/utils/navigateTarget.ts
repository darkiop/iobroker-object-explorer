export type NavigateTarget = { pane: 'self' | 'other'; targetId: string };

/**
 * Decides where a Source/Target alias-link click (StateRow) should land:
 * the same pane it was clicked in, or — once a second pane is open — the
 * other one. `targetId` is applied to the target pane's ID *column filter*
 * (the table-header filter row), not its search pattern — it narrows the
 * pane's current view rather than changing what it searches for, matching
 * the existing "Set as filter" convention elsewhere in the table.
 */
export function resolveNavigateTarget(ids: string[], panel2Open: boolean): NavigateTarget {
  return { pane: panel2Open ? 'other' : 'self', targetId: ids[0] ?? '' };
}
