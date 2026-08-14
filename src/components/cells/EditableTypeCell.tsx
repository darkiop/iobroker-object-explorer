import React, { useState, useRef, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { Pencil } from 'lucide-react';
import { useExtendObject } from '../../hooks/useStates';
import { useToast } from '../../context/ToastContext';
import { getTypeColor } from '../../utils/typeColor';
import { TYPE_OPTIONS } from '../statelist/StateListConstants';
import { Tooltip } from '../ui/Tooltip';

const EditableTypeCell = React.memo(function EditableTypeCell({ id, typeValue, objType, language = 'en', locked = false }: { id: string; typeValue: string; objType?: string; language?: 'en' | 'de'; locked?: boolean }) {
  const isEn = language === 'en';
  const [editing, setEditing] = useState(false);
  const [filter, setFilter] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [cellRect, setCellRect] = useState<DOMRect | null>(null);
  const cellRef = useRef<HTMLTableCellElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const extend = useExtendObject();
  const showToast = useToast();

  const filtered = filter
    ? TYPE_OPTIONS.filter((s) => s.toLowerCase().includes(filter.toLowerCase()))
    : TYPE_OPTIONS;

  useLayoutEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  function openEdit() {
    if (cellRef.current) setCellRect(cellRef.current.getBoundingClientRect());
    setFilter('');
    setActiveIndex(-1);
    setEditing(true);
  }

  function close() {
    setEditing(false);
    setFilter('');
  }

  function commit(val: string) {
    const trimmed = val.trim();
    extend.mutate({ id, common: { type: trimmed || undefined } }, { onError: (err) => showToast((isEn ? 'Save failed: ' : 'Speichern fehlgeschlagen: ') + String(err), 'error') });
    close();
  }

  return (
    <td
      ref={cellRef}
      data-col="type"
      className="px-3 py-(--row-py) text-gray-500 dark:text-gray-400 text-(length:--oe-fs) font-mono overflow-hidden group/type"
      onClick={locked ? undefined : (e) => { e.stopPropagation(); openEdit(); }}
    >
      <div className="flex items-center gap-1.5">
        {typeValue ? (
          <>
            <Tooltip content={typeValue}><span className={`truncate font-semibold ${getTypeColor(typeValue)}`}>{typeValue}</span></Tooltip>
            {!locked && <Tooltip content={isEn ? 'Edit type' : 'Typ bearbeiten'}><Pencil size={12} className="opacity-0 group-hover/type:opacity-100 text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 shrink-0 transition-opacity" /></Tooltip>}
          </>
        ) : objType && objType !== 'state' ? (
          <Tooltip content={objType}><span className={`truncate font-semibold ${getTypeColor(objType)}`}>{objType}</span></Tooltip>
        ) : (
          <span className="text-gray-300 dark:text-gray-600 italic font-sans">{isEn ? 'Select type…' : 'Typ wählen…'}</span>
        )}
      </div>
      {!locked && editing && cellRect && createPortal(
        <>
          <div className="fixed inset-0 z-9998" onMouseDown={close} />
          <div
            style={{ position: 'fixed', top: cellRect.bottom + 2, left: cellRect.left, zIndex: 9999, minWidth: Math.max(140, cellRect.width) }}
            className="oe-fs-scope bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded shadow-lg overflow-hidden"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="p-1.5 border-b border-gray-200 dark:border-gray-700">
              <input
                ref={inputRef}
                type="text"
                value={filter}
                onChange={(e) => { setFilter(e.target.value); setActiveIndex(-1); }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIndex((i) => Math.min(i + 1, filtered.length - 1)); }
                  else if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIndex((i) => Math.max(i - 1, -1)); }
                  else if (e.key === 'Enter') {
                    if (activeIndex >= 0 && filtered[activeIndex]) commit(filtered[activeIndex]);
                    else if (filter.trim()) commit(filter.trim());
                    else close();
                  }
                  else if (e.key === 'Escape') close();
                }}
                placeholder={isEn ? 'Filter…' : 'Filtern…'}
                className="w-full bg-gray-50 dark:bg-gray-700 text-(length:--oe-fs) rounded px-2 py-1 border border-gray-300 dark:border-gray-600 focus:outline-none focus:border-blue-400 dark:focus:border-blue-500 text-gray-700 dark:text-gray-200 placeholder-gray-400 dark:placeholder-gray-500"
              />
            </div>
            <ul className="max-h-48 overflow-y-auto py-1">
              {filtered.length === 0 && filter.trim() && (
                <li
                  onMouseDown={(e) => { e.preventDefault(); commit(filter.trim()); }}
                  className="px-3 py-1.5 text-(length:--oe-fs) cursor-pointer text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 italic"
                >
                  {isEn ? `Use "${filter.trim()}"` : `„${filter.trim()}" verwenden`}
                </li>
              )}
              {typeValue && (
                <li
                  onMouseDown={(e) => { e.preventDefault(); commit(''); }}
                  className="px-3 py-1.5 text-(length:--oe-fs) cursor-pointer text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700 italic"
                >
                  {isEn ? '- empty -' : '— leer —'}
                </li>
              )}
              {filtered.map((s, i) => (
                <li
                  key={s}
                  onMouseDown={(e) => { e.preventDefault(); commit(s); }}
                  onMouseEnter={() => setActiveIndex(i)}
                  className={`px-3 py-1.5 text-(length:--oe-fs) cursor-pointer ${
                    i === activeIndex
                      ? 'bg-blue-500 text-white'
                      : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                  }`}
                >
                  {s}
                </li>
              ))}
            </ul>
          </div>
        </>,
        document.body
      )}
    </td>
  );
});

export default EditableTypeCell;
