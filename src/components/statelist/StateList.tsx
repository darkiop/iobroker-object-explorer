import React, { useState, useMemo, useRef, useCallback, useEffect, useImperativeHandle } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { X, History, Mic2, Trash2, Plus, Minus, Lock, Link2, ChevronDown, ChevronRight, Wrench, FolderOpen, Folder, Cpu, Layers, FileCode2, Copy, Pencil, Download, Upload, Tag, BarChart2, Wand2, FolderX, Database, ArchiveRestore, RotateCcw, CaptionsOff, Rows3, EyeOff, Maximize2, PanelRight, Search } from 'lucide-react';
import { useExtendObject, useAllRoles, useAllUnits, useDeleteObject, useDeleteObjectsMany, useRoomEnums, useDirectRoomMembers, useDirectFunctionMembers, useUpdateRoomMembership, useUpdateRoomMembershipBatch, useFunctionEnums, useUpdateFunctionMembership, useUpdateFunctionMembershipBatch, useAllScriptSources } from '../../hooks/useStates';
import { hasHistory, hasSmartName, isGlobPattern } from '../../api/iobroker';
import { useStateListModals } from '../../hooks/useStateListModals';
import { useStateListView } from '../../hooks/useStateListView';
import StateListToolbar from './StateListToolbar';
import StateListModals from '../modals/StateListModals';
import VirtualFoldersModal from '../modals/VirtualFoldersModal';
import TrashModal from '../modals/TrashModal';
import DbOverviewModal from '../modals/DbOverviewModal';
import { useAllObjects } from '../../hooks/useStates';
import type { IoBrokerState, IoBrokerObject } from '../../types/iobroker';
import { copyText, copyToClipboard } from '../../utils/clipboard';
import { buildExportPayload } from '../../utils/exportSchema';
import { formatValue, formatTimestamp } from '../../utils/format';
import { ColoredId } from '../../utils/coloredId';
import { getTypeColor } from '../../utils/typeColor';
import { useToast } from '../../context/ToastContext';
import { usePanelContext } from '../../context/PanelContext';
import { useCommands, type Command } from '../../context/CommandContext';
import { useRegisterCommands } from '../../hooks/useRegisterCommands';
import { registerTableContainer, noteTableFocus } from '../../hooks/tableFocus';
import { useFilterContext } from '../../context/FilterContext';
import { useSelectionContext } from '../../context/SelectionContext';
import { useAppSettingsContext } from '../../context/UIContext';
import BatchComboControl, { EMPTY_SENTINEL } from './BatchComboControl';
import StateListBatchBar from './StateListBatchBar';
import TsRangeFilterControl, { parseTsFilter } from '../ui/TsRangeFilterControl';
import SortHeader from '../ui/SortHeader';
import StyledCheckbox from '../ui/StyledCheckbox';
import StateRow from './StateRow';
import { Tooltip } from '../ui/Tooltip';
import EditableRoleCell from '../cells/EditableRoleCell';
import EditableRoomCell from '../cells/EditableRoomCell';
import EditableFunctionCell from '../cells/EditableFunctionCell';
import EditableNameCell from '../cells/EditableNameCell';
import { getObjectName, nextArrowSelection, ancestorPrefixesToExpand, getSepRowHighlight, buildDisplayItems, navigationOrder, virtualSpacers, type DisplayItem } from './StateListUtils';
import { DEL_COL_WIDTH, VIRTUAL_OVERSCAN, REFIT_MIN_DELTA_PX, REFIT_DEBOUNCE_MS } from './StateListConstants';
import { ROW_HEIGHT_PX, FONT_ROW_BONUS_PX, ROW_PADDING_Y } from '../../context/UIContext';
import { useColumnResize, LS_WIDTHS_KEY } from '../../hooks/useColumnResize';
import { useBatchEdit } from '../../hooks/useBatchEdit';

// Stable stand-ins for the maps a memo does not need for its current sort or
// filter. A fresh `{}` literal would change identity on every render and defeat
// the very gating these exist for.
const EMPTY_STATES: Record<string, IoBrokerState> = {};
const EMPTY_OBJECTS: Record<string, IoBrokerObject> = {};
const EMPTY_STR_MAP: Record<string, string> = {};

export interface StateListHandle {
  fitToContainer: () => void;
}

interface StateListProps {
  ids: string[];
  states: Record<string, IoBrokerState>;
  objects: Record<string, IoBrokerObject>;
  roomMap: Record<string, string>;
  functionMap: Record<string, string>;
  aliasMap: Map<string, string[]>;
  allObjectIds: Set<string>;
  exportIds: string[];
  onNavigateTo: (ids: string[]) => void;
  onOpenInOtherPanel?: (pattern: string) => void;
  forceHideToolbarLabels?: boolean;
  visibleColsOverride?: SortKey[];
  onVisibleColsChange?: (cols: SortKey[]) => void;
  groupByPathOverride?: boolean;
  onToggleGroupByPathOverride?: () => void;
  historyIds?: Set<string>;
  smartIds?: Set<string>;
  onVisibleIdsChange?: (ids: string[]) => void;
  dragEnabled?: boolean;
  onRowDrop?: (sourceId: string, targetPath: string, invertMode?: boolean) => void;
  /**
   * Bumped by the owner to expand every path group in this list. Used when a
   * Source/Target link in the other pane navigates here: the target lands
   * inside a collapsed group, so without this the pane shows nothing but the
   * outermost separator row. Only a *change* of the number acts — the value
   * the list mounts with is ignored, so groups still start collapsed.
   */
  expandGroupsSignal?: number;
}



export type { SortKey, DateFormatSetting } from './StateListColumns';
export { ALL_COLUMNS, getColumnLabel, DEFAULT_COLS } from './StateListColumns';
import type { SortKey } from './StateListColumns';
import { DEFAULT_COLS, BUILTIN_DEFAULT_WIDTHS, BUILTIN_MIN_WIDTHS, BUILTIN_MAX_WIDTHS, COLUMN_RENDER_ORDER } from './StateListColumns';



function StateList({ ids, states, objects, roomMap, functionMap, aliasMap, allObjectIds, exportIds, onNavigateTo, onOpenInOtherPanel, forceHideToolbarLabels, visibleColsOverride, onVisibleColsChange, groupByPathOverride, onToggleGroupByPathOverride, historyIds, smartIds, onVisibleIdsChange, dragEnabled = false, onRowDrop, expandGroupsSignal }: StateListProps, ref: React.ForwardedRef<StateListHandle>) {
  const { panelId, colFilters, handleColFilterChange: onColFilterChange, pattern, treeFilter, handleClearTreeFilter: onClearTreeFilter, fulltextEnabled, handleTreeScope, resetAllFilters, handleSearch } = usePanelContext();
  const { setFocusedPanel } = useCommands();
  // Also feeds the table-focus registry, so the drawer knows which list to
  // hand focus back to in dual-pane mode — see tableFocus.ts (B-25).
  const markFocused = React.useCallback(() => {
    setFocusedPanel(panelId);
    noteTableFocus(containerRef.current);
  }, [setFocusedPanel, panelId]);
  const { treeSearch } = useFilterContext();
  const { selectedId, setSelectedId: onSelect, setHistoryModalId: _setHistoryModalId, setEnumManagerOpen, setAliasReplaceInitialStr, setEditInitialTab, setAutoAliasDeviceId, setAutoAliasSourceIds, editorOpen, editorSurface, setEditorOpen } = useSelectionContext();
  // The drawer is the editing surface once it's open — a stray click on a row's
  // inline cell editors (role, unit, ...) while paging with arrow keys would pop
  // a portal dropdown that has nothing to do with the drawer. The dialog surface
  // is a portal overlay that already makes the table unreachable, so this only
  // applies to the drawer. Plain boolean so StateRow's memo comparator still works.
  const editLocked = editorOpen && editorSurface === 'drawer';
  const { appSettings, expertMode, scriptUsedIds, scriptsFetching, scriptLastUpdated, setScriptUsedIds, setConfirmScriptRefresh, handleToggleGroupByPath: _handleToggleGroupByPath, persistSettings } = useAppSettingsContext();
  const onToggleGroupByPath = onToggleGroupByPathOverride ?? _handleToggleGroupByPath;

  const { language = 'en', dateFormat = 'de', visibleCols: settingsVisibleCols, toolbarLabels = true, tableFontSize = 'normal', showDesc = true, groupByPath: settingsGroupByPath = false, shortenGroupPaths = true, showObjectIcons = false, showObjectTypeIcons = true, customDefaultWidths, customMinWidths, customMaxWidths, animateGroupExpand = false, hideAliasSubRows = false, showUnitInValue = false, showAckInValue = true, showTypeInValue = true } = appSettings;
  const groupByPath = groupByPathOverride !== undefined ? groupByPathOverride : settingsGroupByPath;
  const onOpenEnumManager = React.useCallback(() => setEnumManagerOpen(true), [setEnumManagerOpen]);
  const onOpenAliasReplace = React.useCallback((initialStr?: string) => setAliasReplaceInitialStr(initialStr ?? null), [setAliasReplaceInitialStr]);
  const onEditClick = React.useCallback((id: string) => { onSelect(id); setEditInitialTab('details'); setEditorOpen(true); }, [onSelect, setEditInitialTab, setEditorOpen]);
  const onScriptsClick = React.useCallback((id: string) => { onSelect(id); setEditInitialTab('usage'); setEditorOpen(true); }, [onSelect, setEditInitialTab, setEditorOpen]);
  const onCustomClick = React.useCallback((id: string) => { onSelect(id); setEditInitialTab('custom'); setEditorOpen(true); }, [onSelect, setEditInitialTab, setEditorOpen]);
  const onAliasClick = React.useCallback((id: string) => { onSelect(id); setEditInitialTab('alias'); setEditorOpen(true); }, [onSelect, setEditInitialTab, setEditorOpen]);
  const onSmartNameClick = React.useCallback((id: string) => { onSelect(id); setEditInitialTab('smartname'); setEditorOpen(true); }, [onSelect, setEditInitialTab, setEditorOpen]);
  const handleRowSelect = React.useCallback((id: string) => {
    onSelect(id);
    setEditorOpen(true);
  }, [onSelect, setEditorOpen]);

  const effectiveDefaults: Record<SortKey, number> = { ...BUILTIN_DEFAULT_WIDTHS, ...(customDefaultWidths ?? {}) };
  const effectiveMin: Partial<Record<SortKey, number>> = { ...BUILTIN_MIN_WIDTHS, ...(customMinWidths ?? {}) };
  const effectiveMax: Partial<Record<SortKey, number>> = { ...BUILTIN_MAX_WIDTHS, ...(customMaxWidths ?? {}) };
  const isEn = language === 'en';
  // Dual-pane mode has one shared sidebar search box that only shows the
  // active pane's pattern — this chip surfaces each pane's own pattern
  // regardless of which one is active.
  const showPatternChip = appSettings.panel2Open && !!pattern && pattern !== '*';
  const {
    sortKey, setSortKey,
    sortDir, setSortDir,
    visibleCols, setVisibleCols,
    showStats, setShowStats,
    collapsedPrefixes, setCollapsedPrefixes,
    animatingPrefixes, setAnimatingPrefixes,
    collapsingPrefixes, setCollapsingPrefixes,
    animTimersRef,
    collapseTimersRef,
    allSepPrefixesRef,
    animatedSepEls,
  } = useStateListView(visibleColsOverride ?? settingsVisibleCols ?? DEFAULT_COLS);
  const { data: scriptSources } = useAllScriptSources();
  const { data: allObjectsData } = useAllObjects();
  const allObjects = allObjectsData ?? EMPTY_OBJECTS;
  const allHistoryIds = useMemo(() => {
    if (historyIds) return historyIds;
    const s = new Set<string>(); for (const [id, obj] of Object.entries(allObjects)) { if (hasHistory(obj)) s.add(id); } return s;
  }, [historyIds, allObjects]);
  const allSmartIds = useMemo(() => {
    if (smartIds) return smartIds;
    const s = new Set<string>(); for (const [id, obj] of Object.entries(allObjects)) { if (hasSmartName(obj)) s.add(id); } return s;
  }, [smartIds, allObjects]);
  const containerRef = useRef<HTMLDivElement>(null);
  const theadRef = useRef<HTMLTableSectionElement>(null);
  const autoFitRef = useRef(true);
  const { colWidths, setColWidths, handleResizeStart, handleAutoFit, fitToContainer } = useColumnResize({
    effectiveDefaults, effectiveMin, effectiveMax, visibleCols, containerRef,
  });

  const isFilterActive = !!(pattern && pattern !== '*') || !!treeFilter || !!treeSearch;
  const [headerHeight, setHeaderHeight] = useState(0);
  const {
    newDatapointOpen, setNewDatapointOpen,
    newDatapointPrefix, setNewDatapointPrefix,
    newAliasOpen, setNewAliasOpen,
    newMenuOpen, setNewMenuOpen,
    newMenuRef,
    importOpen, setImportOpen,
    optimizeOpen, setOptimizeOpen,
    optimizePath, setOptimizePath,
    virtualFoldersOpen, setVirtualFoldersOpen,
    dbOverviewOpen, setDbOverviewOpen,
    trashOpen, setTrashOpen,
    historyModalId, setHistoryModalId,
    historyInitialExtra, setHistoryInitialExtra,
    deletingId, setDeletingId,
    deletingGroupPrefix, setDeletingGroupPrefix,
    valueEditId, setValueEditId,
    confirmResetLs, setConfirmResetLs,
    multiDeleteOpen, setMultiDeleteOpen,
    aliasSourceId, setAliasSourceId,
    copySourceId, setCopySourceId,
    renameId, setRenameId,
    moveId, setMoveId,
    exportMenuOpen, setExportMenuOpen,
    exportMenuRef,
    overflowMenuOpen, setOverflowMenuOpen,
    overflowMenuRef,
    ctxMenu, setCtxMenu,
    sepCtxMenu, setSepCtxMenu,
  } = useStateListModals();
  const showToolbarLabels = forceHideToolbarLabels ? false : toolbarLabels;
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [dropHoverPrefix, setDropHoverPrefix] = useState<string | null>(null);
  const [colFiltersDraft, setColFiltersDraft] = useState<Partial<Record<SortKey, string>>>(colFilters);
  const colFilterDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const forceExpandAllRef = useRef(false);
  const propagatingRef = useRef(false);
  const showToast = useToast();
  const deleteObject = useDeleteObject();
  const deleteObjectsMany = useDeleteObjectsMany();
  const extend = useExtendObject();
  const { data: roles = [] } = useAllRoles();
  const { data: units = [] } = useAllUnits();
  const { data: roomEnums = [] } = useRoomEnums();
  const { data: fnEnums = [] } = useFunctionEnums();
  // Room/function on a state usually come from the parent device or channel; only IDs listed
  // in an enum's common.members own their membership. Everything else is rendered as inherited.
  const { data: directRoomIds } = useDirectRoomMembers();
  const { data: directFnIds } = useDirectFunctionMembers();
  const updateRoom = useUpdateRoomMembership();
  const updateFn = useUpdateFunctionMembership();
  const updateRoomBatch = useUpdateRoomMembershipBatch();
  const updateFnBatch = useUpdateFunctionMembershipBatch();
  const {
    batchRole, setBatchRole,
    batchUnit, setBatchUnit,
    batchRoomEnumId, setBatchRoomEnumId,
    batchFnEnumId, setBatchFnEnumId,
    batchMin, setBatchMin,
    batchMax, setBatchMax,
    batchDesc, setBatchDesc,
    batchDescClear, setBatchDescClear,
    batchCanApply,
    batchProgress,
    handleBatchApply,
  } = useBatchEdit({
    checkedIds,
    extendMutateAsync: extend.mutateAsync,
    updateRoomBatchMutateAsync: updateRoomBatch.mutateAsync,
    updateFnBatchMutateAsync: updateFnBatch.mutateAsync,
    showToast,
    isEn,
  });
  const [roomEditId, setRoomEditId] = useState<string | null>(null);
  const [fnEditId, setFnEditId] = useState<string | null>(null);
  const updateRoomMutateRef = useRef(updateRoom.mutate);
  const updateFnMutateRef = useRef(updateFn.mutate);

  useEffect(() => {
    updateRoomMutateRef.current = updateRoom.mutate;
  }, [updateRoom.mutate]);

  useEffect(() => {
    updateFnMutateRef.current = updateFn.mutate;
  }, [updateFn.mutate]);

  function handleColChange(cols: SortKey[]) {
    if (onVisibleColsChange) {
      onVisibleColsChange(cols);
      setVisibleCols(cols);
    } else {
      persistSettings({ ...appSettings, visibleCols: cols });
    }
  }

  function handleHideCol(key: SortKey) {
    handleColChange(visibleCols.filter((k) => k !== key));
  }

  useImperativeHandle(ref, () => ({ fitToContainer }), [fitToContainer]);

  // Expand every group when the owner bumps the signal (see the prop's doc).
  const prevExpandGroupsSeqRef = useRef(expandGroupsSignal);
  useEffect(() => {
    if (expandGroupsSignal === undefined || expandGroupsSignal === prevExpandGroupsSeqRef.current) return;
    prevExpandGroupsSeqRef.current = expandGroupsSignal;
    setCollapsedPrefixes(new Set());
  }, [expandGroupsSignal, setCollapsedPrefixes]);

  useEffect(() => {
    if (!autoFitRef.current || ids.length === 0) return;
    autoFitRef.current = false;
    requestAnimationFrame(() => fitToContainer());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  useEffect(() => {
    const container = containerRef.current;
    const thead = theadRef.current;
    if (!container) return;

    let rafId: number | null = null;
    const measure = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        setHeaderHeight(thead?.offsetHeight ?? 0);
      });
    };
    measure();

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro) {
      ro.observe(container);
      if (thead) ro.observe(thead);
    } else {
      window.addEventListener('resize', measure);
    }
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      else window.removeEventListener('resize', measure);
    };
  }, []);

  // The drawer sits in a sibling subtree and has no ref to this container, but
  // has to give focus back to it when the user leaves one of its text fields
  // (B-25). Registering here keeps that a lookup instead of a prop chain.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    return registerTableContainer(container);
  }, []);

  // Refit the columns whenever this container actually changes width — the
  // sidebar collapsing, the drawer opening or closing, either divider being
  // dragged, the second pane appearing, the window resizing. Before B-21 the
  // refit hung off a sidebar-toggle counter plus two effects in App keyed on
  // `p1Width`/`drawerWidth`, which between them missed the plain case of
  // closing the drawer with the sidebar already collapsed: nothing toggled,
  // nothing refitted, and the freed space stayed empty.
  //
  // Three things this has to avoid:
  // - **Fitting twice on mount.** The observer fires once on observe(), and
  //   the initial auto-fit (`autoFitRef`, above) already runs one fit as soon
  //   as ids arrive. Seeding the ref with the current width makes that first
  //   callback a no-op, leaving mount behaviour exactly as it was.
  // - **Feedback loops.** `fitToContainer()` writes column widths, which can
  //   add or remove the horizontal scrollbar and so change `clientWidth` by a
  //   few pixels. The threshold swallows that; a real layout change is tens of
  //   pixels at least.
  // - **Thrashing during a drag.** Both dividers resize this container per
  //   frame, and each fit writes localStorage. The trailing debounce collapses
  //   a drag into one fit when it comes to rest.
  const lastFitWidthRef = useRef(0);
  const fitRef = useRef(fitToContainer);
  fitRef.current = fitToContainer;
  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    lastFitWidthRef.current = container.clientWidth;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const ro = new ResizeObserver(() => {
      const width = container.clientWidth;
      if (width === 0 || Math.abs(width - lastFitWidthRef.current) < REFIT_MIN_DELTA_PX) return;
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        lastFitWidthRef.current = container.clientWidth;
        fitRef.current();
      }, REFIT_DEBOUNCE_MS);
    });
    ro.observe(container);
    return () => {
      if (timer !== null) clearTimeout(timer);
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    if (visibleColsOverride) { setVisibleCols(visibleColsOverride); return; }
    if (!settingsVisibleCols || settingsVisibleCols.length === 0) return;
    setVisibleCols(settingsVisibleCols);
  }, [settingsVisibleCols, visibleColsOverride, setVisibleCols]);

  // Sync external colFilters → draft (e.g. context menu, clear from App.tsx)
  useEffect(() => {
    if (propagatingRef.current) return;
    setColFiltersDraft(colFilters);
  }, [colFilters]);

  // `fulltextEnabled` is one of the two inputs this decision reads, so toggling
  // it now re-runs the choice; previously only a pattern change did, and
  // switching full text on left the list sorted by id with a relevance ranking
  // sitting unused underneath.
  useEffect(() => {
    if (fulltextEnabled && pattern && !isGlobPattern(pattern) && pattern !== '*') {
      setSortKey('relevanz');
      setSortDir('asc');
    } else {
      setSortKey('id');
      setSortDir('asc');
    }
  }, [pattern, fulltextEnabled, setSortKey, setSortDir]);

  function setDraftAndDebounce(draft: Partial<Record<SortKey, string>>) {
    setColFiltersDraft(draft);
    if (colFilterDebounceRef.current) clearTimeout(colFilterDebounceRef.current);
    colFilterDebounceRef.current = setTimeout(() => {
      colFilterDebounceRef.current = null;
      propagatingRef.current = true;
      onColFilterChange(draft);
      setTimeout(() => { propagatingRef.current = false; }, 0);
    }, 350);
  }

  function setDraftAndPropagate(draft: Partial<Record<SortKey, string>>) {
    if (colFilterDebounceRef.current) { clearTimeout(colFilterDebounceRef.current); colFilterDebounceRef.current = null; }
    setColFiltersDraft(draft);
    propagatingRef.current = true;
    onColFilterChange(draft);
    setTimeout(() => { propagatingRef.current = false; }, 0);
  }

  const show = (key: SortKey) => visibleCols.includes(key);
  const w = (key: SortKey) => colWidths[key];

  function handleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((d) => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  }

  const sortNeedsState = sortKey === 'value' || sortKey === 'ack' || sortKey === 'ts';
  const sortNeedsObject = sortKey === 'name' || sortKey === 'role' || sortKey === 'unit' || sortKey === 'type';
  const sortNeedsRoomMap = sortKey === 'room';
  const sortNeedsFunctionMap = sortKey === 'function';

  // Only the map the current sort key actually reads is allowed to invalidate
  // the sort — on a large install a state push every few seconds would
  // otherwise re-sort the whole list for a sort that does not look at values.
  // Substituting the empty map is safe because the branches that read it are
  // unreachable when the matching flag is false; the memo reads through these
  // rather than the raw props so the dependency array stays plain identifiers.
  const sortStates = sortNeedsState ? states : EMPTY_STATES;
  const sortObjects = sortNeedsObject ? objects : EMPTY_OBJECTS;
  const sortRoomMap = sortNeedsRoomMap ? roomMap : EMPTY_STR_MAP;
  const sortFunctionMap = sortNeedsFunctionMap ? functionMap : EMPTY_STR_MAP;

  const sortedIds = useMemo(() => {
    const mul = sortDir === 'asc' ? 1 : -1;
    return [...ids].sort((a, b) => {
      const stateA = sortStates[a];
      const stateB = sortStates[b];
      const objA = sortObjects[a];
      const objB = sortObjects[b];

      switch (sortKey) {
        case 'id':
          return mul * a.localeCompare(b);
        case 'name':
          return mul * getObjectName(objA).localeCompare(getObjectName(objB));
        case 'value': {
          const vA = stateA?.val;
          const vB = stateB?.val;
          if (vA == null && vB == null) return 0;
          if (vA == null) return mul;
          if (vB == null) return -mul;
          if (typeof vA === 'number' && typeof vB === 'number') return mul * (vA - vB);
          return mul * String(vA).localeCompare(String(vB));
        }
        case 'room':
          return mul * (sortRoomMap[a] || '').localeCompare(sortRoomMap[b] || '');
        case 'function':
          return mul * (sortFunctionMap[a] || '').localeCompare(sortFunctionMap[b] || '');
        case 'type':
          return mul * (objA?.common?.type || objA?.type || '').localeCompare(objB?.common?.type || objB?.type || '');
        case 'role':
          return mul * (objA?.common?.role || '').localeCompare(objB?.common?.role || '');
        case 'unit':
          return mul * (objA?.common?.unit || '').localeCompare(objB?.common?.unit || '');
        case 'ack': {
          const aA = stateA?.ack ? 1 : 0;
          const aB = stateB?.ack ? 1 : 0;
          return mul * (aA - aB);
        }
        case 'ts':
          return mul * ((stateA?.ts || 0) - (stateB?.ts || 0));
        case 'relevanz':
          return 0; // preserve relevance order from input
        default:
          return 0;
      }
    });
  }, [ids, sortKey, sortDir, sortStates, sortObjects, sortRoomMap, sortFunctionMap]);

  // metadata + icon filters applied in App.tsx before pagination
  // value/timestamp/scripts are filtered here (page-local)
  const valueFilterRaw = colFilters.value?.trim() || '';
  const valueFilterEmpty = valueFilterRaw === EMPTY_SENTINEL;
  const valueFilter = valueFilterEmpty ? '' : valueFilterRaw.toLowerCase();
  const tsFilterParsed = useMemo(() => parseTsFilter(colFilters.ts || ''), [colFilters.ts]);
  const scriptsFilterActive = colFilters.scripts === '1';
  const ackFilter = colFilters.ack || '';
  // Same gating as the sort above: no value/ts/ack filter means a state push
  // must not re-run the filter over every row.
  const filterNeedsStates = Boolean(valueFilter) || valueFilterEmpty || tsFilterParsed.mode !== 'none' || Boolean(ackFilter);
  const filterStates = filterNeedsStates ? states : EMPTY_STATES;
  const filteredIds = useMemo(() => {
    if (!valueFilter && !valueFilterEmpty && tsFilterParsed.mode === 'none' && !scriptsFilterActive && !ackFilter) return sortedIds;
    return sortedIds.filter((id) => {
      if (scriptsFilterActive && !scriptSources?.includes(id)) return false;
      if (ackFilter === 'yes' && !filterStates[id]?.ack) return false;
      if (ackFilter === 'no' && filterStates[id]?.ack !== false) return false;
      let valueOk: boolean;
      if (valueFilterEmpty) {
        valueOk = filterStates[id]?.val == null;
      } else {
        valueOk = !valueFilter || formatValue(filterStates[id]?.val).toLowerCase().includes(valueFilter);
      }
      let tsOk = true;
      if (tsFilterParsed.mode === 'text') {
        tsOk = formatTimestamp(filterStates[id]?.ts ?? NaN, dateFormat).toLowerCase().includes(tsFilterParsed.text || '');
      } else if (tsFilterParsed.mode === 'range') {
        const ts = filterStates[id]?.ts;
        tsOk = Number.isFinite(ts);
        if (tsOk && tsFilterParsed.from !== undefined) tsOk = (ts as number) >= tsFilterParsed.from;
        if (tsOk && tsFilterParsed.to !== undefined) tsOk = (ts as number) <= tsFilterParsed.to;
      }
      return valueOk && tsOk;
    });
  }, [sortedIds, valueFilter, valueFilterEmpty, tsFilterParsed, dateFormat, scriptsFilterActive, ackFilter, scriptSources, filterStates]);

  // All ancestor prefixes at every level, used for collapse/expand logic
  const allSepPrefixes = useMemo((): Set<string> => {
    if (!groupByPath) return new Set();
    const result = new Set<string>();
    for (const id of filteredIds) {
      const t = allObjects[id]?.type;
      if (t === 'folder' || t === 'device' || t === 'channel') {
        result.add(id);
      }
      const parts = id.split('.');
      for (let i = 1; i < parts.length; i++) {
        result.add(parts.slice(0, i).join('.'));
      }
    }
    return result;
  }, [filteredIds, groupByPath, allObjects]);

  allSepPrefixesRef.current = allSepPrefixes;

  const hasFilteredIds = filteredIds.length > 0;
  useEffect(() => {
    if (forceExpandAllRef.current) { forceExpandAllRef.current = false; setCollapsedPrefixes(new Set()); return; }
    if (!groupByPath || !isFilterActive) { setCollapsedPrefixes(null); return; }
    if (!hasFilteredIds) return;
    // Auto-expand depth 0+1, collapse depth >= 2 when a search filter is active.
    // Uses filteredIdsRef so background state refreshes don't re-trigger this.
    const ids = filteredIdsRef.current;
    const sepPrefixes = new Set<string>();
    for (const id of ids) {
      const parts = id.split('.');
      for (let i = 1; i < parts.length; i++) {
        sepPrefixes.add(parts.slice(0, i).join('.'));
      }
    }
    const toCollapse = new Set<string>();
    for (const prefix of sepPrefixes) {
      const parts = prefix.split('.');
      let depth = 0;
      for (let i = 1; i < parts.length; i++) {
        if (sepPrefixes.has(parts.slice(0, i).join('.'))) depth++;
      }
      if (depth >= 2) toCollapse.add(prefix);
    }
    setCollapsedPrefixes(toCollapse);
  }, [groupByPath, isFilterActive, hasFilteredIds, pattern, treeFilter, treeSearch, setCollapsedPrefixes]);

  const displayItems = useMemo(
    () => buildDisplayItems({ filteredIds, groupByPath, allSepPrefixes, collapsedPrefixes, collapsingPrefixes }),
    [filteredIds, groupByPath, collapsedPrefixes, collapsingPrefixes, allSepPrefixes],
  );

  // What ↑/↓ walk: the same order the rows are drawn in, but blind to the
  // collapsed state, so arrowing into a collapsed group still finds its rows
  // and opens it (B-15). Recomputed only when the set or the grouping changes,
  // not on every collapse/expand.
  const navigationIds = useMemo(
    () => navigationOrder(filteredIds, groupByPath, allSepPrefixes),
    [filteredIds, groupByPath, allSepPrefixes],
  );

  const activeDisplayItems: DisplayItem[] = displayItems;


  const totalWidth = DEL_COL_WIDTH + visibleCols.reduce((sum, k) => sum + colWidths[k], 0);

  const allOnPageChecked = filteredIds.length > 0 && filteredIds.every((id) => checkedIds.has(id));
  const someChecked = filteredIds.some((id) => checkedIds.has(id));

  function toggleCheckAll() {
    if (allOnPageChecked) {
      setCheckedIds((prev) => { const next = new Set(prev); filteredIds.forEach((id) => next.delete(id)); return next; });
    } else {
      setCheckedIds((prev) => new Set([...prev, ...filteredIds]));
    }
  }

  function handleDeleteOne(id: string, permanent = false) {
    deleteObject.mutate({ id, permanent }, {
      onSuccess: () => showToast(isEn ? `Deleted: ${id}` : `Gelöscht: ${id}`, 'success'),
      onError: (err) => showToast((isEn ? 'Delete failed: ' : 'Löschen fehlgeschlagen: ') + String(err), 'error'),
    });
    setCheckedIds((prev) => { const next = new Set(prev); next.delete(id); return next; });
  }

  function handleDeleteAll(ids: string[], permanent = false) {
    deleteObjectsMany.mutate({ ids, permanent }, {
      onSuccess: () => {
        setCheckedIds((prev) => { const next = new Set(prev); ids.forEach((id) => next.delete(id)); return next; });
        showToast(isEn ? `${ids.length} datapoints deleted` : `${ids.length} Datenpunkte gelöscht`, 'success');
      },
      onError: (err) => showToast((isEn ? 'Delete failed: ' : 'Löschen fehlgeschlagen: ') + String(err), 'error'),
    });
  }

  const lastCheckedIdRef = useRef<string | null>(null);
  const filteredIdsRef = useRef<string[]>(filteredIds);
  filteredIdsRef.current = filteredIds;
  const handleCheckRow = React.useCallback((id: string, checked: boolean, shiftKey?: boolean) => {
    if (shiftKey && checked && lastCheckedIdRef.current) {
      const ids = filteredIdsRef.current;
      const lastId = lastCheckedIdRef.current;
      const lastIdx = ids.indexOf(lastId);
      const curIdx = ids.indexOf(id);
      if (lastIdx !== -1 && curIdx !== -1) {
        const [from, to] = lastIdx < curIdx ? [lastIdx, curIdx] : [curIdx, lastIdx];
        setCheckedIds((prev) => {
          const next = new Set(prev);
          ids.slice(from, to + 1).forEach((rid) => next.add(rid));
          return next;
        });
        lastCheckedIdRef.current = id;
        return;
      }
    }
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id); else next.delete(id);
      return next;
    });
    if (checked) {
      lastCheckedIdRef.current = id;
    }
  }, []);

  const handleRowContextMenu = React.useCallback((x: number, y: number, id: string) => {
    setCtxMenu({ x, y, id });
  }, [setCtxMenu]);

  const handleRowHistoryClick = React.useCallback((id: string) => {
    setHistoryModalId(id);
  }, [setHistoryModalId]);

  const handleRowDeleteClick = React.useCallback((id: string) => {
    setDeletingId(id);
  }, [setDeletingId]);
  const handleRowEditJsonClick = React.useCallback((id: string) => {
    setEditInitialTab('json');
    onSelect(id);
    setEditorOpen(true);
  }, [setEditInitialTab, onSelect, setEditorOpen]);
  const handleOpenValueModal = React.useCallback((id: string) => {
    setValueEditId(id);
  }, [setValueEditId]);

  const handleSelectRoom = React.useCallback((objectId: string, oldRoomEnumId: string | null, newRoomEnumId: string | null) => {
    updateRoomMutateRef.current({ objectId, oldRoomEnumId, newRoomEnumId });
  }, []);

  const handleSelectFunction = React.useCallback((objectId: string, oldFnEnumId: string | null, newFnEnumId: string | null) => {
    updateFnMutateRef.current({ objectId, oldFnEnumId, newFnEnumId });
  }, []);

  const handleRoomEditEnd = React.useCallback(() => setRoomEditId(null), []);
  const handleFnEditEnd = React.useCallback(() => setFnEditId(null), []);

  function handleExport(format: 'json' | 'csv') {
    const allIds = checkedIds.size > 0 ? [...checkedIds] : (exportIds ?? ids);
    let content: string;
    let mime: string;
    let ext: string;
    if (format === 'json') {
      content = JSON.stringify(buildExportPayload(allIds, objects), null, 2);
      mime = 'application/json';
      ext = 'json';
    } else {
      const rows = allIds.map((id) => {
        const obj = objects[id];
        return {
          id,
          name: obj?.common?.name ? (typeof obj.common.name === 'string' ? obj.common.name : (obj.common.name.de || obj.common.name.en || '')) : '',
          type: obj?.common?.type || obj?.type || '',
          role: obj?.common?.role || '',
          unit: obj?.common?.unit || '',
          room: roomMap[id] || '',
          function: functionMap[id] || '',
          read: obj?.common?.read !== false ? 'true' : 'false',
          write: obj?.common?.write === true ? 'true' : 'false',
        };
      });
      const headers = ['id', 'name', 'type', 'role', 'unit', 'room', 'function', 'read', 'write'];
      const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
      content = [headers.join(';'), ...rows.map((r) => headers.map((h) => escape(String(r[h as keyof typeof r]))).join(';'))].join('\r\n');
      mime = 'text/csv;charset=utf-8';
      ext = 'csv';
    }
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `iobroker-export-${new Date().toISOString().slice(0, 10)}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleCopyJson() {
    const allIds = checkedIds.size > 0 ? [...checkedIds] : (exportIds ?? ids);
    copyText(JSON.stringify(buildExportPayload(allIds, objects), null, 2));
  }

  function exportDatapointsToJson(idsToExport: string[]) {
    const content = JSON.stringify(buildExportPayload(idsToExport, objects), null, 2);
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `iobroker-datenpunkt-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const existingIds = useMemo(() => new Set(Object.keys(objects)), [objects]);

  const roomFilterOptions = useMemo(() => [...new Set(roomEnums.map((r) => r.name))], [roomEnums]);
  const fnFilterOptions = useMemo(() => [...new Set(fnEnums.map((f) => f.name))], [fnEnums]);
  const roleFilterOptions = useMemo(() => [...new Set(roles)], [roles]);
  const unitFilterOptions = useMemo(() => [...new Set(units)], [units]);
  const typeFilterOptions = useMemo(
    () => [...new Set(Object.values(objects).map((obj) => obj?.common?.type || obj?.type || '').filter((v) => v.trim() !== ''))],
    [objects]
  );

  // Rows are not all ROW_HEIGHT_PX tall: a sep row uses tighter padding, a row with
  // common.desc grows a second line of text. Feeding the virtualizer the estimate
  // alone made virtualItem.start drift from the real DOM position by a few px per
  // row, so scrollToIndex missed its target the further it had to travel (B-19).
  // estimateSize stays as the starting guess, measureElement (wired on every <tr>
  // below via data-index) corrects it once the row is on screen.
  // Measured sizes are cached under this key, not under the index — without it a
  // filter or collapse change would hand a row the height of whatever previously
  // occupied its slot. Mirrors the React keys used in the render below. Memoised
  // because the virtualizer treats a new getItemKey identity as "everything moved"
  // and rebuilds the measurements for the whole list, which on a large install is
  // tens of thousands of entries per render.
  const getItemKey = useCallback((index: number) => {
    const item = activeDisplayItems[index];
    if (!item) return index;
    return item.kind === 'sep' ? `sep_${item.prefix}` : item.id;
  }, [activeDisplayItems]);

  const rowVirtualizer = useVirtualizer({
    count: activeDisplayItems.length,
    getScrollElement: () => containerRef.current,
    estimateSize: () => ROW_HEIGHT_PX[appSettings.rowHeight] + FONT_ROW_BONUS_PX[appSettings.tableFontSize],
    overscan: VIRTUAL_OVERSCAN,
    // The <thead> is sticky but still takes its space at the top of the scroll
    // container, so row 0 does not start at scroll offset 0. Without scrollMargin
    // every start/end is one header height short of the real position: `align:
    // 'auto'` then compares a relative end against an absolute scrollOffset and
    // flips to 'end' too late, and the 'end' branch aims one header height too
    // high — the row ends up just below the bottom edge. scrollPaddingStart only
    // ever fixed the 'start' branch, which is why scrolling up looked better than
    // scrolling down.
    scrollMargin: headerHeight,
    scrollPaddingStart: headerHeight,
    getItemKey,
  });

  // Row-height OR font-size changed: every cached measurement describes the old
  // padding/font, so drop them all and let the rows re-measure. Skipped on the
  // first pass, where there is nothing cached yet.
  const lastRowSizingRef = useRef(`${appSettings.rowHeight}|${appSettings.tableFontSize}`);
  useEffect(() => {
    const key = `${appSettings.rowHeight}|${appSettings.tableFontSize}`;
    if (lastRowSizingRef.current === key) return;
    lastRowSizingRef.current = key;
    rowVirtualizer.measure();
  }, [appSettings.rowHeight, appSettings.tableFontSize, rowVirtualizer]);

  const virtualItems = rowVirtualizer.getVirtualItems();
  const totalVirtualSize = rowVirtualizer.getTotalSize();
  const { top: topSpacer, bottom: bottomSpacer } = virtualSpacers({
    firstStart: virtualItems.length > 0 ? virtualItems[0].start : 0,
    lastEnd: virtualItems.length > 0 ? virtualItems[virtualItems.length - 1].end : 0,
    totalSize: totalVirtualSize,
    scrollMargin: headerHeight,
    empty: virtualItems.length === 0,
  });
  const visibleItems = virtualItems.map((v) => activeDisplayItems[v.index]);
  const rowColSpan = visibleCols.length + 1;

  const lastVisibleIdsKey = useRef<string>('');
  useEffect(() => {
    if (!onVisibleIdsChange) return;
    const visibleRowIds = visibleItems.filter((item) => item.kind === 'row').map((item) => item.id);
    const key = [...visibleRowIds].sort().join(',');
    const timer = setTimeout(() => {
      if (key !== lastVisibleIdsKey.current) {
        lastVisibleIdsKey.current = key;
        onVisibleIdsChange(visibleRowIds);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [visibleItems, onVisibleIdsChange]);

  const sepCountMap = useMemo(() => {
    if (!groupByPath) return new Map<string, number>();
    const map = new Map<string, number>();
    for (const id of filteredIds) {
      const parts = id.split('.');
      for (let i = 1; i < parts.length; i++) {
        const prefix = parts.slice(0, i).join('.');
        map.set(prefix, (map.get(prefix) ?? 0) + 1);
      }
    }
    return map;
  }, [filteredIds, groupByPath]);

  // Sep row column split: main cell spans up to first of type/role; trailing spans remainder + DEL_COL.
  // Indices must come from the render order, not from visibleCols — the column picker appends
  // newly enabled columns, so visibleCols order and on-screen order drift apart and the type/role
  // cells would land in whatever column the offset happens to hit.
  const _sepCols = COLUMN_RENDER_ORDER.filter((k) => visibleCols.includes(k));
  const _sepNameIdx  = _sepCols.indexOf('name');
  const _sepNameVis  = _sepNameIdx >= 0;
  // Columns a sep row fills with the group object's own metadata.
  const _sepContentKeys: SortKey[] = ['room', 'function', 'type', 'role'];
  const _sepContentIdxs = _sepContentKeys.map((k) => _sepCols.indexOf(k)).filter((i) => i >= 0);
  const _sepSplitIdx = _sepContentIdxs.length ? Math.min(..._sepContentIdxs) : _sepCols.length;
  const _sepLastDetailIdx = _sepContentIdxs.length ? Math.max(..._sepContentIdxs) : -1;
  const _sepMainSpan     = _sepSplitIdx;                                           // cols before first detail col
  const _sepTrailingSpan = _sepCols.length - _sepLastDetailIdx - 1 + 1;            // remaining cols + DEL_COL
  // Every column from the first to the last content column gets its own td — the ones
  // in between (e.g. Function sitting between Room and Role) stay empty but must exist,
  // or the cells after them slide into the wrong column.
  const _sepDetailCols = _sepContentIdxs.length ? _sepCols.slice(_sepSplitIdx, _sepLastDetailIdx + 1) : [];
  // name split: main td stops before name col; filler td covers cols between name and first type/role
  const _sepNameBeforeType = _sepNameVis && (_sepNameIdx < _sepSplitIdx);
  const _sepMainSpanWithName = _sepNameBeforeType ? _sepNameIdx - 1 : _sepMainSpan;
  const _sepFillerSpan = _sepNameBeforeType ? _sepSplitIdx - _sepNameIdx - 1 : 0;

  function scrollRowIntoView(index: number) {
    rowVirtualizer.scrollToIndex(index, { align: 'auto' });
  }

  // Arrow-key navigation walks filteredIds (every id matching the current
  // filter), not activeDisplayItems (only rows inside expanded groups render
  // there). Landing on an id inside a collapsed group must expand it so the
  // row exists — otherwise the selection silently moves somewhere invisible.
  // The expansion is an async state update, so the scroll has to wait for the
  // re-render that grows activeDisplayItems: this ref holds the id to scroll
  // to, and the effect below (keyed on focusedId + activeDisplayItems, so it
  // reruns whether or not an expansion was needed) resolves it to a row index
  // once that row actually exists.
  const pendingScrollIdRef = useRef<string | null>(null);
  useEffect(() => {
    const id = pendingScrollIdRef.current;
    if (id === null) return;
    const idx = activeDisplayItems.findIndex((item) =>
      (item.kind === 'row' && item.id === id) || (item.kind === 'sep' && item.prefix === id)
    );
    if (idx !== -1) {
      scrollRowIntoView(idx);
      pendingScrollIdRef.current = null;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusedId, activeDisplayItems]);

  function handleContainerKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const { nextId, select } = nextArrowSelection({
        key: e.key,
        focusedId,
        selectedId,
        orderedIds: navigationIds,
        editorOpen,
        editorAsModal: editorSurface === 'modal',
      });
      if (nextId !== null) {
        setFocusedId(nextId);
        const toExpand = ancestorPrefixesToExpand(nextId, collapsedPrefixes, allSepPrefixes);
        if (toExpand.length > 0) {
          const base = collapsedPrefixes === null ? new Set(allSepPrefixesRef.current) : new Set(collapsedPrefixes);
          for (const prefix of toExpand) base.delete(prefix);
          setCollapsedPrefixes(base);
        }
        pendingScrollIdRef.current = nextId;
        if (select) onSelect(nextId);
      }
    } else if (e.key === 'Enter') {
      if (focusedId !== null && navigationIds.includes(focusedId)) {
        e.preventDefault();
        // Same pair as handleRowSelect: editorOpen is its own state, not
        // derived from selectedId, so selecting alone opens nothing.
        onSelect(focusedId);
        setEditorOpen(true);
      }
    } else if (e.key === 'Escape') {
      // Table-wide Escape (not focused in a filter input — those have their
      // own per-field Escape-clear, see the id/name filter inputs below)
      // also clears every column filter set in this pane, on top of the
      // focus ring it already cleared.
      if (Object.values(colFiltersDraft).some((v) => v?.trim())) {
        setDraftAndPropagate({});
      }
      setFocusedId(null);
    }
  }

  // Palette commands. `run` closures delegate through a ref refreshed every
  // render, so a stored command always calls the current handler (toggles read
  // live `showDesc`/`hideAliasSubRows`) even though registration only re-runs
  // when the id set changes — see useRegisterCommands.
  const cmdHandlersRef = React.useRef<Record<string, () => void>>({});
  cmdHandlersRef.current = {
    'new-datapoint': () => setNewDatapointOpen(true),
    'new-alias': () => setNewAliasOpen(true),
    'export-csv': () => handleExport('csv'),
    'export-json': () => handleExport('json'),
    'import': () => setImportOpen(true),
    'enums': onOpenEnumManager,
    'stats': () => setShowStats(true),
    'optimize': () => { setOptimizePath(undefined); setOptimizeOpen(true); },
    'virtual-folders': () => setVirtualFoldersOpen(true),
    'db-overview': () => setDbOverviewOpen(true),
    'trash': () => setTrashOpen(true),
    'script-index': () => setConfirmScriptRefresh(true),
    'toggle-group': () => onToggleGroupByPath?.(),
    'toggle-drawer': () => {
      // With nothing selected, `shownId` inside useEditorSelection has
      // nothing to show either — flipping `editorOpen` to true just leaves
      // it stuck on, with both frames rendering nothing. Fall back to the
      // keyboard-focused row (the same one Enter would select, see the
      // container's Escape/Enter handling above) so the palette command
      // does something visible instead of silently arming a no-op flag.
      if (selectedId !== null) { setEditorOpen((v) => !v); return; }
      if (focusedId !== null && filteredIds.includes(focusedId)) {
        onSelect(focusedId);
        setEditorOpen(true);
      }
    },
    'toggle-desc': () => persistSettings({ ...appSettings, showDesc: !showDesc }),
    'toggle-alias-rows': () => persistSettings({ ...appSettings, hideAliasSubRows: !hideAliasSubRows }),
    'fit-columns': () => fitToContainer(),
    'reset-filters': () => resetAllFilters(),
    'reset-ls': () => setConfirmResetLs(true),
  };
  const runCmd = React.useCallback((id: string) => () => cmdHandlersRef.current[id]?.(), []);

  useRegisterCommands(useMemo<Command[]>(() => [
    { id: 'new-datapoint', titleEn: 'New datapoint', titleDe: 'Neuer Datenpunkt', group: 'create', icon: Plus, panelId, run: runCmd('new-datapoint') },
    { id: 'new-alias', titleEn: 'New alias', titleDe: 'Neuer Alias', group: 'create', icon: Link2, panelId, run: runCmd('new-alias') },
    { id: 'export-csv', titleEn: 'Export as CSV', titleDe: 'Als CSV exportieren', group: 'data', icon: Download, panelId, run: runCmd('export-csv') },
    { id: 'export-json', titleEn: 'Export as JSON', titleDe: 'Als JSON exportieren', group: 'data', icon: Download, panelId, run: runCmd('export-json') },
    { id: 'import', titleEn: 'Import datapoints', titleDe: 'Datenpunkte importieren', group: 'data', icon: Upload, panelId, run: runCmd('import') },
    { id: 'enums', titleEn: 'Manage enums', titleDe: 'Enums verwalten', group: 'data', icon: Tag, keywords: ['rooms', 'functions', 'räume', 'funktionen'], panelId, run: runCmd('enums') },
    { id: 'stats', titleEn: 'Namespace statistics', titleDe: 'Namespace-Statistik', group: 'analyze', icon: BarChart2, panelId, run: runCmd('stats') },
    { id: 'optimize', titleEn: 'Analyze metadata quality', titleDe: 'Metadaten-Qualität analysieren', group: 'analyze', icon: Wand2, panelId, run: runCmd('optimize') },
    { id: 'virtual-folders', titleEn: 'Find virtual folders', titleDe: 'Virtuelle Ordner finden', group: 'analyze', icon: FolderX, panelId, run: runCmd('virtual-folders') },
    { id: 'db-overview', titleEn: 'Database overview', titleDe: 'Datenbank-Übersicht', group: 'analyze', icon: Database, panelId, run: runCmd('db-overview') },
    { id: 'trash', titleEn: 'Trash', titleDe: 'Papierkorb', group: 'analyze', icon: ArchiveRestore, keywords: ['restore', 'undelete', 'wiederherstellen', 'gelöscht'], panelId, run: runCmd('trash') },
    { id: 'script-index', titleEn: 'Refresh script index', titleDe: 'Skript-Index aktualisieren', group: 'analyze', icon: RotateCcw, panelId, run: runCmd('script-index') },
    { id: 'toggle-group', titleEn: 'Toggle grouped view', titleDe: 'Gruppierte Ansicht umschalten', group: 'view', icon: Rows3, panelId, run: runCmd('toggle-group') },
    { id: 'toggle-drawer', titleEn: 'Toggle object editor', titleDe: 'Objekt-Editor ein/aus', group: 'view', icon: PanelRight, keywords: ['drawer', 'editor', 'details'], panelId, run: runCmd('toggle-drawer') },
    { id: 'toggle-desc', titleEn: 'Toggle description column', titleDe: 'Beschreibungsspalte umschalten', group: 'view', icon: CaptionsOff, panelId, run: runCmd('toggle-desc') },
    { id: 'toggle-alias-rows', titleEn: 'Toggle alias sub-rows', titleDe: 'Alias-Unterzeilen umschalten', group: 'view', icon: EyeOff, panelId, run: runCmd('toggle-alias-rows') },
    { id: 'fit-columns', titleEn: 'Stretch columns to fit', titleDe: 'Spalten auf 100% strecken', group: 'view', icon: Maximize2, panelId, run: runCmd('fit-columns') },
    { id: 'reset-filters', titleEn: 'Reset all filters', titleDe: 'Alle Filter zurücksetzen', group: 'view', icon: X, panelId, run: runCmd('reset-filters') },
    // Hidden: destructive local-storage reset, reachable only via the SettingsModal
    // "Danger zone" button (findCommand), never listed one Enter away in the palette.
    { id: 'reset-ls', titleEn: 'Reset local settings', titleDe: 'Lokale Einstellungen zurücksetzen', group: 'settings', panelId, hidden: true, run: runCmd('reset-ls') },
  ], [panelId, runCmd]));

  return (
    <>
    <div className="flex flex-col h-full" onMouseDownCapture={markFocused} onFocusCapture={markFocused}>
      <StateListToolbar
        isEn={isEn}
        language={language as 'en' | 'de'}
        showToolbarLabels={showToolbarLabels}
        groupByPath={groupByPath}
        shortenGroupPaths={shortenGroupPaths}
        showDesc={showDesc}
        hideAliasSubRows={hideAliasSubRows}
        treeFilter={treeFilter}
        pattern={pattern}
        fulltextEnabled={fulltextEnabled}
        showPatternChip={showPatternChip}
        onClearPattern={() => handleSearch('*')}
        checkedIds={checkedIds}
        visibleCols={visibleCols}
        scriptsFetching={scriptsFetching}
        scriptLastUpdated={scriptLastUpdated}
        allHistoryIds={allHistoryIds}
        objects={objects}
        newMenuOpen={newMenuOpen}
        exportMenuOpen={exportMenuOpen}
        overflowMenuOpen={overflowMenuOpen}
        newMenuRef={newMenuRef}
        exportMenuRef={exportMenuRef}
        overflowMenuRef={overflowMenuRef}
        onOverflowMenuToggle={() => setOverflowMenuOpen((v) => !v)}
        onNewMenuToggle={() => setNewMenuOpen((v) => !v)}
        onNewDatapoint={() => { setNewDatapointOpen(true); setNewMenuOpen(false); }}
        onNewAlias={() => { setNewAliasOpen(true); setNewMenuOpen(false); }}
        onExportMenuToggle={() => setExportMenuOpen((v) => !v)}
        onExportCsv={() => { handleExport('csv'); setExportMenuOpen(false); }}
        onExportJson={() => { handleExport('json'); setExportMenuOpen(false); }}
        onExportJsonClipboard={() => { handleCopyJson(); setExportMenuOpen(false); }}
        onImport={() => setImportOpen(true)}
        onEnums={onOpenEnumManager}
        onStats={() => setShowStats(true)}
        onScriptRefresh={() => setConfirmScriptRefresh(true)}
        onOptimize={() => { setOptimizePath(undefined); setOptimizeOpen(true); }}
        onVirtualFolders={() => setVirtualFoldersOpen(true)}
        onDbOverview={() => setDbOverviewOpen(true)}
        onTrash={() => setTrashOpen(true)}
        onAliasReplace={(str) => onOpenAliasReplace?.(str)}
        onAutoAlias={(target, sourceIds) => { setAutoAliasSourceIds(sourceIds); setAutoAliasDeviceId(target); }}
        onHistoryOpen={(id, extra) => { setHistoryInitialExtra(extra); setHistoryModalId(id); }}
        onDeleteSelected={() => setMultiDeleteOpen(true)}
        onClearTreeFilter={onClearTreeFilter}
        onToggleShowDesc={() => persistSettings({ ...appSettings, showDesc: !showDesc })}
        onToggleHideAliasSubRows={() => persistSettings({ ...appSettings, hideAliasSubRows: !hideAliasSubRows })}
        onToggleGroupByPath={() => onToggleGroupByPath?.()}
        onToggleShortenGroupPaths={() => persistSettings({ ...appSettings, shortenGroupPaths: !shortenGroupPaths })}
        onFitToContainer={fitToContainer}
        onColChange={handleColChange}
        indentStart={appSettings.panelsSwapped ? panelId === 1 : panelId === 2}
      />
      <StateListBatchBar
        isEn={isEn}
        language={language}
        checkedIds={checkedIds}
        roles={roles}
        units={units}
        roomEnums={roomEnums}
        fnEnums={fnEnums}
        batchRole={batchRole}
        setBatchRole={setBatchRole}
        batchUnit={batchUnit}
        setBatchUnit={setBatchUnit}
        batchRoomEnumId={batchRoomEnumId}
        setBatchRoomEnumId={setBatchRoomEnumId}
        batchFnEnumId={batchFnEnumId}
        setBatchFnEnumId={setBatchFnEnumId}
        batchDesc={batchDesc}
        setBatchDesc={setBatchDesc}
        batchDescClear={batchDescClear}
        setBatchDescClear={setBatchDescClear}
        batchMin={batchMin}
        setBatchMin={setBatchMin}
        batchMax={batchMax}
        setBatchMax={setBatchMax}
        batchCanApply={batchCanApply}
        onApply={handleBatchApply}
      />
      <div ref={containerRef} onKeyDown={handleContainerKeyDown} tabIndex={0} className="oe-fs-scope overflow-x-auto overflow-y-auto scrollbar-gutter-stable flex-1 outline-none bg-white dark:bg-gray-900" data-table-fontsize={tableFontSize}>
        <table role="grid" aria-label={isEn ? 'ioBroker objects' : 'ioBroker-Objekte'} className="text-(length:--oe-fs) text-left table-fixed" style={{ width: totalWidth }}>
          <thead ref={theadRef} className="text-(length:--oe-fs) text-gray-500 dark:text-gray-400 uppercase bg-white dark:bg-gray-800 sticky top-0 z-10">
            <tr>
              {show('checkbox') && (
                <th style={{ width: w('checkbox'), minWidth: w('checkbox') }} className="text-center align-middle">
                  {groupByPath && (() => {
                    const allCollapsed = collapsedPrefixes === null || (allSepPrefixes.size > 0 && [...allSepPrefixes].every((p) => collapsedPrefixes.has(p)));
                    return (
                      <Tooltip content={allCollapsed ? (isEn ? 'Expand all groups' : 'Alle Gruppen aufklappen') : (isEn ? 'Collapse all groups' : 'Alle Gruppen einklappen')}>
                        <button
                          onClick={() => setCollapsedPrefixes(allCollapsed ? new Set() : null)}
                          className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-200 dark:text-gray-500 dark:hover:text-gray-300 dark:hover:bg-gray-700 transition-colors"
                        >
                          {allCollapsed ? <FolderOpen size={13} /> : <Folder size={13} />}
                        </button>
                      </Tooltip>
                    );
                  })()}
                </th>
              )}
              {show('id')      && <SortHeader label="ID" sortKey="id" activeKey={sortKey} dir={sortDir} onSort={handleSort} width={w('id')} onResizeStart={handleResizeStart} onAutoFit={handleAutoFit} onHide={handleHideCol} />}
              {show('name')    && <SortHeader label="Name" sortKey="name" activeKey={sortKey} dir={sortDir} onSort={handleSort} width={w('name')} onResizeStart={handleResizeStart} onAutoFit={handleAutoFit} onHide={handleHideCol} />}
              {show('write')   && <th style={{ width: colWidths['write'],   minWidth: colWidths['write']   }} className="text-center align-middle group/hdr relative"><Tooltip content={isEn ? 'Read only' : 'Schreibschutz'}><Lock size={12} className="mx-auto text-gray-400 dark:text-gray-500" /></Tooltip><button className="absolute inset-y-0 right-0 opacity-0 group-hover/hdr:opacity-100 px-0.5 text-gray-400 hover:text-red-400 transition-opacity" onClick={() => handleHideCol('write')} tabIndex={-1}><Minus size={10} className="oe-i-sm" /></button></th>}
              {show('history') && <th style={{ width: colWidths['history'], minWidth: colWidths['history'] }} className="text-center align-middle group/hdr relative"><Tooltip content="History"><History size={12} className="mx-auto text-gray-400 dark:text-gray-500" /></Tooltip><button className="absolute inset-y-0 right-0 opacity-0 group-hover/hdr:opacity-100 px-0.5 text-gray-400 hover:text-red-400 transition-opacity" onClick={() => handleHideCol('history')} tabIndex={-1}><Minus size={10} className="oe-i-sm" /></button></th>}
              {show('custom')  && <th style={{ width: colWidths['custom'],  minWidth: colWidths['custom']  }} className="text-center align-middle group/hdr relative"><Tooltip content="Custom"><Wrench size={12} className="mx-auto text-gray-400 dark:text-gray-500" /></Tooltip><button className="absolute inset-y-0 right-0 opacity-0 group-hover/hdr:opacity-100 px-0.5 text-gray-400 hover:text-red-400 transition-opacity" onClick={() => handleHideCol('custom')} tabIndex={-1}><Minus size={10} className="oe-i-sm" /></button></th>}
              {show('smart')   && <th style={{ width: colWidths['smart'],   minWidth: colWidths['smart']   }} className="text-center align-middle group/hdr relative"><Tooltip content="SmartName"><Mic2 size={12} className="mx-auto text-gray-400 dark:text-gray-500" /></Tooltip><button className="absolute inset-y-0 right-0 opacity-0 group-hover/hdr:opacity-100 px-0.5 text-gray-400 hover:text-red-400 transition-opacity" onClick={() => handleHideCol('smart')} tabIndex={-1}><Minus size={10} className="oe-i-sm" /></button></th>}
              {show('alias')   && <th style={{ width: colWidths['alias'],           minWidth: colWidths['alias']           }} className="text-center align-middle group/hdr relative"><Tooltip content="Alias"><Link2 size={12} className="mx-auto text-gray-400 dark:text-gray-500" /></Tooltip><button className="absolute inset-y-0 right-0 opacity-0 group-hover/hdr:opacity-100 px-0.5 text-gray-400 hover:text-red-400 transition-opacity" onClick={() => handleHideCol('alias')} tabIndex={-1}><Minus size={10} className="oe-i-sm" /></button></th>}
              {show('scripts') && <th style={{ width: colWidths['scripts'], minWidth: colWidths['scripts'] }} className="text-center align-middle group/hdr relative"><Tooltip content={isEn ? 'Scripts' : 'Skripte'}><FileCode2 size={12} className="mx-auto text-gray-400 dark:text-gray-500" /></Tooltip><button className="absolute inset-y-0 right-0 opacity-0 group-hover/hdr:opacity-100 px-0.5 text-gray-400 hover:text-red-400 transition-opacity" onClick={() => handleHideCol('scripts')} tabIndex={-1}><Minus size={10} className="oe-i-sm" /></button></th>}
              {show('room')     && <SortHeader label={isEn ? 'Room' : 'Raum'} sortKey="room" activeKey={sortKey} dir={sortDir} onSort={handleSort} width={w('room')} onResizeStart={handleResizeStart} onAutoFit={handleAutoFit} onHide={handleHideCol} />}
              {show('function') && <SortHeader label={isEn ? 'Function' : 'Funktion'} sortKey="function" activeKey={sortKey} dir={sortDir} onSort={handleSort} width={w('function')} onResizeStart={handleResizeStart} onAutoFit={handleAutoFit} onHide={handleHideCol} />}
              {show('role')     && <SortHeader label={isEn ? 'Role' : 'Rolle'} sortKey="role" activeKey={sortKey} dir={sortDir} onSort={handleSort} width={w('role')} onResizeStart={handleResizeStart} onAutoFit={handleAutoFit} onHide={handleHideCol} />}
              {show('value')    && <SortHeader label={isEn ? 'Value' : 'Wert'} sortKey="value" activeKey={sortKey} dir={sortDir} onSort={handleSort} width={w('value')} onResizeStart={handleResizeStart} onAutoFit={handleAutoFit} onHide={handleHideCol} className="text-left" />}
              {show('unit')    && <SortHeader label={isEn ? 'Unit' : 'Einheit'} sortKey="unit" activeKey={sortKey} dir={sortDir} onSort={handleSort} width={w('unit')} onResizeStart={handleResizeStart} onAutoFit={handleAutoFit} onHide={handleHideCol} />}
              {show('ack')     && <SortHeader label="ACK" sortKey="ack" activeKey={sortKey} dir={sortDir} onSort={handleSort} width={w('ack')} onResizeStart={handleResizeStart} onAutoFit={handleAutoFit} onHide={handleHideCol} />}
              {show('type')    && <SortHeader label={isEn ? 'Type' : 'Typ'} sortKey="type" activeKey={sortKey} dir={sortDir} onSort={handleSort} width={w('type')} onResizeStart={handleResizeStart} onAutoFit={handleAutoFit} onHide={handleHideCol} />}
              {show('ts')      && <SortHeader label={isEn ? 'Last Update' : 'Letztes Update'} sortKey="ts" activeKey={sortKey} dir={sortDir} onSort={handleSort} width={w('ts')} onResizeStart={handleResizeStart} onAutoFit={handleAutoFit} onHide={handleHideCol} />}
              <th style={{ width: DEL_COL_WIDTH, minWidth: DEL_COL_WIDTH }} />
            </tr>
            <tr className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
              {show('checkbox') && (
                <th style={{ width: w('checkbox'), minWidth: w('checkbox') }} className="py-1 text-center align-middle" onClick={(e) => e.stopPropagation()}>
                  <Tooltip content={isEn ? 'Select all' : 'Alle auswählen'}>
                    <span className="inline-flex">
                      <StyledCheckbox
                        checked={allOnPageChecked}
                        indeterminate={someChecked && !allOnPageChecked}
                        onChange={toggleCheckAll}
                      />
                    </span>
                  </Tooltip>
                </th>
              )}
              {(['id','name','write','history','custom','smart','alias','scripts','room','function','role','value','unit','ack','type','ts'] as SortKey[]).filter(show).map((key) => {
                const filterable = ['id','name','room','function','type','role','value','unit','ack','ts'].includes(key);
                const isIconToggle = ['write','history','custom','smart','alias','scripts'].includes(key);
                const isActive = colFiltersDraft[key] === '1';

                if (isIconToggle) {
                  const icon = key === 'write'
                    ? <Lock size={11} className="oe-i-sm" />
                    : key === 'history'
                    ? <History size={11} className="oe-i-sm" />
                    : key === 'custom'
                    ? <Wrench size={11} className="oe-i-sm" />
                    : key === 'alias'
                    ? <Link2 size={11} className="oe-i-sm" />
                    : key === 'scripts'
                    ? <FileCode2 size={11} className="oe-i-sm" />
                    : <Mic2 size={11} className="oe-i-sm" />;
                  const activeClass = key === 'write'
                    ? 'text-gray-500 dark:text-gray-300 bg-gray-300/60 dark:bg-gray-500/40'
                    : key === 'history'
                    ? 'text-blue-500 bg-blue-500/20'
                    : key === 'custom'
                    ? 'text-purple-500 bg-purple-500/20'
                    : key === 'alias'
                    ? 'text-amber-500 bg-amber-500/20'
                    : key === 'scripts'
                    ? 'text-green-600 bg-green-500/20'
                    : 'text-violet-500 bg-violet-500/20';
                  const title = key === 'write'
                    ? (isEn ? 'Only read-only' : 'Nur Schreibgeschützte')
                    : key === 'history'
                    ? (isEn ? 'Only with history' : 'Nur mit History')
                    : key === 'custom'
                    ? (isEn ? 'Only with custom settings' : 'Nur mit Custom-Einstellungen')
                    : key === 'alias'
                    ? (isEn ? 'Only with alias' : 'Nur mit Alias')
                    : key === 'scripts'
                    ? (isEn ? 'Only used in scripts' : 'Nur in Skripten verwendet')
                    : (isEn ? 'Only with SmartName' : 'Nur mit SmartName');
                  return (
                    <th key={key} style={{ width: w(key) }} className="py-1 text-center align-middle" onClick={(e) => e.stopPropagation()}>
                      <Tooltip content={title}>
                        <button
                          onClick={() => setDraftAndPropagate({ ...colFiltersDraft, [key]: isActive ? '' : '1' })}
                          className={`p-0.5 rounded transition-colors ${isActive ? activeClass : 'text-gray-300 dark:text-gray-600 hover:text-gray-500 dark:hover:text-gray-400'}`}
                        >
                          {icon}
                        </button>
                      </Tooltip>
                    </th>
                  );
                }

                return (
                  <th key={key} style={{ width: w(key) }} className="px-2 py-1 normal-case font-normal align-middle">
                    {filterable ? (
                      <div className="relative flex items-center" onClick={(e) => e.stopPropagation()}>
                        {key === 'ack' ? (
                          <BatchComboControl
                            value={colFiltersDraft.ack || ''}
                            onChange={(value) => setDraftAndPropagate({ ...colFiltersDraft, ack: value })}
                            placeholder="Filter..."
                            options={['yes', 'no']}
                            displayMap={{ yes: isEn ? 'Yes' : 'Ja', no: isEn ? 'No' : 'Nein' }}
                            className="w-full"
                            language={language}
                          />
                        ) : (key === 'role' || key === 'room' || key === 'function' || key === 'unit' || key === 'type' || key === 'value') ? (
                          <BatchComboControl
                            value={colFiltersDraft[key] || ''}
                            onChange={(value) => setDraftAndDebounce({ ...colFiltersDraft, [key]: value })}
                            placeholder="Filter..."
                            options={
                              key === 'role'
                                ? roleFilterOptions
                                : key === 'room'
                                  ? roomFilterOptions
                                  : key === 'function'
                                    ? fnFilterOptions
                                    : key === 'unit'
                                      ? unitFilterOptions
                                      : key === 'type'
                                        ? typeFilterOptions
                                        : []
                            }
                            className="w-full"
                            language={language}
                            emptyOptionLabel={isEn ? '(empty)' : '(leer)'}
                          />
                        ) : key === 'ts' ? (
                          <TsRangeFilterControl
                            value={colFiltersDraft.ts || ''}
                            onChange={(value) => setDraftAndDebounce({ ...colFiltersDraft, ts: value })}
                            language={language}
                          />
                        ) : (
                          <>
                            <input
                              type="text"
                              value={colFiltersDraft[key] || ''}
                              onChange={(e) => setDraftAndDebounce({ ...colFiltersDraft, [key]: e.target.value })}
                              onKeyDown={(e) => { if (e.key === 'Escape' && colFiltersDraft[key]?.trim()) { e.stopPropagation(); setDraftAndPropagate({ ...colFiltersDraft, [key]: '' }); } }}
                              placeholder="Filter..."
                              className={`w-full h-7 py-0 text-(length:--oe-fs) rounded border bg-gray-50/70 dark:bg-gray-800/70 text-gray-700 dark:text-gray-200 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-400 dark:focus:ring-blue-500 ${
                                colFiltersDraft[key]?.trim()
                                  ? 'pl-1.5 pr-6 border-blue-400 dark:border-blue-500'
                                  : 'px-1.5 border-gray-300 dark:border-gray-600'
                              }`}
                            />
                            {colFiltersDraft[key]?.trim() && (
                              <button
                                onMouseDown={(e) => { e.preventDefault(); setDraftAndPropagate({ ...colFiltersDraft, [key]: '' }); }}
                                className="absolute right-1 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                              >
                                <X size={14} strokeWidth={2.5} className="oe-i-lg" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    ) : null}
                  </th>
                );
              })}
              <th style={{ width: DEL_COL_WIDTH, minWidth: DEL_COL_WIDTH }} />
            </tr>
          </thead>
          <tbody>
            {filteredIds.length === 0 && (
              <tr>
                <td colSpan={visibleCols.length + 3} className="px-4 py-10 text-center">
                  {ids.length === 0 ? (
                    <span className="text-sm text-gray-400 dark:text-gray-500">
                      {isEn ? 'No datapoints found. Use search to load datapoints.' : 'Keine Datenpunkte gefunden. Verwende die Suche um Datenpunkte zu laden.'}
                    </span>
                  ) : (
                    <div className="flex flex-col items-center gap-3">
                      <span className="text-sm text-gray-400 dark:text-gray-500">
                        {isEn ? 'No entries match the active filters.' : 'Keine Einträge entsprechen den gesetzten Filtern.'}
                      </span>
                      <div className="flex flex-wrap justify-center gap-2">
                        {treeFilter && onClearTreeFilter && (
                          <button
                            onClick={onClearTreeFilter}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-blue-100 text-blue-700 hover:bg-blue-200 dark:bg-blue-900/40 dark:text-blue-300 dark:hover:bg-blue-800/60 transition-colors"
                          >
                            <X size={12} />
                            {isEn ? 'Clear tree filter' : 'Baumfilter leeren'}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </td>
              </tr>
            )}
            {topSpacer > 0 && (
              <tr aria-hidden="true">
                <td colSpan={rowColSpan} style={{ height: topSpacer, padding: 0, border: 0 }} />
              </tr>
            )}
            {visibleItems.map((item, i) => {
              // visibleItems is virtualItems mapped 1:1, so the positions line up.
              // The virtualizer's own index (not `i`) is what data-index must carry.
              const rowIndex = virtualItems[i].index;
              if (item.kind === 'sep') {
                const isCollapsed = collapsedPrefixes !== null && collapsedPrefixes.has(item.prefix);
                const hasCheckedInside = isCollapsed && [...checkedIds].some((id) => id.startsWith(item.prefix + '.') || id === item.prefix);
                const hasFocusedInside = isCollapsed && focusedId !== null && (focusedId.startsWith(item.prefix + '.') || focusedId === item.prefix);
                const hasHiddenSelection = hasCheckedInside || hasFocusedInside;
                // The folder/channel/device itself being selected or focused (not a
                // descendant hidden inside a collapsed group — that's hasHiddenSelection
                // above, a separate concern). Only isState rows can ever match, since
                // a pure grouping prefix is never in filteredIds / selectedId.
                const sepHighlight = getSepRowHighlight(item.isState, item.prefix, selectedId, focusedId);
                // Selected/focused fill the whole row via the tr's own bg (mirroring
                // StateRow) rather than an outline. But every <td> below paints its own
                // opaque bg-white/dark:bg-gray-800/60 (+ hover variant) so it looks right
                // when nothing is highlighted, and that would sit on top of the tr's
                // background and hide it. So every cell shares this one toggle instead:
                // painted white/grey/hover as before when unhighlighted, transparent when
                // selected or focused, letting the tr's fill show through underneath.
                const sepCellBg = sepHighlight
                  ? ''
                  : 'bg-white dark:bg-gray-900';
                const isSepDropTarget = dragEnabled && !!onRowDrop && !!item.prefix;
                return (
                  <tr key={`sep_${item.prefix}`}
                    data-index={rowIndex}
                    style={{ '--row-py': ROW_PADDING_Y[appSettings.rowHeight] } as React.CSSProperties}
                    onDragOver={isSepDropTarget ? (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; if (dropHoverPrefix !== item.prefix) setDropHoverPrefix(item.prefix); } : undefined}
                    onDragEnter={isSepDropTarget ? (e) => { e.preventDefault(); setDropHoverPrefix(item.prefix); } : undefined}
                    onDragLeave={isSepDropTarget ? (e) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDropHoverPrefix((p) => p === item.prefix ? null : p); } : undefined}
                    onDrop={isSepDropTarget ? (e) => {
                      e.preventDefault();
                      setDropHoverPrefix(null);
                      const sourceId = e.dataTransfer.getData('application/iobroker-id');
                      if (sourceId && sourceId !== item.prefix) {
                        onRowDrop!(sourceId, item.prefix, !!(e.ctrlKey || e.metaKey));
                      }
                    } : undefined}
                    ref={(el) => {
                      // Sep rows are the ones furthest off the estimate (tighter
                      // padding), so they matter most for B-19 — measure them first,
                      // before the early return the animation code relies on.
                      rowVirtualizer.measureElement(el);
                      if (!el) return;
                      if (animateGroupExpand && item.parentPrefix) {
                        if (animatingPrefixes.has(item.parentPrefix) && !animatedSepEls.current.has(el)) {
                          animatedSepEls.current.add(el);
                          el.classList.add('group-row-enter');
                          el.addEventListener('animationend', () => el.classList.remove('group-row-enter'), { once: true });
                        }
                        if (collapsingPrefixes.has(item.parentPrefix) && !el.classList.contains('group-row-exit')) {
                          el.classList.add('group-row-exit');
                        } else if (!collapsingPrefixes.has(item.parentPrefix) && el.classList.contains('group-row-exit')) {
                          el.classList.remove('group-row-exit');
                        }
                      }
                    }} className={`group/sep cursor-pointer select-none ${
                      // Fill channel: mirrors StateRow's selected/focused bg+text exactly,
                      // now that the <td>s above go transparent (sepCellBg) for these two
                      // states instead of fighting the tr for the same paint.
                      sepHighlight === 'selected'
                        ? 'bg-blue-600/20 text-blue-700 dark:text-blue-200'
                        : sepHighlight === 'focused'
                          ? 'bg-blue-100/60 text-blue-800 dark:bg-blue-900/40 dark:text-blue-100'
                          : ''
                    } ${
                      // Outline channel: kept separate from the fill above on purpose —
                      // background and outline are different CSS properties, so a row that
                      // is both selected and a drop target shows the blue fill plus the
                      // emerald drop outline together with no utility fighting over the
                      // same property. Focused still keeps its own thin outline (as
                      // StateRow does) and takes priority over the drop outline, same order
                      // as before.
                      sepHighlight === 'focused'
                        ? 'outline outline-1 -outline-offset-1 outline-blue-400 dark:outline-blue-500'
                        : dropHoverPrefix === item.prefix
                          ? 'outline outline-2 -outline-offset-2 outline-emerald-500'
                          : ''
                    }`} onContextMenu={(e) => { e.preventDefault(); setSepCtxMenu({ x: e.clientX, y: e.clientY, prefix: item.prefix }); }} onClick={() => {
                      const prefix = item.prefix;
                      const base = collapsedPrefixes === null ? new Set(allSepPrefixesRef.current) : new Set(collapsedPrefixes);
                      const wasCollapsed = base.has(prefix);
                      if (wasCollapsed) {
                        // Expand
                        base.delete(prefix);
                        setCollapsedPrefixes(base);
                        if (animateGroupExpand) {
                          const existing = animTimersRef.current.get(prefix);
                          if (existing) clearTimeout(existing);
                          setAnimatingPrefixes((ap) => new Set(ap).add(prefix));
                          animTimersRef.current.set(prefix, setTimeout(() => {
                            setAnimatingPrefixes((ap) => { const s = new Set(ap); s.delete(prefix); return s; });
                            animTimersRef.current.delete(prefix);
                          }, 250));
                        }
                      } else {
                        // Collapse
                        if (animateGroupExpand) {
                          const existingT = collapseTimersRef.current.get(prefix);
                          if (existingT) clearTimeout(existingT);
                          setCollapsingPrefixes((cp) => new Set(cp).add(prefix));
                          collapseTimersRef.current.set(prefix, setTimeout(() => {
                            setCollapsedPrefixes((prev) => {
                              const b = prev === null ? new Set(allSepPrefixesRef.current) : new Set(prev);
                              b.add(prefix);
                              return b;
                            });
                            setCollapsingPrefixes((cp) => { const s = new Set(cp); s.delete(prefix); return s; });
                            collapseTimersRef.current.delete(prefix);
                          }, 200));
                        } else {
                          base.add(prefix);
                          setCollapsedPrefixes(base);
                        }
                      }
                    }}>
                    <td className={`py-(--row-py) ${sepCellBg} border-y border-gray-200/80 dark:border-gray-700/60 transition-colors text-center`} style={{ width: DEL_COL_WIDTH, minWidth: DEL_COL_WIDTH }}>
                      {item.prefix && (() => {
                        const prefix = item.prefix;
                        const subtreeIds = ids.filter((id) => id === prefix || id.startsWith(prefix + '.'));
                        const allSubtreeChecked = subtreeIds.length > 0 && subtreeIds.every((id) => checkedIds.has(id));
                        return (
                          <Tooltip content={isEn ? 'Select all in subtree' : 'Alle in Unterstruktur auswählen'}>
                            <span className="inline-flex">
                              <StyledCheckbox
                                checked={allSubtreeChecked}
                                onChange={() => {
                                  setCheckedIds((prev) => {
                                    const next = new Set(prev);
                                    if (allSubtreeChecked) {
                                      subtreeIds.forEach((id) => next.delete(id));
                                    } else {
                                      subtreeIds.forEach((id) => next.add(id));
                                    }
                                    return next;
                                  });
                                }}
                              />
                            </span>
                          </Tooltip>
                        );
                      })()}
                    </td>
                    <td colSpan={Math.max(1, (_sepNameBeforeType ? (_sepMainSpanWithName || 1) : (_sepMainSpan || rowColSpan + 1)) - 1)} className={`py-(--row-py) ${sepCellBg} border-y border-gray-200/80 dark:border-gray-700/60 transition-colors`} style={{ paddingLeft: 12 + item.depth * 10, paddingRight: 12 }}>
                      <div className="flex items-center gap-2">
                        {(collapsedPrefixes === null || collapsedPrefixes.has(item.prefix) || collapsingPrefixes.has(item.prefix))
                          ? <ChevronRight size={14} className="oe-i-lg text-gray-400 dark:text-gray-500 shrink-0" />
                          : <ChevronDown size={14} className="oe-i-lg text-gray-400 dark:text-gray-500 shrink-0" />
                        }
                        {allObjects[item.prefix]?.type === 'device'
                          ? <Cpu size={14} className="oe-i-lg text-sky-500/80 shrink-0" />
                          : allObjects[item.prefix]?.type === 'channel'
                            ? <Layers size={14} className="oe-i-lg text-indigo-500/80 shrink-0" />
                            : <FolderOpen size={14} className={`oe-i-lg shrink-0 ${allObjects[item.prefix] || item.prefix.split('.').length <= 2 ? 'text-yellow-500/80' : 'text-yellow-500/40'}`} />
                        }
                        {item.prefix
                          ? <Tooltip content={!allObjects[item.prefix] && item.prefix.split('.').length > 2 ? (language === 'en' ? 'Virtual folder (no ioBroker object)' : 'Virtueller Ordner (kein ioBroker-Objekt)') : undefined}><span><ColoredId id={shortenGroupPaths && item.parentPrefix ? item.prefix.slice(item.parentPrefix.length + 1) : item.prefix} className={`text-(length:--oe-fs-lg) font-mono font-bold ${!allObjects[item.prefix] && item.prefix.split('.').length > 2 ? 'opacity-50 italic' : ''}`} /></span></Tooltip>
                          : <span className="text-(length:--oe-fs-lg) text-gray-400 dark:text-gray-500 font-mono font-bold italic">root</span>
                        }
                        {!_sepNameBeforeType && item.prefix && allObjects[item.prefix]?.common?.name && (() => {
                          const n = allObjects[item.prefix].common.name;
                          const label = typeof n === 'string' ? n : (isEn ? (n.en || n.de || '') : (n.de || n.en || ''));
                          return label ? <Tooltip content={label}><span className="text-(length:--oe-fs) text-gray-500 dark:text-gray-400 truncate">{label}</span></Tooltip> : null;
                        })()}
                        {sepCountMap.get(item.prefix) != null && (
                          <span className="text-(length:--oe-fs) text-gray-400 dark:text-gray-500 font-mono shrink-0">({sepCountMap.get(item.prefix)})</span>
                        )}
                        {hasHiddenSelection && (
                          <span className="flex items-center gap-1 shrink-0">
                            {hasCheckedInside && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-(length:--oe-fs-xs) font-medium bg-blue-500/15 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400">
                                {[...checkedIds].filter((id) => id.startsWith(item.prefix + '.') || id === item.prefix).length} ✓
                              </span>
                            )}
                            {hasFocusedInside && !hasCheckedInside && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-(length:--oe-fs-xs) font-medium bg-amber-500/15 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400">
                                ↵
                              </span>
                            )}
                          </span>
                        )}
                        {/* Not gated on an existing object: for a virtual folder the
                            editor synthesises a folder skeleton and saving materialises
                            it — the same path the tree already offers (B-29). */}
                        {item.prefix && (
                          <Tooltip content={isEn ? 'Edit object' : 'Objekt bearbeiten'}>
                            <button
                              onClick={(e) => { e.stopPropagation(); onSelect(item.prefix); setEditorOpen(true); }}
                              className="ml-1 opacity-0 group-hover/sep:opacity-100 transition-opacity text-gray-400 hover:text-gray-900 dark:text-gray-500 dark:hover:text-white"
                            >
                              <Pencil size={14} className="oe-i-lg" />
                            </button>
                          </Tooltip>
                        )}
                        <Tooltip content={isEn ? 'New datapoint in this group' : 'Neuer Datenpunkt in dieser Gruppe'}>
                          <button
                            onClick={(e) => { e.stopPropagation(); setNewDatapointPrefix(item.prefix || null); setNewDatapointOpen(true); }}
                            className="opacity-0 group-hover/sep:opacity-100 transition-opacity text-gray-400 hover:text-gray-900 dark:text-gray-500 dark:hover:text-white"
                          >
                            <Plus size={14} className="oe-i-lg" />
                          </button>
                        </Tooltip>
                        {item.prefix && (
                          <Tooltip content={item.prefix}>
                            <button
                              onClick={(e) => { e.stopPropagation(); copyToClipboard(item.prefix).then(() => showToast(item.prefix, 'success')).catch(() => showToast(isEn ? 'Copy failed' : 'Kopieren fehlgeschlagen', 'error')); }}
                              className="opacity-0 group-hover/sep:opacity-100 transition-opacity text-gray-400 hover:text-gray-900 dark:text-gray-500 dark:hover:text-white"
                            >
                              <Copy size={14} className="oe-i-lg" />
                            </button>
                          </Tooltip>
                        )}
                        <Tooltip content={isEn ? 'Set as filter' : 'Als Filter setzen'}>
                          <button
                            onClick={(e) => { e.stopPropagation(); setDraftAndPropagate({ ...colFiltersDraft, id: item.prefix }); }}
                            aria-label={isEn ? 'Set as filter' : 'Als Filter setzen'}
                            className="opacity-0 group-hover/sep:opacity-100 transition-opacity text-gray-400 hover:text-gray-900 dark:text-gray-500 dark:hover:text-white"
                          >
                            <Search size={14} className="oe-i-lg" />
                          </button>
                        </Tooltip>
                        <Tooltip content={isEn ? 'Delete all datapoints in this group' : 'Alle Datenpunkte dieser Gruppe löschen'}>
                          <button
                            onClick={(e) => { e.stopPropagation(); setDeletingGroupPrefix(item.prefix); }}
                            className={`${_sepDetailCols.length === 0 ? 'ml-auto' : ''} opacity-0 group-hover/sep:opacity-100 transition-opacity text-gray-400 hover:text-red-600 dark:text-gray-500 dark:hover:text-red-400`}
                          >
                            <Trash2 size={14} className="oe-i-lg" />
                          </button>
                        </Tooltip>
                      </div>
                    </td>
                    {_sepNameBeforeType && (() => {
                      const sepObj = allObjects[item.prefix];
                      const nw = colWidths['name'];
                      const n = sepObj?.common?.name;
                      const label = n ? (typeof n === 'string' ? n : (isEn ? (n.en || n.de || '') : (n.de || n.en || ''))) : '';
                      const _iconRaw = showObjectIcons ? sepObj?.common?.icon : undefined;
                      const iconUrl = _iconRaw
                        ? (() => {
                            if (_iconRaw.startsWith('data:') || _iconRaw.startsWith('http')) return _iconRaw;
                            const host = (localStorage.getItem('ioBrokerHost') ?? window.__CONFIG__?.ioBrokerHost ?? '').split(':')[0];
                            if (!host) return _iconRaw;
                            const adapterName = item.prefix.split('.')[0];
                            const iconPath = _iconRaw.startsWith('/') ? _iconRaw : `/${_iconRaw}`;
                            return `http://${host}:${appSettings.adminPort}/adapter/${adapterName}${iconPath}`;
                          })()
                        : undefined;
                      return <>
                        {sepObj
                          ? <EditableNameCell key="name" id={item.prefix} name={label} showDesc={false} textClassName="text-(length:--oe-fs) text-gray-600 dark:text-gray-300" tdClassName={`${sepCellBg} border-y border-gray-200/80 dark:border-gray-700/60 transition-colors`} language={language} />
                          : <td key="name" style={{ width: nw, minWidth: nw }} className={`px-3 py-(--row-py) ${sepCellBg} border-y border-gray-200/80 dark:border-gray-700/60 transition-colors text-(length:--oe-fs) align-middle text-gray-600 dark:text-gray-300`}>
                              <Tooltip content={label || undefined}>
                                <div className="flex items-center gap-1.5 truncate">
                                  {iconUrl && <img src={iconUrl} alt="" className="w-4 h-4 shrink-0 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />}
                                  <span className="truncate">{label}</span>
                                </div>
                              </Tooltip>
                            </td>
                        }
                        {_sepFillerSpan > 0 && <td colSpan={_sepFillerSpan} className={`${sepCellBg} border-y border-gray-200/80 dark:border-gray-700/60 transition-colors`} />}
                      </>;
                    })()}
                    {_sepDetailCols.length > 0 && (() => {
                      // allObjects only fills in after phase 2; fall back to the filtered map
                      // so type/role are not blank while the full map is still loading.
                      const sepObj = allObjects[item.prefix] ?? objects[item.prefix];
                      const sepCellClass = `px-3 py-(--row-py) ${sepCellBg} border-y border-gray-200/80 dark:border-gray-700/60 transition-colors`;
                      return _sepDetailCols.map((k) => {
                        const w = colWidths[k];
                        if (k === 'room') {
                          const roomEnumId = Object.keys(sepObj?.enums ?? {}).find((e) => e.startsWith('enum.rooms.')) ?? null;
                          if (sepObj) {
                            return (
                              <EditableRoomCell
                                key="room"
                                id={item.prefix}
                                currentRoomEnumId={roomEnumId}
                                roomName={roomMap[item.prefix] || ''}
                                inherited={!!roomMap[item.prefix] && !!directRoomIds && !directRoomIds.has(item.prefix)}
                                roomEnums={roomEnums}
                                onSelectRoom={handleSelectRoom}
                                language={language}
                                cellStyle={{ width: w, minWidth: w }}
                                cellClassName={`${sepCellClass} text-(length:--oe-fs) overflow-hidden align-middle group/room`}
                              />
                            );
                          }
                          return <td key="room" style={{ width: w, minWidth: w }} className={`${sepCellClass} text-(length:--oe-fs) align-middle`} />;
                        }
                        if (k === 'function') {
                          const fnEnumId = Object.keys(sepObj?.enums ?? {}).find((e) => e.startsWith('enum.functions.')) ?? null;
                          if (sepObj) {
                            return (
                              <EditableFunctionCell
                                key="function"
                                id={item.prefix}
                                currentFnEnumId={fnEnumId}
                                fnName={functionMap[item.prefix] || ''}
                                inherited={!!functionMap[item.prefix] && !!directFnIds && !directFnIds.has(item.prefix)}
                                fnEnums={fnEnums}
                                onSelectFunction={handleSelectFunction}
                                language={language}
                                cellStyle={{ width: w, minWidth: w }}
                                cellClassName={`${sepCellClass} text-(length:--oe-fs) overflow-hidden align-middle group/fn`}
                              />
                            );
                          }
                          return <td key="function" style={{ width: w, minWidth: w }} className={`${sepCellClass} text-(length:--oe-fs) align-middle`} />;
                        }
                        if (k === 'type') {
                          const t = item.prefix.split('.').length > 2 ? (sepObj?.type ?? 'folder') : sepObj?.type;
                          return <td key="type" style={{ width: w, minWidth: w }} className={`${sepCellClass} text-(length:--oe-fs) font-mono align-middle`}>{t && <span className={`font-semibold ${getTypeColor(t)}`}>{t}</span>}</td>;
                        }
                        if (k === 'role') {
                          const r = sepObj?.common?.role;
                          // Any real object gets the editable cell — folders carry a role
                          // just as devices and channels do. Virtual folders have no object
                          // to write to, so they stay a plain empty cell.
                          if (sepObj) {
                            return (
                              <EditableRoleCell
                                key="role"
                                id={item.prefix}
                                role={r || ''}
                                objType={sepObj.type}
                                suggestions={roles}
                                language={language}
                                cellStyle={{ width: w, minWidth: w }}
                                cellClassName={`${sepCellClass} text-(length:--oe-fs) font-mono overflow-hidden align-middle group/role`}
                              />
                            );
                          }
                          return <td key="role" style={{ width: w, minWidth: w }} className={`${sepCellClass} text-(length:--oe-fs) font-mono align-middle`} />;
                        }
                        // Column between two content columns — no content, but the cell has to be there.
                        return <td key={k} style={{ width: w, minWidth: w }} className={`${sepCellClass} text-(length:--oe-fs) align-middle`} />;
                      });
                    })()}
                    {_sepDetailCols.length > 0 && (
                      <td colSpan={_sepTrailingSpan} className={`${sepCellBg} border-y border-gray-200/80 dark:border-gray-700/60 transition-colors`} />
                    )}
                  </tr>
                );
              }
              const id = item.id;
              const displayId = shortenGroupPaths && item.parentPrefix ? id.slice(item.parentPrefix.length + 1) : undefined;
              return (
                <StateRow
                  key={id}
                  id={id}
                  rowIndex={rowIndex}
                  measureRef={rowVirtualizer.measureElement}
                  rowHeight={appSettings.rowHeight}
                  displayId={displayId}
                  state={states[id]}
                  obj={objects[id]}
                  roomName={roomMap[id] || ''}
                  fnName={functionMap[id] || ''}
                  roomInherited={!!roomMap[id] && !!directRoomIds && !directRoomIds.has(id)}
                  fnInherited={!!functionMap[id] && !!directFnIds && !directFnIds.has(id)}
                  isSelected={selectedId === id}
                  isChecked={checkedIds.has(id)}
                  aliasIds={aliasMap?.get(id)}
                  ownTargetExists={(() => { const aliasId = objects[id]?.common?.alias?.id; return !aliasId || (allObjectIds ? allObjectIds.has(aliasId as string) : !!objects[aliasId as string]); })()}
                  visibleCols={visibleCols}
                  colWidths={colWidths}
                  roles={roles}
                  units={units}
                  roomEnums={roomEnums}
                  fnEnums={fnEnums}
                  onSelect={handleRowSelect}
                  onEditClick={onEditClick}
                  onRenameClick={(rowId) => setRenameId(rowId)}
                  onMoveClick={(rowId) => setMoveId(rowId)}
                  onSetFilterClick={(rowId) => setDraftAndPropagate({ ...colFiltersDraft, id: rowId })}
                  onCheck={handleCheckRow}
                  onContextMenu={handleRowContextMenu}
                  onHistoryClick={handleRowHistoryClick}
                  onScriptsClick={onScriptsClick}
                  onCustomClick={onCustomClick}
                  onAliasClick={onAliasClick}
                  onSmartNameClick={onSmartNameClick}
                  scriptSources={scriptSources}
                  onNavigateTo={onNavigateTo}
                  onDeleteClick={handleRowDeleteClick}
                  onEditJson={handleRowEditJsonClick}
                  onSelectRoom={handleSelectRoom}
                  onSelectFunction={handleSelectFunction}
                  onOpenValueModal={handleOpenValueModal}
                  roomEditForced={roomEditId === id}
                  fnEditForced={fnEditId === id}
                  onRoomEditEnd={handleRoomEditEnd}
                  onFnEditEnd={handleFnEditEnd}
                  dateFormat={dateFormat}
                  language={language}
                  expertMode={expertMode}
                  isFocused={focusedId === id && selectedId !== id}
                  editLocked={editLocked}
                  showDesc={showDesc} showObjectTypeIcons={showObjectTypeIcons}
                  hideAliasSubRows={hideAliasSubRows}
                  showUnitInValue={showUnitInValue}
                  showAckInValue={showAckInValue}
                  showTypeInValue={showTypeInValue}
                  dragEnabled={dragEnabled}
                  onRowDrop={onRowDrop}
                  depth={item.depth}
                  animateEnter={animateGroupExpand && !!item.parentPrefix && animatingPrefixes.has(item.parentPrefix)}
                  animateExit={animateGroupExpand && !!item.parentPrefix && collapsingPrefixes.has(item.parentPrefix)}
                />
              );
            })}
            {bottomSpacer > 0 && (
              <tr aria-hidden="true">
                <td colSpan={rowColSpan} style={{ height: bottomSpacer, padding: 0, border: 0 }} />
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
    <StateListModals
      isEn={isEn}
      language={language as 'en' | 'de'}
      objects={objects}
      states={states}
      allObjects={allObjects}
      existingIds={existingIds}
      allObjectIds={allObjectIds}
      filteredIds={filteredIds}
      checkedIds={checkedIds}
      pattern={pattern}
      roomEnums={roomEnums}
      fnEnums={fnEnums}
      collapsedPrefixes={collapsedPrefixes}
      allHistoryIds={allHistoryIds}
      allSmartIds={allSmartIds}
      scriptUsedIds={scriptUsedIds}
      scriptsFetching={scriptsFetching}
      includeScripts={appSettings.includeScripts}
      batchProgress={batchProgress}
      onOpenInOtherPanel={onOpenInOtherPanel}
      newDatapointOpen={newDatapointOpen}
      newDatapointPrefix={newDatapointPrefix}
      newAliasOpen={newAliasOpen}
      importOpen={importOpen}
      optimizeOpen={optimizeOpen}
      optimizePath={optimizePath}
      historyModalId={historyModalId}
      historyInitialExtra={historyInitialExtra}
      deletingId={deletingId}
      deletingGroupPrefix={deletingGroupPrefix}
      valueEditId={valueEditId}
      confirmResetLs={confirmResetLs}
      multiDeleteOpen={multiDeleteOpen}
      aliasSourceId={aliasSourceId}
      copySourceId={copySourceId}
      renameId={renameId}
      moveId={moveId}
      ctxMenu={ctxMenu}
      sepCtxMenu={sepCtxMenu}
      showStats={showStats}
      onCloseNewDatapoint={() => { setNewDatapointOpen(false); setNewDatapointPrefix(null); }}
      // Deliberately not onNavigateTo?.([newId]) — jumping the search pattern to the
      // new id after create/rename/move was surprising: the user's own filter/search
      // gets silently replaced by an action they didn't ask to search for.
      onNewAliasCreated={() => {}}
      onCloseNewAlias={() => setNewAliasOpen(false)}
      onCloseImport={() => setImportOpen(false)}
      onCloseOptimize={() => { setOptimizeOpen(false); setOptimizePath(undefined); }}
      onOpenEditFromOptimize={(id) => { setOptimizeOpen(false); setOptimizePath(undefined); onSelect(id); setEditorOpen(true); }}
      onCloseHistory={() => { setHistoryModalId(null); setHistoryInitialExtra([]); }}
      onOpenCustomFromHistory={(id) => {
        setHistoryModalId(null);
        setHistoryInitialExtra([]);
        onSelect(id);
        setEditInitialTab('custom');
        setEditorOpen(true);
      }}
      onCloseValueEdit={() => setValueEditId(null)}
      onConfirmDeleteId={(permanent) => { deleteObject.mutate({ id: deletingId!, permanent }); setDeletingId(null); }}
      onCancelDeleteId={() => { setDeletingId(null); setDeletingGroupPrefix(null); }}
      onConfirmResetLs={() => {
        localStorage.removeItem(LS_WIDTHS_KEY);
        setVisibleCols(DEFAULT_COLS);
        setColWidths({ ...effectiveDefaults });
        setDraftAndPropagate({});
        setConfirmResetLs(false);
      }}
      onCancelResetLs={() => setConfirmResetLs(false)}
      onCloseMultiDelete={() => setMultiDeleteOpen(false)}
      onDeleteOne={handleDeleteOne}
      onDeleteAll={handleDeleteAll}
      onCloseAliasSource={() => setAliasSourceId(null)}
      onAliasSourceCreated={() => {}}
      onCloseCopySource={() => setCopySourceId(null)}
      onCloseRename={() => setRenameId(null)}
      onRenamed={() => {}}
      onCloseMove={() => setMoveId(null)}
      onMoved={() => {}}
      onCloseStats={() => setShowStats(false)}
      onCloseCtxMenu={() => setCtxMenu(null)}
      onCloseSepCtxMenu={() => setSepCtxMenu(null)}
      onCtxSetFilter={(id) => setDraftAndPropagate({ ...colFiltersDraft, id })}
      onCtxOptimize={(id) => { setOptimizeOpen(true); setOptimizePath(id); setCtxMenu(null); }}
      editLocked={editLocked}
      // Refuse the request rather than park it: while the drawer is open the
      // cell cannot act on it, and a parked one used to spring open as soon as
      // the drawer closed (B-30). The menu entries render disabled to match.
      onCtxEditRoom={(id) => { if (!editLocked) setRoomEditId(id); }}
      onCtxEditFunction={(id) => { if (!editLocked) setFnEditId(id); }}
      onCtxEditObject={(id) => { onSelect(id); setEditInitialTab('details'); setEditorOpen(true); }}
      onCtxCopySource={(id) => setCopySourceId(id)}
      onCtxRename={(id) => setRenameId(id)}
      onCtxMove={(id) => setMoveId(id)}
      onCtxCreateAlias={(id) => setAliasSourceId(id)}
      onCtxAliasReplace={(initialStr) => onOpenAliasReplace(initialStr)}
      onCtxExportJson={(ids) => exportDatapointsToJson(ids)}
      onCtxDelete={(id) => setDeletingId(id)}
      onCtxShowHistory={(id, secondaryId) => {
        if (secondaryId) {
          const n = objects[secondaryId]?.common?.name;
          setHistoryInitialExtra([{
            id: secondaryId,
            label: (typeof n === 'string' ? n : (n?.de || n?.en)) || secondaryId.split('.').slice(-2).join('.'),
            unit: objects[secondaryId]?.common?.unit,
          }]);
        } else {
          setHistoryInitialExtra([]);
        }
        setHistoryModalId(id);
      }}
      onSepSetFilter={(prefix) => setDraftAndPropagate({ ...colFiltersDraft, id: prefix })}
      onSepToggleCollapse={(prefix, isCollapsed) => setCollapsedPrefixes((prev) => {
        const base = prev === null ? new Set(allSepPrefixes) : new Set(prev);
        if (isCollapsed) base.delete(prefix); else base.add(prefix);
        return base;
      })}
      onSepSelectAll={(_prefix, groupIds, allChecked) => setCheckedIds((prev) => {
        const next = new Set(prev);
        if (allChecked) groupIds.forEach((id) => next.delete(id)); else groupIds.forEach((id) => next.add(id));
        return next;
      })}
      onSepCopySource={(prefix) => setCopySourceId(prefix)}
      onSepAutoAlias={(prefix) => { setAutoAliasSourceIds(null); setAutoAliasDeviceId(prefix); }}
      onSepOptimize={(prefix) => { setOptimizePath(prefix + '.*'); setOptimizeOpen(true); setSepCtxMenu(null); }}
      onSepDelete={(prefix) => setDeletingGroupPrefix(prefix)}
      onStatsSelectNamespace={(ns) => handleTreeScope(`${ns}.`)}
      onStatsIncludeScriptsChange={(v) => persistSettings({ ...appSettings, includeScripts: v })}
      onStatsScriptUsedIdsChange={(ids) => setScriptUsedIds(ids)}
      onStatsRequestRefreshScripts={() => setConfirmScriptRefresh(true)}
      showToast={showToast}
    />
    {virtualFoldersOpen && (
      <VirtualFoldersModal
        onClose={() => setVirtualFoldersOpen(false)}
        language={language as 'en' | 'de'}
        allObjects={allObjects}
        onSetFilter={(id) => {
          forceExpandAllRef.current = true;
          resetAllFilters();
          setDraftAndPropagate({ id });
        }}
      />
    )}
    {dbOverviewOpen && (
      <DbOverviewModal
        onClose={() => setDbOverviewOpen(false)}
        language={language as 'en' | 'de'}
      />
    )}
    {trashOpen && (
      <TrashModal
        onClose={() => setTrashOpen(false)}
        language={language as 'en' | 'de'}
      />
    )}
</>
  );
}

export default React.memo(React.forwardRef(StateList));
