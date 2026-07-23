import { useState, useMemo } from 'react';
import ConfirmDialog from './ConfirmDialog';
import StyledCheckbox from '../ui/StyledCheckbox';
import { collectGroupDeleteIds } from '../statelist/StateListUtils';
import type { IoBrokerObject } from '../../types/iobroker';

const PREVIEW_LIMIT = 12;

interface Props {
  prefix: string;
  filteredIds: string[];
  allObjects: Record<string, IoBrokerObject>;
  language: 'en' | 'de';
  onConfirm: (ids: string[]) => void;
  onCancel: () => void;
}

export default function DeleteGroupDialog({ prefix, filteredIds, allObjects, language, onConfirm, onCancel }: Props) {
  const isEn = language === 'en';
  // Recursive by default: deleting only the direct children leaves orphaned
  // sub-structures behind, which is almost never what the user wants.
  const [recursive, setRecursive] = useState(true);
  const recursivePossible = prefix !== '';

  const ids = useMemo(
    () => collectGroupDeleteIds(prefix, filteredIds, allObjects, recursive && recursivePossible),
    [prefix, filteredIds, allObjects, recursive, recursivePossible],
  );

  const message = ids.length === 0
    ? (isEn ? `${prefix || 'root'} — nothing to delete` : `${prefix || 'root'} — nichts zu löschen`)
    : ids.slice(0, PREVIEW_LIMIT).join('\n') + (ids.length > PREVIEW_LIMIT
      ? (isEn ? `\n… +${ids.length - PREVIEW_LIMIT} more` : `\n… +${ids.length - PREVIEW_LIMIT} weitere`)
      : '');

  return (
    <ConfirmDialog
      title={isEn ? `Delete group (${ids.length})` : `Gruppe löschen (${ids.length})`}
      description={isEn ? 'The following objects will be deleted permanently:' : 'Folgende Objekte werden unwiderruflich gelöscht:'}
      message={message}
      confirmDisabled={ids.length === 0}
      extra={recursivePossible ? (
        <div className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
          <StyledCheckbox checked={recursive} onChange={(e) => setRecursive(e.target.checked)} />
          <span className="cursor-pointer select-none" onClick={() => setRecursive((v) => !v)}>
            {isEn ? 'Include sub-structures (recursive)' : 'Unterstrukturen einschließen (rekursiv)'}
          </span>
        </div>
      ) : undefined}
      onConfirm={() => { if (ids.length > 0) onConfirm(ids); }}
      onCancel={onCancel}
      language={language}
    />
  );
}
