import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

/**
 * A tab draft that is derived from the object but editable on its own.
 *
 * Every draft tab in the editor has the same three-way problem, and each one
 * used to solve only the first part of it (B-23, B-40):
 *
 * 1. **Seeding.** `useState(() => fromObject(obj))` runs once. The editor is
 *    keyed by the *shown id*, so it outlives the object changing underneath —
 *    a Details-tab field saves per field, another client pushes over the
 *    socket, a batch edit rewrites the row. The tab then shows a snapshot of
 *    something that no longer exists.
 * 2. **Not clobbering typing.** Re-seeding unconditionally would wipe whatever
 *    the user is in the middle of writing, which is worse than staleness.
 * 3. **Its own writes.** Saving from the tab changes the object too, and that
 *    change arrives exactly like an external one — so a naive implementation
 *    warns the user about their own save (this bit us once already, in the
 *    JSON tab).
 *
 * The rule here: adopt a new value while the draft is untouched, keep the
 * draft and raise `stale` when it is not, and let the caller mark a change as
 * its own before it writes.
 */
export interface DerivedDraft<T> {
  draft: T;
  /** Same shape as `useState`'s setter, updater form included — the tab
   *  components take it as a drop-in replacement. */
  setDraft: Dispatch<SetStateAction<T>>;
  /** The source moved on while the draft carried edits — saving overwrites it. */
  stale: boolean;
  /** Throw the edits away and take the current source value. */
  reload: () => void;
  /**
   * Call **before** issuing a write: the object change it causes is then
   * adopted silently instead of being reported as a foreign one. Set before
   * rather than after so no ordering between the cache patch and the mutation
   * callback can slip past it; whoever consumes it clears it again.
   */
  markOwnChange: () => void;
  /** Drop an armed `markOwnChange` — for a write that failed. */
  cancelOwnChange: () => void;
}

/**
 * @param derived  The value the draft is derived from. Must be referentially
 *                 stable while the object is unchanged (wrap it in `useMemo`),
 *                 or every render counts as a source change.
 * @param isEqual  Comparison for both "did the source change" and "is the draft
 *                 still what we seeded". Defaults to `Object.is`, which is right
 *                 for strings; object-shaped drafts want a structural compare.
 */
export function useDerivedDraft<T>(
  derived: T,
  isEqual: (a: T, b: T) => boolean = Object.is,
): DerivedDraft<T> {
  const [draft, setDraft] = useState<T>(derived);
  const [stale, setStale] = useState(false);
  const seededFromRef = useRef<T>(derived);
  const ownChangeRef = useRef(false);
  // The comparator is read inside an effect that must not re-run when the
  // caller passes a fresh closure.
  const isEqualRef = useRef(isEqual);
  // Written in an effect declared ahead of the reader below, so the current
  // comparator is in place by the time that effect runs in the same commit.
  useEffect(() => {
    isEqualRef.current = isEqual;
  });

  useEffect(() => {
    if (isEqualRef.current(seededFromRef.current, derived)) return;
    const untouched = isEqualRef.current(draft, seededFromRef.current) || ownChangeRef.current;
    ownChangeRef.current = false;
    seededFromRef.current = derived;
    if (untouched) setDraft(derived);
    else setStale(true);
  }, [derived, draft]);

  const handleSetDraft = useCallback<Dispatch<SetStateAction<T>>>((next) => {
    // Typing means the user is not waiting for their own write any more; a
    // save that changed nothing must not leave the flag armed forever.
    ownChangeRef.current = false;
    setDraft(next);
  }, []);

  const reload = useCallback(() => {
    seededFromRef.current = derived;
    setDraft(derived);
    setStale(false);
  }, [derived]);

  const markOwnChange = useCallback(() => { ownChangeRef.current = true; }, []);
  const cancelOwnChange = useCallback(() => { ownChangeRef.current = false; }, []);

  // A save resolves the conflict either way: what was written is now what the
  // object says, so the warning has done its job.
  useEffect(() => {
    if (stale && isEqualRef.current(draft, derived)) setStale(false);
  }, [stale, draft, derived]);

  return { draft, setDraft: handleSetDraft, stale, reload, markOwnChange, cancelOwnChange };
}
