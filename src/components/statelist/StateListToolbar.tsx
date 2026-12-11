import React from 'react';
import { X, History, Maximize2, Trash2, Plus, Link2, Download, Wand2, Upload, Tag, BarChart2, RotateCcw, EyeOff, CaptionsOff, Indent, Rows3, FolderX, Database, ArchiveRestore, MoreHorizontal } from 'lucide-react';
import { getDefaultAppSettings } from '../../context/UIContext';
import ColPicker from '../ui/ColPicker';
import type { SortKey } from './StateListColumns';
import type { IoBrokerObject } from '../../types/iobroker';
import type { ExtraSeries } from '../history/HistoryChart';

/**
 * One rule for the four view toggles below (B-33): **lit means "this deviates
 * from the default"**, so an untouched toolbar is entirely unlit and every blue
 * button marks something the user changed. Before, three of the four lit up in
 * their own default state — `showDesc` (default `true`) styled itself on
 * `showDesc`, `groupByPath` and `shortenGroupPaths` (both default `true`) on
 * their negation, and only `hideAliasSubRows` (default `false`) happened to
 * look right. Comparing against the default rather than against a hardcoded
 * value is what keeps this true if a default is ever flipped.
 */
const SETTING_DEFAULTS = getDefaultAppSettings();

function toggleClass(deviates: boolean): string {
  return `p-2 rounded-lg transition-colors ${
    deviates
      ? 'text-blue-600 bg-blue-500/15 hover:bg-blue-500/25 dark:text-blue-400 dark:hover:bg-blue-500/20'
      : 'text-gray-400 hover:text-blue-600 hover:bg-blue-500/10 dark:text-gray-500 dark:hover:text-blue-400 dark:hover:bg-blue-500/10'
  }`;
}

interface StateListToolbarProps {
  isEn: boolean;
  language: 'en' | 'de';
  showToolbarLabels: boolean;
  groupByPath: boolean;
  shortenGroupPaths: boolean;
  showDesc: boolean;
  hideAliasSubRows: boolean;
  treeFilter: string | null | undefined;
  pattern: string | null | undefined;
  fulltextEnabled: boolean;
  showPatternChip: boolean;
  onClearPattern: () => void;
  checkedIds: Set<string>;
  visibleCols: SortKey[];
  scriptsFetching: boolean;
  scriptLastUpdated: number | null | undefined;
  allHistoryIds: Set<string>;
  objects: Record<string, IoBrokerObject>;
  newMenuOpen: boolean;
  exportMenuOpen: boolean;
  overflowMenuOpen: boolean;
  newMenuRef: React.Ref<HTMLDivElement>;
  exportMenuRef: React.Ref<HTMLDivElement>;
  overflowMenuRef: React.Ref<HTMLDivElement>;
  onOverflowMenuToggle: () => void;
  onNewMenuToggle: () => void;
  onNewDatapoint: () => void;
  onNewAlias: () => void;
  onExportMenuToggle: () => void;
  onExportCsv: () => void;
  onExportJson: () => void;
  onExportJsonClipboard: () => void;
  onImport: () => void;
  onEnums: () => void;
  onStats: () => void;
  onScriptRefresh: () => void;
  onOptimize: () => void;
  onVirtualFolders: () => void;
  onDbOverview: () => void;
  onTrash: () => void;
  onAliasReplace: (initialStr: string) => void;
  onAutoAlias: (target: string, sourceIds: string[]) => void;
  onHistoryOpen: (primary: string, extra: ExtraSeries[]) => void;
  onDeleteSelected: () => void;
  onClearTreeFilter: () => void;
  onToggleShowDesc: () => void;
  onToggleHideAliasSubRows: () => void;
  onToggleGroupByPath: () => void;
  onToggleShortenGroupPaths: () => void;
  onFitToContainer: () => void;
  onColChange: (cols: SortKey[]) => void;
  /** Shifts the toolbar's own left padding out a bit further, so its
   *  leftmost buttons clear the dual-pane swap button (App.tsx) that
   *  overlaps a few pixels into this pane from the divider on its left. */
  indentStart?: boolean;
}

export default function StateListToolbar({
  isEn, language, showToolbarLabels,
  groupByPath, shortenGroupPaths, showDesc, hideAliasSubRows,
  treeFilter, pattern, fulltextEnabled, showPatternChip, onClearPattern,
  checkedIds, visibleCols,
  scriptsFetching, scriptLastUpdated,
  allHistoryIds, objects,
  newMenuOpen, exportMenuOpen, overflowMenuOpen, newMenuRef, exportMenuRef, overflowMenuRef,
  onNewMenuToggle, onNewDatapoint, onNewAlias, onOverflowMenuToggle,
  onExportMenuToggle, onExportCsv, onExportJson, onExportJsonClipboard,
  onImport, onEnums, onStats, onScriptRefresh, onOptimize, onVirtualFolders, onDbOverview, onTrash,
  onAliasReplace, onAutoAlias, onHistoryOpen,
  onDeleteSelected, onClearTreeFilter,
  onToggleShowDesc, onToggleHideAliasSubRows, onToggleGroupByPath, onToggleShortenGroupPaths,
  onFitToContainer, onColChange,
  indentStart = false,
}: StateListToolbarProps) {
  const checkedArr = [...checkedIds];
  const historyChecked = checkedArr.filter(id => allHistoryIds.has(id));
  const historyEnabled = checkedArr.length >= 1 && checkedArr.length <= 2 && checkedArr.every(id => allHistoryIds.has(id));
  const hasAnyHistory = historyChecked.length > 0;

  // Auto Alias works on the checked rows only. The common ancestor of those rows is the
  // default alias base path; checking a separator row checks its whole subtree, so that
  // covers "check the group, then hit Auto Alias" as well.
  const autoAliasSources = checkedArr.filter((id) => !id.startsWith('alias.'));
  const autoAliasTarget = (() => {
    if (autoAliasSources.length === 0) return null;
    let common = autoAliasSources[0].split('.');
    for (const id of autoAliasSources.slice(1)) {
      const parts = id.split('.');
      let i = 0;
      while (i < common.length && i < parts.length && common[i] === parts[i]) i++;
      common = common.slice(0, i);
    }
    // A single checked row (or a checked parent) yields the ID itself — step up one level
    // so the base path is the containing device/channel rather than the state.
    if (checkedIds.has(common.join('.'))) common = common.slice(0, -1);
    return common.length >= 2 ? common.join('.') : null;
  })();

  const hasAliasChecked = checkedArr.some((id) => id.startsWith('alias.'));

  function handleAliasReplace() {
    const firstAliasId = checkedArr.find((id) => id.startsWith('alias.'));
    const rawTarget = firstAliasId ? objects[firstAliasId]?.common?.alias?.id : undefined;
    const initialStr = typeof rawTarget === 'string' ? rawTarget : (rawTarget?.read ?? rawTarget?.write ?? '');
    onAliasReplace(initialStr);
  }

  function handleHistoryClick() {
    if (!historyEnabled) return;
    const [primary, secondary] = checkedArr;
    const extra: ExtraSeries[] = secondary ? [{
      id: secondary,
      label: (() => { const n = objects[secondary]?.common?.name; return (typeof n === 'string' ? n : (n?.de || n?.en)) || secondary.split('.').slice(-2).join('.'); })(),
      unit: objects[secondary]?.common?.unit,
    }] : [];
    onHistoryOpen(primary, extra);
  }

  return (
    <div className={`flex items-center justify-between ${indentStart ? 'pl-6' : 'pl-1'} pr-3 py-1 shrink-0 border-b border-gray-200 dark:border-gray-800`}>
      <div className="flex items-center gap-2">
        {/* ── Create ─────────────────────────────────────────── */}
        <div className="flex items-center gap-1">
          <div className="relative" ref={newMenuRef}>
            <button
              onClick={onNewMenuToggle}
              title={isEn ? 'Create new datapoint or alias' : 'Neuen Datenpunkt oder Alias erstellen'}
              className={`flex items-center gap-1.5 rounded-lg transition-colors ${newMenuOpen ? 'text-blue-600 bg-blue-500/15 dark:text-blue-400 dark:bg-blue-500/20' : 'text-gray-500 hover:text-blue-600 hover:bg-blue-500/10 dark:text-gray-400 dark:hover:text-blue-400 dark:hover:bg-blue-500/10'} ${showToolbarLabels ? 'px-2.5 py-1 text-xs font-medium' : 'justify-center w-7 h-7'}`}
            >
              <Plus size={16} />
              {showToolbarLabels && <span>{isEn ? 'New' : 'Neu'}</span>}
            </button>
            {newMenuOpen && (
              <div className="absolute left-0 top-full mt-1 z-50 flex flex-col bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded shadow-lg overflow-hidden min-w-[150px]">
                <button
                  onClick={onNewDatapoint}
                  className="flex items-center gap-2 px-3 py-1.5 text-xs text-left text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  <Plus size={13} />
                  {isEn ? 'New datapoint' : 'Neuer Datenpunkt'}
                </button>
                <button
                  onClick={onNewAlias}
                  className="flex items-center gap-2 px-3 py-1.5 text-xs text-left text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  <Link2 size={13} />
                  {isEn ? 'New alias' : 'Neuer Alias'}
                </button>
              </div>
            )}
          </div>
        </div>
        <div className="w-px h-5 bg-gray-200 dark:bg-gray-700 mx-1" aria-hidden />
        {/* ── Data ───────────────────────────────────────────── */}
        <div className="flex items-center gap-1">
          <div className="relative" ref={exportMenuRef}>
            <button
              onClick={onExportMenuToggle}
              title={isEn ? 'Export filtered list (CSV or JSON)' : 'Gefilterte Liste exportieren (CSV oder JSON)'}
              className={`flex items-center gap-1.5 rounded-lg transition-colors ${exportMenuOpen ? 'text-blue-600 bg-blue-500/15 dark:text-blue-400 dark:bg-blue-500/20' : 'text-gray-500 hover:text-blue-600 hover:bg-blue-500/10 dark:text-gray-400 dark:hover:text-blue-400 dark:hover:bg-blue-500/10'} ${showToolbarLabels ? 'px-2.5 py-1 text-xs font-medium' : 'justify-center w-7 h-7'}`}
            >
              <Download size={16} />
              {showToolbarLabels && <span>Export</span>}
            </button>
            {exportMenuOpen && (
              <div className="absolute left-0 top-full mt-1 z-50 flex flex-col bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded shadow-lg overflow-hidden min-w-[130px]">
                <button onClick={onExportCsv} className="px-3 py-1.5 text-xs text-left text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700">CSV</button>
                <button onClick={onExportJson} className="px-3 py-1.5 text-xs text-left text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700">JSON</button>
                <button onClick={onExportJsonClipboard} className="px-3 py-1.5 text-xs text-left text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700" title={isEn ? 'Copy filtered list as JSON to clipboard' : 'Gefilterte Liste als JSON in die Zwischenablage kopieren'}>{isEn ? 'JSON (Clipboard)' : 'JSON (Zwischenablage)'}</button>
              </div>
            )}
          </div>
          <button
            onClick={onImport}
            title={isEn ? 'Import datapoints (JSON)' : 'Datenpunkte importieren (JSON)'}
            className={`flex items-center gap-1.5 rounded-lg text-gray-500 hover:text-blue-600 hover:bg-blue-500/10 dark:text-gray-400 dark:hover:text-blue-400 dark:hover:bg-blue-500/10 transition-colors ${showToolbarLabels ? 'px-2.5 py-1 text-xs font-medium' : 'justify-center w-7 h-7'}`}
          >
            <Upload size={16} />
            {showToolbarLabels && <span>Import</span>}
          </button>
        </div>
        <div className="w-px h-5 bg-gray-200 dark:bg-gray-700 mx-1" aria-hidden />
        {/* ── Analyze (overflow menu) ────────────────────────── */}
        <div className="flex items-center gap-1">
          <div className="relative" ref={overflowMenuRef}>
            <button
              onClick={onOverflowMenuToggle}
              title={isEn ? 'More tools' : 'Weitere Werkzeuge'}
              className={`flex items-center gap-1.5 rounded-lg transition-colors ${overflowMenuOpen ? 'text-blue-600 bg-blue-500/15 dark:text-blue-400 dark:bg-blue-500/20' : 'text-gray-500 hover:text-blue-600 hover:bg-blue-500/10 dark:text-gray-400 dark:hover:text-blue-400 dark:hover:bg-blue-500/10'} ${showToolbarLabels ? 'px-2.5 py-1 text-xs font-medium' : 'justify-center w-7 h-7'}`}
            >
              <MoreHorizontal size={16} />
              {showToolbarLabels && <span>{isEn ? 'Tools' : 'Werkzeuge'}</span>}
            </button>
            {overflowMenuOpen && (
              <div className="absolute left-0 top-full mt-1 z-50 flex flex-col bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded shadow-lg overflow-hidden min-w-[190px]">
                <button
                  onClick={() => { onEnums(); onOverflowMenuToggle(); }}
                  className="flex items-center gap-2 px-3 py-1.5 text-xs text-left text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  <Tag size={14} />
                  {isEn ? 'Manage enums' : 'Enums verwalten'}
                </button>
                <button
                  onClick={() => { onStats(); onOverflowMenuToggle(); }}
                  className="flex items-center gap-2 px-3 py-1.5 text-xs text-left text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  <BarChart2 size={14} />
                  {isEn ? 'Namespace statistics' : 'Namespace-Statistik'}
                </button>
                <button
                  onClick={() => { onScriptRefresh(); onOverflowMenuToggle(); }}
                  disabled={scriptsFetching}
                  title={scriptLastUpdated
                    ? `${isEn ? 'Last update' : 'Zuletzt'}: ${new Date(scriptLastUpdated).toLocaleTimeString()}`
                    : undefined}
                  className="flex items-center gap-2 px-3 py-1.5 text-xs text-left text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <RotateCcw size={14} className={scriptsFetching ? 'animate-spin' : ''} />
                  {isEn ? 'Refresh script index' : 'Skript-Index aktualisieren'}
                </button>
                <button
                  onClick={() => { onOptimize(); onOverflowMenuToggle(); }}
                  className="flex items-center gap-2 px-3 py-1.5 text-xs text-left text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  <Wand2 size={14} />
                  {isEn ? 'Optimize' : 'Optimieren'}
                </button>
                <button
                  onClick={() => { onVirtualFolders(); onOverflowMenuToggle(); }}
                  className="flex items-center gap-2 px-3 py-1.5 text-xs text-left text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  <FolderX size={14} />
                  {isEn ? 'Find virtual folders' : 'Virtuelle Ordner finden'}
                </button>
                <button
                  onClick={() => { onDbOverview(); onOverflowMenuToggle(); }}
                  className="flex items-center gap-2 px-3 py-1.5 text-xs text-left text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  <Database size={14} />
                  {isEn ? 'Database overview' : 'Datenbank-Übersicht'}
                </button>
                <button
                  onClick={() => { onTrash(); onOverflowMenuToggle(); }}
                  className="flex items-center gap-2 px-3 py-1.5 text-xs text-left text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  <ArchiveRestore size={14} />
                  {isEn ? 'Trash' : 'Papierkorb'}
                </button>
                <div className="border-t border-gray-200 dark:border-gray-600 px-3 py-1.5 text-[11px] text-gray-400 dark:text-gray-500">
                  {isEn ? 'More… (Ctrl K)' : 'Mehr… (Strg K)'}
                </div>
              </div>
            )}
          </div>
        </div>
        {/* ── History ────────────────────────────────────────── */}
        {hasAnyHistory && (
          <div className="flex items-center gap-1">
            <div className="w-px h-5 bg-gray-200 dark:bg-gray-700 mx-1" aria-hidden />
            <button
              disabled={!historyEnabled}
              onClick={handleHistoryClick}
              title={
                historyEnabled
                  ? (isEn ? 'Show history chart for selected datapoint(s)' : 'Verlaufsdiagramm für ausgewählte Datenpunkte anzeigen')
                  : (isEn ? 'Select 1–2 datapoints with history' : '1–2 Datenpunkte mit History auswählen')
              }
              className={`flex items-center gap-1.5 rounded-lg transition-colors disabled:cursor-not-allowed ${
                historyEnabled
                  ? `text-gray-500 hover:text-blue-600 hover:bg-blue-500/10 dark:text-gray-400 dark:hover:text-blue-400 dark:hover:bg-blue-500/10`
                  : `text-gray-300 dark:text-gray-600`
              } ${showToolbarLabels ? 'px-2.5 py-1 text-xs font-medium' : 'justify-center w-7 h-7'}`}
            >
              <History size={15} />
              {showToolbarLabels && <span>History</span>}
            </button>
          </div>
        )}
        {/* ── Alias ──────────────────────────────────────────── */}
        {(autoAliasSources.length > 0 || hasAliasChecked) && (
          <div className="flex items-center gap-1">
            <div className="w-px h-5 bg-gray-200 dark:bg-gray-700 mx-1" aria-hidden />
            {autoAliasSources.length > 0 && (
              <button
                onClick={() => autoAliasTarget && onAutoAlias(autoAliasTarget, autoAliasSources)}
                disabled={!autoAliasTarget}
                title={autoAliasTarget
                  ? (isEn
                      ? `Auto-create aliases for ${autoAliasSources.length} selected datapoint(s) under ${autoAliasTarget}`
                      : `Aliases auto-erstellen für ${autoAliasSources.length} ausgewählte Datenpunkte unter ${autoAliasTarget}`)
                  : (isEn ? 'Select the datapoints to create aliases for first' : 'Zuerst die Datenpunkte auswählen, für die Aliase erstellt werden sollen')}
                className={`flex items-center gap-1.5 rounded-lg text-gray-500 hover:text-blue-600 hover:bg-blue-500/10 dark:text-gray-400 dark:hover:text-blue-400 dark:hover:bg-blue-500/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${showToolbarLabels ? 'px-2.5 py-1 text-xs font-medium' : 'justify-center w-7 h-7'}`}
              >
                <Link2 size={15} />
                {showToolbarLabels && <span>{isEn ? 'Auto Alias' : 'Auto Alias'}</span>}
              </button>
            )}
            {hasAliasChecked && (
              <button
                onClick={handleAliasReplace}
                title={isEn ? 'Find & Replace in alias targets' : 'Alias-Ziele suchen & ersetzen'}
                className={`flex items-center gap-1.5 rounded-lg text-gray-500 hover:text-blue-600 hover:bg-blue-500/10 dark:text-gray-400 dark:hover:text-blue-400 dark:hover:bg-blue-500/10 transition-colors ${showToolbarLabels ? 'px-2.5 py-1 text-xs font-medium' : 'justify-center w-7 h-7'}`}
              >
                <Link2 size={15} />
                {showToolbarLabels && <span>{isEn ? 'Alias Replace' : 'Alias Ersetzen'}</span>}
              </button>
            )}
          </div>
        )}
        {/* ── Delete (always last) ───────────────────────────── */}
        {checkedIds.size > 0 && (
          <div className="flex items-center gap-1">
            <div className="w-px h-5 bg-gray-200 dark:bg-gray-700 mx-1" aria-hidden />
            <button
              onClick={onDeleteSelected}
              title={isEn ? 'Delete selected datapoints' : 'Ausgewählte Datenpunkte löschen'}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-red-600 bg-red-500/10 hover:bg-red-500/20 dark:text-red-400 dark:hover:bg-red-500/20 transition-colors"
            >
              <Trash2 size={13} />
              {isEn ? `Delete ${checkedIds.size}` : `${checkedIds.size} löschen`}
            </button>
          </div>
        )}
      </div>
      <div className="flex flex-col items-center gap-0.5">
        {treeFilter && (
          <span className="flex items-center gap-1 px-2 py-0.5 rounded bg-blue-500/15 border border-blue-400/30 text-blue-600 dark:text-blue-400 text-sm font-mono max-w-[520px]">
            <span className="truncate">{treeFilter.replace(/\.$/, '')}</span>
            <button onClick={onClearTreeFilter} title="Filter entfernen" className="shrink-0 hover:text-blue-800 dark:hover:text-blue-200">
              <X size={10} />
            </button>
          </span>
        )}
        {showPatternChip && pattern && (
          <span className="flex items-center gap-1 px-2 py-0.5 rounded bg-violet-500/15 border border-violet-400/30 text-violet-600 dark:text-violet-400 text-sm font-mono max-w-[520px]">
            <span className="truncate">{fulltextEnabled ? `${isEn ? 'Fulltext' : 'Volltext'}: ${pattern}` : pattern}</span>
            <button onClick={onClearPattern} title={isEn ? 'Clear search' : 'Suche leeren'} className="shrink-0 hover:text-violet-800 dark:hover:text-violet-200">
              <X size={10} />
            </button>
          </span>
        )}
      </div>
      <div className="flex items-center gap-1">
        <button
          onClick={onToggleShowDesc}
          title={showDesc
            ? (isEn ? 'Hide description in Name column' : 'Beschreibung in der Name-Spalte ausblenden')
            : (isEn ? 'Show description in Name column' : 'Beschreibung in der Name-Spalte anzeigen')}
          className={toggleClass(showDesc !== SETTING_DEFAULTS.showDesc)}
        >
          {/* A crossed-out caption block: the description is the small line
              under the name, and the glyph has to name the *action* (hiding it)
              the way EyeOff next door names hiding the alias sub-rows — not the
              current state, which the highlight already carries (B-39). */}
          <CaptionsOff size={17} />
        </button>
        <button
          onClick={onToggleHideAliasSubRows}
          title={hideAliasSubRows
            ? (isEn ? 'Show alias source/target lines' : 'Alias-Quell-/Zielzeilen anzeigen')
            : (isEn ? 'Hide alias source/target lines' : 'Alias-Quell-/Zielzeilen ausblenden')}
          className={toggleClass(hideAliasSubRows !== SETTING_DEFAULTS.hideAliasSubRows)}
        >
          <EyeOff size={17} />
        </button>
        <button
          onClick={onToggleGroupByPath}
          title={groupByPath ? (isEn ? 'Switch to flat view' : 'Flache Ansicht') : (isEn ? 'Switch to grouped view' : 'Gruppierte Ansicht')}
          className={toggleClass(groupByPath !== SETTING_DEFAULTS.groupByPath)}
        >
          {/* One fixed glyph, like every other toggle in this row (B-39). It
              used to render FolderOpen while grouping was on, List while it was
              off, and swap to the other on hover — three appearances for one
              control, so the button the user had just clicked no longer looked
              like the one they clicked. `Rows3` reads as the flat table this
              button switches to, the same way CaptionsOff and EyeOff next door
              name what their click does rather than the current state; `title`
              spells out the direction and the highlight says where the setting
              stands. */}
          <Rows3 size={17} />
        </button>
        {/* Shown in both views, inert in the flat one: there are no group paths
            to shorten without groups. Rendering it conditionally made the row
            gain and lose a button on every grouping toggle, which moved every
            control to its right — the same "the toolbar rearranges under you"
            complaint as the icon swap next door (B-39). */}
        <button
          onClick={onToggleShortenGroupPaths}
          disabled={!groupByPath}
          title={!groupByPath
            ? (isEn ? 'Only applies to the grouped view' : 'Nur in der gruppierten Ansicht wirksam')
            : shortenGroupPaths ? (isEn ? 'Show full paths' : 'Vollständige Pfade anzeigen') : (isEn ? 'Shorten paths' : 'Pfade kürzen')}
          className={`${toggleClass(groupByPath && shortenGroupPaths !== SETTING_DEFAULTS.shortenGroupPaths)} disabled:opacity-40`}
        >
          <Indent size={17} />
        </button>
        <button
          onClick={onFitToContainer}
          title={isEn ? 'Stretch columns to 100%' : 'Spalten auf 100% strecken'}
          className="p-2 rounded-lg transition-colors text-gray-400 hover:text-gray-600 hover:bg-gray-200 dark:text-gray-500 dark:hover:text-gray-300 dark:hover:bg-gray-700"
        >
          <Maximize2 size={17} />
        </button>
        <ColPicker visible={visibleCols} onChange={onColChange} language={language} />
      </div>
    </div>
  );
}
