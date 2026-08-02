import { createContext, useContext, useState, useMemo, useEffect, type ReactNode } from 'react';
import { useAppSettingsContext } from './UIContext';

type EditTab = 'details' | 'json' | 'alias' | 'custom' | 'scripts' | 'smartname';

/** Which frame renders the object editor. */
export type EditorSurface = 'drawer' | 'modal';

interface SelectionContextValue {
  selectedId: string | null;
  /** Whether the object editor (drawer or dialog) is open. Independent of
   *  selectedId: the table keeps a highlighted row with the editor closed. */
  editorOpen: boolean;
  /**
   * Which frame is mounted for the current (or next) editor session.
   * Resolved from `AppSettings.editorAsModal`, but forced to `'modal'`
   * whenever `AppSettings.panel2Open` is true — two lists plus a drawer
   * leaves nothing usable of either, so dual-pane always gets the dialog
   * regardless of the drawer/modal setting. Frozen for the lifetime of an
   * open editor — it only re-resolves while `editorOpen` is false. If it
   * tracked either input live, flipping it while a draft was dirty would
   * swap the mounted frame (ObjectDrawer <-> ObjectEditModal) out from under
   * the user: React unmounts the old one, the draft and its dirty gate go
   * with it, and nothing ever prompts. Freezing means the new value takes
   * effect the next time the editor opens, not mid-session — so opening the
   * drawer in single-pane mode and then switching the second pane on keeps
   * the drawer mounted (coexisting with two panes) until the editor closes.
   *
   * Single source of truth: every consumer that needs to know the surface
   * (App.tsx, Layout.tsx, StateList.tsx, panelSlotClasses) reads this field,
   * never `appSettings.editorAsModal` directly — two independently-resolved
   * copies could disagree mid-session (e.g. a dialog with a hidden pane,
   * because panelSlotClasses thought the drawer was still active).
   */
  editorSurface: EditorSurface;
  editInitialTab: EditTab | undefined;
  historyModalId: string | null;
  newDatapointInitialId: string | null;
  enumManagerOpen: boolean;
  aliasReplaceInitialStr: string | null;
  autoAliasDeviceId: string | null;
  /** Restricts AutoCreateAliasModal to these source states; null = every child state. */
  autoAliasSourceIds: string[] | null;
  setSelectedId: React.Dispatch<React.SetStateAction<string | null>>;
  setEditorOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setEditInitialTab: React.Dispatch<React.SetStateAction<EditTab | undefined>>;
  setHistoryModalId: React.Dispatch<React.SetStateAction<string | null>>;
  setNewDatapointInitialId: React.Dispatch<React.SetStateAction<string | null>>;
  setEnumManagerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setAliasReplaceInitialStr: React.Dispatch<React.SetStateAction<string | null>>;
  setAutoAliasDeviceId: React.Dispatch<React.SetStateAction<string | null>>;
  setAutoAliasSourceIds: React.Dispatch<React.SetStateAction<string[] | null>>;
}

const SelectionContext = createContext<SelectionContextValue | null>(null);

export function useSelectionContext(): SelectionContextValue {
  const ctx = useContext(SelectionContext);
  if (!ctx) throw new Error('useSelectionContext must be used inside SelectionContextProvider');
  return ctx;
}

export function SelectionContextProvider({ children }: { children: ReactNode }) {
  // Reads UIContext, so SelectionContextProvider must be mounted inside
  // UIContextProvider — true today in App.tsx and every test harness.
  const { appSettings } = useAppSettingsContext();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorSurface, setEditorSurface] = useState<EditorSurface>(
    () => (appSettings.panel2Open || appSettings.editorAsModal ? 'modal' : 'drawer')
  );
  const [editInitialTab, setEditInitialTab] = useState<EditTab | undefined>(undefined);
  const [historyModalId, setHistoryModalId] = useState<string | null>(null);
  const [newDatapointInitialId, setNewDatapointInitialId] = useState<string | null>(null);
  const [enumManagerOpen, setEnumManagerOpen] = useState(false);
  const [aliasReplaceInitialStr, setAliasReplaceInitialStr] = useState<string | null>(null);
  const [autoAliasDeviceId, setAutoAliasDeviceId] = useState<string | null>(null);
  const [autoAliasSourceIds, setAutoAliasSourceIds] = useState<string[] | null>(null);

  // Re-resolve only while closed — see the field's doc comment for why.
  useEffect(() => {
    if (editorOpen) return;
    const resolved: EditorSurface = appSettings.panel2Open || appSettings.editorAsModal ? 'modal' : 'drawer';
    setEditorSurface((prev) => (prev === resolved ? prev : resolved));
  }, [editorOpen, appSettings.panel2Open, appSettings.editorAsModal]);

  const value = useMemo<SelectionContextValue>(() => ({
    selectedId, editorOpen, editorSurface, editInitialTab, historyModalId, newDatapointInitialId,
    enumManagerOpen, aliasReplaceInitialStr, autoAliasDeviceId, autoAliasSourceIds,
    setSelectedId, setEditorOpen, setEditInitialTab, setHistoryModalId, setNewDatapointInitialId,
    setEnumManagerOpen, setAliasReplaceInitialStr, setAutoAliasDeviceId, setAutoAliasSourceIds,
  }), [selectedId, editorOpen, editorSurface, editInitialTab, historyModalId, newDatapointInitialId,
    enumManagerOpen, aliasReplaceInitialStr, autoAliasDeviceId, autoAliasSourceIds,
    setSelectedId, setEditorOpen, setEditInitialTab, setHistoryModalId, setNewDatapointInitialId,
    setEnumManagerOpen, setAliasReplaceInitialStr, setAutoAliasDeviceId, setAutoAliasSourceIds]);

  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>;
}
