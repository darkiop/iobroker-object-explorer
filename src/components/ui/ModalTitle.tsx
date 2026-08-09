import type { ReactNode } from 'react';
import { ColoredId } from '../../utils/coloredId';
import CopyIdButton from '../cells/CopyIdButton';

interface Props {
  /** Leading icon, already sized/coloured by the caller (sizes and accent colours differ per dialog). */
  icon?: ReactNode;
  /** Label in front of the id — write it with the trailing colon ("Edit object:"). */
  title: ReactNode;
  /** Subject id. Omitted for dialogs that have no single subject. */
  id?: string;
  /** Value for the `titleId` the Modal shell points `aria-labelledby` at. */
  titleId?: string;
  className?: string;
}

/**
 * The one modal-header title: icon, label, coloured id, copy button.
 * The copy button only fades in while the header is hovered, hence the
 * `group/id` here — `CopyIdButton` keys its opacity off that named group.
 */
export default function ModalTitle({ icon, title, id, titleId, className }: Props) {
  return (
    <h2
      id={titleId}
      className={`group/id flex items-center gap-1.5 min-w-0 text-sm font-semibold text-gray-800 dark:text-gray-100 ${className ?? ''}`}
    >
      {icon}
      <span className="shrink-0">{title}</span>
      {id && <ColoredId id={id} className="font-mono text-xs" />}
      {id && <CopyIdButton id={id} />}
    </h2>
  );
}
