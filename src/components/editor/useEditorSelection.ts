import { useCallback, useEffect, useRef, useState } from 'react';
import { useIsMutating } from '@tanstack/react-query';
import { useSelectionContext } from '../../context/SelectionContext';
import { RELOCATE_MUTATION_KEY } from '../../hooks/useObjectMutations';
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
  // Which id the ref's answer applies to. Keying it by id removes the need for
  // a reset effect, which would otherwise clobber the value written during the
  // same render.
  const resolvedForRef = useRef<string | null>(null);
  const liveObj = shownId !== null ? objects[shownId] : undefined;
  if (liveObj) resolvedForRef.current = shownId;
  const resolvedOnce = resolvedForRef.current === shownId;

  // A rename or move is the one case where the shown id legitimately vanishes
  // from the map without the object being gone: `renameDatapoint` is PUT-new +
  // DELETE-old, and the deletion reaches the map (the adapter's objectChange
  // push, or the mutation's own cache patch) before the mutation resolves and
  // `relocate()` moves the editor onto the new id. The effect below would read
  // that render as a delete-from-elsewhere and close the editor; the relocate
  // arriving a moment later then re-points `shownId` at an editor that is
  // already shut (B-28, browser cases F1/F2). Standing down for the duration of
  // the mutation is enough: `relocate()` runs inside its success handler, i.e.
  // while it still counts as pending, so by the time this unblocks the editor
  // sits on the new id. A rename that fails leaves the old id in place and has
  // nothing to close over either.
  const relocating = useIsMutating({ mutationKey: RELOCATE_MUTATION_KEY }) > 0;

  useEffect(() => {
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
    setShownId(newId);
    setSelectedId(newId);
  }, [setSelectedId]);

  // Same skeleton StateTree used to build for virtual folder nodes, so saving
  // in the editor still creates the object.
  const obj: IoBrokerObject | null = shownId === null ? null : (liveObj ?? {
    _id: shownId,
    type: 'folder',
    common: { name: shownId.split('.').pop() ?? shownId },
    native: {},
  } as IoBrokerObject);

  return { shownId, obj, pending, confirmPending, cancelPending, setDirty, relocate, close };
}
