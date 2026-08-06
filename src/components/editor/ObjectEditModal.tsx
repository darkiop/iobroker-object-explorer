import { lazy, Suspense } from 'react';
import { useSelectionContext } from '../../context/SelectionContext';
import Modal from '../ui/Modal';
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
}

/**
 * Full-screen dialog alternative to `ObjectDrawer`, selected by
 * `AppSettings.editorAsModal`. Same shared gate (`useEditorSelection`), same
 * `ObjectEditor` body — only the frame differs.
 *
 * The dirty gate: `ui/Modal`'s `onClose` fires on both Escape (when this
 * dialog is topmost) and a backdrop click. It is wired straight to the hook's
 * `close()`, which is itself the gate — it prompts instead of closing when a
 * draft is dirty — so neither `closeOnEscape` nor `closeOnBackdrop` needs to
 * be disabled. `ObjectEditor`'s X and Cancel buttons also call `onClose`
 * directly (its own contract — see the prop's comment), so they run through
 * the same `close()`.
 */
export default function ObjectEditModal({ objects, language, dateFormat, onOpenHistory }: Props) {
  const isEn = language === 'en';
  const { editorOpen, editInitialTab } = useSelectionContext();
  const { shownId, obj, pending, confirmPending, cancelPending, setDirty, relocate, armRelocate, close } = useEditorSelection(objects);

  if (!editorOpen || shownId === null || obj === null) return null;

  return (
    <>
      <Modal
        onClose={close}
        panelClassName="w-full max-w-4xl flex flex-col h-[90vh]"
        titleId="object-edit-title"
      >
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
            onRelocateArmed={armRelocate}
            onDirtyChange={setDirty}
          />
        </Suspense>
      </Modal>
      {pending !== null && (
        // `layer="nested"` guarantees this sits above the editor dialog even
        // though both are portal-rendered — useModalStack's mount-order check
        // already makes Escape reach only this one (the editor dialog's own
        // Escape listener stands down once it is no longer topmost), but the
        // explicit layer keeps the z-index deterministic rather than relying
        // on DOM append order.
        <ConfirmDialog
          title={isEn ? 'Discard changes?' : 'Änderungen verwerfen?'}
          // Not a delete — same label/description override as ObjectDrawer.
          description=""
          message={isEn ? 'Unsaved changes will be lost.' : 'Nicht gespeicherte Änderungen gehen verloren.'}
          confirmLabel={isEn ? 'Discard' : 'Verwerfen'}
          onConfirm={confirmPending}
          onCancel={cancelPending}
          language={language}
          layer="nested"
        />
      )}
    </>
  );
}
