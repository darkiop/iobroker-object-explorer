/**
 * Registry of the mounted `StateList` scroll containers — the elements that
 * carry the ↑/↓ handler (`handleContainerKeyDown`).
 *
 * The drawer needs a way to hand focus back to the table (B-25): its own text
 * fields swallow the arrow keys, the table handler only sees its own subtree,
 * and the drawer is a sibling of it. Passing a ref down through `App` would
 * work for one pane but forces a choice in dual-pane mode, so the registry
 * tracks focus order instead and the most recently focused list wins — that is
 * the one the user last drove.
 *
 * Same shape as `useModalStack`: module-level state read at event time, no
 * re-renders, with a test-only reset.
 */

/** Least → most recently focused. */
let containers: HTMLElement[] = [];

/** Registers a table container; returns the unregister for the effect cleanup. */
export function registerTableContainer(el: HTMLElement): () => void {
  containers = [...containers.filter((c) => c !== el), el];
  return () => {
    containers = containers.filter((c) => c !== el);
  };
}

/** Moves a registered container to the front of the queue. */
export function noteTableFocus(el: HTMLElement | null): void {
  if (!el || !containers.includes(el)) return;
  containers = [...containers.filter((c) => c !== el), el];
}

/**
 * Focuses the most recently focused table container. Returns false when there
 * is none — callers use that to fall back to their own behaviour.
 */
export function focusTableContainer(): boolean {
  // A pane can unmount without its cleanup having run yet (StrictMode double
  // effects, an unmount during a render loop); a detached node can still be
  // focused, and focus would vanish silently.
  containers = containers.filter((c) => c.isConnected);
  const target = containers[containers.length - 1];
  if (!target) return false;
  target.focus();
  return true;
}

/** Test-only: clears the registry between cases. */
export function __resetTableFocus(): void {
  containers = [];
}
