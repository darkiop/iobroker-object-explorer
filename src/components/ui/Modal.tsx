import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useModalStack } from '../../hooks/useModalStack';

export type ModalLayer = 'base' | 'nested' | 'top';

const LAYER_Z: Record<ModalLayer, string> = {
  base: 'z-50',
  nested: 'z-[60]',
  top: 'z-[70]',
};

const PANEL_BASE =
  'bg-white dark:bg-gray-900 animate-modal-in rounded-xl shadow-2xl border border-gray-200 dark:border-gray-700';

interface ModalProps {
  /** Called on Escape (when topmost) and on backdrop click. */
  onClose: () => void;
  /** Width/height/layout Tailwind classes for the panel, passed through verbatim. */
  panelClassName: string;
  /** Stacking layer. `nested` for a dialog opened from inside another dialog. */
  layer?: ModalLayer;
  /** Set false when the dialog owns its own Escape handling. Default true. */
  closeOnEscape?: boolean;
  /** Set false to make the backdrop inert. Default true. */
  closeOnBackdrop?: boolean;
  /** id of the element labelling this dialog, for aria-labelledby. */
  titleId?: string;
  children: ReactNode;
}

export default function Modal({
  onClose,
  panelClassName,
  layer = 'base',
  closeOnEscape = true,
  closeOnBackdrop = true,
  titleId,
  children,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const isTop = useModalStack();
  useFocusTrap(panelRef, isTop);

  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });

  useEffect(() => {
    if (!closeOnEscape || !isTop) return;
    const fn = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', fn);
    return () => document.removeEventListener('keydown', fn);
  }, [closeOnEscape, isTop]);

  return createPortal(
    <div
      data-testid="modal-backdrop"
      className={`fixed inset-0 ${LAYER_Z[layer]} flex items-center justify-center animate-backdrop-in bg-black/60 backdrop-blur-sm p-4`}
      onClick={closeOnBackdrop ? onClose : undefined}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`${PANEL_BASE} ${panelClassName}`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}
