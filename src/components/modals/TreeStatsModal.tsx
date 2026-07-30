import { useMemo, useState } from 'react';
import { X, BarChart2, ChevronUp, ChevronDown, Trash2, AlertTriangle, RotateCcw, Info } from 'lucide-react';
import { useDeleteSubtree } from '../../hooks/useStates';
import { getScriptUsedIds, clearScriptUsedIdsCache } from '../../api/iobroker';
import { ColoredId } from '../../utils/coloredId';
import type { IoBrokerObject } from '../../types/iobroker';
import Modal from '../ui/Modal';
import PermanentDeleteToggle from './PermanentDeleteToggle';
import { useAppSettingsContext } from '../../context/UIContext';

interface Props {
  onClose: () => void;
  allObjects: Record<string, IoBrokerObject>;
  historyIds: Set<string>;
  smartIds: Set<string>;
  language: 'en' | 'de';
  onSelectNamespace?: (ns: string) => void;
  scriptUsedIds?: Set<string> | null;
  scriptsFetching?: boolean;
  includeScripts?: boolean;
  onIncludeScriptsChange?: (v: boolean) => void;
  onScriptUsedIdsChange?: (ids: Set<string>) => void;
  onRequestRefreshScripts?: () => void;
}

type SortKey = 'ns' | 'total' | 'states' | 'structure' | 'history' | 'smart' | 'aliases' | 'scripts';

interface NsStats {
  ns: string;
  total: number;
  states: number;
  structure: number;
  history: number;
  smart: number;
  aliases: number;
  scripts: number;
}

export default function TreeStatsModal({ onClose, allObjects, historyIds, smartIds, language, onSelectNamespace, scriptUsedIds: scriptUsedIdsProp, scriptsFetching: scriptsFetchingProp = false, includeScripts: _includeScriptsProp, onIncludeScriptsChange, onScriptUsedIdsChange, onRequestRefreshScripts }: Props) {
  const isEn = language === 'en';
  const { appSettings } = useAppSettingsContext();

  const [sortKey, setSortKey] = useState<SortKey>('total');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [pendingDelete, setPendingDelete] = useState<NsStats | null>(null);
  const [permanentDelete, setPermanentDelete] = useState(false);

  const allObjectIds = useMemo(() => Object.keys(allObjects), [allObjects]);
  const deleteSubtree = useDeleteSubtree();

  const scriptUsedIds = scriptUsedIdsProp ?? null;
  const scriptsFetching = scriptsFetchingProp;
  const [localScriptUsedIds, setLocalScriptUsedIds] = useState<Set<string> | null>(null);
  const [localScriptsFetching, setLocalScriptsFetching] = useState(false);
  const [confirmScriptRefresh, setConfirmScriptRefresh] = useState(false);

  // Use prop-controlled values if provided, otherwise fall back to local state
  const effectiveScriptUsedIds = onIncludeScriptsChange ? scriptUsedIds : localScriptUsedIds;
  const effectiveScriptsFetching = onIncludeScriptsChange ? scriptsFetching : localScriptsFetching;

  async function handleScriptRefreshConfirmed() {
    setConfirmScriptRefresh(false);
    if (onIncludeScriptsChange) {
      // Controlled mode: delegate to parent
      onRequestRefreshScripts?.();
    } else {
      // Local mode: do it here
      setLocalScriptsFetching(true);
      try {
        clearScriptUsedIdsCache();
        const result = await getScriptUsedIds(allObjectIds, true);
        setLocalScriptUsedIds(result);
        onScriptUsedIdsChange?.(result);
      } finally {
        setLocalScriptsFetching(false);
      }
    }
  }


  const { rows, totals } = useMemo(() => {
    const map = new Map<string, NsStats>();
    const empty = (): NsStats => ({ ns: '', total: 0, states: 0, structure: 0, history: 0, smart: 0, aliases: 0, scripts: 0 });

    for (const [id, obj] of Object.entries(allObjects)) {
      const parts = id.split('.');
      const ns = parts.length >= 2 ? `${parts[0]}.${parts[1]}` : parts[0];
      if (!map.has(ns)) map.set(ns, { ...empty(), ns });
      const s = map.get(ns)!;
      s.total++;
      if (obj.type === 'state') s.states++;
      if (obj.type === 'folder' || obj.type === 'device' || obj.type === 'channel') s.structure++;
      if (historyIds.has(id)) s.history++;
      if (smartIds.has(id)) s.smart++;
      if (id.startsWith('alias.0.')) s.aliases++;
      if (effectiveScriptUsedIds?.has(id)) s.scripts++;
    }

    const allRows = Array.from(map.values());
    const totals: NsStats = allRows.reduce(
      (acc, r) => ({ ...acc, total: acc.total + r.total, states: acc.states + r.states, structure: acc.structure + r.structure, history: acc.history + r.history, smart: acc.smart + r.smart, aliases: acc.aliases + r.aliases, scripts: acc.scripts + r.scripts }),
      empty()
    );

    return { rows: allRows, totals };
  }, [allObjects, historyIds, smartIds, effectiveScriptUsedIds]);

  const maxTotal = useMemo(() => Math.max(...rows.map((r) => r.total), 1), [rows]);

  const sorted = useMemo(() => {
    return [...rows].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === 'string' && typeof bv === 'string') {
        return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
      }
      return sortDir === 'asc' ? (av as number) - (bv as number) : (bv as number) - (av as number);
    });
  }, [rows, sortKey, sortDir]);

  function handleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  }

  function handleDeleteConfirm() {
    if (!pendingDelete) return;
    deleteSubtree.mutate({ id: pendingDelete.ns, allObjects, permanent: permanentDelete && appSettings.trashEnabled });
    setPendingDelete(null);
    setPermanentDelete(false);
  }

  const thClass = 'px-2 py-2 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 cursor-pointer select-none hover:text-gray-800 dark:hover:text-gray-200 whitespace-nowrap';
  const thRClass = 'px-2 py-2 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 cursor-pointer select-none hover:text-gray-800 dark:hover:text-gray-200 whitespace-nowrap';
  const tdClass = 'px-2 py-1.5 text-xs text-gray-700 dark:text-gray-300';
  const tdRClass = 'px-2 py-1.5 text-xs text-left tabular-nums text-gray-700 dark:text-gray-300';

  return (
    <Modal
      onClose={onClose}
      panelClassName="w-full max-w-4xl flex flex-col max-h-[80vh]"
      closeOnBackdrop={!pendingDelete}
      closeOnEscape={!pendingDelete}
      titleId="tree-stats-title"
    >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-700 shrink-0">
          <div className="flex items-center gap-2">
            <BarChart2 size={15} className="text-blue-500" />
            <h2 id="tree-stats-title" className="text-sm font-semibold text-gray-800 dark:text-gray-100">
              {isEn ? 'Object Tree Statistics' : 'Objektbaum-Statistik'}
            </h2>
            <span className="text-xs text-gray-400 dark:text-gray-500">
              ({rows.length} {isEn ? 'namespaces' : 'Namespaces'})
            </span>
            {onSelectNamespace && (
              <span className="text-xs text-gray-400 dark:text-gray-500 italic">
                — {isEn ? 'click row to filter' : 'Zeile klicken zum Filtern'}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setConfirmScriptRefresh(true)}
              disabled={effectiveScriptsFetching}
              title={isEn ? 'Refresh script index' : 'Skript-Index aktualisieren'}
              className="p-1 rounded text-gray-400 hover:text-blue-500 dark:hover:text-blue-400 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <RotateCcw size={14} className={effectiveScriptsFetching ? 'animate-spin' : ''} />
            </button>
            <button
              onClick={onClose}
              className="p-1 rounded text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-y-auto flex-1 min-h-0">
          <table className="w-full border-collapse">
            <thead className="sticky top-0 bg-white dark:bg-gray-900 z-10">
              <tr className="border-b border-gray-200 dark:border-gray-700">
                <th className={thClass} onClick={() => handleSort('ns')}>
                  {isEn ? 'Namespace' : 'Namespace'}<SortIcon k="ns" sortKey={sortKey} sortDir={sortDir} />
                </th>
                <th className={thRClass} onClick={() => handleSort('total')} style={{ minWidth: 140 }}>
                  <Dot c="bg-blue-400" />{isEn ? 'Objects' : 'Objekte'}<SortIcon k="total" sortKey={sortKey} sortDir={sortDir} />
                </th>
                <th className={thRClass} onClick={() => handleSort('states')}>
                  <Dot c="bg-sky-400" />{isEn ? 'States' : 'States'}<SortIcon k="states" sortKey={sortKey} sortDir={sortDir} />
                </th>
                <th className={thRClass} onClick={() => handleSort('structure')}>
                  <Dot c="bg-indigo-400" />{isEn ? 'Folders/Dev/Ch' : 'Ordner/Ger/Kan'}<SortIcon k="structure" sortKey={sortKey} sortDir={sortDir} />
                </th>
                <th className={thRClass} onClick={() => handleSort('history')}>
                  <Dot c="bg-emerald-400" />{isEn ? 'History' : 'History'}<SortIcon k="history" sortKey={sortKey} sortDir={sortDir} />
                </th>
                <th className={thRClass} onClick={() => handleSort('smart')}>
                  <Dot c="bg-violet-400" />{isEn ? 'Smart' : 'Smart'}<SortIcon k="smart" sortKey={sortKey} sortDir={sortDir} />
                </th>
                <th className={thRClass} onClick={() => handleSort('aliases')}>
                  <Dot c="bg-amber-400" />{isEn ? 'Aliases' : 'Aliase'}<SortIcon k="aliases" sortKey={sortKey} sortDir={sortDir} />
                </th>
                <th className={thRClass} onClick={() => handleSort('scripts')}>
                  <Dot c="bg-green-400" />{isEn ? 'Scripts' : 'Skripte'}<SortIcon k="scripts" sortKey={sortKey} sortDir={sortDir} />
                </th>
                <th className="px-2 py-2 w-8" />
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <tr
                  key={r.ns}
                  className={`border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/50 group ${onSelectNamespace ? 'cursor-pointer' : ''}`}
                  onClick={onSelectNamespace ? () => { onSelectNamespace(r.ns); onClose(); } : undefined}
                >
                  <td className={`${tdClass} font-mono`}>
                    <ColoredId id={r.ns} className={onSelectNamespace ? 'hover:underline' : ''} />
                  </td>
                  <td className={tdRClass} style={{ minWidth: 140 }}>
                    <div className="flex items-center justify-start gap-2">
                      <div className="flex-1 max-w-[80px] h-1.5 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-blue-400 dark:bg-blue-500"
                          style={{ width: `${(r.total / maxTotal) * 100}%` }}
                        />
                      </div>
                      <span className="w-10 text-right">{r.total}</span>
                    </div>
                  </td>
                  <td className={`${tdRClass} ${r.states > 0 ? 'text-sky-600 dark:text-sky-400' : 'text-gray-400 dark:text-gray-600'}`}>
                    {r.states > 0 ? r.states : '—'}
                  </td>
                  <td className={`${tdRClass} ${r.structure > 0 ? 'text-indigo-600 dark:text-indigo-400' : 'text-gray-400 dark:text-gray-600'}`}>
                    {r.structure > 0 ? r.structure : '—'}
                  </td>
                  <td className={`${tdRClass} ${r.history > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-400 dark:text-gray-600'}`}>
                    {r.history > 0 ? r.history : '—'}
                  </td>
                  <td className={`${tdRClass} ${r.smart > 0 ? 'text-violet-600 dark:text-violet-400' : 'text-gray-400 dark:text-gray-600'}`}>
                    {r.smart > 0 ? r.smart : '—'}
                  </td>
                  <td className={`${tdRClass} ${r.aliases > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-gray-400 dark:text-gray-600'}`}>
                    {r.aliases > 0 ? r.aliases : '—'}
                  </td>
                  <td className={`${tdRClass} ${effectiveScriptUsedIds === null ? 'text-gray-300 dark:text-gray-700' : r.scripts > 0 ? 'text-green-600 dark:text-green-500' : 'text-gray-400 dark:text-gray-600'}`}>
                    {effectiveScriptsFetching ? '…' : effectiveScriptUsedIds === null ? '?' : r.scripts > 0 ? r.scripts : '—'}
                  </td>
                  <td className="px-2 py-1.5 text-right">
                    <button
                      title={isEn ? `Delete namespace ${r.ns}` : `Namespace ${r.ns} löschen`}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded text-gray-400 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-opacity"
                      onClick={(e) => { e.stopPropagation(); setPendingDelete(r); }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 font-semibold">
                <td className={`${tdClass} text-gray-500 dark:text-gray-400`}>
                  {isEn ? 'Total' : 'Gesamt'}
                </td>
                <td className={tdRClass}>{totals.total}</td>
                <td className={`${tdRClass} ${totals.states > 0 ? 'text-sky-600 dark:text-sky-400' : ''}`}>{totals.states}</td>
                <td className={`${tdRClass} ${totals.structure > 0 ? 'text-indigo-600 dark:text-indigo-400' : ''}`}>{totals.structure}</td>
                <td className={`${tdRClass} ${totals.history > 0 ? 'text-emerald-600 dark:text-emerald-400' : ''}`}>
                  {totals.history}
                </td>
                <td className={`${tdRClass} ${totals.smart > 0 ? 'text-violet-600 dark:text-violet-400' : ''}`}>
                  {totals.smart}
                </td>
                <td className={`${tdRClass} ${totals.aliases > 0 ? 'text-amber-600 dark:text-amber-400' : ''}`}>
                  {totals.aliases}
                </td>
                <td className={`${tdRClass} ${totals.scripts > 0 ? 'text-green-600 dark:text-green-500' : ''}`}>
                  {effectiveScriptsFetching ? '…' : effectiveScriptUsedIds === null ? '?' : totals.scripts}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Script refresh confirmation */}
        {confirmScriptRefresh && (
          <div className="shrink-0 border-t border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20 px-5 py-3 flex items-start gap-3">
            <Info size={15} className="text-blue-500 shrink-0 mt-0.5" />
            <span className="text-xs text-blue-800 dark:text-blue-200 flex-1">
              {isEn
                ? 'Calculating script usage scans all script source code and may take several seconds depending on the number of scripts and datapoints.'
                : 'Die Berechnung der Skript-Verwendungen durchsucht den gesamten Quellcode aller Skripte und kann je nach Anzahl der Skripte und Datenpunkte mehrere Sekunden dauern.'}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setConfirmScriptRefresh(false)}
                className="px-3 py-1 text-xs rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
              >
                {isEn ? 'Cancel' : 'Abbrechen'}
              </button>
              <button
                onClick={handleScriptRefreshConfirmed}
                className="px-3 py-1 text-xs rounded bg-blue-600 hover:bg-blue-700 text-white font-medium"
              >
                {isEn ? 'Continue' : 'Fortfahren'}
              </button>
            </div>
          </div>
        )}

        {/* Inline delete confirmation */}
        {pendingDelete && (
          <div className="shrink-0 border-t border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 px-5 py-3 flex items-center gap-3">
            <AlertTriangle size={15} className="text-red-500 shrink-0" />
            <div className="flex-1 flex flex-col gap-1.5">
              <span className="text-xs text-red-700 dark:text-red-300">
                {isEn
                  ? `Delete namespace "${pendingDelete.ns}" and all ${pendingDelete.total} objects (${pendingDelete.states} states)?`
                  : `Namespace „${pendingDelete.ns}" und alle ${pendingDelete.total} Objekte (${pendingDelete.states} States) löschen?`}
              </span>
              <span className="text-[11px] text-red-600/80 dark:text-red-300/80">
                {appSettings.trashEnabled && !permanentDelete
                  ? (isEn ? 'Recoverable from the trash.' : 'Aus dem Papierkorb wiederherstellbar.')
                  : (isEn ? 'This cannot be undone.' : 'Das lässt sich nicht rückgängig machen.')}
              </span>
              <PermanentDeleteToggle checked={permanentDelete} onChange={setPermanentDelete} language={language} />
            </div>
            <button
              onClick={() => setPendingDelete(null)}
              className="px-3 py-1 text-xs rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
            >
              {isEn ? 'Cancel' : 'Abbrechen'}
            </button>
            <button
              onClick={handleDeleteConfirm}
              className="px-3 py-1 text-xs rounded bg-red-600 hover:bg-red-700 text-white font-medium"
            >
              {isEn ? 'Delete' : 'Löschen'}
            </button>
          </div>
        )}
    </Modal>
  );
}

function Dot({ c }: { c: string }) {
  return <span className={`inline-block w-1.5 h-1.5 rounded-full mr-1 align-middle ${c}`} />;
}

function SortIcon({ k, sortKey, sortDir }: { k: SortKey; sortKey: SortKey; sortDir: 'asc' | 'desc' }) {
  if (k !== sortKey) return <span className="opacity-0 w-3 inline-block" />;
  return sortDir === 'asc'
    ? <ChevronUp size={11} className="inline-block ml-0.5 opacity-60" />
    : <ChevronDown size={11} className="inline-block ml-0.5 opacity-60" />;
}
