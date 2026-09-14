import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * A local, instantly-updating draft for a value whose real owner should only
 * see a change after `delayMs` of no further edits — so typing stays snappy
 * while whatever `commit` triggers (a full re-filter, a query re-key, ...)
 * doesn't run on every keystroke. `commitNow` skips the debounce entirely for
 * non-typing writes (a clear button, a value picked from elsewhere in the UI).
 *
 * Mirrors the draft/debounce pattern already used for `colFilters` in
 * `StateList.tsx` — extracted here so a second consumer (StateTree's tree
 * search) doesn't have to hand-roll the same timer/propagation-guard logic.
 */
export function useDraftDebounce<T>(committed: T & {}, commit: (value: T) => void, delayMs: number) {
  const [draft, setDraftState] = useState<T>(committed);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set for one tick around our own commit so the sync effect below doesn't
  // immediately overwrite the draft it just caused — same shape as
  // `propagatingRef` in StateList.tsx.
  const propagatingRef = useRef(false);
  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });

  useEffect(() => {
    if (propagatingRef.current) return;
    setDraftState(committed);
  }, [committed]);

  useEffect(() => () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
  }, []);

  const setDraft = useCallback((value: T) => {
    setDraftState(value);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => {
      timeoutRef.current = null;
      propagatingRef.current = true;
      commitRef.current(value);
      setTimeout(() => { propagatingRef.current = false; }, 0);
    }, delayMs);
  }, [delayMs]);

  const commitNow = useCallback((value: T) => {
    if (timeoutRef.current) { clearTimeout(timeoutRef.current); timeoutRef.current = null; }
    setDraftState(value);
    propagatingRef.current = true;
    commitRef.current(value);
    setTimeout(() => { propagatingRef.current = false; }, 0);
  }, []);

  return { draft, setDraft, commitNow };
}
