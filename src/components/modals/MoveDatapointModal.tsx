import { useState, useEffect, useRef } from 'react';
import { X, FolderInput, AlertTriangle } from 'lucide-react';
import { useRenameDatapoint } from '../../hooks/useStates';
import type { IoBrokerObject, IoBrokerState } from '../../types/iobroker';
import { isValidIoBrokerId, isValidIdSegment } from '../../utils/validation';
import Modal from '../ui/Modal';

interface Props {
  sourceId: string;
  sourceObj: IoBrokerObject | undefined;
  sourceState: IoBrokerState | undefined;
  existingIds: Set<string>;
  onClose: () => void;
  onMoved: (newId: string) => void;
  language?: 'en' | 'de';
  /** Prefills the new-path field with this instead of the source's own
   *  current path — used by the drag-and-drop entry point (drop target). */
  initialPath?: string;
  /** Submits the auto-picked defaults immediately on mount, without ever
   *  rendering the form — used for the drag-and-drop entry point when
   *  `AppSettings.dragDropAutoConfirmMove` is on. Falls back to rendering
   *  normally, pre-filled with the error, if validation or the rename
   *  request itself fails. */
  autoConfirm?: boolean;
}

export default function MoveDatapointModal({ sourceId, sourceObj, sourceState, existingIds, onClose, onMoved, language = 'en', initialPath, autoConfirm = false }: Props) {
  const isEn = language === 'en';
  const lastDot = sourceId.lastIndexOf('.');
  const defaultPath = lastDot >= 0 ? sourceId.slice(0, lastDot) : '';
  const initialName = lastDot >= 0 ? sourceId.slice(lastDot + 1) : sourceId;
  const autoConfirmedRef = useRef(false);
  const [autoConfirmFailed, setAutoConfirmFailed] = useState(false);

  const [newPath, setNewPath] = useState(initialPath ?? defaultPath);
  const [name, setName] = useState(initialName);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const rename = useRenameDatapoint();

  const newId = newPath.trim() ? `${newPath.trim()}.${name.trim()}` : name.trim();

  useEffect(() => {
    inputRef.current?.select();
  }, []);


  function validate(): string {
    if (!name.trim()) return isEn ? 'Name is required.' : 'Name ist erforderlich.';
    if (!isValidIdSegment(name)) return isEn ? 'Invalid name. Use only letters, digits, underscores and hyphens (no dots).' : 'Ungültiger Name. Nur Buchstaben, Ziffern, Unterstriche und Bindestriche erlaubt (keine Punkte).';
    if (!newPath.trim()) return isEn ? 'Path is required.' : 'Pfad ist erforderlich.';
    if (!isValidIoBrokerId(newPath)) return isEn ? 'Invalid path format. Use only letters, digits, underscores, hyphens and dots.' : 'Ungültiges Pfad-Format. Nur Buchstaben, Ziffern, Unterstriche, Bindestriche und Punkte erlaubt.';
    if (newId === sourceId) return isEn ? 'New ID must differ from current ID.' : 'Neue ID muss sich von der aktuellen unterscheiden.';
    if (existingIds.has(newId)) return isEn ? `"${newId}" already exists.` : `„${newId}" existiert bereits.`;
    return '';
  }

  function submitMove(): void {
    const err = validate();
    if (err) {
      setError(err);
      if (autoConfirm) setAutoConfirmFailed(true);
      return;
    }
    if (!sourceObj) return;

    rename.mutate(
      {
        oldId: sourceId,
        newId,
        obj: sourceObj,
        currentVal: sourceState ? { val: sourceState.val, ack: sourceState.ack } : undefined,
      },
      {
        onSuccess: () => { onMoved(newId); onClose(); },
        onError: (err) => {
          setError(String(err));
          if (autoConfirm) setAutoConfirmFailed(true);
        },
      }
    );
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    submitMove();
  }

  // Runs once on mount for the drag-and-drop entry point: submits the
  // already-computed defaults immediately, no user interaction. The ref
  // guard survives React StrictMode's dev-only double effect invocation.
  // Falls through to the normal form (see submitMove's failure paths) if
  // the defaults are invalid or the request itself fails.
  useEffect(() => {
    if (!autoConfirm || autoConfirmedRef.current) return;
    autoConfirmedRef.current = true;
    submitMove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const labelCls = 'text-xs font-medium text-gray-500 dark:text-gray-400';
  const inputCls = 'px-2.5 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-400 dark:focus:ring-blue-500 font-mono';

  // Auto-confirming: render nothing while the request is in flight or has
  // already succeeded (onClose unmounts this). Only surfaces the form if
  // submitMove hit a validation or request error (autoConfirmFailed).
  if (autoConfirm && !autoConfirmFailed) return null;

  return (
    <Modal
      onClose={onClose}
      panelClassName="w-full max-w-md"
      titleId="move-datapoint-title"
    >
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-700">
          <div className="flex items-center gap-2">
            <FolderInput size={15} className="text-blue-400" />
            <h2 id="move-datapoint-title" className="text-sm font-semibold text-gray-800 dark:text-gray-100">
              {isEn ? 'Move datapoint' : 'Datenpunkt verschieben'}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-5 py-4 flex flex-col gap-4">
          {/* Source */}
          <div className="bg-gray-50 dark:bg-gray-800/60 rounded-lg px-3 py-2.5">
            <div className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wide mb-1">
              {isEn ? 'Current ID' : 'Aktuelle ID'}
            </div>
            <div className="font-mono text-xs text-gray-700 dark:text-gray-300 truncate" title={sourceId}>{sourceId}</div>
          </div>

          {/* New path */}
          <div className="flex flex-col gap-1">
            <label className={labelCls}>
              {isEn ? 'New path (namespace)' : 'Neuer Pfad (Namespace)'} <span className="text-red-500">*</span>
            </label>
            <input
              ref={inputRef}
              type="text"
              value={newPath}
              onChange={(e) => { setNewPath(e.target.value); setError(''); }}
              className={inputCls}
              placeholder={isEn ? 'e.g. hm-rpc.0.living_room' : 'z.B. hm-rpc.0.wohnzimmer'}
              spellCheck={false}
            />
          </div>

          {/* Name (last segment) */}
          <div className="flex flex-col gap-1">
            <label className={labelCls}>
              {isEn ? 'Name (last segment)' : 'Name (letztes Segment)'}
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => { setName(e.target.value); setError(''); }}
              className={inputCls}
              spellCheck={false}
            />
          </div>

          {/* Preview */}
          <div className="bg-gray-50 dark:bg-gray-800/60 rounded-lg px-3 py-2.5">
            <div className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wide mb-1">
              {isEn ? 'Result' : 'Ergebnis'}
            </div>
            <div className={`font-mono text-xs truncate ${newId === sourceId ? 'text-gray-400 dark:text-gray-500' : 'text-blue-600 dark:text-blue-400'}`} title={newId}>
              {newId || '—'}
            </div>
          </div>

          {/* Warning */}
          <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/40 text-xs text-amber-700 dark:text-amber-400">
            <AlertTriangle size={13} className="shrink-0 mt-0.5" />
            <span>
              {isEn
                ? 'The old ID will be deleted after moving. References in aliases or scripts are not updated automatically.'
                : 'Die alte ID wird nach dem Verschieben gelöscht. Verweise in Alias-Objekten oder Skripten werden nicht automatisch aktualisiert.'}
            </span>
          </div>

          {error && (
            <p className="text-xs text-red-500 dark:text-red-400 bg-red-50 dark:bg-red-900/20 rounded px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
            >
              {isEn ? 'Cancel' : 'Abbrechen'}
            </button>
            <button
              type="submit"
              disabled={rename.isPending}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded bg-blue-600 hover:bg-blue-700 text-white font-medium transition-colors disabled:opacity-50"
            >
              <FolderInput size={13} />
              {rename.isPending ? (isEn ? 'Moving...' : 'Verschiebe...') : (isEn ? 'Move' : 'Verschieben')}
            </button>
          </div>
        </form>
    </Modal>
  );
}
