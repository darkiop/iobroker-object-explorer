import { useCallback, useEffect, useRef, useState } from 'react';
import { useSelectionContext } from '../../context/SelectionContext';
import type { IoBrokerObject } from '../../types/iobroker';

/**
 * What the discard-changes prompt is waiting on: either a selection change
 * that would abandon the current draft, or a close request (Escape, the X
 * button, the Cancel button) hitting the same draft. Not interchangeable —
 * a close is not a switch to some id — so `confirmPending`/`cancelPending`
 * branch on `kind`.
 */
export type EditorPending =
  | { kind: 'switch'; id: string }
  | { kind: 'close' };

export interface EditorSelection {
  /** The id actually on screen. Lags `selectedId` while a draft tab is dirty. */
  shownId: string | null;
  /** The object to edit, or a synthesised folder skeleton for a virtual folder. */
  obj: IoBrokerObject | null;
  /** Set while a selection change or a close request is waiting on the discard prompt. */
  pending: EditorPending | null;
  confirmPending: () => void;
  cancelPending: () => void;
  setDirty: (dirty: boolean) => void;
  /** Follow a rename or move to the object's new id. */
  relocate: (newId: string) => void;
  /**
   * Announces that a relocation (rename/move dialog) is on screen, so the
   * "object disappeared" guard stands down until it resolves — the old id
   * leaves the object map before `relocate()` runs. Armed by ObjectEditor for
   * the lifetime of the dialog, cleared by `relocate()` itself.
   */
  armRelocate: (armed: boolean) => void;
  close: () => void;
}

/**
 * Shared selection-following and dirty-gate logic for both editor surfaces
 * (drawer and, later, dialog). Owns no rendering — callers render their own
 * `ConfirmDialog` for the pending prompt, since the drawer and the modal need
 * it at different z-layers.
 */
export function useEditorSelection(objects: Record<string, IoBrokerObject>): EditorSelection {
  const { selectedId, setSelectedId, editorOpen, setEditorOpen } = useSelectionContext();

  // The id actually on screen. It lags `selectedId` while a draft tab is dirty.
  const [shownId, setShownId] = useState<string | null>(selectedId);
  const [pending, setPending] = useState<EditorPending | null>(null);
  const [relocating, setRelocating] = useState(false);
  const dirtyRef = useRef(false);

  useEffect(() => {
    if (selectedId === null || selectedId === shownId) return;
    if (dirtyRef.current) { setPending({ kind: 'switch', id: selectedId }); return; }
    setShownId(selectedId);
  }, [selectedId, shownId]);

  // StateTree offers "edit object" on every folder node, including virtual ones
  // that have no allObjects entry (see VirtualFoldersModal). Editing one and
  // saving is how you materialise it, so a missing object is not automatically
  // an error — but an object that was there and then vanished is.
  //
  // The two are told apart by whether this id ever resolved: never resolved =
  // virtual folder, show a skeleton; resolved once and now gone = deleted
  // elsewhere, close.
  //
  // Which id the answer applies to. Keying it by id removes the need for a
  // reset effect, which would otherwise clobber the value written during the
  // same render. Held as state updated during render (React's documented
  // adjust-on-change pattern) rather than a ref: a ref read during render is
  // impure, and moving the write into an effect would make the answer lag a
  // commit behind the `!liveObj` check below that consumes it.
  const [resolvedFor, setResolvedFor] = useState<string | null>(null);
  const liveObj = shownId !== null ? objects[shownId] : undefined;
  if (liveObj && resolvedFor !== shownId) setResolvedFor(shownId);
  const resolvedOnce = resolvedFor === shownId;

  useEffect(() => {
    // A rename or move is the one case where the shown id legitimately
    // vanishes from the map while the object is very much alive:
    // `renameDatapoint` is PUT-new + DELETE-old, and the deletion reaches the
    // map (the adapter's objectChange push, or the mutation's own cache patch)
    // before `relocate()` has moved the editor onto the new id. Read as a
    // delete-from-elsewhere, that closes the editor, and the relocate landing
    // a moment later re-points `shownId` at an editor that is already shut —
    // B-28, browser cases F1/F2. `armRelocate` is what tells the two apart:
    // ObjectEditor arms it for as long as its rename/move dialog is open.
    //
    // Why a piece of state armed by the dialog rather than "is the mutation
    // still running" (`useIsMutating`): that flag drops on React Query's own
    // external-store notification, which React can commit in a render of its
    // own — one where `relocate()`'s state updates have not been applied yet.
    // The browser trace showed exactly that: the effect re-ran with the flag
    // already false and `shownId` still the old id, and closed. The dialog's
    // open/closed state, on the other hand, is plain React state, and
    // `relocate()` clears it in the same batch in which it sets `shownId`, so
    // no render can ever see "disarmed but not yet relocated".
    if (relocating) return;
    if (!editorOpen || shownId === null || liveObj || !resolvedOnce) return;
    // The object behind the shown draft is gone — deleted from somewhere
    // other than this editor's own Delete button (a row menu, a subtree or
    // batch delete, a realtime push from another client). Both frames stay
    // mounted across a close (App renders them on `editorSurface`, not
    // `editorOpen`), so a stale `dirtyRef`/`pending` would otherwise survive
    // the close and swallow the very next selection: the follow-selection
    // effect above would see "dirty" and queue a switch prompt instead of
    // advancing, for a draft that no longer means anything.
    dirtyRef.current = false;
    // The one place in this file that stays an effect. Moving these updates
    // into render would change when this code observes `shownId` relative to
    // the follow-selection effect above — the exact interleaving the comment
    // block above depends on — and would force `dirtyRef` to become state,
    // re-rendering the editor on every keystroke that flips the dirty flag.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPending(null);
    if (selectedId !== null && selectedId !== shownId) {
      // A different object is already selected — most likely the very click
      // that is reopening the editor landed in the same tick as this effect,
      // before the follow-selection effect's update to `shownId` above was
      // visible here (both effects still see this render's stale `shownId`).
      // Adopting the new selection instead of unconditionally closing keeps
      // this effect from winning that race and cancelling the reopen.
      setShownId(selectedId);
    } else {
      setEditorOpen(false);
    }
  }, [relocating, editorOpen, shownId, liveObj, resolvedOnce, selectedId, setEditorOpen]);

  // The only close gate either surface has. A caller that already handled its
  // own confirmation (e.g. a delete that makes the draft moot) must clear the
  // dirty flag itself via setDirty(false) before calling close() — otherwise
  // this reprompts for a draft that no longer means anything.
  const close = useCallback(() => {
    if (dirtyRef.current) { setPending({ kind: 'close' }); return; }
    setEditorOpen(false);
    setPending(null);
  }, [setEditorOpen]);

  const confirmPending = useCallback(() => {
    if (pending === null) return;
    dirtyRef.current = false;
    if (pending.kind === 'switch') {
      setShownId(pending.id);
      setPending(null);
    } else {
      setPending(null);
      setEditorOpen(false);
    }
  }, [pending, setEditorOpen]);

  const cancelPending = useCallback(() => {
    // A switch snaps selectedId back to what's on screen so the table's
    // highlight and the editor agree again. A close just drops the prompt —
    // the draft stays open and stays dirty.
    if (pending?.kind === 'switch') setSelectedId(shownId);
    setPending(null);
  }, [pending, setSelectedId, shownId]);

  const setDirty = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty;
  }, []);

  const relocate = useCallback((newId: string) => {
    dirtyRef.current = false;
    // Same batch as the id change, deliberately — see the vanish effect.
    setRelocating(false);
    setShownId(newId);
    setSelectedId(newId);
  }, [setSelectedId]);

  const armRelocate = useCallback((armed: boolean) => setRelocating(armed), []);

  // Same skeleton StateTree used to build for virtual folder nodes, so saving
  // in the editor still creates the object.
  const obj: IoBrokerObject | null = shownId === null ? null : (liveObj ?? {
    _id: shownId,
    type: 'folder',
    common: { name: shownId.split('.').pop() ?? shownId },
    native: {},
  } as IoBrokerObject);

  return { shownId, obj, pending, confirmPending, cancelPending, setDirty, relocate, armRelocate, close };
}
