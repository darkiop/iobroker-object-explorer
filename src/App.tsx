import { useMemo, useEffect, useCallback, useRef, lazy, Suspense, useState, Profiler } from 'react';
import { createPortal } from 'react-dom';
import { ErrorBoundary } from 'react-error-boundary';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider, useToast } from './context/ToastContext';
import ToastContainer from './components/ui/ToastContainer';
import PwaManager from './components/PwaManager';
import Layout from './components/Layout';
import SearchBar, { type SearchBarHandle } from './components/SearchBar';
import StateTree from './components/StateTree';
import StateList from './components/statelist/StateList';
const ObjectDrawer = lazy(() => import('./components/editor/ObjectDrawer'));
const ObjectEditModal = lazy(() => import('./components/editor/ObjectEditModal'));
const HistoryModal = lazy(() => import('./components/modals/HistoryModal'));
const NewDatapointModal = lazy(() => import('./components/modals/NewDatapointModal'));
const HelpModal = lazy(() => import('./components/modals/HelpModal'));
const EnumManagerModal = lazy(() => import('./components/modals/EnumManagerModal'));
const AliasReplaceModal = lazy(() => import('./components/modals/AliasReplaceModal'));
const AutoCreateAliasModal = lazy(() => import('./components/modals/AutoCreateAliasModal'));
// NOTE: also statically imported in StateListModals.tsx — not a real split chunk yet
const CreateAliasModal = lazy(() => import('./components/modals/CreateAliasModal'));
const MoveDatapointModal = lazy(() => import('./components/modals/MoveDatapointModal'));
const CopyDatapointModal = lazy(() => import('./components/modals/CopyDatapointModal'));
const SettingsModal = lazy(() => import('./components/modals/SettingsModal'));
const CommandPalette = lazy(() => import('./components/ui/CommandPalette'));
import { useAllObjects, useFilteredObjects, useStateValues, useRoomMap, useFunctionMap, useRoomEnums, useFunctionEnums, useAliasMap } from './hooks/useStates';
import { queryKeys } from './hooks/queryKeys';
import { matchesTreeSearchStandalone } from './hooks/useTreeState';
import { useApiConnectivity } from './hooks/useApiConnectivity';
import { useLongPolling } from './hooks/useLongPolling';
import { useSocketIO } from './hooks/useSocketIO';
import { realtimeStats } from './hooks/realtimePatch';
import { pausedObjectsRefetch, pausedStatesRefetch, pausedRealtimeEnabled, pausedLongPollEnabled } from './utils/commPause';
import { hasHistory, hasSmartName, hasCustomEnabled, setIncludeNamespaces } from './api/iobroker';
import { useQueryClient } from '@tanstack/react-query';
import type { StateListHandle } from './components/statelist/StateList';
import { filterObjectIds, NO_ROOM_SENTINEL } from './utils/filterObjectIds';
import { panelSlotClasses, panelOrderStyles, dividerDragWidth } from './utils/panelSlots';
import type { IoBrokerObject, IoBrokerState } from './types/iobroker';
import { Database, Mic2, ChevronDown, ChevronRight, Home, Zap, RefreshCw, Layers, X, Check, Bookmark, AlertTriangle, Tag, Wrench, ArrowLeftRight } from 'lucide-react';
import { getTypeColor } from './utils/typeColor';
import { FilterContextProvider, useFilterContext } from './context/FilterContext';
import { PanelContextProvider } from './context/PanelContext';
import type { PanelContextValue } from './context/PanelContext';
import { SelectionContextProvider, useSelectionContext } from './context/SelectionContext';
import { UIContextProvider, useUIContext, DEFAULT_QUICK_PATTERNS } from './context/UIContext';
import { CommandProvider } from './context/CommandContext';
import { DEFAULT_COLS } from './components/statelist/StateListColumns';
import type { SortKey } from './components/statelist/StateListColumns';
import { TooltipProvider } from './components/ui/Tooltip';
import Modal from './components/ui/Modal';
import { hasOpenModal } from './hooks/useModalStack';
import { useTrash } from './hooks/useTrash';
import { resolveDropAction } from './utils/dropAction';
import { resolveNavigateTarget } from './utils/navigateTarget';
import { getLocalizedName } from './utils/i18n';

const PANEL2_DEFAULT_COLS: SortKey[] = DEFAULT_COLS.filter(
  (k) => !(['write', 'history', 'custom', 'smart', 'alias', 'scripts', 'name', 'ack', 'ts'] as SortKey[]).includes(k)
);
const PANEL2_STATE_VERSION = 3;
const LS_PANEL1_DUAL_COLS = 'iobroker-panel1-dual-cols';
const PANEL1_DUAL_COLS_VERSION = 2;

function loadPanel1DualCols(): SortKey[] {
  try {
    const raw = localStorage.getItem(LS_PANEL1_DUAL_COLS);
    if (!raw) return PANEL2_DEFAULT_COLS;
    const parsed = JSON.parse(raw) as { _v?: number; cols?: SortKey[] };
    if (parsed._v !== PANEL1_DUAL_COLS_VERSION || !parsed.cols?.length) return PANEL2_DEFAULT_COLS;
    return parsed.cols;
  } catch { return PANEL2_DEFAULT_COLS; }
}

function savePanel1DualCols(cols: SortKey[]): void {
  try { localStorage.setItem(LS_PANEL1_DUAL_COLS, JSON.stringify({ _v: PANEL1_DUAL_COLS_VERSION, cols })); } catch { /* ignore */ }
}

const LS_PANEL2_STATE = 'iobroker-panel2-filter-state';

interface Panel2FilterState {
  _v: number;
  pattern: string;
  colFilters: Partial<Record<SortKey, string>>;
  treeFilter: string | null;
  treeSearch: string;
  fulltextEnabled: boolean;
  visibleCols: SortKey[];
  groupByPath: boolean;
  p1Width: number;
}

function loadPanel2State(): Panel2FilterState {
  const defaults: Panel2FilterState = { _v: PANEL2_STATE_VERSION, pattern: '*', colFilters: {}, treeFilter: null, treeSearch: '', fulltextEnabled: false, visibleCols: PANEL2_DEFAULT_COLS, groupByPath: true, p1Width: 50 };
  try {
    const raw = localStorage.getItem(LS_PANEL2_STATE);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Panel2FilterState>;
    // Version mismatch → reset visibleCols to new default
    const visibleCols = parsed._v === PANEL2_STATE_VERSION && parsed.visibleCols?.length
      ? parsed.visibleCols
      : PANEL2_DEFAULT_COLS;
    return { ...defaults, ...parsed, visibleCols, _v: PANEL2_STATE_VERSION };
  } catch {
    return defaults;
  }
}

function savePanel2State(s: Panel2FilterState): void {
  try { localStorage.setItem(LS_PANEL2_STATE, JSON.stringify(s)); } catch { /* ignore */ }
}


const EMPTY_OBJECTS: Record<string, IoBrokerObject> = {};
const EMPTY_STATES: Record<string, IoBrokerState> = {};
const EMPTY_STRING_MAP: Record<string, string> = {};
const EMPTY_ALIAS_MAP = new Map<string, string[]>();

const QUICK_COLORS: Record<string, string> = {
  'alias.0.*':       'text-green-600 dark:text-green-400',
  'javascript.0.*':  'text-yellow-600 dark:text-yellow-500',
  '0_userdata.0.*':  'text-indigo-600 dark:text-indigo-400',
};
const ENUM_COLORS = [
  'text-sky-600 dark:text-sky-400',
  'text-violet-600 dark:text-violet-400',
  'text-pink-600 dark:text-pink-400',
  'text-teal-600 dark:text-teal-400',
  'text-orange-600 dark:text-orange-400',
  'text-rose-600 dark:text-rose-400',
  'text-cyan-600 dark:text-cyan-400',
  'text-lime-600 dark:text-lime-500',
];

function AppContent() {
  const stateListRef = useRef<StateListHandle>(null);
  const p2StateListRef = useRef<StateListHandle>(null);
  const searchBarRef = useRef<SearchBarHandle>(null);
  const [resetSeq, setResetSeq] = useState(0);

  // ── Filter Context ───────────────────────────────────────────────────────
  const {
    pattern, historyOnly, setHistoryOnly, smartOnly, setSmartOnly,
    danglingAliasFilter, setDanglingAliasFilter,
    colFilters, setColFilters, roomFilters, functionFilters, quickPatterns,
    treeFilter, treeSearch, setTreeSearch,
    fulltextEnabled, exactEnabled, idSuggestEnabled, setIdSuggestEnabled,
    idFilter, nameFilter, descFilter,
    savedFiltersList, savedFiltersOpen, setSavedFiltersOpen,
    saveFilterPromptOpen, setSaveFilterPromptOpen, saveFilterName, setSaveFilterName,
    quickOpen, setQuickOpen, roomsOpen, setRoomsOpen, functionsOpen, setFunctionsOpen,
    typesOpen, setTypesOpen,
    basePattern, roomFilter, functionFilter, typeFilter, hasAnyFilter,
    handleSearch,
    resetAllFilters, handleRoomToggle, handleFunctionToggle, handleTypeToggle,
    handleTreeScope, handleLoadSavedFilter, handleDeleteSavedFilter,
    handleSaveCurrentFilter, handleNavigateTo,
    setFulltextEnabled, setExactEnabled,
  } = useFilterContext();

  // ── Selection Context ────────────────────────────────────────────────────
  const {
    setSelectedId, editorOpen, editorSurface, setEditorOpen, setEditInitialTab,
    historyModalId, setHistoryModalId, newDatapointInitialId, setNewDatapointInitialId,
    enumManagerOpen, setEnumManagerOpen, aliasReplaceInitialStr, setAliasReplaceInitialStr,
    autoAliasDeviceId, setAutoAliasDeviceId,
    autoAliasSourceIds, setAutoAliasSourceIds,
  } = useSelectionContext();

  // ── UI Context ───────────────────────────────────────────────────────────
  const {
    appSettings, settingsOpen, shortcutsOpen, setShortcutsOpen,
    paletteOpen, setPaletteOpen, persistSettings,
    handleScriptRefreshConfirmed, expertMode, handleToggleExpertMode,
  } = useUIContext();
  const showToast = useToast();
  const queryClient = useQueryClient();

  // Sync namespace inclusion filter to API layer; invalidate object caches on change.
  useEffect(() => {
    const prefixes = appSettings.includeIdPrefixes ?? [];
    setIncludeNamespaces(prefixes);
    void queryClient.invalidateQueries({ queryKey: ['objects'] });
  }, [appSettings.includeIdPrefixes, queryClient]);

  // ── Panel 2 State ────────────────────────────────────────────────────────
  const [activePanelIdx, setActivePanelIdx] = useState<0 | 1>(0);
  const [p2Pattern, setP2PatternRaw] = useState(() => loadPanel2State().pattern);
  const [p2ColFilters, setP2ColFilters] = useState<Partial<Record<SortKey, string>>>(() => loadPanel2State().colFilters);
  const [p2TreeFilter, setP2TreeFilter] = useState<string | null>(() => loadPanel2State().treeFilter);
  const [p2TreeSearch, setP2TreeSearch] = useState<string>(() => loadPanel2State().treeSearch);
  const [p2FulltextEnabled, setP2FulltextEnabled] = useState(() => loadPanel2State().fulltextEnabled);
  const [p2VisibleCols, setP2VisibleCols] = useState<SortKey[]>(() => loadPanel2State().visibleCols);
  const [p1DualCols, setP1DualColsRaw] = useState<SortKey[]>(() => loadPanel1DualCols());
  const setP1DualCols = useCallback((cols: SortKey[]) => { setP1DualColsRaw(cols); savePanel1DualCols(cols); }, []);
  const [p2GroupByPath, setP2GroupByPath] = useState(() => loadPanel2State().groupByPath);
  const [p1Width, setP1Width] = useState(() => loadPanel2State().p1Width ?? 50);
  const panelContainerRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);

  // When showUnitInValue is enabled, auto-hide the 'unit' column in all pane
  // views. The tracker starts at `null` so the very first render counts as a
  // change, matching the mount run of the effect this replaces.
  const [seenShowUnit, setSeenShowUnit] = useState<boolean | null>(null);
  if (appSettings.showUnitInValue !== seenShowUnit) {
    setSeenShowUnit(appSettings.showUnitInValue);
    if (appSettings.showUnitInValue) {
      setP1DualCols(p1DualCols.filter((k) => k !== 'unit'));
      setP2VisibleCols((prev) => prev.filter((k) => k !== 'unit'));
    }
  }

  const setP2Pattern = useCallback((p: string) => {
    setP2PatternRaw(p);
  }, []);

  useEffect(() => {
    if (import.meta.env.DEV && !document.title.startsWith('[DEV] ')) {
      document.title = `[DEV] ${document.title}`;
    }
  }, []);

  useEffect(() => {
    savePanel2State({ _v: PANEL2_STATE_VERSION, pattern: p2Pattern, colFilters: p2ColFilters, treeFilter: p2TreeFilter, treeSearch: p2TreeSearch, fulltextEnabled: p2FulltextEnabled, visibleCols: p2VisibleCols, groupByPath: p2GroupByPath, p1Width });
  }, [p2Pattern, p2ColFilters, p2TreeFilter, p2TreeSearch, p2FulltextEnabled, p2VisibleCols, p2GroupByPath, p1Width]);

  // Close panel 2 → reset active panel. The columns refit themselves: each
  // StateList watches its own container width (B-21).
  const [seenPanel2Open, setSeenPanel2Open] = useState(appSettings.panel2Open);
  if (appSettings.panel2Open !== seenPanel2Open) {
    setSeenPanel2Open(appSettings.panel2Open);
    if (!appSettings.panel2Open) setActivePanelIdx(0);
  }

  // ── Panel divider drag resize ────────────────────────────────────────────
  const handleDividerMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isDraggingRef.current = true;
    const onMouseMove = (ev: MouseEvent) => {
      if (!isDraggingRef.current || !panelContainerRef.current) return;
      const rect = panelContainerRef.current.getBoundingClientRect();
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      setP1Width(dividerDragWidth(pct, appSettings.panelsSwapped));
    };
    const onMouseUp = () => {
      isDraggingRef.current = false;
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }, [appSettings.panelsSwapped]);

  // No width-driven refit here any more. This effect fired on p1Width /
  // drawerWidth / editorOpen but bailed out when neither the second pane nor
  // the editor was open — which is exactly the state right after closing the
  // drawer, so the columns kept their old widths and the freed space stayed
  // empty (B-21). Each StateList now refits off its own container width.

  // ── Connectivity ─────────────────────────────────────────────────────────
  const lpConnectedRef = useRef(false);
  const { isOnline, browserOnline } = useApiConnectivity(() => lpConnectedRef.current);

  // Ephemeral pause mode — stops all live communication (object poll, state-value
  // poll, and both realtime push transports). Not persisted: resets to running on reload.
  const [paused, setPaused] = useState(false);
  const togglePause = useCallback(() => setPaused((p) => !p), []);

  // ── React Query ──────────────────────────────────────────────────────────
  const fieldFilters = (idFilter || nameFilter || descFilter) ? { id: idFilter ?? undefined, name: nameFilter ?? undefined, desc: descFilter ?? undefined } : undefined;
  const { data: stateObjectsData, error: objectsError, refetch: refetchFilteredObjects, isPlaceholderData: objectsIsPartial } = useFilteredObjects(basePattern, fulltextEnabled, exactEnabled, fieldFilters);
  const objectsRefetchMs = useMemo(() => {
    const map: Record<string, number | false> = { 'off': false, '30s': 30_000, '1m': 60_000, '5m': 300_000, '10m': 600_000 };
    return map[appSettings.objectsRefreshInterval] ?? false;
  }, [appSettings.objectsRefreshInterval]);
  const { data: allObjectsData, refetch: refetchAllObjects } = useAllObjects(pausedObjectsRefetch(paused, objectsRefetchMs));
  const { data: roomMapData, refetch: refetchRoomMap } = useRoomMap();
  const { data: functionMapData, refetch: refetchFunctionMap } = useFunctionMap();
  const { data: roomEnums = [], refetch: refetchRoomEnums } = useRoomEnums();
  const { data: functionEnums = [], refetch: refetchFunctionEnums } = useFunctionEnums();

  const stateObjects = stateObjectsData ?? EMPTY_OBJECTS;
  const allObjects = allObjectsData ?? EMPTY_OBJECTS;
  const roomMap = roomMapData ?? EMPTY_STRING_MAP;
  const functionMap = functionMapData ?? EMPTY_STRING_MAP;

  // ── Derived from Query Data ──────────────────────────────────────────────
  const historyIds = useMemo(() => {
    const set = new Set<string>();
    for (const [id, obj] of Object.entries(stateObjects)) { if (hasHistory(obj)) set.add(id); }
    return set;
  }, [stateObjects]);

  const smartIds = useMemo(() => {
    const set = new Set<string>();
    for (const [id, obj] of Object.entries(stateObjects)) { if (hasSmartName(obj)) set.add(id); }
    return set;
  }, [stateObjects]);

  const customIds = useMemo(() => {
    const set = new Set<string>();
    for (const [id, obj] of Object.entries(stateObjects)) { if (hasCustomEnabled(obj)) set.add(id); }
    return set;
  }, [stateObjects]);

  const allObjectsDerived = useMemo(() => {
    const stateIds: string[] = [];
    const historyIdSet = new Set<string>();
    const smartIdSet = new Set<string>();
    const existingIdSet = new Set<string>();
    const roleSet = new Set<string>();

    for (const [id, obj] of Object.entries(allObjects)) {
      existingIdSet.add(id);
      const t = obj?.type;
      if (t === 'state') stateIds.push(id);
      if (hasHistory(obj)) historyIdSet.add(id);
      if (hasSmartName(obj)) smartIdSet.add(id);
      const role = obj?.common?.role;
      if (role) roleSet.add(role);
    }

    let dangling = 0;
    for (const [id, obj] of Object.entries(allObjects)) {
      const t = obj?.type;
      if (!id.startsWith('alias.0.') || t === 'folder' || t === 'channel' || t === 'device') continue;
      const rawId = obj?.common?.alias?.id;
      const targets: string[] = typeof rawId === 'object' && rawId !== null
        ? [(rawId as { read?: string; write?: string }).read, (rawId as { read?: string; write?: string }).write].filter((t2): t2 is string => !!t2)
        : rawId ? [rawId as string] : [];
      if (targets.length === 0 || targets.every((tgt) => !existingIdSet.has(tgt))) dangling++;
    }

    stateIds.sort();

    return {
      allStateIds: stateIds,
      treeHistoryIds: historyIdSet,
      treeSmartIds: smartIdSet,
      existingIds: existingIdSet,
      allRoleNames: [...roleSet].sort(),
      danglingAliasCount: dangling,
    };
  }, [allObjects]);

  const { allStateIds, treeHistoryIds, treeSmartIds, existingIds, allRoleNames, danglingAliasCount } = allObjectsDerived;

  const namespaceSuggestions = useMemo(() => {
    const prefixes = new Set<string>();
    for (const id of Object.keys(allObjects)) {
      const parts = id.split('.');
      if (parts.length >= 2) prefixes.add(`${parts[0]}.${parts[1]}.`);
    }
    return [...prefixes].sort();
  }, [allObjects]);

  const [dropAction, setDropAction] = useState<{ type: 'alias' | 'move' | 'copy'; sourceId: string; targetPath: string } | null>(null);
  const handleRowDrop = useCallback((sourceId: string, targetPath: string, invertMode?: boolean) => {
    // Ctrl/Cmd held on drop flips the configured move/copy mode for this one drop.
    const mode = invertMode ? (appSettings.dragDropMode === 'copy' ? 'move' : 'copy') : appSettings.dragDropMode;
    const action = resolveDropAction(sourceId, targetPath, mode);
    if (action) setDropAction(action);
  }, [appSettings.dragDropMode]);

  const { data: aliasMapData } = useAliasMap();
  const aliasMap = aliasMapData ?? EMPTY_ALIAS_MAP;

  const quickPatternOptions = useMemo(
    () => [...new Set([...DEFAULT_QUICK_PATTERNS, ...appSettings.extraQuickFilters])],
    [appSettings.extraQuickFilters]
  );
  const isEn = appSettings.language === 'en';

  const objectIds = useMemo(() => {
    const sourceObjects = danglingAliasFilter ? allObjects : stateObjects;
    let ids = danglingAliasFilter
      ? Object.keys(allObjects).filter((id) => id.startsWith('alias.0.')).sort()
      : Object.keys(stateObjects).sort();
    if (!danglingAliasFilter) {
      if (historyOnly) ids = ids.filter((id) => historyIds.has(id));
      if (smartOnly) ids = ids.filter((id) => smartIds.has(id));
    }
    return filterObjectIds({
      ids, objects: sourceObjects, roomMap, functionMap, historyIds, customIds, smartIds, aliasMap,
      colFilters, roomFilters, functionFilters, quickPatterns,
      patternRoomFilter: roomFilter, patternFunctionFilter: functionFilter,
      patternTypeFilter: typeFilter, patternRoleFilter: null,
      danglingAliases: danglingAliasFilter, allObjectIds: existingIds,
    });
  }, [stateObjects, allObjects, historyOnly, historyIds, customIds, smartOnly, smartIds, colFilters, roomMap, functionMap, aliasMap, roomFilters, functionFilters, quickPatterns, roomFilter, functionFilter, typeFilter, danglingAliasFilter, existingIds]);

  const tableIds = useMemo(() => {
    let ids = treeFilter ? objectIds.filter((id) => id.startsWith(treeFilter)) : objectIds;
    if (treeSearch) {
      const lower = treeSearch.toLowerCase();
      const mode = appSettings.treeViewMode ?? 'adapter';
      ids = ids.filter((id) => matchesTreeSearchStandalone(id, lower, mode));
    }
    return ids;
  }, [objectIds, treeFilter, treeSearch, appSettings.treeViewMode]);

  const totalCount = tableIds.length;
  // The table is fully virtualized, so every matching ID is rendered — no pagination.
  const pageIds = tableIds;

  // Optionally fetch state values only for rows currently visible in the StateList
  // viewport (reported by its virtualizer), falling back to a capped slice until
  // that's known or after a filter change invalidates the previous selection.
  // Off by default — see `loadOnlyVisibleStateValues` in AppSettings.
  const [visibleIds, setVisibleIds] = useState<string[]>([]);
  // A new row set invalidates the virtualizer's reported range.
  const [seenPageIds, setSeenPageIds] = useState(pageIds);
  if (pageIds !== seenPageIds) { setSeenPageIds(pageIds); setVisibleIds([]); }
  const valueIds = useMemo(() => {
    // loadOnlyVisible OFF: fetch values for *all* rendered rows. Capping here would
    // leave every row past the cap permanently showing "—" (the virtualizer's visible
    // range is only consulted in the loadOnlyVisible branch below).
    // getStatesBatch chunks by URL length + parallel bulk, so thousands of IDs are fine.
    if (!appSettings.loadOnlyVisibleStateValues) return pageIds;
    // loadOnlyVisible ON: before the virtualizer reports its visible range (or right
    // after a filter change resets it), cap to `pageSize` IDs as a guard — the
    // virtualizer corrects this to the real viewport moments later.
    const fallback = pageIds.length > appSettings.pageSize ? pageIds.slice(0, appSettings.pageSize) : pageIds;
    if (visibleIds.length === 0) return fallback;
    const pageIdSet = new Set(pageIds);
    const filtered = visibleIds.filter((id) => pageIdSet.has(id));
    return filtered.length > 0 ? filtered : fallback;
  }, [visibleIds, pageIds, appSettings.pageSize, appSettings.loadOnlyVisibleStateValues]);

  // Realtime push transport — scoped to visible page IDs only, no global * subscription.
  // Default: 'socketio' (requires the socketio adapter). Falls back automatically to
  // long polling when socket.io is unreachable (`supported === false`). Long polling
  // can also be selected explicitly in Settings as the only transport (REST-only, always works).
  // Recovers to socket.io automatically once the adapter reconnects.
  const useSocketTransport = appSettings.realtimeTransport === 'socketio';
  const socketEnabled = pausedRealtimeEnabled(paused, useSocketTransport);
  const sioStatus = useSocketIO(pageIds, socketEnabled, appSettings.socketHost);
  const sioFailed = socketEnabled && sioStatus.supported === false;
  const lpEnabled = pausedLongPollEnabled(paused, useSocketTransport, sioFailed);
  const lpStatusRaw = useLongPolling(lpEnabled ? pageIds : []);
  const lpStatus = socketEnabled && !sioFailed ? sioStatus : lpStatusRaw;
  // Read through the getter handed to `useApiConnectivity` above, which only
  // calls it from its own polling — never during this render, so an effect
  // write is early enough and keeps render pure.
  useEffect(() => {
    lpConnectedRef.current = lpStatus.connected;
  }, [lpStatus.connected]);

  const { data: stateValues, refetch: refetchStateValues, dataUpdatedAt: statesUpdatedAt } = useStateValues(
    valueIds,
    pausedStatesRefetch(paused, lpStatus.connected),
  );
  // Sticky "last time states actually arrived" — `statesUpdatedAt` drops back to
  // 0 whenever the query is disabled or re-keyed, and the header must keep
  // showing the last real timestamp. State rather than a ref because the value
  // is read during render (below, for `lastUpdated`).
  const [lastValidUpdatedAt, setLastValidUpdatedAt] = useState(0);
  if (statesUpdatedAt > 0 && statesUpdatedAt !== lastValidUpdatedAt) setLastValidUpdatedAt(statesUpdatedAt);

  // ── Panel 2 data pipeline ────────────────────────────────────────────────
  const { data: p2StateObjectsData } = useFilteredObjects(p2Pattern, p2FulltextEnabled, false, undefined);
  const p2StateObjects = p2StateObjectsData ?? EMPTY_OBJECTS;

  const p2ObjectIds = useMemo(() => {
    const ids = Object.keys(p2StateObjects).sort();
    return filterObjectIds({
      ids, objects: p2StateObjects, roomMap, functionMap,
      historyIds: new Set<string>(), customIds: new Set<string>(), smartIds: new Set<string>(),
      aliasMap,
      colFilters: p2ColFilters, roomFilters: new Set<string>(), functionFilters: new Set<string>(),
      quickPatterns: new Set<string>(),
      patternRoomFilter: null, patternFunctionFilter: null, patternTypeFilter: null, patternRoleFilter: null,
      danglingAliases: false, allObjectIds: existingIds,
    });
  }, [p2StateObjects, roomMap, functionMap, aliasMap, p2ColFilters, existingIds]);

  const p2TableIds = useMemo(() => {
    let ids = p2TreeFilter ? p2ObjectIds.filter((id) => id.startsWith(p2TreeFilter!)) : p2ObjectIds;
    if (p2TreeSearch) {
      const lower = p2TreeSearch.toLowerCase();
      const mode = appSettings.treeViewMode ?? 'adapter';
      ids = ids.filter((id) => matchesTreeSearchStandalone(id, lower, mode));
    }
    return ids;
  }, [p2ObjectIds, p2TreeFilter, p2TreeSearch, appSettings.treeViewMode]);

  const p2PageIds = p2TableIds;

  const { data: p2StateValues } = useStateValues(p2PageIds, pausedStatesRefetch(paused, lpStatus.connected));

  const p2HandleColFilterChange = useCallback((filters: Partial<Record<SortKey, string>>) => {
    setP2ColFilters(filters);
  }, []);
  const p2HandleClearTreeFilter = useCallback(() => setP2TreeFilter(null), []);
  const p2HandleTreeScope = useCallback((prefix: string) => {
    setP2TreeFilter(prefix);
  }, []);
  const p2ResetAllFilters = useCallback(() => {
    setP2Pattern('*');
    setP2ColFilters({});
    setP2TreeFilter(null);
    setP2TreeSearch('');
  }, [setP2Pattern]);

  // A Source/Target link handing a single id to the *other* pane narrows that
  // pane to one row — which sits inside a collapsed path group, so the pane
  // would show nothing but the outermost separator. Bumping the signal expands
  // the receiving list's groups so the target row is visible right away.
  const [p1ExpandGroupsSeq, setP1ExpandGroupsSeq] = useState(0);
  const [p2ExpandGroupsSeq, setP2ExpandGroupsSeq] = useState(0);

  const panel1OnNavigateTo = useCallback((ids: string[]) => {
    const { pane, targetId } = resolveNavigateTarget(ids, appSettings.panel2Open);
    if (pane === 'other') {
      setActivePanelIdx(1);
      setP2ColFilters((prev) => ({ ...prev, id: targetId }));
      setP2ExpandGroupsSeq((s) => s + 1);
    } else {
      handleNavigateTo(ids);
    }
  }, [appSettings.panel2Open, handleNavigateTo]);

  const panel2OnNavigateTo = useCallback((ids: string[]) => {
    const { targetId } = resolveNavigateTarget(ids, true);
    setActivePanelIdx(0);
    setColFilters((prev) => ({ ...prev, id: targetId }));
    setP1ExpandGroupsSeq((s) => s + 1);
  }, [setColFilters]);

  const panel2PanelCtx: PanelContextValue = {
    panelId: 2,
    colFilters: p2ColFilters,
    handleColFilterChange: p2HandleColFilterChange,
    pattern: p2Pattern,
    handleSearch: setP2Pattern,
    treeFilter: p2TreeFilter,
    handleClearTreeFilter: p2HandleClearTreeFilter,
    fulltextEnabled: p2FulltextEnabled,
    handleTreeScope: p2HandleTreeScope,
    resetAllFilters: p2ResetAllFilters,
  };

  // ── Cross-context handlers ───────────────────────────────────────────────
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleManualRefresh = useCallback(() => {
    setIsRefreshing(true);
    const timeout = setTimeout(() => setIsRefreshing(false), 6_000);
    void Promise.allSettled([
      refetchFilteredObjects(), refetchAllObjects(), refetchRoomMap(),
      refetchFunctionMap(), refetchStateValues(), refetchRoomEnums(), refetchFunctionEnums(),
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.roomDirect }),
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.functionDirect }),
    ]).finally(() => { clearTimeout(timeout); setIsRefreshing(false); });
  }, [refetchFilteredObjects, refetchAllObjects, refetchRoomMap, refetchFunctionMap, refetchStateValues, refetchRoomEnums, refetchFunctionEnums, queryClient]);

  // On resume (paused true → false) refetch everything immediately so values are
  // fresh right away instead of waiting for the next poll tick.
  const prevPausedRef = useRef(paused);
  useEffect(() => {
    if (prevPausedRef.current && !paused) handleManualRefresh();
    prevPausedRef.current = paused;
  }, [paused, handleManualRefresh]);

  const handleCreateDatapointAtPath = useCallback((prefix: string) => {
    setNewDatapointInitialId(prefix);
  }, [setNewDatapointInitialId]);

  // Cleans up after a browser that sat closed past the retention window — the
  // per-write eviction alone never runs in that case.
  const { sweep } = useTrash();
  useEffect(() => { void sweep(); }, [sweep]);

  // ── Keyboard shortcuts ───────────────────────────────────────────────────
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        // A dialog owns Escape while it is open — the Modal shell closes the
        // topmost dialog itself. The drawer is not a dialog (not on that
        // stack) but owns Escape too while open — via its own document-level
        // listener (ObjectDrawer.tsx), since focus is usually still on the
        // table when it opens. Without this check, StateList's container
        // Escape handler (which clears local focus without stopping
        // propagation) would reach here and deselect the row out from under
        // an editor that's still open and showing it.
        if (hasOpenModal() || (editorOpen && editorSurface === 'drawer')) return;
        setSelectedId(null);
        return;
      }
      if (e.key === 'Tab' && !e.shiftKey && appSettings.panel2Open) {
        const tag = (document.activeElement as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        e.preventDefault();
        setActivePanelIdx((p) => (p === 0 ? 1 : 0));
        return;
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [appSettings.panel2Open, setSelectedId, setActivePanelIdx, editorOpen, editorSurface]);

  // ── Render ───────────────────────────────────────────────────────────────
  const slots = panelSlotClasses({
    editorOpen,
    panel2Open: appSettings.panel2Open,
    activePanelIdx,
    editorAsModal: editorSurface === 'modal',
  });
  const panelOrder = panelOrderStyles(appSettings.panelsSwapped);
  // The drawer is the only surface that shares the layout row with the panes
  // — it needs the active pane to yield width and the pane divider to step
  // aside. The dialog is a portal overlay and must leave both untouched.
  // Reads editorSurface (frozen for the editor's session), not
  // appSettings.editorAsModal directly — see SelectionContext's doc comment.
  const drawerOpen = editorOpen && editorSurface === 'drawer';

  return (
    <>
    <Layout
      apiConnected={!objectsError && isOnline}
      realtimeTransport={useSocketTransport && !sioFailed ? 'socketio' : 'longpolling'}
      realtimeStatus={lpStatus}
      realtimeFallback={sioFailed}
      browserOffline={!browserOnline}
      lastUpdated={lastValidUpdatedAt > 0 ? lastValidUpdatedAt : undefined}
      onManualRefresh={handleManualRefresh}
      paused={paused}
      onTogglePause={togglePause}
      onFocusSearch={() => searchBarRef.current?.focus()}
      onConfirmScriptRefresh={() => handleScriptRefreshConfirmed(Object.keys(allObjects))}
      onExtraReset={() => {
        setP2Pattern('*');
        setP2ColFilters({});
        setP2TreeFilter(null);
        setResetSeq((s) => s + 1);
      }}
      headerExtra={appSettings.showExpertButton ? (
        <button
          onClick={handleToggleExpertMode}
          title={expertMode ? (isEn ? 'Disable expert mode' : 'Expertenmodus deaktivieren') : (isEn ? 'Enable expert mode' : 'Expertenmodus aktivieren')}
          className={`p-1.5 rounded-lg transition-colors ${expertMode ? 'text-amber-600 bg-amber-500/15 hover:bg-amber-500/25 dark:text-amber-400 dark:bg-amber-500/20 dark:hover:bg-amber-500/30' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-700'}`}
        >
          <Wrench size={16} />
        </button>
      ) : null}
      sidebar={
        <div className="flex flex-col h-full">
          <div className="p-3 border-b border-gray-200 dark:border-gray-700 flex flex-col gap-2">
            <SearchBar
              ref={searchBarRef}
              key={`searchbar-p${activePanelIdx}-r${resetSeq}`}
              onSearch={activePanelIdx === 0 ? handleSearch : setP2Pattern}
              initialPattern={activePanelIdx === 0 ? pattern : p2Pattern}
              onReset={activePanelIdx === 0 ? resetAllFilters : p2ResetAllFilters}
              fulltextEnabled={activePanelIdx === 0 ? fulltextEnabled : p2FulltextEnabled}
              onFulltextChange={activePanelIdx === 0 ? setFulltextEnabled : setP2FulltextEnabled}
              exactEnabled={exactEnabled}
              onExactChange={setExactEnabled}
              language={appSettings.language}
              roomNames={roomEnums.map((r) => r.name)}
              functionNames={functionEnums.map((f) => f.name)}
              roleNames={allRoleNames}
              idSuggestEnabled={idSuggestEnabled}
              onIdSuggestChange={setIdSuggestEnabled}
              allObjectIds={idSuggestEnabled ? Object.keys(allObjects) : undefined}
              saveButton={hasAnyFilter && !saveFilterPromptOpen ? (
                <button
                  onClick={() => { setSaveFilterPromptOpen(true); setSaveFilterName(''); }}
                  className="flex items-center gap-1 px-1.5 py-0.5 text-xs rounded text-blue-500 hover:text-blue-700 hover:bg-blue-500/10 dark:text-blue-400 dark:hover:text-blue-300 dark:hover:bg-blue-500/10 transition-colors"
                  title={isEn ? 'Save current filter' : 'Filter speichern'}
                >
                  <Bookmark size={11} />
                  {isEn ? 'Save' : 'Speichern'}
                </button>
              ) : undefined}
            />
            {saveFilterPromptOpen && (
              <div className="flex items-center gap-1">
                <input
                  autoFocus
                  value={saveFilterName}
                  onChange={(e) => setSaveFilterName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveCurrentFilter(saveFilterName);
                    if (e.key === 'Escape') setSaveFilterPromptOpen(false);
                  }}
                  placeholder={isEn ? 'Filter name…' : 'Filtername…'}
                  className="flex-1 px-2 py-1 text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-400"
                />
                <button
                  onClick={() => handleSaveCurrentFilter(saveFilterName)}
                  disabled={!saveFilterName.trim()}
                  className="p-1 rounded text-green-600 hover:bg-green-500/10 dark:text-green-400 disabled:opacity-40 transition-colors"
                  title={isEn ? 'Save' : 'Speichern'}
                >
                  <Check size={13} />
                </button>
                <button
                  onClick={() => setSaveFilterPromptOpen(false)}
                  className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                  title={isEn ? 'Cancel' : 'Abbrechen'}
                >
                  <X size={13} />
                </button>
              </div>
            )}
          </div>
          <div className="border-b border-gray-200 dark:border-gray-700">
            <button
              onClick={() => setQuickOpen((v) => !v)}
              className="w-full flex items-center justify-between px-3 py-1.5 text-xs text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700/50 transition-colors"
            >
              <span className="flex items-center gap-1.5 font-medium">
                <Layers size={12} />
                {isEn ? 'Quick search' : 'Schnellsuche'}
                {quickPatterns.size > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 text-[10px] truncate max-w-[80px]">{quickPatterns.size === 1 ? [...quickPatterns][0] : quickPatterns.size}</span>
                )}
                {historyOnly && <span className="px-1.5 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 text-[10px]">History</span>}
                {smartOnly && <span className="px-1.5 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 text-[10px]">Smart</span>}
              </span>
              {quickOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </button>
            {quickOpen && (
              <div className="pt-0.5 pb-1 flex flex-col">
                {quickPatternOptions.map((q) => {
                  const active = basePattern === q;
                  const color = QUICK_COLORS[q] ?? 'text-blue-600 dark:text-blue-400';
                  return (
                    <button key={q} onClick={() => handleSearch(q)}
                      className={`px-3 py-1 text-left text-xs font-mono transition-colors ${color} ${active ? 'bg-gray-100 dark:bg-gray-700/70 hover:bg-gray-200 dark:hover:bg-gray-700' : 'opacity-50 hover:opacity-100 hover:bg-gray-100 dark:hover:bg-gray-700/50'}`}>
                      {q}
                    </button>
                  );
                })}
                <button
                  onClick={() => setHistoryOnly(!historyOnly)}
                  className={`px-3 py-1 text-left text-xs transition-colors flex items-center gap-1.5 text-purple-600 dark:text-purple-400 ${historyOnly ? 'bg-gray-100 dark:bg-gray-700/70 hover:bg-gray-200 dark:hover:bg-gray-700' : 'opacity-50 hover:opacity-100 hover:bg-gray-100 dark:hover:bg-gray-700/50'}`}
                >
                  <Database size={11} /> History <span className="opacity-70">{historyIds.size}</span>
                </button>
                <button
                  onClick={() => setSmartOnly(!smartOnly)}
                  className={`px-3 py-1 text-left text-xs transition-colors flex items-center gap-1.5 text-orange-600 dark:text-orange-400 ${smartOnly ? 'bg-gray-100 dark:bg-gray-700/70 hover:bg-gray-200 dark:hover:bg-gray-700' : 'opacity-50 hover:opacity-100 hover:bg-gray-100 dark:hover:bg-gray-700/50'}`}
                >
                  <Mic2 size={11} /> SmartName <span className="opacity-70">{smartIds.size}</span>
                </button>
                {danglingAliasCount > 0 && (
                  <button
                    onClick={() => setDanglingAliasFilter((v) => !v)}
                    className={`px-3 py-1 text-left text-xs transition-colors flex items-center gap-1.5 text-amber-600 dark:text-amber-400 ${danglingAliasFilter ? 'bg-gray-100 dark:bg-gray-700/70 hover:bg-gray-200 dark:hover:bg-gray-700' : 'opacity-50 hover:opacity-100 hover:bg-gray-100 dark:hover:bg-gray-700/50'}`}
                  >
                    <AlertTriangle size={11} /> {isEn ? 'Dangling Aliases' : 'Verwaiste Aliase'} <span className="opacity-70">{danglingAliasCount}</span>
                  </button>
                )}
              </div>
            )}
          </div>
          {roomEnums.length > 0 && (
            <div className="border-b border-gray-200 dark:border-gray-700">
              <button onClick={() => setRoomsOpen((v) => !v)}
                className="w-full flex items-center justify-between px-3 py-1.5 text-xs text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700/50 transition-colors">
                <span className="flex items-center gap-1.5 font-medium">
                  <Home size={12} />
                  {isEn ? 'Rooms' : 'Räume'}
                  {roomFilter && <span className="px-1.5 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 text-[10px]">{roomFilter === NO_ROOM_SENTINEL ? (isEn ? 'No room' : 'Kein Raum') : roomFilter}</span>}
                </span>
                {roomsOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              </button>
              {roomsOpen && (
                <div className="pt-0.5 pb-1 flex flex-col">
                  {(() => {
                    const noRoomActive = roomFilter?.toLowerCase() === NO_ROOM_SENTINEL;
                    return (
                      <button onClick={() => handleRoomToggle(NO_ROOM_SENTINEL)}
                        className={`px-3 py-1 text-left text-xs transition-colors italic text-gray-500 dark:text-gray-400 ${noRoomActive ? 'bg-gray-100 dark:bg-gray-700/70 hover:bg-gray-200 dark:hover:bg-gray-700' : 'opacity-50 hover:opacity-100 hover:bg-gray-100 dark:hover:bg-gray-700/50'}`}>
                        {isEn ? 'No room' : 'Kein Raum'}
                      </button>
                    );
                  })()}
                  {roomEnums.map(({ name }, i) => {
                    const active = roomFilter?.toLowerCase() === name.toLowerCase();
                    return (
                      <button key={name} onClick={() => handleRoomToggle(name)}
                        className={`px-3 py-1 text-left text-xs transition-colors ${ENUM_COLORS[i % ENUM_COLORS.length]} ${active ? 'bg-gray-100 dark:bg-gray-700/70 hover:bg-gray-200 dark:hover:bg-gray-700' : 'opacity-50 hover:opacity-100 hover:bg-gray-100 dark:hover:bg-gray-700/50'}`}>
                        {name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          {functionEnums.length > 0 && (
            <div className="border-b border-gray-200 dark:border-gray-700">
              <button onClick={() => setFunctionsOpen((v) => !v)}
                className="w-full flex items-center justify-between px-3 py-1.5 text-xs text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700/50 transition-colors">
                <span className="flex items-center gap-1.5 font-medium">
                  <Zap size={12} />
                  {isEn ? 'Functions' : 'Funktionen'}
                  {functionFilter && <span className="px-1.5 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 text-[10px]">{functionFilter}</span>}
                </span>
                {functionsOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              </button>
              {functionsOpen && (
                <div className="pt-0.5 pb-1 flex flex-col">
                  {functionEnums.map(({ name }, i) => {
                    const active = functionFilter?.toLowerCase() === name.toLowerCase();
                    return (
                      <button key={name} onClick={() => handleFunctionToggle(name)}
                        className={`px-3 py-1 text-left text-xs transition-colors ${ENUM_COLORS[i % ENUM_COLORS.length]} ${active ? 'bg-gray-100 dark:bg-gray-700/70 hover:bg-gray-200 dark:hover:bg-gray-700' : 'opacity-50 hover:opacity-100 hover:bg-gray-100 dark:hover:bg-gray-700/50'}`}>
                        {name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          <div className="border-b border-gray-200 dark:border-gray-700">
            <button onClick={() => setTypesOpen((v) => !v)}
              className="w-full flex items-center justify-between px-3 py-1.5 text-xs text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700/50 transition-colors">
              <span className="flex items-center gap-1.5 font-medium">
                <Tag size={12} />
                {isEn ? 'Type' : 'Typ'}
                {typeFilter && <span className="px-1.5 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 text-[10px]">{typeFilter}</span>}
              </span>
              {typesOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </button>
            {typesOpen && (
              <div className="pt-0.5 pb-1 flex flex-col">
                {(['boolean', 'number', 'string', 'object', 'array', 'mixed'] as const).map((t) => {
                  const active = typeFilter?.toLowerCase() === t;
                  return (
                    <button key={t} onClick={() => handleTypeToggle(t)}
                      className={`px-3 py-1 text-left text-xs transition-colors font-semibold ${getTypeColor(t)} ${active ? 'bg-gray-100 dark:bg-gray-700/70 hover:bg-gray-200 dark:hover:bg-gray-700' : 'opacity-50 hover:opacity-100 hover:bg-gray-100 dark:hover:bg-gray-700/50'}`}>
                      {t}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {savedFiltersList.length > 0 && (
            <div className="border-b border-gray-200 dark:border-gray-700">
              <button onClick={() => setSavedFiltersOpen((v) => !v)}
                className="w-full flex items-center justify-between px-3 py-1.5 text-xs text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700/50 transition-colors">
                <span className="flex items-center gap-1.5 font-medium">
                  <Bookmark size={12} />
                  {isEn ? 'Saved filters' : 'Gespeicherte Filter'}
                  <span className="px-1.5 py-0.5 rounded-full bg-gray-200 dark:bg-gray-700 text-[10px] text-gray-600 dark:text-gray-300">{savedFiltersList.length}</span>
                </span>
                {savedFiltersOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              </button>
              {savedFiltersOpen && (
                <ul className="divide-y divide-gray-100 dark:divide-gray-700/60">
                  {savedFiltersList.map((f) => (
                    <li key={f.id} className="flex items-center gap-1 px-3 py-1.5">
                      <button onClick={() => handleLoadSavedFilter(f)}
                        className="flex-1 text-left text-xs text-gray-700 dark:text-gray-300 hover:text-blue-600 dark:hover:text-blue-400 truncate transition-colors"
                        title={f.pattern}>
                        {f.name}
                      </button>
                      <button onClick={() => handleDeleteSavedFilter(f.id)}
                        className="shrink-0 p-1 rounded text-gray-400 hover:text-red-500 hover:bg-red-500/10 dark:hover:text-red-400 transition-colors"
                        title={isEn ? 'Delete' : 'Löschen'}>
                        <X size={11} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <div className="flex-1 overflow-y-auto py-1 mt-3 mx-1 rounded-t bg-gray-50/40 dark:bg-gray-800/20">
            <StateTree
              stateIds={allStateIds}
              allObjects={allObjects}
              historyIds={treeHistoryIds}
              smartIds={treeSmartIds}
              onCreateAtPath={handleCreateDatapointAtPath}
              onSetIdFilter={activePanelIdx === 0
                ? (id: string) => setColFilters((prev) => ({ ...prev, id }))
                : (id: string) => setP2ColFilters((prev) => ({ ...prev, id }))}
              onTreeScope={activePanelIdx === 0 ? handleTreeScope : p2HandleTreeScope}
              onRowDrop={handleRowDrop}
              treeSearch={activePanelIdx === 0 ? treeSearch : p2TreeSearch}
              setTreeSearch={activePanelIdx === 0 ? setTreeSearch : setP2TreeSearch}
            />
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4 flex-1 min-h-0">
        {objectsError && (
          <div className="bg-red-100 border border-red-300 text-red-700 rounded-lg p-3 text-sm dark:bg-red-900/30 dark:border-red-700 dark:text-red-300">
            Error: {objectsError.message}
          </div>
        )}

        <ErrorBoundary FallbackComponent={ModalErrorFallback} onError={(e) => console.error('Modal error:', e)}>
        {historyModalId && (
          <Suspense fallback={null}>
            <HistoryModal
              stateId={historyModalId}
              unit={allObjects[historyModalId]?.common?.unit}
              objects={allObjects}
              language={appSettings.language}
              dateFormat={appSettings.dateFormat}
              onClose={() => setHistoryModalId(null)}
              onOpenCustom={(id) => {
                setHistoryModalId(null);
                setSelectedId(id);
                setEditInitialTab('custom');
                setEditorOpen(true);
              }}
            />
          </Suspense>
        )}
        {enumManagerOpen && (
          <Suspense fallback={null}>
            <EnumManagerModal
              allObjects={allObjects}
              language={appSettings.language}
              onClose={() => setEnumManagerOpen(false)}
            />
          </Suspense>
        )}
        {aliasReplaceInitialStr !== null && (
          <Suspense fallback={null}>
            <AliasReplaceModal
              allObjects={allObjects}
              language={appSettings.language}
              initialOldStr={aliasReplaceInitialStr}
              onClose={() => setAliasReplaceInitialStr(null)}
            />
          </Suspense>
        )}
        {autoAliasDeviceId && (
          <Suspense fallback={null}>
            <AutoCreateAliasModal
              deviceId={autoAliasDeviceId}
              sourceIds={autoAliasSourceIds}
              allObjects={allObjects}
              existingIds={existingIds}
              language={appSettings.language}
              onClose={() => { setAutoAliasDeviceId(null); setAutoAliasSourceIds(null); }}
              onCreated={(ids) => { handleNavigateTo(ids.length === 1 ? ids : ['alias.0.*']); }}
            />
          </Suspense>
        )}
        {dropAction?.type === 'alias' && (
          <Suspense fallback={null}>
            <CreateAliasModal
              key={dropAction.sourceId + '|' + dropAction.targetPath}
              sourceId={dropAction.sourceId}
              sourceObj={allObjects[dropAction.sourceId]}
              initialAliasId={dropAction.targetPath + '.' + dropAction.sourceId.split('.').pop()}
              existingIds={existingIds}
              language={appSettings.language}
              autoConfirm={appSettings.dragDropAutoConfirmAlias}
              onClose={() => setDropAction(null)}
              onCreated={(newId) => {
                setDropAction(null);
                if (appSettings.dragDropAutoConfirmAlias) {
                  showToast(
                    isEn ? `Alias created: ${newId}` : `Alias erstellt: ${newId}`,
                    'success',
                    { label: isEn ? 'Edit' : 'Bearbeiten', onClick: () => { setSelectedId(newId); setEditorOpen(true); } }
                  );
                }
              }}
            />
          </Suspense>
        )}
        {dropAction?.type === 'move' && (
          <Suspense fallback={null}>
            <MoveDatapointModal
              key={dropAction.sourceId + '|' + dropAction.targetPath}
              sourceId={dropAction.sourceId}
              sourceObj={allObjects[dropAction.sourceId]}
              sourceState={stateValues?.[dropAction.sourceId] ?? p2StateValues?.[dropAction.sourceId]}
              initialPath={dropAction.targetPath}
              existingIds={existingIds}
              language={appSettings.language}
              autoConfirm={appSettings.dragDropAutoConfirmMove}
              onClose={() => setDropAction(null)}
              onMoved={(newId) => {
                setDropAction(null);
                if (appSettings.dragDropAutoConfirmMove) {
                  showToast(
                    isEn ? `Moved to: ${newId}` : `Verschoben nach: ${newId}`,
                    'success',
                    { label: isEn ? 'Edit' : 'Bearbeiten', onClick: () => { setSelectedId(newId); setEditorOpen(true); } }
                  );
                }
              }}
            />
          </Suspense>
        )}
        {dropAction?.type === 'copy' && (
          <Suspense fallback={null}>
            <CopyDatapointModal
              key={dropAction.sourceId + '|' + dropAction.targetPath}
              sourceId={dropAction.sourceId}
              sourceObj={allObjects[dropAction.sourceId]}
              initialNewId={dropAction.targetPath + '.' + dropAction.sourceId.split('.').pop()}
              initialName={getLocalizedName(allObjects[dropAction.sourceId]?.common?.name, appSettings.language)}
              existingIds={existingIds}
              language={appSettings.language}
              autoConfirm={appSettings.dragDropAutoConfirmMove}
              onClose={() => setDropAction(null)}
              onCreated={(newId) => {
                setDropAction(null);
                if (appSettings.dragDropAutoConfirmMove) {
                  showToast(
                    isEn ? `Copied to: ${newId}` : `Kopiert nach: ${newId}`,
                    'success',
                    { label: isEn ? 'Edit' : 'Bearbeiten', onClick: () => { setSelectedId(newId); setEditorOpen(true); } }
                  );
                }
              }}
            />
          </Suspense>
        )}
        {shortcutsOpen && (
          <Suspense fallback={null}>
            <HelpModal
              language={appSettings.language}
              onClose={() => setShortcutsOpen(false)}
            />
          </Suspense>
        )}
        {editorSurface === 'modal' && (
          <Suspense fallback={null}>
            <ObjectEditModal
              objects={allObjects}
              language={appSettings.language}
              dateFormat={appSettings.dateFormat}
              onOpenHistory={(id) => setHistoryModalId(id)}
            />
          </Suspense>
        )}
        {newDatapointInitialId !== null && (
          <Suspense fallback={null}>
            <NewDatapointModal
              onClose={() => setNewDatapointInitialId(null)}
              existingIds={existingIds}
              initialId={newDatapointInitialId}
              language={appSettings.language}
            />
          </Suspense>
        )}
        {settingsOpen && (
          <Suspense fallback={null}>
            <SettingsModal namespaceSuggestions={namespaceSuggestions} />
          </Suspense>
        )}
        {paletteOpen && (
          <Suspense fallback={null}>
            <CommandPalette
              onClose={() => setPaletteOpen(false)}
              language={appSettings.language}
              allObjectIds={Object.keys(allObjects)}
              onNavigateTo={(id) => handleNavigateTo([id])}
              onApplyPattern={(p) => handleSearch(p)}
              roomNames={roomEnums.map((r) => r.name)}
              functionNames={functionEnums.map((f) => f.name)}
              roleNames={allRoleNames}
            />
          </Suspense>
        )}
        </ErrorBoundary>

        <div ref={panelContainerRef} className="flex-1 min-h-0 flex flex-row overflow-hidden">
          {/* ── Panel 1 ── */}
          <div
            className={`flex flex-col min-w-0 overflow-hidden ${activePanelIdx === 0 && appSettings.panel2Open ? 'border-t-2 border-blue-500' : 'border-t-2 border-transparent'} ${slots.panel1}`}
            style={drawerOpen
              ? { flex: '1', order: panelOrder.panel1 }
              : appSettings.panel2Open
                ? { flex: 'none', width: `${p1Width}%`, order: panelOrder.panel1 }
                : { flex: '1', order: panelOrder.panel1 }}
            onClick={() => setActivePanelIdx(0)}
          >
            <StateList
              ref={stateListRef}
              ids={pageIds}
              onVisibleIdsChange={setVisibleIds}
              states={stateValues ?? EMPTY_STATES}
              objects={stateObjects}
              roomMap={roomMap}
              functionMap={functionMap}
              aliasMap={aliasMap}
              allObjectIds={existingIds}
              exportIds={tableIds}
              onNavigateTo={panel1OnNavigateTo}
              expandGroupsSignal={p1ExpandGroupsSeq}
              onOpenInOtherPanel={(pattern: string) => {
                if (!appSettings.panel2Open) {
                  persistSettings({ ...appSettings, panel2Open: true });
                }
                setActivePanelIdx(1);
                setP2Pattern(pattern);
              }}
              forceHideToolbarLabels={appSettings.panel2Open}
              visibleColsOverride={appSettings.panel2Open ? p1DualCols : undefined}
              onVisibleColsChange={appSettings.panel2Open ? setP1DualCols : undefined}
              historyIds={treeHistoryIds}
              smartIds={treeSmartIds}
              dragEnabled={appSettings.dragDropEnabled}
              onRowDrop={handleRowDrop}
            />
            {!appSettings.groupByPath && (
              <div className="py-2 px-1 border-t border-gray-200 dark:border-gray-700 shrink-0">
                <div className="text-center">
                  <span className="text-xs text-gray-400 dark:text-gray-500">
                    {isEn ? 'Datapoints' : 'Datenpunkte'}: <span className="text-gray-700 dark:text-gray-200">{totalCount}</span>
                    {objectsIsPartial && <span className="ml-2 text-[10px] text-blue-400 dark:text-blue-500 animate-pulse">{isEn ? 'loading…' : 'lädt…'}</span>}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* ── Divider ── */}
          {appSettings.panel2Open && !drawerOpen && (
            <div
              className="relative w-1 shrink-0 bg-gray-200 dark:bg-gray-700 hover:bg-blue-400 dark:hover:bg-blue-600 active:bg-blue-500 cursor-col-resize transition-colors select-none"
              style={{ order: panelOrder.divider }}
              onMouseDown={handleDividerMouseDown}
              onDoubleClick={() => setP1Width(50)}
            >
              <button
                type="button"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => persistSettings({ ...appSettings, panelsSwapped: !appSettings.panelsSwapped })}
                className="absolute top-2 left-1/2 z-10 flex items-center justify-center w-7 h-7 -translate-x-1/2 rounded-full bg-gray-200 dark:bg-gray-700 hover:bg-blue-400 dark:hover:bg-blue-600 text-gray-500 dark:text-gray-400 hover:text-white shadow-sm cursor-pointer transition-colors"
                title={isEn ? 'Swap panels' : 'Panels vertauschen'}
                aria-label={isEn ? 'Swap panels' : 'Panels vertauschen'}
              >
                <ArrowLeftRight size={16} />
              </button>
            </div>
          )}

          {/* ── Panel 2 ── */}
          {appSettings.panel2Open && (
            <PanelContextProvider value={panel2PanelCtx}>
              <div
                className={`flex flex-col flex-1 min-w-0 overflow-hidden ${activePanelIdx === 1 ? 'border-t-2 border-blue-500' : 'border-t-2 border-transparent'} ${slots.panel2}`}
                style={{ order: panelOrder.panel2 }}
                onClick={() => setActivePanelIdx(1)}
              >
                <StateList
                  ref={p2StateListRef}
                  ids={p2PageIds}
                  states={p2StateValues ?? EMPTY_STATES}
                  objects={p2StateObjects}
                  roomMap={roomMap}
                  functionMap={functionMap}
                  aliasMap={aliasMap}
                  allObjectIds={existingIds}
                  exportIds={p2TableIds}
                  onNavigateTo={panel2OnNavigateTo}
                  expandGroupsSignal={p2ExpandGroupsSeq}
                  onOpenInOtherPanel={(pattern: string) => {
                    setActivePanelIdx(0);
                    handleSearch(pattern);
                  }}
                  forceHideToolbarLabels
                  visibleColsOverride={p2VisibleCols}
                  onVisibleColsChange={setP2VisibleCols}
                  groupByPathOverride={p2GroupByPath}
                  onToggleGroupByPathOverride={() => setP2GroupByPath((v) => !v)}
                  historyIds={treeHistoryIds}
                  smartIds={treeSmartIds}
                  dragEnabled={appSettings.dragDropEnabled}
                  onRowDrop={handleRowDrop}
                />
                {!p2GroupByPath && (
                  <div className="py-2 px-1 border-t border-gray-200 dark:border-gray-700 shrink-0">
                    <div className="text-center">
                      <span className="text-xs text-gray-400 dark:text-gray-500">
                        {isEn ? 'Datapoints' : 'Datenpunkte'}: <span className="text-gray-700 dark:text-gray-200">{p2TableIds.length}</span>
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </PanelContextProvider>
          )}

          {editorSurface === 'drawer' && (
            <Suspense fallback={null}>
              <ObjectDrawer
                objects={allObjects}
                language={appSettings.language}
                dateFormat={appSettings.dateFormat}
                onOpenHistory={(id) => setHistoryModalId(id)}
                containerRef={panelContainerRef}
              />
            </Suspense>
          )}
        </div>
      </div>
    </Layout>
    {isRefreshing && createPortal(
      <div className="fixed inset-0 z-9997 flex items-center justify-center bg-black/40 backdrop-blur-sm">
        <div className="bg-white dark:bg-gray-900 rounded-xl shadow-2xl border border-gray-200 dark:border-gray-700 px-8 py-6 flex flex-col items-center gap-3">
          <RefreshCw size={28} className="text-blue-500 animate-spin" style={{ animationDuration: '1s' }} />
          <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">
            {isEn ? 'Refreshing data…' : 'Daten werden aktualisiert…'}
          </p>
        </div>
      </div>,
      document.body
    )}
    </>
  );
}

function ModalErrorFallback({ error, resetErrorBoundary }: { error: unknown; resetErrorBoundary: () => void }) {
  const message = error instanceof Error ? error.message : String(error);
  return (
    <Modal
      onClose={resetErrorBoundary}
      panelClassName="w-full max-w-md p-6 flex flex-col gap-4 border-red-300! dark:border-red-700!"
      titleId="modal-error-title"
    >
        <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
          <AlertTriangle size={18} />
          <h2 id="modal-error-title" className="text-sm font-semibold">Modal-Fehler</h2>
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-400 font-mono break-all">{message}</p>
        <button
          onClick={resetErrorBoundary}
          className="self-end px-4 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700"
        >
          Schließen
        </button>
    </Modal>
  );
}

function AppErrorFallback({ error, resetErrorBoundary }: { error: unknown; resetErrorBoundary: () => void }) {
  const message = error instanceof Error ? error.message : String(error);
  return (
    <div className="flex flex-col items-center justify-center h-screen gap-4 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 p-8">
      <AlertTriangle size={48} className="text-red-500" />
      <h1 className="text-xl font-semibold">Unerwarteter Fehler</h1>
      <p className="text-sm text-gray-500 dark:text-gray-400 max-w-md text-center">{message}</p>
      <button onClick={resetErrorBoundary} className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 text-sm">
        App neu laden
      </button>
    </div>
  );
}

/**
 * React commit accounting for `scripts/freeze-probe.js` — tells a slow React
 * render apart from time burnt outside React (chart libs, layout thrashing,
 * socket payload parsing). `<Profiler>` is a no-op passthrough in the production
 * React build, so this only costs anything during development.
 */
const commitStats = { commits: 0, totalMs: 0, maxMs: 0 };

function recordCommit(_id: string, _phase: unknown, actualDuration: number) {
  commitStats.commits++;
  commitStats.totalMs += actualDuration;
  if (actualDuration > commitStats.maxMs) commitStats.maxMs = actualDuration;
}

export default function App() {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: { queries: { retry: 1, staleTime: 10_000 } },
  }));

  // Diagnostics handle for the console probe (scripts/freeze-probe.js).
  // Read-only references and counters, no behaviour attached. In an effect
  // because writing to `window` is a side effect and render must stay pure.
  useEffect(() => {
    window.__OE_DEBUG__ = { queryClient, realtimeStats, commitStats };
  }, [queryClient]);

  return (
    <ErrorBoundary FallbackComponent={AppErrorFallback} onReset={() => window.location.reload()}>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <TooltipProvider delayDuration={300}>
            <ToastProvider>
              <UIContextProvider>
                <FilterContextProvider>
                  <SelectionContextProvider>
                    <CommandProvider>
                      <Profiler id="app" onRender={recordCommit}>
                        <AppContent />
                      </Profiler>
                    </CommandProvider>
                    <ToastContainer />
                    <PwaManager />
                  </SelectionContextProvider>
                </FilterContextProvider>
              </UIContextProvider>
            </ToastProvider>
          </TooltipProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
