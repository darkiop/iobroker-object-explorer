import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Pencil } from 'lucide-react';
import { Tooltip } from '../ui/Tooltip';
import { getEnumColor } from '../../utils/enumColor';

const EditableFunctionCell = React.memo(function EditableFunctionCell({ id, currentFnEnumId, fnName, fnEnums, onSelectFunction, forceEdit, onEditEnd, language = 'en', inherited = false, cellStyle, cellClassName, locked = false }: {
  id: string;
  currentFnEnumId: string | null;
  fnName: string;
  fnEnums: { id: string; name: string }[];
  onSelectFunction: (objectId: string, oldFnEnumId: string | null, newFnEnumId: string | null) => void;
  forceEdit?: boolean;
  onEditEnd?: () => void;
  language?: 'en' | 'de';
  /** Function comes from a parent device/channel, not from this object's own enum membership. */
  inherited?: boolean;
  cellStyle?: React.CSSProperties;
  cellClassName?: string;
  locked?: boolean;
}) {
  const isEn = language === 'en';
  const [editing, setEditing] = useState(false);
  const [cellRect, setCellRect] = useState<DOMRect | null>(null);
  const cellRef = useRef<HTMLTableCellElement>(null);

  useEffect(() => {
    // Skip while locked: the context menu's "Edit function" action forces this
    // open independently of the click gate below, so it needs its own check.
    if (forceEdit && locked) {
      // Drop the request instead of holding it: `locked` flipping back to
      // false re-runs this effect with `forceEdit` unchanged, which opened the
      // dropdown by itself once the drawer closed (B-30). Only `onEditEnd`
      // clears the request upstream, and a dropdown that never opened never
      // reports its own close.
      onEditEnd?.();
      return;
    }
    if (forceEdit && !editing) {
      if (cellRef.current) setCellRect(cellRef.current.getBoundingClientRect());
      setEditing(true);
    }
  }, [forceEdit, locked, editing, onEditEnd]);

  // Room/Function are the only cells whose dropdown doesn't capture keyboard
  // focus (no filter input), so arrow/Enter navigation can select a different
  // row — opening the drawer — while this one is still open. Close it rather
  // than leave it to silently reappear once the drawer closes and unlocks it.
  useEffect(() => {
    if (locked && editing) close();
  }, [locked]); // eslint-disable-line react-hooks/exhaustive-deps

  function openEdit() {
    if (cellRef.current) setCellRect(cellRef.current.getBoundingClientRect());
    setEditing(true);
  }

  function close() {
    setEditing(false);
    onEditEnd?.();
  }

  function select(newFnEnumId: string | null) {
    onSelectFunction(id, currentFnEnumId, newFnEnumId);
    close();
  }

  return (
    <td
      ref={cellRef}
      data-col="function"
      style={cellStyle}
      className={cellClassName ?? "px-3 py-(--row-py) text-gray-500 dark:text-gray-400 text-(length:--oe-fs) overflow-hidden group/fn"}
      onClick={locked ? undefined : (e) => { e.stopPropagation(); openEdit(); }}
    >
      <Tooltip content={locked ? (fnName || undefined) : (
        <span className="flex flex-col gap-0.5">
          {fnName && <span>{fnName}</span>}
          {inherited && <span className="opacity-70">{isEn ? 'Inherited from a parent object' : 'Vom übergeordneten Objekt geerbt'}</span>}
          <span className="opacity-70">{isEn ? 'Edit function' : 'Funktion bearbeiten'}</span>
        </span>
      )}>
        <div className="flex items-center gap-1.5">
          {fnName && (
            <span className={`truncate min-w-0 ${getEnumColor(fnName)} ${inherited ? 'opacity-50 italic' : ''}`}>{fnName}</span>
          )}
          {!locked && (
            <Pencil
              size={12}
              className="ml-auto opacity-0 group-hover/fn:opacity-100 text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 shrink-0 transition-opacity"
            />
          )}
        </div>
      </Tooltip>
      {!locked && editing && cellRect && createPortal(
        <>
          <div className="fixed inset-0 z-9998" onMouseDown={close} />
          <div
            style={{ position: 'fixed', top: cellRect.bottom + 2, left: cellRect.left, zIndex: 9999, minWidth: 160 }}
            className="oe-fs-scope bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded shadow-lg overflow-hidden"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <ul className="max-h-56 overflow-y-auto py-1">
              <li
                onMouseDown={(e) => { e.preventDefault(); select(null); }}
                className={`px-3 py-1.5 text-(length:--oe-fs) cursor-pointer flex items-center gap-1.5 ${
                  !currentFnEnumId
                    ? 'bg-blue-600 text-white'
                    : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 italic'
                }`}
              >
                {isEn ? 'No function' : 'Keine Funktion'}
              </li>
              {fnEnums.map((fn) => (
                <li
                  key={fn.id}
                  onMouseDown={(e) => { e.preventDefault(); select(fn.id); }}
                  className={`px-3 py-1.5 text-(length:--oe-fs) cursor-pointer ${
                    currentFnEnumId === fn.id
                      ? 'bg-blue-600 text-white'
                      : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                  }`}
                >
                  {fn.name}
                </li>
              ))}
              {fnEnums.length === 0 && (
                <li className="px-3 py-1.5 text-(length:--oe-fs) text-gray-400 dark:text-gray-500 italic">{isEn ? 'Loading…' : 'Lädt…'}</li>
              )}
            </ul>
          </div>
        </>,
        document.body
      )}
    </td>
  );
});

export default EditableFunctionCell;
