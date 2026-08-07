import { useState } from 'react';
import type { ReactNode } from 'react';
import ConfirmDialog from './ConfirmDialog';
import PermanentDeleteToggle from './PermanentDeleteToggle';
import { useAppSettingsContext } from '../../context/UIContext';
import { deleteDescription } from '../../utils/deleteWording';
import type { ModalLayer } from '../ui/Modal';

interface Props {
  title: string;
  /** The affected id(s), rendered verbatim by ConfirmDialog. */
  message: string;
  /** Drives singular/plural in the description. */
  count: number;
  /** Extra controls rendered above the permanent-delete toggle. */
  extra?: ReactNode;
  confirmDisabled?: boolean;
  onConfirm: (permanent: boolean) => void;
  onCancel: () => void;
  language: 'en' | 'de';
  /** Passed through to the shell — `'nested'` when this opens from inside
   *  another dialog, so Escape reaches this one and not the host. */
  layer?: ModalLayer;
}

/**
 * ConfirmDialog for object deletes. Owns the "delete permanently" opt-out and
 * the wording that depends on it — six call sites otherwise repeat both, and
 * the old text promised "permanently" even when the trash kept the object.
 */
export default function DeleteConfirmDialog({
  title, message, count, extra, confirmDisabled, onConfirm, onCancel, language, layer,
}: Props) {
  const { appSettings } = useAppSettingsContext();
  const [permanent, setPermanent] = useState(false);
  const trashEnabled = appSettings.trashEnabled;
  return (
    <ConfirmDialog
      title={title}
      message={message}
      description={deleteDescription({ isEn: language === 'en', trashEnabled, permanent, count })}
      confirmDisabled={confirmDisabled}
      extra={(
        <div className="flex flex-col gap-2">
          {extra}
          <PermanentDeleteToggle checked={permanent} onChange={setPermanent} language={language} />
        </div>
      )}
      onConfirm={() => onConfirm(permanent && trashEnabled)}
      onCancel={onCancel}
      language={language}
      {...(layer ? { layer } : {})}
    />
  );
}
