import { useState, useMemo, useEffect, useCallback, useRef, memo } from 'react';
import { ChevronRight, ChevronDown, ChevronsUpDown, ChevronsDownUp, Folder, FolderOpen, FileText, Database, Copy, Check, Mic2, Search, Cpu, Layers, HardDrive, Pencil, LayoutList, LayoutGrid, Plus, FileCode2, Link2, UserRound, ShieldAlert, Download, Trash2, Filter } from 'lucide-react';
import type { TreeNode, IoBrokerObject } from '../types/iobroker';
import ContextMenu from './ui/ContextMenu';
import type { ContextMenuEntry } from './ui/ContextMenu';
import DeleteConfirmDialog from './modals/DeleteConfirmDialog';
import CopyDatapointModal from './modals/CopyDatapointModal';
import { useDeleteSubtree } from '../hooks/useStates';
import { useToast } from '../context/ToastContext';
import { copyText } from '../utils/clipboard';
import { buildExportPayload } from '../utils/exportSchema';
import { useTreeState } from '../hooks/useTreeState';
import { useDraftDebounce } from '../hooks/useDraftDebounce';
import { useFilterContext } from '../context/FilterContext';
import { useSelectionContext } from '../context/SelectionContext';
import { useAppSettingsContext } from '../context/UIContext';

interface StateTreeProps {
  stateIds: string[];
  allObjects: Record<string, IoBrokerObject>;
  historyIds: Set<string>;
  smartIds: Set<string>;
  onCreateAtPath: (prefix: string) => void;
  /** "Set as filter" on a leaf node — sets the ID column filter, same as
   *  StateList's own row/separator "Set as filter" entries (colFilters.id,
   *  not the global search pattern; those two used to disagree). */
  onSetIdFilter: (id: string) => void;
  onTreeScope: (prefix: string) => void;
  onRowDrop?: (sourceId: string, targetPath: string, invertMode?: boolean) => void;
  /** The "Filter tree…" quick-search box's value and setter, resolved by the
   *  caller to whichever pane is active — this component renders once and is
   *  shared across both panes in dual-pane mode, so it can't read these
   *  straight off FilterContext (that's always panel 1's copy) the way
   *  treeFilter/pattern still do (a separate, pre-existing gap). */
  treeSearch: string;
  setTreeSearch: (value: string) => void;
}


const TreeNodeComponent = memo(function TreeNodeComponent({
  node,
  depth,
  selectedId,
  onSelect,
  onSetIdFilter,
  onTreeScope,
  onCreateAtPath,
  historyIds,
  smartIds,
  expandSignal,
  allObjects,
  expandableSet,
  showFolders,
  showDevices,
  showChannels,
  treeFilter,
  pattern,
  language,
  onOpenAliasReplace,
  onAutoCreateAlias,
  onAddToTreeFilter,
  treeCountMode = 'objects' as 'off' | 'states' | 'objects' | 'both',
  onRowDrop,
  openInDrawer,
}: {
  node: TreeNode;
  depth: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onSetIdFilter: (id: string) => void;
  onTreeScope: (prefix: string) => void;
  onCreateAtPath: (prefix: string) => void;
  historyIds: Set<string>;
  smartIds: Set<string>;
  expandSignal: { depth: number; seq: number };
  allObjects: Record<string, IoBrokerObject>;
  expandableSet: Set<string>;
  showFolders: boolean;
  showDevices: boolean;
  showChannels: boolean;
  treeFilter: string | null;
  pattern?: string;
  language: 'en' | 'de';
  onOpenAliasReplace?: (initialStr?: string) => void;
  onAutoCreateAlias?: (deviceId: string) => void;
  onAddToTreeFilter: (path: string) => void;
  treeCountMode?: 'off' | 'states' | 'objects' | 'both';
  onRowDrop?: (sourceId: string, targetPath: string, invertMode?: boolean) => void;
  openInDrawer: (id: string) => void;
}) {
  const isEn = language === 'en';
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const copyExistingIds = useMemo(
    () => (copyOpen ? new Set(Object.keys(allObjects)) : new Set<string>()),
    [copyOpen, allObjects]
  );
  const deleteSubtree = useDeleteSubtree();
  const showToast = useToast();
  const { deleteCount, deleteStateCount } = useMemo(() => {
    if (!confirmDelete) return { deleteCount: 0, deleteStateCount: 0 };
    if (node.isLeaf) return { deleteCount: 1, deleteStateCount: 1 };
    const prefix = node.fullPath + '.';
    const ids = Object.keys(allObjects).filter((id) => id === node.fullPath || id.startsWith(prefix));
    const stateCount = ids.filter((id) => allObjects[id]?.type === 'state').length;
    return { deleteCount: ids.length, deleteStateCount: stateCount };
  }, [confirmDelete, node.isLeaf, node.fullPath, allObjects]);

  const exportSubtree = useCallback(() => {
    const prefix = node.fullPath + '.';
    const idsToExport = node.isLeaf
      ? [node.fullPath]
      : Object.keys(allObjects).filter((id) => id === node.fullPath || id.startsWith(prefix));
    if (idsToExport.length === 0) return;
    const out = buildExportPayload(idsToExport, allObjects);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }));
    a.download = `iobroker-export-${node.fullPath.replace(/\./g, '_')}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  }, [node.isLeaf, node.fullPath, allObjects]);
  const hasChildren = node.children.size > 0;
  const objectType = !node.isLeaf ? allObjects[node.fullPath]?.type : undefined;
  const isFolder = !node.isLeaf && (hasChildren || objectType === 'folder' || objectType === 'device' || objectType === 'channel' || objectType === 'instance');
  const isExpandableFolder = isFolder && expandableSet.has(node.fullPath);
  const isHistoryEnabled = node.isLeaf && historyIds.has(node.fullPath);
  const isSmartEnabled = node.isLeaf && smartIds.has(node.fullPath);
  const isActiveScope = (!!treeFilter && treeFilter === node.fullPath + '.') || (!!pattern && pattern === node.fullPath + '.*');
  // Any folder node accepts a dropped datapoint: dropping onto alias.0.*
  // creates an alias there (non-alias sources only — resolved centrally by
  // the onRowDrop caller); any other drop moves/copies instead.
  const isDropTarget = !node.isLeaf && !!onRowDrop;
  const [isDragOver, setIsDragOver] = useState(false);
  const dropDivRef = useRef<HTMLDivElement>(null);
  // Use a mutable ref so native listeners always have the latest onRowDrop + fullPath
  const dropPropsRef = useRef({ onRowDrop, fullPath: node.fullPath });
  dropPropsRef.current = { onRowDrop, fullPath: node.fullPath };
  useEffect(() => {
    if (!isDropTarget) return;
    const el = dropDivRef.current;
    if (!el) return;
    const onEnter = (e: DragEvent) => { e.preventDefault(); setIsDragOver(true); };
    const onOver = (e: DragEvent) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; setIsDragOver(true); };
    const onLeave = (e: DragEvent) => { if (el.contains(e.relatedTarget as Node)) return; setIsDragOver(false); };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      setIsDragOver(false);
      const sourceId = e.dataTransfer?.getData('application/iobroker-id');
      if (sourceId) {
        dropPropsRef.current.onRowDrop?.(sourceId, dropPropsRef.current.fullPath, !!(e.ctrlKey || e.metaKey));
      }
    };
    el.addEventListener('dragenter', onEnter);
    el.addEventListener('dragover', onOver);
    el.addEventListener('dragleave', onLeave);
    el.addEventListener('drop', onDrop);
    return () => {
      el.removeEventListener('dragenter', onEnter);
      el.removeEventListener('dragover', onOver);
      el.removeEventListener('dragleave', onLeave);
      el.removeEventListener('drop', onDrop);
    };
  }, [isDropTarget]);
  const sortedChildren = useMemo(
    () => [...node.children.values()].sort((a, b) => a.name.localeCompare(b.name)),
    [node.children]
  );

  // "Expand to depth N" broadcast from the toolbar. Keyed on `seq` rather than
  // the object identity, and applied during render — an effect here would
  // repaint the old expansion state first and cascade a second render through
  // every node in the tree.
  const [seenSeq, setSeenSeq] = useState(expandSignal.seq);
  if (expandSignal.seq !== seenSeq) {
    setSeenSeq(expandSignal.seq);
    if (expandSignal.seq !== 0) setExpanded(depth < expandSignal.depth);
  }

  if (node.isLeaf) return null;

  const nodeFiltered = !node.isLeaf && (
    (objectType === 'device'  && !showDevices) ||
    (objectType === 'channel' && !showChannels) ||
    (objectType !== 'device' && objectType !== 'channel' && !showFolders)
  );
  const isHighlightedNamespace = !node.isLeaf && (
    /^(javascript|alias|0_userdata|system)(\.|$)/.test(node.fullPath)
  );
  const isTopJavascript = !node.isLeaf && /^javascript(\.[^.]+)?$/.test(node.fullPath);
  const isTopAlias = !node.isLeaf && /^alias(\.[^.]+)?$/.test(node.fullPath);
  const isTopUserdata = !node.isLeaf && /^0_userdata(\.[^.]+)?$/.test(node.fullPath);
  const isTopSystem = !node.isLeaf && /^system(\.[^.]+)?$/.test(node.fullPath);
  const namespaceRowClass = !isHighlightedNamespace
    ? ''
    : /^javascript(\.|$)/.test(node.fullPath)
      ? 'bg-amber-500/10 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
      : /^alias(\.|$)/.test(node.fullPath)
        ? 'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
        : /^0_userdata(\.|$)/.test(node.fullPath)
          ? 'bg-indigo-500/10 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
          : 'bg-red-500/10 text-red-700 dark:bg-red-500/15 dark:text-red-300';

  // Non-leaf filtered: skip the row but still render children so the full tree is searched
  if (nodeFiltered) {
    return (
      <>
        {sortedChildren.map((child) => (
          <TreeNodeComponent
            key={child.fullPath}
            node={child}
            depth={depth}
            selectedId={selectedId}
            onSelect={onSelect}
            onSetIdFilter={onSetIdFilter}
            onTreeScope={onTreeScope}
            onCreateAtPath={onCreateAtPath}
            historyIds={historyIds}
            smartIds={smartIds}
            expandSignal={expandSignal}
            allObjects={allObjects}
            expandableSet={expandableSet}
            showFolders={showFolders}
            showDevices={showDevices}
            showChannels={showChannels}
            treeFilter={treeFilter}
            pattern={pattern}
            language={language}
            onAddToTreeFilter={onAddToTreeFilter}
            treeCountMode={treeCountMode}
            onRowDrop={onRowDrop}
            openInDrawer={openInDrawer}
          />
        ))}
      </>
    );
  }

  return (
    <div>
      {confirmDelete && (
        <DeleteConfirmDialog
          title={isEn ? `Delete ${deleteCount} object${deleteCount !== 1 ? 's' : ''}` : `${deleteCount} Objekt${deleteCount !== 1 ? 'e' : ''} löschen`}
          message={node.isLeaf
            ? node.fullPath
            : (isEn
                ? `${node.fullPath}\n${deleteStateCount} state${deleteStateCount !== 1 ? 's' : ''}, ${deleteCount - deleteStateCount} folder/device/channel`
                : `${node.fullPath}\n${deleteStateCount} State${deleteStateCount !== 1 ? 's' : ''}, ${deleteCount - deleteStateCount} Ordner/Gerät/Kanal`)}
          count={deleteCount}
          onConfirm={(permanent) => { deleteSubtree.mutate({ id: node.fullPath, allObjects, permanent }, { onError: (err) => showToast((isEn ? 'Delete failed: ' : 'Löschen fehlgeschlagen: ') + String(err), 'error') }); setConfirmDelete(false); }}
          onCancel={() => setConfirmDelete(false)}
          language={language}
        />
      )}
      {copyOpen && (
        <CopyDatapointModal
          sourceId={node.fullPath}
          sourceObj={allObjects[node.fullPath]}
          existingIds={copyExistingIds}
          language={language}
          onClose={() => setCopyOpen(false)}
        />
      )}
      {ctxMenu && (() => {
        const items: ContextMenuEntry[] = [];
        if (node.isLeaf) {
          items.push({ icon: <Search size={13} />, label: isEn ? 'Set as filter' : 'Als Filter setzen', onClick: () => onSetIdFilter(node.fullPath) });
          items.push({ icon: <Filter size={13} />, label: isEn ? 'Add path to tree filter' : 'Pfad zum Baum-Filter hinzufügen', onClick: () => onAddToTreeFilter(node.fullPath) });
          items.push({ separator: true } as const);
          items.push({ icon: <Check size={13} />, label: isEn ? 'Select' : 'Auswählen', onClick: () => onSelect(node.fullPath) });
          items.push({ separator: true } as const);
          items.push({ icon: <Copy size={13} />, label: isEn ? 'Copy ID' : 'ID kopieren', onClick: () => copyText(node.fullPath) });
          items.push({ separator: true } as const);
          items.push({ icon: <Download size={13} />, label: isEn ? 'Export (JSON)' : 'Exportieren (JSON)', onClick: exportSubtree });
          items.push({ separator: true } as const);
          items.push({ icon: <Trash2 size={13} />, label: isEn ? 'Delete object' : 'Objekt löschen', onClick: () => setConfirmDelete(true), danger: true });
        } else {
          items.push({ icon: <Search size={13} />, label: isEn ? `Show in table: ${node.fullPath}` : `In Tabelle anzeigen: ${node.fullPath}`, onClick: () => onTreeScope(`${node.fullPath}.`) });
          items.push({ icon: <Filter size={13} />, label: isEn ? 'Add path to tree filter' : 'Pfad zum Baum-Filter hinzufügen', onClick: () => onAddToTreeFilter(node.fullPath) });
          items.push({ separator: true } as const);
          items.push({ icon: <Copy size={13} />, label: isEn ? 'Copy ID' : 'ID kopieren', onClick: () => copyText(node.fullPath) });
          items.push({ icon: <Copy size={13} />, label: isEn ? 'Copy pattern' : 'Muster kopieren', onClick: () => copyText(`${node.fullPath}.*`) });
          items.push({ separator: true } as const);
          items.push({ icon: <Pencil size={13} />, label: isEn ? 'Edit object' : 'Objekt bearbeiten', onClick: () => openInDrawer(node.fullPath) });
          items.push({ icon: <Copy size={13} />, label: isEn ? 'Copy datapoint…' : 'Datenpunkt kopieren…', onClick: () => setCopyOpen(true) });
          // Auto-create aliases for any non-leaf node that has child states
          if (onAutoCreateAlias && (node.count ?? 0) > 0 && !node.fullPath.startsWith('alias.')) {
            items.push({ separator: true } as const);
            items.push({ icon: <Link2 size={13} />, label: isEn ? 'Auto-create aliases…' : 'Aliases auto-erstellen…', onClick: () => onAutoCreateAlias(node.fullPath) });
          }
          // Find & Replace for alias.0.* nodes
          if (onOpenAliasReplace && node.fullPath.startsWith('alias.')) {
            items.push({ separator: true } as const);
            items.push({ icon: <Link2 size={13} />, label: isEn ? 'Find & Replace in targets…' : 'Ziele suchen & ersetzen…', onClick: () => {
              const rawTarget = allObjects[node.fullPath]?.common?.alias?.id;
              const initialStr = typeof rawTarget === 'string' ? rawTarget : (rawTarget?.read ?? rawTarget?.write ?? '');
              onOpenAliasReplace(initialStr);
            } });
          }
          items.push({ separator: true } as const);
          items.push({ icon: <Download size={13} />, label: isEn ? 'Export subtree (JSON)' : 'Unterstruktur exportieren (JSON)', onClick: exportSubtree });
          items.push({ separator: true } as const);
          items.push({ icon: <Trash2 size={13} />, label: isEn ? 'Delete object' : 'Objekt löschen', onClick: () => setConfirmDelete(true), danger: true });
        }
        return <ContextMenu x={ctxMenu.x} y={ctxMenu.y} items={items} onClose={() => setCtxMenu(null)} />;
      })()}

      <div
        ref={dropDivRef}
        className={`group/row flex items-center gap-1.5 px-2 py-1 cursor-pointer rounded text-(length:--oe-tree-fs) ${
          isDragOver
            ? 'bg-emerald-500/20 ring-1 ring-inset ring-emerald-500/50 text-emerald-700 dark:text-emerald-300'
            : selectedId === node.fullPath
              ? 'bg-blue-600/30 text-blue-600 dark:text-blue-300 hover:bg-blue-600/35'
              : `hover:bg-gray-200/80 dark:hover:bg-gray-700/60 text-gray-700 dark:text-gray-300 ${namespaceRowClass}`
        }`}
        style={{ paddingLeft: `${depth * 14 + 4}px` }}
        onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setCtxMenu({ x: e.clientX, y: e.clientY }); }}
        onClick={() => {
          if (node.isLeaf) {
            onSelect(node.fullPath);
          } else if (isExpandableFolder) {
            setExpanded(!expanded);
          }
        }}
      >
        {isExpandableFolder ? (
          <button
            onClick={(e) => { e.stopPropagation(); setExpanded(!expanded); }}
            className="shrink-0 p-1 -ml-1 rounded hover:bg-gray-300/60 text-gray-400 hover:text-gray-600 dark:hover:bg-gray-600/60 dark:text-gray-500 dark:hover:text-gray-300 transition-colors"
          >
            {expanded ? <ChevronDown size={14} className="oe-i-lg" /> : <ChevronRight size={14} className="oe-i-lg" />}
          </button>
        ) : isFolder ? (
          <span className="w-5 shrink-0" />
        ) : (
          <span className="w-5 shrink-0" />
        )}
        {isFolder ? (
          isTopJavascript ? (
            <FileCode2 size={15} className="oe-i-lg text-amber-500/90 shrink-0" />
          ) : isTopAlias ? (
            <Link2 size={15} className="oe-i-lg text-emerald-500/90 shrink-0" />
          ) : isTopUserdata ? (
            <UserRound size={15} className="oe-i-lg text-indigo-500/90 shrink-0" />
          ) : isTopSystem ? (
            <ShieldAlert size={15} className="oe-i-lg text-red-500/90 shrink-0" />
          ) : objectType === 'device' ? (
            <Cpu size={15} className="oe-i-lg text-sky-500/80 shrink-0" />
          ) : objectType === 'channel' ? (
            <Layers size={15} className="oe-i-lg text-indigo-500/80 shrink-0" />
          ) : node.fullPath.split('.').length === 2 ? (
            <HardDrive size={15} className="oe-i-lg text-amber-500/80 shrink-0" />
          ) : (
            isExpandableFolder && expanded
              ? <FolderOpen size={15} className="oe-i-lg text-yellow-500/80 shrink-0" />
              : <Folder size={15} className="oe-i-lg text-yellow-600/70 shrink-0" />
          )
        ) : isHistoryEnabled ? (
          <Database size={14} className="oe-i-lg text-blue-400/80 shrink-0" />
        ) : (
          <FileText size={14} className="oe-i-lg text-green-400/80 shrink-0" />
        )}
        <span className={`truncate tracking-wide ${node.isLeaf ? (isHistoryEnabled ? 'text-blue-500 dark:text-blue-400' : 'text-green-600 dark:text-green-400') : (isHighlightedNamespace ? '' : 'text-gray-600 dark:text-gray-400')}`}>
          {node.name}
        </span>
        {treeCountMode !== 'off' && !node.isLeaf && (node.totalCount ?? 0) > 0 &&
         !(treeCountMode === 'states' && (node.count ?? 0) === 0) && (
          <span className="shrink-0 text-[10px] font-medium px-1 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400 leading-none whitespace-nowrap">
            {treeCountMode === 'states' ? (node.count ?? 0) : treeCountMode === 'objects' ? node.totalCount : `${node.count ?? 0} / ${node.totalCount}`}
          </span>
        )}
        {isFolder && objectType && (
          <span className="text-[10px] uppercase text-gray-400 dark:text-gray-500 tracking-wide shrink-0">
            {objectType}
          </span>
        )}
        {isSmartEnabled && (
          <span title={isEn ? 'SmartName set' : 'SmartName vorhanden'}><Mic2 size={11} className="oe-i-sm shrink-0 text-violet-500 dark:text-violet-400" /></span>
        )}
        {isFolder && (
          <button
            onClick={(e) => { e.stopPropagation(); openInDrawer(node.fullPath); }}
            className="shrink-0 opacity-0 group-hover/row:opacity-100 text-gray-400 hover:text-yellow-500 dark:text-gray-500 dark:hover:text-yellow-400 transition-opacity"
            title={isEn ? 'Edit object' : 'Objekt bearbeiten'}
          >
            <Pencil size={12} />
          </button>
        )}
        {isFolder && (
          <button
            onClick={(e) => { e.stopPropagation(); onCreateAtPath(`${node.fullPath}.`); }}
            className="shrink-0 opacity-0 group-hover/row:opacity-100 text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 rounded p-1 transition-all"
            title={isEn ? `New datapoint under: ${node.fullPath}` : `Neuer Datenpunkt unter: ${node.fullPath}`}
          >
            <Plus size={14} className="oe-i-lg" />
          </button>
        )}
        <button
          onClick={(e) => {
            e.stopPropagation();
            const text = node.isLeaf ? node.fullPath : `${node.fullPath}.*`;
            if (navigator.clipboard?.writeText) {
              navigator.clipboard.writeText(text).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }).catch(() => fallbackCopy(text));
            } else {
              fallbackCopy(text);
            }
            function fallbackCopy(val: string) {
              const ta = document.createElement('textarea');
              ta.value = val;
              ta.style.position = 'fixed';
              ta.style.opacity = '0';
              document.body.appendChild(ta);
              ta.select();
              document.execCommand('copy');
              document.body.removeChild(ta);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }
          }}
          className={`${!isFolder ? 'ml-auto' : ''} shrink-0 opacity-0 group-hover/row:opacity-100 text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 transition-opacity`}
          title={node.fullPath}
        >
          {copied ? <Check size={12} className="text-green-500 dark:text-green-400" /> : <Copy size={12} />}
        </button>
        {isFolder && (
          <button
            onClick={(e) => { e.stopPropagation(); onTreeScope(`${node.fullPath}.`); }}
            className={`ml-auto shrink-0 rounded p-1 transition-all ${
              isActiveScope
                ? 'text-blue-600 dark:text-blue-300 bg-blue-500/25 dark:bg-blue-400/25'
                : 'opacity-0 group-hover/row:opacity-100 text-blue-500 hover:text-blue-600 dark:text-blue-400 dark:hover:text-blue-300 bg-blue-500/10 hover:bg-blue-500/20'
            }`}
            title={isEn ? `Show in table: ${node.fullPath}` : `In Tabelle anzeigen: ${node.fullPath}`}
          >
            <Search size={14} className="oe-i-lg" />
          </button>
        )}
        <button
          onClick={(e) => { e.stopPropagation(); setConfirmDelete(true); }}
          className="shrink-0 opacity-0 group-hover/row:opacity-100 text-gray-400 hover:text-red-500 dark:text-gray-500 dark:hover:text-red-400 transition-opacity"
          title={isEn ? 'Delete object' : 'Objekt löschen'}
        >
          <Trash2 size={12} />
        </button>
      </div>
      {isExpandableFolder && expanded &&
        sortedChildren.map((child) => (
          <TreeNodeComponent
            key={child.fullPath}
            node={child}
            depth={depth + 1}
            selectedId={selectedId}
            onSelect={onSelect}
            onSetIdFilter={onSetIdFilter}
            onTreeScope={onTreeScope}
            onCreateAtPath={onCreateAtPath}
            historyIds={historyIds}
            smartIds={smartIds}
            expandSignal={expandSignal}
            allObjects={allObjects}
            expandableSet={expandableSet}
            showFolders={showFolders}
            showDevices={showDevices}
            showChannels={showChannels}
            treeFilter={treeFilter}
            pattern={pattern}
            language={language}
            onOpenAliasReplace={onOpenAliasReplace}
            onAutoCreateAlias={onAutoCreateAlias}
            onAddToTreeFilter={onAddToTreeFilter}
            treeCountMode={treeCountMode}
            onRowDrop={onRowDrop}
            openInDrawer={openInDrawer}
          />
        ))}
    </div>
  );
}, (prev, next) => {
  // Structural changes always require re-render
  if (
    prev.node !== next.node ||
    prev.depth !== next.depth ||
    prev.allObjects !== next.allObjects ||
    prev.expandableSet !== next.expandableSet ||
    prev.historyIds !== next.historyIds ||
    prev.smartIds !== next.smartIds ||
    prev.expandSignal !== next.expandSignal ||
    prev.showFolders !== next.showFolders ||
    prev.showDevices !== next.showDevices ||
    prev.showChannels !== next.showChannels ||
    prev.treeFilter !== next.treeFilter ||
    prev.pattern !== next.pattern ||
    prev.language !== next.language ||
    prev.onSelect !== next.onSelect ||
    prev.onSetIdFilter !== next.onSetIdFilter ||
    prev.onTreeScope !== next.onTreeScope ||
    prev.onCreateAtPath !== next.onCreateAtPath ||
    prev.onOpenAliasReplace !== next.onOpenAliasReplace ||
    prev.onAutoCreateAlias !== next.onAutoCreateAlias ||
    prev.onAddToTreeFilter !== next.onAddToTreeFilter ||
    prev.treeCountMode !== next.treeCountMode ||
    prev.onRowDrop !== next.onRowDrop ||
    prev.openInDrawer !== next.openInDrawer
  ) return false;

  if (prev.selectedId === next.selectedId) return true;

  // selectedId changed: skip re-render if neither old nor new selection is in this subtree
  if (prev.node.isLeaf) return true; // leaf nodes render null, never need re-render
  const path = prev.node.fullPath;
  const inSubtree = (id: string | null) => id !== null && (id === path || id.startsWith(path + '.'));
  if (!inSubtree(prev.selectedId) && !inSubtree(next.selectedId)) return true;
  return false;
});


function StateTree({ stateIds, allObjects, historyIds, smartIds, onCreateAtPath, onSetIdFilter, onTreeScope, onRowDrop, treeSearch, setTreeSearch }: StateTreeProps) {
  const { treeFilter, treeExpandSignal, pattern, historyOnly, smartOnly } = useFilterContext();
  // Instant local typing, 300ms-debounced commit into FilterContext — treeSearch
  // drives both this tree's own node filtering and App.tsx's tableIds memo, so an
  // undebounced commit re-scanned both on every keystroke. Mirrors the colFilters
  // draft/debounce in StateList.tsx.
  const { draft: treeSearchDraft, setDraft: setTreeSearchDraft, commitNow: commitTreeSearch } = useDraftDebounce<string>(treeSearch, setTreeSearch, 300);
  const { selectedId, setSelectedId, setEditorOpen, setAliasReplaceInitialStr, setAutoAliasDeviceId, setAutoAliasSourceIds } = useSelectionContext();
  const { appSettings, persistSettings } = useAppSettingsContext();

  const language = appSettings.language;
  const isEn = language === 'en';
  const treeCountMode = appSettings.treeCountMode;
  const onOpenAliasReplace = useCallback((initialStr?: string) => {
    setAliasReplaceInitialStr(initialStr ?? null);
  }, [setAliasReplaceInitialStr]);
  const onAutoCreateAlias = useCallback((deviceId: string) => {
    setAutoAliasSourceIds(null); // whole subtree
    setAutoAliasDeviceId(deviceId);
  }, [setAutoAliasDeviceId, setAutoAliasSourceIds]);
  // Kept out of TreeNodeComponent (memoized) so a SelectionContext subscription
  // there doesn't defeat memo — that context's value changes on every
  // selectedId change, which would re-render every tree node on each arrow-key
  // step while the drawer is open (Task 8). setSelectedId/setEditorOpen are
  // stable useState setters, so this callback is stable too.
  const openInDrawer = useCallback((id: string) => {
    setSelectedId(id);
    setEditorOpen(true);
  }, [setSelectedId, setEditorOpen]);

  const {
    expandSignal, setExpandSignal,
    showFolders, setShowFolders,
    showDevices, setShowDevices,
    showChannels, setShowChannels,
    treeViewMode, handleTreeViewModeChange,
    filteredIds,
    tree,
    sortedChildren,
    expandableSet,
  } = useTreeState({
    stateIds, allObjects, historyIds, smartIds,
    treeSearch, historyOnly, smartOnly, treeExpandSignal,
    appSettings, persistSettings,
  });

  const typeItems = [
    { key: 'folders',  label: 'Folder',  active: showFolders,  set: setShowFolders,  icon: <Folder   size={11} />, color: 'text-yellow-600 dark:text-yellow-500' },
    { key: 'devices',  label: 'Device',  active: showDevices,  set: setShowDevices,  icon: <Cpu      size={11} />, color: 'text-sky-600 dark:text-sky-400'       },
    { key: 'channels', label: 'Channel', active: showChannels, set: setShowChannels, icon: <Layers   size={11} />, color: 'text-indigo-600 dark:text-indigo-400' },
  ] as const;
  return (
    <>
    <div className="flex flex-col h-full overflow-hidden">
      <div className="px-3 pt-2 pb-5 shrink-0">
        <div className="flex gap-1">
          <button
            onClick={() => setExpandSignal(s => ({ depth: 9999, seq: s.seq + 1 }))}
            className="flex items-center justify-center px-2 py-0.5 text-xs rounded border transition-colors bg-gray-200/50 text-gray-500 border-gray-300/50 hover:bg-gray-200 dark:bg-gray-700/50 dark:text-gray-300 dark:border-gray-600/50 dark:hover:bg-gray-700"
            title={isEn ? 'Expand all' : 'Alle aufklappen'}
          >
            <ChevronsUpDown size={12} />
          </button>
          <button
            onClick={() => setExpandSignal(s => ({ depth: 0, seq: s.seq + 1 }))}
            className="flex items-center justify-center px-2 py-0.5 text-xs rounded border transition-colors bg-gray-200/50 text-gray-500 border-gray-300/50 hover:bg-gray-200 dark:bg-gray-700/50 dark:text-gray-300 dark:border-gray-600/50 dark:hover:bg-gray-700"
            title={isEn ? 'Collapse all' : 'Alle zuklappen'}
          >
            <ChevronsDownUp size={12} />
          </button>
          <button
            onClick={() => handleTreeViewModeChange(treeViewMode === 'path' ? 'adapter' : 'path')}
            className={`flex items-center justify-center px-2 py-0.5 text-xs rounded border transition-colors ${
              treeViewMode === 'adapter'
                ? 'bg-blue-500/20 text-blue-600 dark:text-blue-400 border-blue-400/40 hover:bg-blue-500/30'
                : 'bg-gray-200/50 text-gray-500 border-gray-300/50 hover:bg-gray-200 dark:bg-gray-700/50 dark:text-gray-300 dark:border-gray-600/50 dark:hover:bg-gray-700'
            }`}
            title={treeViewMode === 'adapter'
              ? (isEn ? 'Path view' : 'Pfad-Ansicht')
              : (isEn ? 'Adapter view' : 'Adapter-Ansicht')}
          >
            {treeViewMode === 'adapter' ? <LayoutList size={12} /> : <LayoutGrid size={12} />}
          </button>
          {typeItems.map(({ key, label, active, set, icon, color }) => (
            <button
              key={key}
              onClick={() => set((v) => !v)}
              title={active ? (isEn ? `Hide ${label}s` : `${label}s ausblenden`) : (isEn ? `Show ${label}s` : `${label}s einblenden`)}
              className={`flex items-center justify-center gap-1 flex-1 py-0.5 rounded text-xs transition-colors ${
                active
                  ? `bg-gray-200 dark:bg-gray-700 ${color} hover:bg-gray-300 dark:hover:bg-gray-600`
                  : 'bg-gray-200 dark:bg-gray-700 text-gray-400 dark:text-gray-500 line-through hover:bg-gray-300 dark:hover:bg-gray-600'
              }`}
            >
              {icon}
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="oe-fs-scope oe-tree-icons overflow-y-auto px-2 flex-1">
        {filteredIds.length === 0 ? (
          <div className="text-gray-400 dark:text-gray-500 text-sm p-4">
            {stateIds.length === 0
              ? (isEn ? 'No datapoints loaded' : 'Keine Datenpunkte geladen')
              : (isEn ? 'No datapoints found' : 'Keine Datenpunkte gefunden')}
          </div>
        ) : (
          sortedChildren.map((child) => (
            <TreeNodeComponent
              key={child.fullPath}
              node={child}
              depth={0}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onSetIdFilter={onSetIdFilter}
              onTreeScope={onTreeScope}
              onCreateAtPath={onCreateAtPath}
              historyIds={historyIds}
              smartIds={smartIds}
              expandSignal={expandSignal}
              allObjects={allObjects}
              expandableSet={expandableSet}
              showFolders={showFolders}
              showDevices={showDevices}
              showChannels={showChannels}
              treeFilter={treeFilter}
              pattern={pattern}
              language={language}
              onOpenAliasReplace={onOpenAliasReplace}
              onAutoCreateAlias={onAutoCreateAlias}
              onAddToTreeFilter={commitTreeSearch}
              treeCountMode={treeCountMode}
              onRowDrop={onRowDrop}
              openInDrawer={openInDrawer}
            />
          ))
        )}
      </div>
      <div className="px-3 py-2 shrink-0 border-t border-gray-200 dark:border-gray-700">
        <div className="relative">
          <Filter size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500 pointer-events-none" />
          <input
            type="text"
            value={treeSearchDraft}
            onChange={(e) => setTreeSearchDraft(e.target.value)}
            placeholder={isEn ? 'Filter tree…' : 'Baum filtern…'}
            className="w-full pl-7 pr-6 py-1 text-xs rounded bg-gray-100 dark:bg-gray-800 border border-gray-300/60 dark:border-gray-600/60 text-gray-700 dark:text-gray-300 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-400 dark:focus:ring-blue-500"
          />
          {treeSearchDraft && (
            <button
              onClick={() => commitTreeSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
            >
              ×
            </button>
          )}
        </div>
      </div>
      <div className="flex items-center justify-center gap-3 px-3 py-1.5 border-t border-gray-200 dark:border-gray-700 shrink-0 bg-gray-50/50 dark:bg-gray-800/30">
        <span className="text-xs text-gray-500 dark:text-gray-400">
          {isEn ? 'Objects' : 'Objekte'}: <span className="font-semibold text-gray-700 dark:text-gray-200">{(tree.totalCount ?? 0).toLocaleString()}</span>
        </span>
        <span className="text-gray-300 dark:text-gray-600">|</span>
        <span className="text-xs text-gray-500 dark:text-gray-400">
          States: <span className="font-semibold text-gray-700 dark:text-gray-200">{(tree.count ?? 0).toLocaleString()}</span>
        </span>
      </div>
    </div>
    </>
  );
}

export default memo(StateTree);
