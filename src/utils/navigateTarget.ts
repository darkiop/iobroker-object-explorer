export type NavigateTarget = { pane: 'self' | 'other'; pattern: string };

/**
 * Decides where a Source/Target alias-link click (StateRow) should navigate:
 * the same pane it was clicked in, or — once a second pane is open — the
 * other one. Mirrors FilterContext.handleNavigateTo's single-id/fallback
 * pattern logic so both panes resolve ids the same way.
 */
export function resolveNavigateTarget(ids: string[], panel2Open: boolean): NavigateTarget {
  const pattern = ids.length === 1 ? ids[0] : 'alias.0.*';
  return { pane: panel2Open ? 'other' : 'self', pattern };
}
