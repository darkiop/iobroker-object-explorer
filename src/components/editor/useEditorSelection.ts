import { useCallback, useEffect, useRef, useState } from 'react';
import { useSelectionContext } from '../../context/SelectionContext';
import type { IoBrokerObject } from '../../types/iobroker';

export interface EditorSelection {
  /** The id actually on screen. Lags `selectedId` while a draft tab is dirty. */
  shownId: string | null;
  /** The object to edit, or a synthesised folder skeleton for a virtual folder. */
  obj: IoBrokerObject | null;
  /** Set while a selection change is waiting on the discard prompt. */
  pendingId: string | null;
  confirmSwitch: () => void;
  cancelSwitch: () => void;
  setDirty: (dirty: boolean) => void;
  /** Follow a rename or move to the object's new id. */
  relocate: (newId: string) => void;
  close: () => void;
}

/**
 * Shared selection-following and dirty-gate logic for both editor surfaces
 * (drawer and, later, dialog). Owns no rendering — callers render their own
 * `ConfirmDialog` for the pending-switch prompt, since the drawer and the
 * modal need it at different z-layers.
 */
export function useEditorSelection(objects: Record<string, IoBrokerObject>): EditorSelection {
  const { selectedId, setSelectedId, editorOpen, setEditorOpen } = useSelectionContext();

  // The id actually on screen. It lags `selectedId` while a draft tab is dirty.
  const [shownId, setShownId] = useState<string | null>(selectedId);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const dirtyRef = useRef(false);

  useEffect(() => {
    if (selectedId === null || selectedId === shownId) return;
    if (dirtyRef.current) { setPendingId(selectedId); return; }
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

  useEffect(() => {
    if (editorOpen && shownId !== null && !liveObj && resolvedOnce) setEditorOpen(false);
  }, [editorOpen, shownId, liveObj, resolvedOnce, setEditorOpen]);

  const close = useCallback(() => {
    setEditorOpen(false);
    setPendingId(null);
  }, [setEditorOpen]);

  const confirmSwitch = useCallback(() => {
    dirtyRef.current = false;
    setShownId(pendingId);
    setPendingId(null);
  }, [pendingId]);

  const cancelSwitch = useCallback(() => {
    setSelectedId(shownId);
    setPendingId(null);
  }, [setSelectedId, shownId]);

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

  return { shownId, obj, pendingId, confirmSwitch, cancelSwitch, setDirty, relocate, close };
}
