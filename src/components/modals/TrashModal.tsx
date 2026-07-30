import { useMemo, useState } from 'react';
import { X, Archive, Database, FileJson, RotateCcw, Trash2, Download } from 'lucide-react';
import Modal from '../ui/Modal';
import { useTrash } from '../../hooks/useTrash';
import { useAppSettingsContext } from '../../context/UIContext';
import type { TrashEntryMeta, TrashKind } from '../../api/trash';

interface Props {
  onClose: () => void;
  language: 'en' | 'de';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatWhen(ts: number, isEn: boolean): string {
  return new Date(ts).toLocaleString(isEn ? 'en-GB' : 'de-DE');
}

export default function TrashModal({ onClose, language }: Props) {
  const isEn = language === 'en';
  const { appSettings } = useAppSettingsContext();
  const { entries, isLoading, totalBytes } = useTrash();
  const [kindFilter, setKindFilter] = useState<TrashKind | 'all'>('all');

  const shown = useMemo(
    () => (kindFilter === 'all' ? entries : entries.filter((e) => e.kind === kindFilter)),
    [entries, kindFilter],
  );

  const capBytes = appSettings.trashMaxMB * 1024 * 1024;
  const fillPct = Math.min(100, Math.round((totalBytes / capBytes) * 100));

  return (
    <Modal onClose={onClose} panelClassName="w-full max-w-5xl max-h-[85vh] flex flex-col" titleId="trash-title">
      <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-700">
        <h2 id="trash-title" className="flex items-center gap-2 text-sm font-semibold text-gray-800 dark:text-gray-100">
          <Archive size={16} />
          {isEn ? 'Trash' : 'Papierkorb'}
        </h2>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200" aria-label={isEn ? 'Close' : 'Schließen'}>
          <X size={16} />
        </button>
      </div>

      <div className="flex items-center gap-2 px-5 py-2 border-b border-gray-200 dark:border-gray-700">
        {(['all', 'objects', 'history'] as const).map((k) => (
          <button
            key={k}
            onClick={() => setKindFilter(k)}
            className={`px-2 py-1 rounded text-xs ${kindFilter === k
              ? 'bg-blue-600 text-white'
              : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300'}`}
          >
            {k === 'all' ? (isEn ? 'All' : 'Alle') : k === 'objects' ? (isEn ? 'Objects' : 'Objekte') : 'History'}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-auto px-5 py-3">
        {isLoading ? (
          <p className="text-xs text-gray-400">{isEn ? 'Loading…' : 'Lädt…'}</p>
        ) : shown.length === 0 ? (
          <p className="text-xs text-gray-400">{isEn ? 'The trash is empty.' : 'Der Papierkorb ist leer.'}</p>
        ) : (
          <table className="w-full text-xs">
            <thead className="text-gray-500 dark:text-gray-400">
              <tr className="text-left">
                <th className="py-1 pr-3 font-medium">{isEn ? 'Deleted' : 'Gelöscht'}</th>
                <th className="py-1 pr-3 font-medium">{isEn ? 'Type' : 'Typ'}</th>
                <th className="py-1 pr-3 font-medium">{isEn ? 'Subject' : 'Bezeichnung'}</th>
                <th className="py-1 pr-3 font-medium">{isEn ? 'Source' : 'Quelle'}</th>
                <th className="py-1 pr-3 font-medium text-right">{isEn ? 'Count' : 'Anzahl'}</th>
                <th className="py-1 pr-3 font-medium text-right">{isEn ? 'Size' : 'Größe'}</th>
                <th className="py-1 pr-3 font-medium">Status</th>
                <th className="py-1 font-medium" />
              </tr>
            </thead>
            <tbody>
              {shown.map((e) => (
                <TrashRow key={e.id} meta={e} isEn={isEn} />
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="flex items-center justify-between gap-4 px-5 py-3 border-t border-gray-200 dark:border-gray-700">
        <div className="flex-1">
          <div className="h-1.5 rounded bg-gray-200 dark:bg-gray-700 overflow-hidden">
            <div className={`h-full ${fillPct > 90 ? 'bg-red-500' : 'bg-blue-500'}`} style={{ width: `${fillPct}%` }} />
          </div>
          <p className="mt-1 text-[11px] text-gray-400">
            {formatBytes(totalBytes)} / {appSettings.trashMaxMB} MB · {entries.length} {isEn ? 'entries' : 'Einträge'}
          </p>
        </div>
      </div>
    </Modal>
  );
}

function TrashRow({ meta, isEn }: { meta: TrashEntryMeta; isEn: boolean }) {
  return (
    <tr className="border-t border-gray-100 dark:border-gray-800">
      <td className="py-1.5 pr-3 whitespace-nowrap text-gray-500">{formatWhen(meta.deletedAt, isEn)}</td>
      <td className="py-1.5 pr-3">
        {meta.kind === 'objects' ? <FileJson size={13} /> : <Database size={13} />}
      </td>
      <td className="py-1.5 pr-3 font-mono text-gray-700 dark:text-gray-200">{meta.label}</td>
      <td className="py-1.5 pr-3 text-gray-500">{meta.source}</td>
      <td className="py-1.5 pr-3 text-right tabular-nums">{meta.itemCount}</td>
      <td className="py-1.5 pr-3 text-right tabular-nums">{formatBytes(meta.bytes)}</td>
      <td className="py-1.5 pr-3">
        {meta.restoredAt
          ? <span className="text-green-600 dark:text-green-400">{isEn ? 'restored' : 'wiederhergestellt'}</span>
          : null}
      </td>
      <td className="py-1.5 text-right whitespace-nowrap">
        <RotateCcw size={13} className="inline opacity-30" />
        <Download size={13} className="inline ml-2 opacity-30" />
        <Trash2 size={13} className="inline ml-2 opacity-30" />
      </td>
    </tr>
  );
}
