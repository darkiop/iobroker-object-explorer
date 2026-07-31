import { useCallback, useEffect, useRef, useState, lazy, Suspense } from 'react';
import { X } from 'lucide-react';
import { useSelectionContext } from '../../context/SelectionContext';
import { useAppSettingsContext } from '../../context/UIContext';
import ConfirmDialog from '../modals/ConfirmDialog';
import type { IoBrokerObject } from '../../types/iobroker';

const ObjectEditor = lazy(() => import('./ObjectEditor'));

interface Props {
  /** Every known object — the drawer resolves `shownId` against this itself so
   *  it can keep showing the old object while a dirty prompt is up. */
  objects: Record<string, IoBrokerObject>;
  language: 'en' | 'de';
  dateFormat: 'de' | 'us' | 'iso';
  onOpenHistory: (id: string) => void;
  /** Percent width of the container that the drawer occupies. */
  containerRef: React.RefObject<HTMLDivElement | null>;
}

export default function ObjectDrawer({ objects, language, dateFormat, onOpenHistory, containerRef }: Props) {
  const isEn = language === 'en';
  const { selectedId, setSelectedId, drawerOpen, setDrawerOpen, editInitialTab } = useSelectionContext();
  const { appSettings, handleSetDrawerWidth } = useAppSettingsContext();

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
    if (drawerOpen && shownId !== null && !liveObj && resolvedOnce) setDrawerOpen(false);
  }, [drawerOpen, shownId, liveObj, resolvedOnce, setDrawerOpen]);

  const close = useCallback(() => {
    setDrawerOpen(false);
    setPendingId(null);
  }, [setDrawerOpen]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    close();
  }, [close]);

  // ── Divider ────────────────────────────────────────────────────────────────
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const width = dragWidth ?? appSettings.drawerWidth;

  // Holds the active drag's teardown so it also runs on unmount, not just on
  // mouseup — otherwise closing the drawer mid-drag (e.g. via Escape) would
  // leave the document-level listeners attached until the next mouseup.
  const dragCleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => () => dragCleanupRef.current?.(), []);

  const handleDividerMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    let latest = appSettings.drawerWidth;
    const onMouseMove = (ev: MouseEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const pct = ((rect.right - ev.clientX) / rect.width) * 100;
      latest = Math.min(70, Math.max(25, pct));
      setDragWidth(latest);
    };
    const teardown = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      dragCleanupRef.current = null;
    };
    const onMouseUp = () => {
      teardown();
      setDragWidth(null);
      handleSetDrawerWidth(latest);
    };
    dragCleanupRef.current = teardown;
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }, [appSettings.drawerWidth, containerRef, handleSetDrawerWidth]);

  if (!drawerOpen || shownId === null) return null;
  // Same skeleton StateTree used to build for virtual folder nodes, so saving
  // in the editor still creates the object.
  const obj: IoBrokerObject = liveObj ?? {
    _id: shownId,
    type: 'folder',
    common: { name: shownId.split('.').pop() ?? shownId },
    native: {},
  } as IoBrokerObject;

  return (
    <>
      {pendingId !== null && (
        <ConfirmDialog
          title={isEn ? 'Discard changes?' : 'Änderungen verwerfen?'}
          message={isEn ? 'Unsaved changes will be lost.' : 'Nicht gespeicherte Änderungen gehen verloren.'}
          onConfirm={() => { dirtyRef.current = false; setShownId(pendingId); setPendingId(null); }}
          onCancel={() => { setSelectedId(shownId); setPendingId(null); }}
          language={language}
        />
      )}
      <div
        className="w-1 shrink-0 bg-gray-200 dark:bg-gray-700 hover:bg-blue-400 dark:hover:bg-blue-600 active:bg-blue-500 cursor-col-resize transition-colors select-none"
        onMouseDown={handleDividerMouseDown}
        onDoubleClick={() => handleSetDrawerWidth(40)}
      />
      <div
        role="region"
        aria-label={isEn ? 'Object editor' : 'Objekt-Editor'}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        className="flex flex-col min-w-0 overflow-hidden border-l border-gray-200 dark:border-gray-700 max-md:!w-full"
        style={{ width: `${width}%` }}
      >
        <div className="flex justify-end px-2 pt-2 shrink-0">
          <button
            onClick={close}
            aria-label={isEn ? 'Close editor' : 'Editor schließen'}
            className="p-1 rounded text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
          >
            <X size={15} />
          </button>
        </div>
        <div className="flex-1 min-h-0">
          <Suspense fallback={null}>
            <ObjectEditor
              key={shownId}
              id={shownId}
              obj={obj}
              language={language}
              dateFormat={dateFormat}
              initialTab={editInitialTab}
              onClose={close}
              onOpenHistory={() => onOpenHistory(shownId)}
              onRelocated={(newId) => { dirtyRef.current = false; setShownId(newId); setSelectedId(newId); }}
              onDirtyChange={(d) => { dirtyRef.current = d; }}
            />
          </Suspense>
        </div>
      </div>
    </>
  );
}
