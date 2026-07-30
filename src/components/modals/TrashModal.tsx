import { useMemo, useState } from 'react';
import { X, Archive, Database, FileJson, RotateCcw, Trash2, Download } from 'lucide-react';
import Modal from '../ui/Modal';
import { useTrash } from '../../hooks/useTrash';
import { useAppSettingsContext } from '../../context/UIContext';
import { usePutObject, useAllObjects } from '../../hooks/useStates';
import { useDbBackup } from '../../hooks/useDbBackup';
import { buildExportPayload } from '../../utils/exportSchema';
import { serializeDump } from '../../api/dbBackup';
import { useToast } from '../../context/ToastContext';
import ConfirmDialog from './ConfirmDialog';
import { ColoredId } from '../../utils/coloredId';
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

function download(filename: string, text: string) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** IDs an entry occupies, without reading its payload: the label of a
 *  single-object entry *is* the id. Multi-object entries stay "free" in the
 *  listing until they are opened. */
function idsOf(meta: TrashEntryMeta): string[] {
  return meta.kind === 'objects' && meta.itemCount === 1 ? [meta.label] : [];
}

export default function TrashModal({ onClose, language }: Props) {
  const isEn = language === 'en';
  const { appSettings } = useAppSettingsContext();
  const {
    entries, isLoading, totalBytes, readPayload, removeEntry, empty, setRestored,
  } = useTrash();
  const { data: allObjects } = useAllObjects();
  const putObject = usePutObject();
  const backup = useDbBackup();
  const showToast = useToast();
  const [kindFilter, setKindFilter] = useState<TrashKind | 'all'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [conflict, setConflict] = useState<{ id: string; taken: string[]; total: number } | null>(null);
  const [confirmEmpty, setConfirmEmpty] = useState(false);

  const shown = useMemo(
    () => (kindFilter === 'all' ? entries : entries.filter((e) => e.kind === kindFilter)),
    [entries, kindFilter],
  );

  const capBytes = appSettings.trashMaxMB * 1024 * 1024;
  const fillPct = Math.min(100, Math.round((totalBytes / capBytes) * 100));

  async function restoreObjects(entryId: string, force: boolean) {
    const payload = await readPayload(entryId);
    if (!payload || payload.kind !== 'objects') return;
    const ids = Object.keys(payload.objects);
    const taken = ids.filter((id) => allObjects && id in allObjects);
    if (taken.length > 0 && !force) {
      setConflict({ id: entryId, taken, total: ids.length });
      return;
    }
    setBusyId(entryId);
    try {
      for (const id of ids) {
        await putObject.mutateAsync({ id, obj: payload.objects[id] });
      }
      await setRestored(entryId);
      showToast(isEn ? `${ids.length} objects restored` : `${ids.length} Objekte wiederhergestellt`, 'success');
    } catch (err) {
      showToast((isEn ? 'Restore failed: ' : 'Wiederherstellen fehlgeschlagen: ') + String(err), 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function restoreHistory(entryId: string) {
    const payload = await readPayload(entryId);
    if (!payload || payload.kind !== 'history') return;
    setBusyId(entryId);
    try {
      // Same path as the file-based restore in DbBackupModal: INSERT IGNORE, so
      // rows that came back on their own are never overwritten.
      const plan = await backup.prepareRestore(serializeDump(payload.dump));
      const blocked = plan.series.filter((s) => s.status !== 'ok');
      const report = await backup.runRestore(plan, plan.series.map((s) => s.index));
      await setRestored(entryId);
      const missingNote = blocked.length > 0
        ? (isEn
            ? ` — ${blocked.length} series skipped (datapoint missing or id reassigned); restore the object first`
            : ` — ${blocked.length} Serien übersprungen (Datenpunkt fehlt oder ID neu vergeben); zuerst das Objekt wiederherstellen`)
        : '';
      showToast(
        (isEn ? `${report.inserted} rows restored` : `${report.inserted} Zeilen wiederhergestellt`) + missingNote,
        blocked.length > 0 ? 'error' : 'success',
      );
    } catch (err) {
      showToast((isEn ? 'Restore failed: ' : 'Wiederherstellen fehlgeschlagen: ') + String(err), 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function exportEntry(meta: TrashEntryMeta) {
    const payload = await readPayload(meta.id);
    if (!payload) return;
    const stamp = new Date(meta.deletedAt).toISOString().slice(0, 10);
    if (payload.kind === 'objects') {
      const ids = Object.keys(payload.objects);
      download(
        `iobroker-trash-objects-${stamp}.json`,
        JSON.stringify(buildExportPayload(ids, payload.objects), null, 2),
      );
    } else {
      download(`iobroker-trash-history-${stamp}.json`, serializeDump(payload.dump));
    }
  }

  return (
    <Modal
      onClose={onClose}
      panelClassName="w-full max-w-7xl flex flex-col h-[85vh]"
      closeOnEscape={busyId === null}
      closeOnBackdrop={busyId === null}
      titleId="trash-title"
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-700">
        <div className="flex items-center gap-4 min-w-0">
          <h2 id="trash-title" className="flex items-center gap-2 text-sm font-semibold text-gray-800 dark:text-gray-100">
            <Archive size={16} className="text-gray-500 dark:text-gray-400" />
            {isEn ? 'Trash' : 'Papierkorb'}
          </h2>
          {/* The Typ column is icon-only to keep it narrow, so the two icons are
              spelled out once here instead of per row. */}
          <div className="flex items-center gap-3 text-[11px] text-gray-500 dark:text-gray-400">
            <span className="flex items-center gap-1">
              <FileJson size={12} className="text-sky-600 dark:text-sky-400" />
              DP
            </span>
            <span className="flex items-center gap-1">
              <Database size={12} className="text-amber-600 dark:text-amber-400" />
              History
            </span>
          </div>
        </div>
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
            <thead className="sticky top-0 bg-white dark:bg-gray-900 z-10 text-gray-500 dark:text-gray-400">
              <tr className="text-left">
                <th className="py-1 pr-3 font-medium">ID</th>
                <th className="py-1 pr-3 font-medium">{isEn ? 'Deleted' : 'Gelöscht'}</th>
                <th className="py-1 pr-3 font-medium">{isEn ? 'Type' : 'Typ'}</th>
                <th className="py-1 pr-3 font-medium">{isEn ? 'Source' : 'Quelle'}</th>
                <th className="py-1 pr-3 font-medium text-right">{isEn ? 'Count' : 'Anzahl'}</th>
                <th className="py-1 pr-3 font-medium text-right">{isEn ? 'Size' : 'Größe'}</th>
                <th className="py-1 pr-3 font-medium">Status</th>
                <th className="py-1 font-medium" />
              </tr>
            </thead>
            <tbody>
              {shown.map((e) => (
                <TrashRow
                  key={e.id}
                  meta={e}
                  isEn={isEn}
                  busy={busyId === e.id}
                  taken={e.kind === 'objects' && !!allObjects && idsOf(e).some((id) => id in allObjects)}
                  onRestore={() => (e.kind === 'objects' ? void restoreObjects(e.id, false) : void restoreHistory(e.id))}
                  onExport={() => void exportEntry(e)}
                  onDelete={() => removeEntry.mutate(e.id)}
                />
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
        <button
          onClick={() => setConfirmEmpty(true)}
          disabled={entries.length === 0}
          className="px-2 py-1 rounded text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-40"
        >
          {isEn ? 'Empty trash' : 'Papierkorb leeren'}
        </button>
      </div>

      {conflict && (
        <ConfirmDialog
          language={language}
          title={isEn ? 'ID already exists' : 'ID existiert bereits'}
          message={conflict.total === 1
            ? (isEn ? `${conflict.taken[0]} exists again.` : `${conflict.taken[0]} existiert wieder.`)
            : (isEn
                ? `${conflict.taken.length} of ${conflict.total} IDs already exist.`
                : `${conflict.taken.length} von ${conflict.total} IDs existieren bereits.`)}
          description={isEn
            ? 'Restoring overwrites them with the stored version.'
            : 'Beim Wiederherstellen werden sie mit der gespeicherten Fassung überschrieben.'}
          confirmLabel={isEn ? 'Overwrite' : 'Überschreiben'}
          onConfirm={() => { const id = conflict.id; setConflict(null); void restoreObjects(id, true); }}
          onCancel={() => setConflict(null)}
        />
      )}
      {confirmEmpty && (
        <ConfirmDialog
          language={language}
          title={isEn ? 'Empty trash' : 'Papierkorb leeren'}
          message={isEn
            ? `${entries.length} entries will be removed permanently.`
            : `${entries.length} Einträge werden unwiderruflich entfernt.`}
          description={isEn ? 'Nothing will be deleted in ioBroker.' : 'In ioBroker wird nichts gelöscht.'}
          confirmLabel={isEn ? 'Empty' : 'Leeren'}
          onConfirm={() => { empty.mutate(); setConfirmEmpty(false); }}
          onCancel={() => setConfirmEmpty(false)}
        />
      )}
    </Modal>
  );
}

function SubjectCell({ meta }: { meta: TrashEntryMeta }) {
  const withCount = /^(.*) \((\d+)\)$/.exec(meta.label);
  if (withCount) {
    return (
      <span className="inline-flex items-baseline gap-1 min-w-0">
        <ColoredId id={withCount[1]} />
        <span className="text-gray-400 dark:text-gray-500 shrink-0">({withCount[2]})</span>
      </span>
    );
  }
  // Multi-id entries without a common subject ("12 IDs") have no id to colour.
  if (/^\d+ IDs$/.test(meta.label)) {
    return <span className="text-gray-500 dark:text-gray-400">{meta.label}</span>;
  }
  return <ColoredId id={meta.label} />;
}

function TrashRow({ meta, isEn, busy, taken, onRestore, onExport, onDelete }: {
  meta: TrashEntryMeta;
  isEn: boolean;
  busy: boolean;
  taken: boolean;
  onRestore: () => void;
  onExport: () => void;
  onDelete: () => void;
}) {
  return (
    <tr className="border-t border-gray-100 dark:border-gray-800">
      <td className="py-1.5 pr-3 font-mono max-w-[28rem]"><SubjectCell meta={meta} /></td>
      <td className="py-1.5 pr-3 whitespace-nowrap text-gray-500 dark:text-gray-400">{formatWhen(meta.deletedAt, isEn)}</td>
      <td className="py-1.5 pr-3">
        {meta.kind === 'objects'
          ? <FileJson size={13} className="text-sky-600 dark:text-sky-400" />
          : <Database size={13} className="text-amber-600 dark:text-amber-400" />}
      </td>
      <td className="py-1.5 pr-3 text-gray-500 dark:text-gray-400">{meta.source}</td>
      <td className="py-1.5 pr-3 text-right tabular-nums text-gray-600 dark:text-gray-300">{meta.itemCount}</td>
      <td className="py-1.5 pr-3 text-right tabular-nums text-gray-600 dark:text-gray-300">{formatBytes(meta.bytes)}</td>
      <td className="py-1.5 pr-3">
        {meta.restoredAt
          ? <span className="text-green-600 dark:text-green-400">{isEn ? 'restored' : 'wiederhergestellt'}</span>
          : taken
            ? <span className="text-amber-600 dark:text-amber-400">{isEn ? 'id in use' : 'belegt'}</span>
            : <span className="text-gray-400">{isEn ? 'free' : 'frei'}</span>}
      </td>
      <td className="py-1.5 text-right whitespace-nowrap">
        <button onClick={onRestore} disabled={busy} title={isEn ? 'Restore' : 'Wiederherstellen'}
          className="text-blue-600 hover:text-blue-800 disabled:opacity-40">
          <RotateCcw size={13} />
        </button>
        <button onClick={onExport} disabled={busy} title={isEn ? 'Export as JSON' : 'Als JSON exportieren'}
          className="ml-2 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 disabled:opacity-40">
          <Download size={13} />
        </button>
        <button onClick={onDelete} disabled={busy} title={isEn ? 'Delete entry' : 'Eintrag löschen'}
          className="ml-2 text-red-500 hover:text-red-700 disabled:opacity-40">
          <Trash2 size={13} />
        </button>
      </td>
    </tr>
  );
}
