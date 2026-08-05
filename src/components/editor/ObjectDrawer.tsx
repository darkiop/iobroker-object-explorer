import { useCallback, useEffect, useRef, useState, lazy, Suspense } from 'react';
import { X } from 'lucide-react';
import { useSelectionContext } from '../../context/SelectionContext';
import { useAppSettingsContext } from '../../context/UIContext';
import { hasOpenModal } from '../../hooks/useModalStack';
import { focusTableContainer } from '../../hooks/tableFocus';
import ConfirmDialog from '../modals/ConfirmDialog';
import { useEditorSelection } from './useEditorSelection';
import type { IoBrokerObject } from '../../types/iobroker';

const ObjectEditor = lazy(() => import('./ObjectEditor'));

interface Props {
  /** Every known object — the selection hook resolves `shownId` against this
   *  itself so it can keep showing the old object while a dirty prompt is up. */
  objects: Record<string, IoBrokerObject>;
  language: 'en' | 'de';
  dateFormat: 'de' | 'us' | 'iso';
  onOpenHistory: (id: string) => void;
  /** Percent width of the container that the drawer occupies. */
  containerRef: React.RefObject<HTMLDivElement | null>;
}

export default function ObjectDrawer({ objects, language, dateFormat, onOpenHistory, containerRef }: Props) {
  const isEn = language === 'en';
  const { editorOpen, editInitialTab } = useSelectionContext();
  const { appSettings, handleSetDrawerWidth } = useAppSettingsContext();
  const { shownId, obj, pending, confirmPending, cancelPending, setDirty, relocate, close } = useEditorSelection(objects);
  const regionRef = useRef<HTMLDivElement>(null);

  // Closing leaves focus wherever it was — on the X button that just
  // unmounted, or nowhere at all — so ↑/↓ afterwards went to `document.body`
  // and did nothing. Hand it to the table, which is where the user continues
  // (B-25). Runs before the dirty gate's ConfirmDialog mounts, so the dialog's
  // focus trap still takes over and restores to the table on teardown instead
  // of to a dead node.
  const closeAndFocusTable = useCallback(() => {
    close();
    focusTableContainer();
  }, [close]);

  // Escape must close the drawer through the dirty gate no matter where focus
  // currently sits. Opening the drawer (a row click) never moves focus into
  // it, so a handler scoped to this subtree (a React onKeyDown on the region
  // div) only ever saw the event when a test or a user had explicitly
  // tabbed/clicked into the drawer first — not the real entry path. A
  // document-level listener sees Escape regardless of focus, same as App's
  // global one.
  //
  // Gated on hasOpenModal() so a real stacked dialog (e.g. HistoryModal
  // opened from the History tab) keeps owning Escape — the drawer must
  // defer to it exactly like App's handler does, without becoming a modal
  // itself (no useModalStack entry, no focus trap).
  //
  // Two-stage while focus sits in one of the drawer's own text fields (B-25):
  // a field swallows ↑/↓ (and the table handler bails on INPUT/TEXTAREA
  // anyway, see B-14), so whoever clicked into the JSON, Custom or Alias tab
  // had no keyboard way back to the list. The first Escape only hands focus to
  // the table and leaves the drawer standing; the second one — focus is on the
  // table by then — closes as before, dirty gate included. Fields that revert
  // their own draft on Escape (DetailsTab) still do, they do not stop
  // propagation; losing focus after a revert is the same gesture continued.
  useEffect(() => {
    if (!editorOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (hasOpenModal()) return;
      const active = document.activeElement as HTMLElement | null;
      const inOwnField = active !== null
        && regionRef.current?.contains(active) === true
        && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable);
      // Only step out of the field when there is a table to step into —
      // otherwise Escape would do nothing at all.
      if (inOwnField && focusTableContainer()) return;
      closeAndFocusTable();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [editorOpen, closeAndFocusTable]);

  // The drawer deliberately does NOT take focus when it opens. `StateList`
  // handles ↑/↓ through an onKeyDown on its own container, which only sees
  // events from its own subtree — the drawer is a sibling, so moving focus
  // here silently kills arrow-key paging, the whole point of the drawer.
  // Escape does not need focus either; it runs off the document listener
  // above. See B-14.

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

  if (!editorOpen || shownId === null || obj === null) return null;

  return (
    <>
      {pending !== null && (
        <ConfirmDialog
          title={isEn ? 'Discard changes?' : 'Änderungen verwerfen?'}
          // This confirm is not a delete: both the label and the description
          // default to delete wording, so both have to be overridden here.
          description=""
          message={isEn ? 'Unsaved changes will be lost.' : 'Nicht gespeicherte Änderungen gehen verloren.'}
          confirmLabel={isEn ? 'Discard' : 'Verwerfen'}
          onConfirm={confirmPending}
          onCancel={cancelPending}
          language={language}
        />
      )}
      <div
        className="w-1 shrink-0 bg-gray-200 dark:bg-gray-700 hover:bg-blue-400 dark:hover:bg-blue-600 active:bg-blue-500 cursor-col-resize transition-colors select-none"
        onMouseDown={handleDividerMouseDown}
        onDoubleClick={() => handleSetDrawerWidth(40)}
      />
      <div
        ref={regionRef}
        role="region"
        aria-label={isEn ? 'Object editor' : 'Objekt-Editor'}
        tabIndex={-1}
        className="flex flex-col min-w-0 overflow-hidden border-l border-gray-200 dark:border-gray-700 max-md:!w-full"
        style={{ width: `${width}%` }}
      >
        <div className="flex justify-end px-2 pt-2 shrink-0">
          <button
            onClick={closeAndFocusTable}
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
              onClose={closeAndFocusTable}
              onOpenHistory={() => onOpenHistory(shownId)}
              onRelocated={relocate}
              onDirtyChange={setDirty}
            />
          </Suspense>
        </div>
      </div>
    </>
  );
}
