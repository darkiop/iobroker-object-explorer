import { createContext, useContext, useState, useCallback, useMemo, useEffect, type ReactNode } from 'react';
import { DEFAULT_COLS, ALL_COLUMNS } from '../components/statelist/StateListColumns';
import type { SortKey, DateFormatSetting } from '../components/statelist/StateListColumns';
import { clearScriptUsedIdsCache, getScriptUsedIds } from '../api/iobroker';

export type UiFontSize = 'small' | 'normal' | 'large' | 'xl';
export type UiRowHeight = 'compact' | 'normal' | 'comfortable' | 'spacious';

export const ROW_HEIGHT_PX: Record<UiRowHeight, number> = {
  compact: 33,
  normal: 37,
  comfortable: 44,
  spacious: 52,
};

/** Vertical cell padding (Tailwind `py-*` equivalent) per row-height density,
 *  applied via the `--row-py` CSS var so all StateRow cells scale together. */
export const ROW_PADDING_Y: Record<UiRowHeight, string> = {
  compact: '0.375rem',
  normal: '0.5rem',
  comfortable: '0.75rem',
  spacious: '1rem',
};

/** Estimate-only pixel nudge per font-size step, added to the row-height
 *  estimate so the scrollbar stays steady when tableFontSize changes.
 *  measureElement remains the source of truth once rows are on screen. */
export const FONT_ROW_BONUS_PX: Record<UiFontSize, number> = {
  small: -2,
  normal: 0,
  large: 2,
  xl: 5,
};

export interface AppSettings {
  language: 'en' | 'de';
  dateFormat: DateFormatSetting;
  visibleCols: SortKey[];
  extraQuickFilters: string[];
  toolbarLabels: boolean;
  /** Show the wrench (expert mode) toggle in the header. Off by default. */
  showExpertButton: boolean;
  /** Show the external-link button that opens ioBroker Admin. Off by default. */
  showAdminLink: boolean;
  /** Upper bound for one state-value fetch. Only consulted when
   *  `loadOnlyVisibleStateValues` is on, as the fallback until the table
   *  virtualizer reports its actual viewport. The table itself is never paginated. */
  pageSize: number;
  tableFontSize: UiFontSize;
  treeFontSize: UiFontSize;
  /** Row height density for the StateList table. Default 'comfortable' — taller than
   *  the historic fixed 37px row, easier to read/click on dense screens. */
  rowHeight: UiRowHeight;
  treeCountMode: 'off' | 'states' | 'objects' | 'both';
  showDesc: boolean;
  groupByPath: boolean;
  treeViewMode: 'adapter' | 'path';
  adminPort: number;
  customDefaultWidths: Partial<Record<SortKey, number>>;
  customMinWidths: Partial<Record<SortKey, number>>;
  customMaxWidths: Partial<Record<SortKey, number>>;
  objectsRefreshInterval: 'off' | '30s' | '1m' | '5m' | '10m';
  includeScripts: boolean;
  shortenGroupPaths: boolean;
  showObjectIcons: boolean;
  showObjectTypeIcons: boolean;
  animateGroupExpand: boolean;
  hideAliasSubRows: boolean;
  panel2Open: boolean;
  /** Swaps which screen side Panel 1 and Panel 2 render on in dual-pane
   *  mode. Purely a visual flip — each panel keeps its own filter/search/
   *  column state, only the left/right position changes. No-op when
   *  `panel2Open` is false. */
  panelsSwapped: boolean;
  /** Realtime push transport — 'socketio' (default) connects to the `socketio` adapter
   *  (lower latency, live object/state push); 'longpolling' falls back to REST polling
   *  and is used automatically when socket.io is unreachable. */
  realtimeTransport: 'longpolling' | 'socketio';
  /** Override host:port for the socketio adapter (default guess: <restHost>:8084). */
  socketHost: string;
  /** Persisted (IndexedDB) cache for the large /objects bulk payloads (objects.all,
   *  objects.bootstrap, scripts.sources): 'off' refetches on every browser load;
   *  a number reuses the cached payload across that many loads before refetching.
   *  Whichever of [[objectsCacheReloads]] / [[objectsCacheTTL]] triggers first
   *  forces a fresh fetch (and resets the reload counter). The manual refresh
   *  button always bypasses both and fetches fresh. */
  objectsCacheReloads: 'off' | '5' | '10' | '20' | '50';
  /** Max age of the persisted objects cache before it's considered stale,
   *  regardless of [[objectsCacheReloads]] — see that field for how they combine. */
  objectsCacheTTL: 'off' | '1h' | '6h' | '24h' | '7d';
  /** When on, state values are fetched only for rows currently visible in the
   *  StateList viewport (reported by its virtualizer) instead of every matching row —
   *  cuts request size on large result sets, at the cost of a brief "loading" flicker
   *  for rows scrolled into view. Off by default: fetches values for all rows. */
  loadOnlyVisibleStateValues: boolean;
  /** When on, the unit (common.unit) is appended to the value in the Value column
   *  so the unit is visible even when the Unit column is hidden. Off by default. */
  showUnitInValue: boolean;
  /** When on, the ack indicator (green/yellow dot) is shown inside the Value column.
   *  On by default (matches the pre-toggle behaviour where the dot was always shown).
   *  Independent of the standalone Ack column. */
  showAckInValue: boolean;
  /** When on, the object-type icon is shown inside the Value column. On by default
   *  (matches the pre-toggle behaviour, previously governed by showObjectTypeIcons).
   *  Independent of both the standalone Type column and showObjectTypeIcons, which now
   *  only governs the device/channel/folder icons in the ID column. */
  showTypeInValue: boolean;
  /** When non-empty, only objects whose IDs start with one of these prefixes are fetched.
   *  Reduces data size for installs with large adapters you don't need to browse.
   *  Enums (rooms/functions) are always fetched regardless of this setting.
   *  E.g. ["alias.0.", "javascript.0."] fetches only those two namespaces. */
  includeIdPrefixes: string[];
  /** When on, StateList rows/folders and tree nodes are draggable onto any
   *  other row, folder, or tree node. Dropping a non-alias source onto the
   *  alias.0.* namespace creates an alias there; any other drop moves or
   *  copies the datapoint there instead (see `dragDropMode`). Off by
   *  default — avoids click latency from the native draggable attribute. */
  dragDropEnabled: boolean;
  /** 'move' (default) or 'copy': what a drag-and-drop that doesn't create an
   *  alias (see `dragDropEnabled`) does with the dropped datapoint.
   *  Meaningless while `dragDropEnabled` is off. */
  dragDropMode: 'move' | 'copy';
  /** When on, the Create Alias dialog opened by a drag-and-drop (not other
   *  entry points) submits itself immediately with its auto-picked defaults
   *  instead of waiting for confirmation. Falls back to showing the dialog,
   *  pre-filled with the error, if those defaults turn out to be invalid
   *  (duplicate id, missing name) or the create request fails. Only applies
   *  to the alias-creation branch of drag & drop — see
   *  `dragDropAutoConfirmMove` for the move/copy branch. Meaningless while
   *  `dragDropEnabled` is off. Off by default. */
  dragDropAutoConfirmAlias: boolean;
  /** Same auto-confirm behavior as `dragDropAutoConfirmAlias`, but for the
   *  move/copy branch of drag & drop (`dragDropMode`) — submits the Move or
   *  Copy dialog's auto-picked defaults immediately, falling back to the
   *  visible form pre-filled with the error on failure. Meaningless while
   *  `dragDropEnabled` is off. Off by default. */
  dragDropAutoConfirmMove: boolean;
  /** Width of the object drawer in percent of the panel area. Written on
   *  mouseup only — persisting on every mousemove would hammer localStorage. */
  drawerWidth: number;
  /** When on, the object editor opens as a full-screen dialog (the pre-drawer
   *  behavior) instead of the resizable right-hand column. Off by default. */
  editorAsModal: boolean;
  /** When on, every destructive database action (delete-all, 3-month purge,
   *  dedupe, orphan delete) downloads a JSON dump of the affected rows first and
   *  aborts the delete if that export fails. On by default. */
  dbBackupBeforeDelete: boolean;
  /** When on, deleted objects and deleted history rows are kept in an IndexedDB
   *  trash bin so they can be restored from the TrashModal. On by default. */
  trashEnabled: boolean;
  /** Trash entries older than this are dropped on app start and after every
   *  write. */
  trashRetentionDays: number;
  /** Upper bound for the summed payload size of all trash entries. */
  trashMaxMB: number;
  /** When on, the DB modals (DbOverviewModal, DpValuesModal) show the red
   *  "acts directly on the database" banner. On by default; the banner's X
   *  turns it off permanently, the settings toggle brings it back. */
  showDbWarning: boolean;
  /** When on, the search pattern defaults to `alias.0.*` on first load (no saved
   *  filter state yet). On by default. Turn off to start with `*` instead. */
  defaultAliasFilterOnStartup: boolean;
}

const PAGE_SIZE_OPTIONS = [200, 500, 1000, 3000];
const LS_APP_SETTINGS = 'iobroker-app-settings';
const LS_EXPERT_MODE = 'iobroker-expert-mode';
export const DEFAULT_QUICK_PATTERNS = ['alias.0.*', 'javascript.0.*', '0_userdata.0.*'] as const;

export function getDefaultAppSettings(): AppSettings {
  return {
    language: 'en',
    dateFormat: 'de',
    visibleCols: DEFAULT_COLS,
    extraQuickFilters: [],
    toolbarLabels: true,
    showExpertButton: false,
    showAdminLink: false,
    pageSize: 200,
    tableFontSize: 'normal',
    treeFontSize: 'normal',
    rowHeight: 'comfortable',
    treeCountMode: 'objects',
    showDesc: true,
    groupByPath: true,
    treeViewMode: 'adapter',
    adminPort: 8081,
    customDefaultWidths: {},
    customMinWidths: {},
    customMaxWidths: {},
    objectsRefreshInterval: 'off',
    includeScripts: false,
    shortenGroupPaths: true,
    showObjectIcons: false,
    showObjectTypeIcons: true,
    animateGroupExpand: false,
    hideAliasSubRows: false,
    panel2Open: false,
    panelsSwapped: false,
    realtimeTransport: 'socketio',
    socketHost: '',
    objectsCacheReloads: '10',
    objectsCacheTTL: '24h',
    loadOnlyVisibleStateValues: false,
    showUnitInValue: true,
    showAckInValue: true,
    showTypeInValue: true,
    includeIdPrefixes: [],
    dragDropEnabled: false,
    dragDropMode: 'move',
    dragDropAutoConfirmAlias: false,
    dragDropAutoConfirmMove: false,
    drawerWidth: DRAWER_WIDTH_DEFAULT,
    editorAsModal: false,
    dbBackupBeforeDelete: true,
    trashEnabled: true,
    trashRetentionDays: 30,
    trashMaxMB: 200,
    showDbWarning: true,
    defaultAliasFilterOnStartup: true,
  };
}

export function normalizeQuickPattern(input: string): string {
  let v = input.trim();
  if (!v) return '';
  if (!v.endsWith('*')) v = `${v.replace(/\.+$/, '')}.*`;
  if (v.endsWith('*') && !v.endsWith('.*')) v = `${v.replace(/\*+$/, '')}.*`;
  return v;
}

export function parseColWidthMap(raw: unknown): Partial<Record<SortKey, number>> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw as Record<string, unknown>)
      .filter(([k, v]) => ALL_COLUMNS.some((c) => c.key === k) && typeof v === 'number' && (v as number) > 0)
      .map(([k, v]) => [k, v as number])
  ) as Partial<Record<SortKey, number>>;
}

/** Whole positive number or the fallback — a stored 0, NaN or garbage would turn
 *  the trash limits into "keep nothing". */
function positiveIntOr(raw: unknown, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : fallback;
}

export const DRAWER_WIDTH_MIN = 25;
export const DRAWER_WIDTH_MAX = 70;
export const DRAWER_WIDTH_DEFAULT = 40;

export function clampDrawerWidth(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return DRAWER_WIDTH_DEFAULT;
  const clamped = Math.min(DRAWER_WIDTH_MAX, Math.max(DRAWER_WIDTH_MIN, raw));
  // One decimal keeps drag smooth (~1.4 px steps at 1400 px) without writing
  // a 15-digit float into localStorage.
  return Math.round(clamped * 10) / 10;
}

export function loadAppSettings(): AppSettings {
  const fallback = getDefaultAppSettings();
  try {
    const raw = localStorage.getItem(LS_APP_SETTINGS);
    if (!raw) return fallback;
    const unknown: unknown = JSON.parse(raw);
    if (typeof unknown !== 'object' || unknown === null) return fallback;
    const parsed = unknown as Partial<AppSettings>;
    const validLanguage = parsed.language === 'de' || parsed.language === 'en' ? parsed.language : 'en';
    const validCols = Array.isArray(parsed.visibleCols)
      ? parsed.visibleCols.filter((k): k is SortKey => ALL_COLUMNS.some((c) => c.key === k))
      : [];
    if (validCols.length > 0 && !validCols.includes('scripts')) {
      const aliasIdx = validCols.indexOf('alias');
      if (aliasIdx >= 0) validCols.splice(aliasIdx + 1, 0, 'scripts');
      else validCols.push('scripts');
    }
    if (validCols.length > 0 && !validCols.includes('custom')) {
      const historyIdx = validCols.indexOf('history');
      if (historyIdx >= 0) validCols.splice(historyIdx + 1, 0, 'custom');
      else validCols.push('custom');
    }
    const validDate = parsed.dateFormat === 'de' || parsed.dateFormat === 'us' || parsed.dateFormat === 'iso' ? parsed.dateFormat : 'de';
    const validExtra = Array.isArray(parsed.extraQuickFilters)
      ? parsed.extraQuickFilters.filter((x): x is string => typeof x === 'string').map(normalizeQuickPattern).filter(Boolean)
      : [];
    const parsedPageSize = typeof parsed.pageSize === 'number' && PAGE_SIZE_OPTIONS.includes(parsed.pageSize) ? parsed.pageSize : 200;
    const validFontSizes = ['small', 'normal', 'large', 'xl'] as const;
    const tableFontSize = validFontSizes.includes(parsed.tableFontSize as UiFontSize) ? parsed.tableFontSize as UiFontSize : 'normal';
    const treeFontSize  = validFontSizes.includes(parsed.treeFontSize  as UiFontSize) ? parsed.treeFontSize  as UiFontSize : 'normal';
    const validRowHeights = ['compact', 'normal', 'comfortable', 'spacious'] as const;
    const rowHeight = validRowHeights.includes(parsed.rowHeight as UiRowHeight) ? parsed.rowHeight as UiRowHeight : 'comfortable';
    return {
      language: validLanguage,
      dateFormat: validDate,
      visibleCols: validCols.length > 0 ? validCols : DEFAULT_COLS,
      extraQuickFilters: [...new Set(validExtra.filter((p) => !DEFAULT_QUICK_PATTERNS.includes(p as typeof DEFAULT_QUICK_PATTERNS[number])))],
      toolbarLabels: parsed.toolbarLabels !== false,
      showExpertButton: parsed.showExpertButton === true,
      showAdminLink: parsed.showAdminLink === true,
      pageSize: parsedPageSize,
      tableFontSize,
      treeFontSize,
      rowHeight,
      treeCountMode: (['off','states','objects','both'] as const).includes(parsed.treeCountMode as 'off'|'states'|'objects'|'both') ? parsed.treeCountMode as 'off'|'states'|'objects'|'both' : ((parsed as Record<string,unknown>).treeShowCount === false ? 'off' : 'objects'),
      showDesc: parsed.showDesc !== false,
      groupByPath: parsed.groupByPath !== false,
      treeViewMode: parsed.treeViewMode === 'path' ? 'path' : 'adapter',
      adminPort: typeof parsed.adminPort === 'number' && parsed.adminPort > 0 && parsed.adminPort <= 65535 ? parsed.adminPort : 8081,
      customDefaultWidths: parseColWidthMap(parsed.customDefaultWidths),
      customMinWidths: parseColWidthMap(parsed.customMinWidths),
      customMaxWidths: parseColWidthMap(parsed.customMaxWidths),
      objectsRefreshInterval: (['off','30s','1m','5m','10m'] as const).includes(parsed.objectsRefreshInterval as 'off'|'30s'|'1m'|'5m'|'10m') ? parsed.objectsRefreshInterval as 'off'|'30s'|'1m'|'5m'|'10m' : 'off',
      includeScripts: parsed.includeScripts === true,
      shortenGroupPaths: parsed.shortenGroupPaths !== false,
      showObjectIcons: parsed.showObjectIcons === true,
      showObjectTypeIcons: parsed.showObjectTypeIcons !== false,
      animateGroupExpand: parsed.animateGroupExpand === true,
      hideAliasSubRows: parsed.hideAliasSubRows === true,
      panel2Open: parsed.panel2Open === true,
      panelsSwapped: parsed.panelsSwapped === true,
      realtimeTransport: parsed.realtimeTransport === 'longpolling' ? 'longpolling' : 'socketio',
      socketHost: typeof parsed.socketHost === 'string' ? parsed.socketHost.trim() : '',
      objectsCacheReloads: (['off','5','10','20','50'] as const).includes(parsed.objectsCacheReloads as 'off'|'5'|'10'|'20'|'50') ? parsed.objectsCacheReloads as 'off'|'5'|'10'|'20'|'50' : '10',
      objectsCacheTTL: (['off','1h','6h','24h','7d'] as const).includes(parsed.objectsCacheTTL as 'off'|'1h'|'6h'|'24h'|'7d') ? parsed.objectsCacheTTL as 'off'|'1h'|'6h'|'24h'|'7d' : '24h',
      loadOnlyVisibleStateValues: parsed.loadOnlyVisibleStateValues === true,
      showUnitInValue: parsed.showUnitInValue !== false,
      showAckInValue: parsed.showAckInValue !== false,
      showTypeInValue: parsed.showTypeInValue !== false,
      includeIdPrefixes: Array.isArray(parsed.includeIdPrefixes)
        ? parsed.includeIdPrefixes.filter((x): x is string => typeof x === 'string' && x.length > 0)
        : [],
      dragDropEnabled: parsed.dragDropEnabled === true,
      dragDropMode: parsed.dragDropMode === 'copy' ? 'copy' : 'move',
      dragDropAutoConfirmAlias: parsed.dragDropAutoConfirmAlias === true,
      dragDropAutoConfirmMove: parsed.dragDropAutoConfirmMove === true,
      drawerWidth: clampDrawerWidth(parsed.drawerWidth),
      editorAsModal: parsed.editorAsModal === true,
      // Default on: an absent key (settings saved before this feature existed)
      // must mean "backup enabled", so `!== false` rather than `=== true`.
      dbBackupBeforeDelete: parsed.dbBackupBeforeDelete !== false,
      trashEnabled: parsed.trashEnabled !== false,
      trashRetentionDays: positiveIntOr(parsed.trashRetentionDays, 30),
      trashMaxMB: positiveIntOr(parsed.trashMaxMB, 200),
      showDbWarning: parsed.showDbWarning !== false,
      defaultAliasFilterOnStartup: parsed.defaultAliasFilterOnStartup !== false,
    };
  } catch { return fallback; }
}

// ── Stable context: appSettings, expertMode, script state ────────────────────
// Only changes when settings or script data actually change.
// StateList and StateTree subscribe here — they do NOT re-render when modals open.
export interface AppSettingsContextValue {
  appSettings: AppSettings;
  expertMode: boolean;
  scriptUsedIds: Set<string> | null;
  scriptLastUpdated: number | undefined;
  scriptsFetching: boolean;
  confirmScriptRefresh: boolean;
  setAppSettings: React.Dispatch<React.SetStateAction<AppSettings>>;
  setExpertMode: React.Dispatch<React.SetStateAction<boolean>>;
  setScriptUsedIds: React.Dispatch<React.SetStateAction<Set<string> | null>>;
  setScriptLastUpdated: React.Dispatch<React.SetStateAction<number | undefined>>;
  setScriptsFetching: React.Dispatch<React.SetStateAction<boolean>>;
  setConfirmScriptRefresh: React.Dispatch<React.SetStateAction<boolean>>;
  persistSettings: (next: AppSettings) => void;
  handleLanguageChange: (language: 'en' | 'de') => void;
  handleToggleExpertMode: () => void;
  handleToggleToolbarLabels: () => void;
  handleToggleGroupByPath: () => void;
  handleSetDrawerWidth: (width: number) => void;
  handleScriptRefreshConfirmed: (allObjectKeys: string[]) => Promise<void>;
}

// ── Volatile context: modal open/close state ─────────────────────────────────
// Changes on every settings/shortcuts open or close.
// Components that only need AppSettingsContext are shielded from these re-renders.
export interface UIOverlayContextValue {
  settingsOpen: boolean;
  shortcutsOpen: boolean;
  paletteOpen: boolean;
  setSettingsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setShortcutsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setPaletteOpen: React.Dispatch<React.SetStateAction<boolean>>;
  openSettings: () => void;
}

const AppSettingsCtx = createContext<AppSettingsContextValue | null>(null);
const UIOverlayCtx = createContext<UIOverlayContextValue | null>(null);

export function useAppSettingsContext(): AppSettingsContextValue {
  const ctx = useContext(AppSettingsCtx);
  if (!ctx) throw new Error('useAppSettingsContext must be used inside UIContextProvider');
  return ctx;
}

export function useUIOverlayContext(): UIOverlayContextValue {
  const ctx = useContext(UIOverlayCtx);
  if (!ctx) throw new Error('useUIOverlayContext must be used inside UIContextProvider');
  return ctx;
}

/** Convenience hook that merges both contexts — for components that need everything. */
export function useUIContext(): AppSettingsContextValue & UIOverlayContextValue {
  return { ...useAppSettingsContext(), ...useUIOverlayContext() };
}

export function UIContextProvider({ children }: { children: ReactNode }) {
  const [appSettings, setAppSettings] = useState<AppSettings>(() => loadAppSettings());
  const [expertMode, setExpertMode] = useState<boolean>(() => localStorage.getItem(LS_EXPERT_MODE) === 'true');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [scriptUsedIds, setScriptUsedIds] = useState<Set<string> | null>(() => {
    const ts = localStorage.getItem('iob-script-used-ids-ts');
    if (ts && Date.now() - parseInt(ts) < 60 * 60 * 1000) {
      const raw = localStorage.getItem('iob-script-used-ids-v1');
      if (raw) { try { return new Set<string>(JSON.parse(raw)); } catch { /* ignore */ } }
    }
    return null;
  });
  const [scriptLastUpdated, setScriptLastUpdated] = useState<number | undefined>(() => {
    const ts = localStorage.getItem('iob-script-used-ids-ts');
    const n = ts ? parseInt(ts) : NaN;
    return Number.isFinite(n) ? n : undefined;
  });
  const [scriptsFetching, setScriptsFetching] = useState(false);
  const [confirmScriptRefresh, setConfirmScriptRefresh] = useState(false);

  const openSettings = useCallback(() => setSettingsOpen(true), []);

  // Stamp the font-size settings on <html> so the CSS ladder in styles/table.css
  // reaches even the Editable-cell dropdowns, which portal onto document.body and
  // so escape any cascade rooted at the StateList scroll container.
  useEffect(() => {
    document.documentElement.setAttribute('data-table-fontsize', appSettings.tableFontSize);
    document.documentElement.setAttribute('data-tree-fontsize', appSettings.treeFontSize);
  }, [appSettings.tableFontSize, appSettings.treeFontSize]);

  const persistSettings = useCallback((next: AppSettings) => {
    setAppSettings(next);
    localStorage.setItem(LS_APP_SETTINGS, JSON.stringify(next));
  }, []);

  const handleLanguageChange = useCallback((language: 'en' | 'de') => {
    document.documentElement.lang = language;
    setAppSettings((prev) => {
      if (prev.language === language) return prev;
      const next = { ...prev, language };
      localStorage.setItem(LS_APP_SETTINGS, JSON.stringify(next));
      return next;
    });
  }, []);

  const handleToggleExpertMode = useCallback(() => {
    setExpertMode((prev) => {
      const next = !prev;
      localStorage.setItem(LS_EXPERT_MODE, String(next));
      return next;
    });
  }, []);

  const handleToggleToolbarLabels = useCallback(() => {
    setAppSettings((prev) => {
      const next = { ...prev, toolbarLabels: !prev.toolbarLabels };
      localStorage.setItem(LS_APP_SETTINGS, JSON.stringify(next));
      return next;
    });
  }, []);

  const handleToggleGroupByPath = useCallback(() => {
    setAppSettings((prev) => {
      const next = { ...prev, groupByPath: !prev.groupByPath };
      localStorage.setItem(LS_APP_SETTINGS, JSON.stringify(next));
      return next;
    });
  }, []);

  const handleSetDrawerWidth = useCallback((width: number) => {
    setAppSettings((prev) => {
      const next = { ...prev, drawerWidth: clampDrawerWidth(width) };
      localStorage.setItem(LS_APP_SETTINGS, JSON.stringify(next));
      return next;
    });
  }, []);

  const handleScriptRefreshConfirmed = useCallback(async (allObjectKeys: string[]) => {
    setConfirmScriptRefresh(false);
    setScriptsFetching(true);
    try {
      clearScriptUsedIdsCache();
      const result = await getScriptUsedIds(allObjectKeys, true);
      setScriptUsedIds(result);
      setScriptLastUpdated(Date.now());
    } finally {
      setScriptsFetching(false);
    }
  }, []);

  // Stable value — identity only changes when settings/script data change, NOT when modals open.
  const appSettingsValue = useMemo<AppSettingsContextValue>(() => ({
    appSettings, expertMode, scriptUsedIds, scriptLastUpdated, scriptsFetching, confirmScriptRefresh,
    setAppSettings, setExpertMode, setScriptUsedIds, setScriptLastUpdated, setScriptsFetching, setConfirmScriptRefresh,
    persistSettings, handleLanguageChange, handleToggleExpertMode, handleToggleToolbarLabels,
    handleToggleGroupByPath, handleSetDrawerWidth, handleScriptRefreshConfirmed,
  }), [
    appSettings, expertMode, scriptUsedIds, scriptLastUpdated, scriptsFetching, confirmScriptRefresh,
    persistSettings, handleLanguageChange, handleToggleExpertMode, handleToggleToolbarLabels,
    handleToggleGroupByPath, handleSetDrawerWidth, handleScriptRefreshConfirmed,
  ]);

  // Volatile value — changes on every modal open/close.
  const overlayValue = useMemo<UIOverlayContextValue>(() => ({
    settingsOpen, shortcutsOpen, paletteOpen, setSettingsOpen, setShortcutsOpen, setPaletteOpen, openSettings,
  }), [settingsOpen, shortcutsOpen, paletteOpen, openSettings]);

  return (
    <AppSettingsCtx.Provider value={appSettingsValue}>
      <UIOverlayCtx.Provider value={overlayValue}>
        {children}
      </UIOverlayCtx.Provider>
    </AppSettingsCtx.Provider>
  );
}
