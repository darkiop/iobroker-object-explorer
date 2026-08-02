import { useCallback, useEffect, useRef, useState, lazy, Suspense } from 'react';
import { X } from 'lucide-react';
import { useSelectionContext } from '../../context/SelectionContext';
import { useAppSettingsContext } from '../../context/UIContext';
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
  const { shownId, obj, pendingId, confirmSwitch, cancelSwitch, setDirty, relocate, close } = useEditorSelection(objects);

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

  if (!editorOpen || shownId === null || obj === null) return null;

  return (
    <>
      {pendingId !== null && (
        <ConfirmDialog
          title={isEn ? 'Discard changes?' : 'Änderungen verwerfen?'}
          message={isEn ? 'Unsaved changes will be lost.' : 'Nicht gespeicherte Änderungen gehen verloren.'}
          onConfirm={confirmSwitch}
          onCancel={cancelSwitch}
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
              onRelocated={relocate}
              onDirtyChange={setDirty}
            />
          </Suspense>
        </div>
      </div>
    </>
  );
}
