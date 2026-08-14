import React, { useState } from 'react';
import { Pencil, Check, X, Copy } from 'lucide-react';
import { useExtendObject } from '../../hooks/useStates';
import { useToast } from '../../context/ToastContext';
import { copyToClipboard } from '../../utils/clipboard';
import { Tooltip } from '../ui/Tooltip';

const EditableNameCell = React.memo(function EditableNameCell({ id, name, desc, showDesc = true, textClassName = '', tdClassName = '', language = 'de', locked = false }: { id: string; name: string; desc?: string; showDesc?: boolean; textClassName?: string; tdClassName?: string; language?: 'en' | 'de'; locked?: boolean }) {
  const isEn = language === 'en';
  const showToast = useToast();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const extend = useExtendObject();

  const [copied, setCopied] = useState(false);

  if (!editing) {
    return (
      <td data-col="name" className={`px-3 py-(--row-py) overflow-hidden group/name align-middle ${tdClassName}`}>
        <div className="flex items-center gap-1.5">
          <div className="min-w-0 flex-1 overflow-hidden">
            <Tooltip content={name}><div className={`truncate ${textClassName}`}>{name}</div></Tooltip>
            {showDesc && desc && <Tooltip content={desc}><div className="truncate text-(length:--oe-fs-xs) italic text-gray-400 dark:text-gray-500 leading-tight mt-1">{desc}</div></Tooltip>}
          </div>
          {!locked && (
            <Tooltip content={isEn ? 'Edit name' : 'Name bearbeiten'}>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setDraft(name);
                  setEditing(true);
                }}
                className="opacity-0 group-hover/name:opacity-100 text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 shrink-0 transition-opacity"
              >
                <Pencil size={12} />
              </button>
            </Tooltip>
          )}
          <Tooltip content={isEn ? 'Copy name' : 'Name kopieren'}>
            <button
              onClick={(e) => {
                e.stopPropagation();
                function done() { setCopied(true); setTimeout(() => setCopied(false), 1500); }
                copyToClipboard(name).then(done).catch(done);
              }}
              className="opacity-0 group-hover/name:opacity-100 text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 shrink-0 transition-opacity"
            >
              {copied ? <Check size={12} className="text-green-500 dark:text-green-400" /> : <Copy size={12} />}
            </button>
          </Tooltip>
        </div>
      </td>
    );
  }

  return (
    <td data-col="name" className="px-3 py-1 overflow-hidden" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-1">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              extend.mutate({ id, common: { name: draft } }, { onError: (err) => showToast('Speichern fehlgeschlagen: ' + String(err), 'error') });
              setEditing(false);
            }
            if (e.key === 'Escape') setEditing(false);
          }}
          autoFocus
          disabled={extend.isPending}
          className="flex-1 min-w-0 bg-white text-gray-800 text-(length:--oe-fs-lg) rounded px-2 py-0.5 border border-gray-300 focus:border-blue-500 focus:outline-none disabled:opacity-50 dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600"
        />
        <button
          onClick={() => {
            extend.mutate({ id, common: { name: draft } }, { onError: (err) => showToast('Speichern fehlgeschlagen: ' + String(err), 'error') });
            setEditing(false);
          }}
          disabled={extend.isPending}
          className="text-green-500 hover:text-green-600 dark:text-green-400 dark:hover:text-green-300 shrink-0 disabled:opacity-50"
        >
          <Check size={14} className="oe-i-lg" />
        </button>
        <button
          onClick={() => setEditing(false)}
          disabled={extend.isPending}
          className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 shrink-0 disabled:opacity-50"
        >
          <X size={14} className="oe-i-lg" />
        </button>
      </div>
    </td>
  );
});

export default EditableNameCell;
