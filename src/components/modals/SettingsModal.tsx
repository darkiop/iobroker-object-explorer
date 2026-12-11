import { useState, useCallback } from 'react';
import LanguageDropdown from '../LanguageDropdown';
import { X, ChevronDown, Check, Loader2, AlertCircle, Trash2, ExternalLink, Plus, Pencil, Server } from 'lucide-react';
import type { DateFormatSetting } from '../statelist/StateListColumns';
import { ALL_COLUMNS, DEFAULT_COLS, getColumnLabel, CONFIGURABLE_WIDTH_COLS, BUILTIN_DEFAULT_WIDTHS, BUILTIN_MIN_WIDTHS, BUILTIN_MAX_WIDTHS } from '../statelist/StateListColumns';
import { useAppSettingsContext, useUIOverlayContext, DEFAULT_QUICK_PATTERNS, getDefaultAppSettings, normalizeQuickPattern } from '../../context/UIContext';
import { useCommands } from '../../context/CommandContext';
import type { AppSettings, UiFontSize, UiRowHeight } from '../../context/UIContext';
import { useFilterContext } from '../../context/FilterContext';
import { clearObjectsCache, getConnections, setConnections, getActiveConnectionId, switchToConnection } from '../../api/iobroker';
import type { SavedConnection } from '../../api/iobroker';
import io from 'socket.io-client';
import { getSocketUrl } from '../../hooks/useSocketIO';
import { useTheme, DEFAULT_THEME } from '../../context/ThemeContext';
import type { Theme } from '../../context/ThemeContext';
import Modal from '../ui/Modal';

const PAGE_SIZE_OPTIONS = [200, 500, 1000, 3000];

const DATE_FORMAT_OPTIONS: { value: DateFormatSetting; label: string }[] = [
  { value: 'de', label: 'DD.MM.YYYY HH:mm:ss' },
  { value: 'us', label: 'MM/DD/YYYY HH:mm:ss' },
  { value: 'iso', label: 'YYYY-MM-DD HH:mm:ss' },
];

function DateFormatDropdown({ value, onChange }: { value: DateFormatSetting; onChange: (next: DateFormatSetting) => void }) {
  const [open, setOpen] = useState(false);
  const selected = DATE_FORMAT_OPTIONS.find((opt) => opt.value === value) ?? DATE_FORMAT_OPTIONS[0];

  return (
    <div className="relative w-full">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full h-8 px-2.5 text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700/80 transition-colors inline-flex items-center justify-between"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="font-mono">{selected.label}</span>
        <ChevronDown size={14} className={`text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute left-0 mt-1 z-50 w-full rounded border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 shadow-lg overflow-hidden">
          {DATE_FORMAT_OPTIONS.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => { onChange(opt.value); setOpen(false); }}
                className={`w-full px-2.5 py-1.5 text-left text-xs flex items-center justify-between transition-colors ${
                  active
                    ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                    : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                }`}
              >
                <span className="font-mono">{opt.label}</span>
                {active && <Check size={12} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function initDraftFromSettings(appSettings: AppSettings): AppSettings {
  return { ...appSettings };
}

export default function SettingsModal({ namespaceSuggestions = [] }: { namespaceSuggestions?: string[] }) {
  const { appSettings, persistSettings, handleLanguageChange } = useAppSettingsContext();
  const { theme, setTheme } = useTheme();
  const { setSettingsOpen } = useUIOverlayContext();
  const { setQuickPatterns } = useFilterContext();
  const { findCommand, dispatch } = useCommands();
  const onClose = () => setSettingsOpen(false);
  // Reset lives in the focused StateList (it owns the column state). Close
  // Settings first so its own confirm dialog is not hidden behind this modal.
  const resetLsCmd = findCommand('reset-ls');
  const handleResetLs = () => { setSettingsOpen(false); if (resetLsCmd) dispatch(resetLsCmd); };

  const [settingsTab, setSettingsTab] = useState<'connections' | 'general' | 'dragdrop' | 'columns' | 'statetree' | 'database' | 'filters' | 'namespaces'>('connections');
  const [settingsDraft, setSettingsDraft] = useState<AppSettings>(() => initDraftFromSettings(appSettings));
  const [newQuickFilter, setNewQuickFilter] = useState('');
  const [newStripPrefix, setNewStripPrefix] = useState('');
  const [connections, setConnectionsState] = useState<SavedConnection[]>(() => getConnections());
  const [activeConnId] = useState<string | null>(() => getActiveConnectionId());
  const [switchingConnId, setSwitchingConnId] = useState<string | null>(null);

  // Per-connection inline edit form
  type EditingConnForm = {
    id: string; name: string; host: string;
    socketHost: string; realtimeTransport: 'longpolling' | 'socketio'; adminPort: number;
  };
  const [editingConn, setEditingConn] = useState<EditingConnForm | null>(null);
  const [originalEditingConn, setOriginalEditingConn] = useState<EditingConnForm | null>(null);
  const [connHostTesting, setConnHostTesting] = useState(false);
  const [connHostTestResult, setConnHostTestResult] = useState<'ok' | 'error' | null>(null);
  const [connHostTestError, setConnHostTestError] = useState<string | null>(null);
  const [connSioTesting, setConnSioTesting] = useState(false);
  const [connSioTestResult, setConnSioTestResult] = useState<'ok' | 'error' | null>(null);
  const [connSioTestError, setConnSioTestError] = useState<string | null>(null);
  const [newConnName, setNewConnName] = useState('');
  const [newConnHost, setNewConnHost] = useState('');

  const isEn = appSettings.language === 'en';
  const defaults = getDefaultAppSettings();

  const applySettings = useCallback((next: AppSettings) => {
    persistSettings(next);
    const allowed = new Set([...DEFAULT_QUICK_PATTERNS, ...next.extraQuickFilters]);
    setQuickPatterns((prev) => new Set([...prev].filter((p) => allowed.has(p))));
    setSettingsOpen(false);
  }, [persistSettings, setQuickPatterns, setSettingsOpen]);

  const saveSettings = useCallback(() => {
    let nextCols = settingsDraft.visibleCols.filter((k) => ALL_COLUMNS.some((c) => c.key === k));
    if (settingsDraft.showUnitInValue) nextCols = nextCols.filter((k) => k !== 'unit');
    const normalizedExtra = [...new Set(settingsDraft.extraQuickFilters.map(normalizeQuickPattern).filter(Boolean))]
      .filter((p) => !DEFAULT_QUICK_PATTERNS.includes(p as typeof DEFAULT_QUICK_PATTERNS[number]));
    const validPageSize = PAGE_SIZE_OPTIONS.includes(settingsDraft.pageSize) ? settingsDraft.pageSize : 1000;
    const next: AppSettings = {
      language: settingsDraft.language,
      dateFormat: settingsDraft.dateFormat,
      visibleCols: nextCols.length > 0 ? nextCols : DEFAULT_COLS,
      extraQuickFilters: normalizedExtra,
      toolbarLabels: settingsDraft.toolbarLabels,
      showExpertButton: settingsDraft.showExpertButton,
      showAdminLink: settingsDraft.showAdminLink,
      pageSize: validPageSize,
      tableFontSize: settingsDraft.tableFontSize,
      treeFontSize: settingsDraft.treeFontSize,
      rowHeight: settingsDraft.rowHeight,
      treeCountMode: settingsDraft.treeCountMode,
      showDesc: settingsDraft.showDesc,
      customDefaultWidths: settingsDraft.customDefaultWidths,
      customMinWidths: settingsDraft.customMinWidths,
      customMaxWidths: settingsDraft.customMaxWidths,
      groupByPath: settingsDraft.groupByPath,
      treeViewMode: settingsDraft.treeViewMode,
      adminPort: settingsDraft.adminPort,
      objectsRefreshInterval: settingsDraft.objectsRefreshInterval,
      objectsCacheReloads: settingsDraft.objectsCacheReloads,
      objectsCacheTTL: settingsDraft.objectsCacheTTL,
      loadOnlyVisibleStateValues: settingsDraft.loadOnlyVisibleStateValues,
      includeScripts: settingsDraft.includeScripts,
      showObjectIcons: settingsDraft.showObjectIcons,
      showObjectTypeIcons: settingsDraft.showObjectTypeIcons,
      animateGroupExpand: settingsDraft.animateGroupExpand,
      hideAliasSubRows: settingsDraft.hideAliasSubRows ?? false,
      shortenGroupPaths: settingsDraft.shortenGroupPaths,
      panel2Open: settingsDraft.panel2Open,
      realtimeTransport: settingsDraft.realtimeTransport,
      socketHost: settingsDraft.socketHost.trim(),
      showUnitInValue: settingsDraft.showUnitInValue ?? false,
      showAckInValue: settingsDraft.showAckInValue ?? true,
      showTypeInValue: settingsDraft.showTypeInValue ?? true,
      includeIdPrefixes: settingsDraft.includeIdPrefixes ?? [],
      dragDropEnabled: settingsDraft.dragDropEnabled ?? false,
      dragDropMode: settingsDraft.dragDropMode ?? 'move',
      dragDropAutoConfirmAlias: settingsDraft.dragDropAutoConfirmAlias ?? false,
      dragDropAutoConfirmMove: settingsDraft.dragDropAutoConfirmMove ?? false,
      drawerWidth: appSettings.drawerWidth,
      panelsSwapped: appSettings.panelsSwapped,
      editorAsModal: settingsDraft.editorAsModal,
      dbBackupBeforeDelete: settingsDraft.dbBackupBeforeDelete ?? true,
      trashEnabled: settingsDraft.trashEnabled ?? true,
      trashRetentionDays: settingsDraft.trashRetentionDays ?? 30,
      trashMaxMB: settingsDraft.trashMaxMB ?? 200,
      showDbWarning: settingsDraft.showDbWarning ?? true,
      defaultAliasFilterOnStartup: settingsDraft.defaultAliasFilterOnStartup ?? true,
    };
    applySettings(next);
  }, [settingsDraft, applySettings, appSettings.drawerWidth, appSettings.panelsSwapped]);

  const handleLanguageChangeDraft = useCallback((language: 'en' | 'de') => {
    handleLanguageChange(language);
    setSettingsDraft((prev) => ({ ...prev, language }));
  }, [handleLanguageChange]);

  const addExtraQuickFilter = useCallback(() => {
    const normalized = normalizeQuickPattern(newQuickFilter);
    if (!normalized) return;
    if (DEFAULT_QUICK_PATTERNS.includes(normalized as typeof DEFAULT_QUICK_PATTERNS[number])) {
      setNewQuickFilter('');
      return;
    }
    setSettingsDraft((prev) => ({
      ...prev,
      extraQuickFilters: prev.extraQuickFilters.includes(normalized)
        ? prev.extraQuickFilters
        : [...prev.extraQuickFilters, normalized],
    }));
    setNewQuickFilter('');
  }, [newQuickFilter]);

  const addStripPrefix = useCallback((directVal?: string) => {
    let val = (directVal ?? newStripPrefix).trim();
    if (!val) return;
    if (!val.endsWith('.')) val = `${val}.`;
    setSettingsDraft((prev) => ({
      ...prev,
      includeIdPrefixes: (prev.includeIdPrefixes ?? []).includes(val)
        ? prev.includeIdPrefixes
        : [...(prev.includeIdPrefixes ?? []), val],
    }));
    setNewStripPrefix('');
  }, [newStripPrefix]);

  const testConnSocketConnection = useCallback(() => {
    if (connSioTesting || !editingConn) return;
    setConnSioTesting(true);
    setConnSioTestResult(null);
    setConnSioTestError(null);
    const url = window.__CONFIG__?.ioBrokerHost
      ? getSocketUrl()
      : getSocketUrl(editingConn.socketHost);
    const socket = io(url, { transports: ['websocket', 'polling'], reconnection: false, timeout: 5_000, forceNew: true });
    let settled = false;
    const finish = (ok: boolean, err?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.removeAllListeners();
      socket.disconnect();
      setConnSioTesting(false);
      setConnSioTestResult(ok ? 'ok' : 'error');
      setConnSioTestError(ok ? null : err ?? (isEn ? 'Connection failed' : 'Verbindung fehlgeschlagen'));
    };
    const timer = setTimeout(() => finish(false, isEn ? 'Timed out' : 'Zeitüberschreitung'), 6_000);
    socket.on('connect', () => finish(true));
    socket.on('connect_error', (err: { message?: string } | Error) =>
      finish(false, err?.message || (isEn ? 'Connection failed' : 'Verbindung fehlgeschlagen'))
    );
  }, [connSioTesting, editingConn, isEn]);

  const resetSettingsToDefault = useCallback(() => {
    const defaults = getDefaultAppSettings();
    setSettingsDraft(defaults);
    applySettings(defaults);
  }, [applySettings]);

  return (
    <Modal
      onClose={onClose}
      panelClassName="w-full max-w-4xl"
      titleId="settings-title"
    >
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-700">
          <h3 id="settings-title" className="text-sm font-semibold text-gray-800 dark:text-gray-100">{isEn ? 'Settings' : 'Einstellungen'}</h3>
          <button onClick={onClose} className="p-1 rounded text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700">
            <X size={14} />
          </button>
        </div>
        {/* Tab bar */}
        <div className="flex border-b border-gray-200 dark:border-gray-700 px-4">
          {(['connections', 'general', 'dragdrop', 'columns', 'statetree', 'database', 'filters', 'namespaces'] as const).map((tab) => {
            const label = {
              connections: isEn ? 'Connections'   : 'Verbindungen',
              general:     isEn ? 'General'       : 'Allgemein',
              dragdrop:    isEn ? 'Drag & Drop'   : 'Drag & Drop',
              columns:     isEn ? 'StateList'     : 'StateList',
              statetree:   isEn ? 'StateTree'     : 'StateTree',
              database:    isEn ? 'Database'      : 'Datenbank',
              filters:     isEn ? 'Quick Search'  : 'Schnellsuche',
              namespaces:  isEn ? 'Namespaces'    : 'Namespaces',
            }[tab];
            return (
              <button
                key={tab}
                onClick={() => setSettingsTab(tab)}
                className={`px-3 py-2 text-xs font-medium border-b-2 -mb-px transition-colors ${
                  settingsTab === tab
                    ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                    : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
        <div className="p-4 flex flex-col gap-4 h-[80vh] overflow-y-auto">
          {/* Tab: Allgemein */}
          {settingsTab === 'general' && (
            <div className="flex flex-col gap-5">

              {/* ── Appearance ── */}
              <div className="flex flex-col gap-3">
                <SettingsGroupLabel isEn={isEn} en="Appearance" de="Erscheinungsbild" />
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? 'Theme' : 'Farbschema'}</span>
                  <div className="flex gap-2">
                    {([
                      { value: 'catppuccin-mocha',     labelEn: 'Catppuccin Mocha',     labelDe: 'Catppuccin Mocha',     preview: 'bg-[#1e1e2e] border-[#45475a] text-[#cdd6f4]' },
                      { value: 'catppuccin-macchiato', labelEn: 'Catppuccin Macchiato', labelDe: 'Catppuccin Macchiato', preview: 'bg-[#24273a] border-[#494d64] text-[#cad3f5]' },
                      { value: 'catppuccin-frappe',    labelEn: 'Catppuccin Frappé',    labelDe: 'Catppuccin Frappé',    preview: 'bg-[#303446] border-[#51576d] text-[#c6d0f5]' },
                      { value: 'light',                labelEn: 'Light',                labelDe: 'Hell',                 preview: 'bg-white border-gray-300 text-gray-800' },
                      { value: 'dark',                 labelEn: 'Dark',                 labelDe: 'Dunkel',               preview: 'bg-gray-800 border-gray-600 text-gray-100' },
                      { value: 'abyss',                labelEn: 'Abyss',                labelDe: 'Abyss',                preview: 'bg-black border-[#2a2a2a] text-[#f0f0f0]' },
                      { value: 'abyss-pro',            labelEn: 'Abyss Pro',            labelDe: 'Abyss Pro',            preview: 'bg-[#070b12] border-[#223042] text-[#e6edf7]' },
                    ] as { value: Theme; labelEn: string; labelDe: string; preview: string }[]).map(({ value, labelEn, labelDe, preview }) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setTheme(value)}
                        className={`relative flex-1 flex flex-col items-center gap-1.5 py-2 px-3 rounded border-2 transition-colors ${
                          theme === value
                            ? 'border-blue-500 ring-1 ring-blue-400/50'
                            : 'border-gray-200 dark:border-gray-700 hover:border-gray-400 dark:hover:border-gray-500'
                        }`}
                      >
                        <span className={`w-full h-6 rounded text-[10px] flex items-center justify-center font-medium border ${preview}`}>Aa</span>
                        <span className="text-xs text-gray-700 dark:text-gray-300">{isEn ? labelEn : labelDe}</span>
                        <DefaultDot show={value === DEFAULT_THEME} isEn={isEn} />
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? 'Language' : 'Sprache'}</span>
                      <DefaultTag isEn={isEn} value={defaults.language === 'en' ? 'English' : 'Deutsch'} />
                    </div>
                    <LanguageDropdown value={settingsDraft.language} onChange={handleLanguageChangeDraft} fullWidth />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? 'Date format' : 'Datumsformat'}</span>
                      <DefaultTag isEn={isEn} value={DATE_FORMAT_OPTIONS.find((o) => o.value === defaults.dateFormat)?.label ?? ''} />
                    </div>
                    <DateFormatDropdown value={settingsDraft.dateFormat} onChange={(dateFormat) => setSettingsDraft((prev) => ({ ...prev, dateFormat }))} />
                  </div>
                </div>
              </div>

              <div className="border-t border-gray-200 dark:border-gray-700" />

              {/* ── Font sizes ── */}
              <div className="flex flex-col gap-3">
                <SettingsGroupLabel isEn={isEn} en="Font sizes" de="Schriftgrößen" />
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? 'Table' : 'Tabelle'}</span>
                  <div className="flex gap-1.5">
                    {(['small', 'normal', 'large', 'xl'] as UiFontSize[]).map((s) => (
                      <button key={s} type="button" onClick={() => setSettingsDraft((prev) => ({ ...prev, tableFontSize: s }))}
                        className={`relative flex-1 py-1 text-xs rounded border transition-colors ${settingsDraft.tableFontSize === s ? 'bg-blue-500 border-blue-500 text-white' : 'border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'}`}>
                        {s === 'small' ? (isEn ? 'S' : 'K') : s === 'large' ? (isEn ? 'L' : 'G') : s === 'xl' ? 'XL' : 'M'}
                        <DefaultDot show={s === defaults.tableFontSize} isEn={isEn} />
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? 'Sidebar tree' : 'Seitenbaum'}</span>
                  <div className="flex gap-1.5">
                    {(['small', 'normal', 'large', 'xl'] as UiFontSize[]).map((s) => (
                      <button key={s} type="button" onClick={() => setSettingsDraft((prev) => ({ ...prev, treeFontSize: s }))}
                        className={`relative flex-1 py-1 text-xs rounded border transition-colors ${settingsDraft.treeFontSize === s ? 'bg-blue-500 border-blue-500 text-white' : 'border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'}`}>
                        {s === 'small' ? (isEn ? 'S' : 'K') : s === 'large' ? (isEn ? 'L' : 'G') : s === 'xl' ? 'XL' : 'M'}
                        <DefaultDot show={s === defaults.treeFontSize} isEn={isEn} />
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="border-t border-gray-200 dark:border-gray-700" />

              {/* ── Header & toolbar ── */}
              <div className="flex flex-col gap-3">
                <SettingsGroupLabel isEn={isEn} en="Header & toolbar" de="Kopfzeile & Toolbar" />
                <div className="flex flex-col gap-1">
                  <SettingsToggleRow isEn={isEn} labelEn="Toolbar button labels" labelDe="Beschriftungen in der Toolbar"
                    value={settingsDraft.toolbarLabels} onToggle={() => setSettingsDraft((prev) => ({ ...prev, toolbarLabels: !prev.toolbarLabels }))} defaultValue={defaults.toolbarLabels} />
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed pl-1">
                    {isEn
                      ? 'Shows text next to the icons in the toolbar buttons; off shows icons only.'
                      : 'Zeigt Text neben den Icons der Toolbar-Buttons an; aus zeigt nur die Icons.'}
                  </p>
                </div>
                <div className="flex flex-col gap-1">
                  <SettingsToggleRow isEn={isEn} labelEn="Expert mode button in header" labelDe="Expertenmodus-Button in der Kopfzeile"
                    value={settingsDraft.showExpertButton} onToggle={() => setSettingsDraft((prev) => ({ ...prev, showExpertButton: !prev.showExpertButton }))} defaultValue={defaults.showExpertButton} />
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed pl-1">
                    {isEn
                      ? 'Shows the wrench icon that toggles expert mode. Off by default — expert mode can still be toggled here.'
                      : 'Zeigt das Schraubenschlüssel-Icon zum Umschalten des Expertenmodus. Standardmäßig aus — der Expertenmodus lässt sich weiterhin hier umschalten.'}
                  </p>
                </div>
                <div className="flex flex-col gap-1">
                  <SettingsToggleRow isEn={isEn} labelEn="ioBroker Admin link in header" labelDe="ioBroker-Admin-Link in der Kopfzeile"
                    value={settingsDraft.showAdminLink} onToggle={() => setSettingsDraft((prev) => ({ ...prev, showAdminLink: !prev.showAdminLink }))} defaultValue={defaults.showAdminLink} />
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed pl-1">
                    {isEn
                      ? 'Shows the external-link icon that opens ioBroker Admin on the configured admin port.'
                      : 'Zeigt das Link-Icon, das ioBroker Admin auf dem konfigurierten Admin-Port öffnet.'}
                  </p>
                </div>
              </div>

              <div className="border-t border-gray-200 dark:border-gray-700" />

              {/* ── Behaviour ── */}
              <div className="flex flex-col gap-3">
                <SettingsGroupLabel isEn={isEn} en="Behaviour" de="Verhalten" />
                <div className="flex flex-col gap-1">
                  <SettingsToggleRow isEn={isEn} labelEn="Open the object editor as a dialog" labelDe="Objekt-Editor als Dialog öffnen"
                    value={settingsDraft.editorAsModal} onToggle={() => setSettingsDraft((prev) => ({ ...prev, editorAsModal: !prev.editorAsModal }))} defaultValue={defaults.editorAsModal} />
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed pl-1">
                    {isEn
                      ? 'Off puts the editor in a resizable column on the right and keeps the table visible; on restores the full-screen dialog.'
                      : 'Aus zeigt den Editor als breitenverstellbare Spalte rechts, die Tabelle bleibt sichtbar; an bringt den Vollbild-Dialog zurück.'}
                  </p>
                </div>
                <div className="flex flex-col gap-1">
                  <SettingsToggleRow isEn={isEn} labelEn="Default to alias.0.* filter on startup" labelDe="Standardmäßig alias.0.*-Filter beim Start"
                    value={settingsDraft.defaultAliasFilterOnStartup ?? true} onToggle={() => setSettingsDraft((prev) => ({ ...prev, defaultAliasFilterOnStartup: !prev.defaultAliasFilterOnStartup }))} defaultValue={defaults.defaultAliasFilterOnStartup} />
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed pl-1">
                    {isEn
                      ? 'When there is no saved search pattern yet, the app starts with the pattern set to alias.0.* instead of *. Turn off to start with * (all objects).'
                      : 'Wenn noch kein gespeichertes Suchmuster vorliegt, startet die App mit dem Muster alias.0.* statt *. Aus, um mit * (alle Objekte) zu starten.'}
                  </p>
                </div>
              </div>

            </div>
          )}
          {/* Tab: Drag & Drop */}
          {settingsTab === 'dragdrop' && (
            <div className="flex flex-col gap-5">

              <div className="flex flex-col gap-3">
                <SettingsGroupLabel isEn={isEn} en="Drag & drop" de="Drag & Drop" />
                <div className="flex flex-col gap-1">
                  <SettingsToggleRow isEn={isEn} labelEn="Drag & drop" labelDe="Drag & Drop"
                    value={settingsDraft.dragDropEnabled ?? false} onToggle={() => setSettingsDraft((prev) => ({ ...prev, dragDropEnabled: !prev.dragDropEnabled }))} defaultValue={defaults.dragDropEnabled} />
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed pl-1">
                    {isEn
                      ? 'Lets you drag a StateList row, group, or tree node onto another one. Dropping a non-alias datapoint onto the alias.0.* namespace creates an alias there; any other drop moves or copies the datapoint there instead (see below). Off by default — the native draggable attribute can add a slight delay to row clicks.'
                      : 'Erlaubt das Ziehen einer StateList-Zeile, -Gruppe oder eines Baumknotens auf ein anderes Ziel. Das Ablegen eines Nicht-Alias-Datenpunkts im alias.0.*-Namensraum erstellt dort einen Alias; jedes andere Ablegen verschiebt oder kopiert den Datenpunkt dorthin (siehe unten). Standardmäßig aus — das native draggable-Attribut kann Klicks leicht verzögern.'}
                  </p>
                </div>
                <div className="flex flex-col gap-1">
                  <SettingsToggleRow isEn={isEn} labelEn="Drag & drop copies instead of moving" labelDe="Drag & Drop kopiert statt zu verschieben"
                    value={settingsDraft.dragDropMode === 'copy'} onToggle={() => setSettingsDraft((prev) => ({ ...prev, dragDropMode: prev.dragDropMode === 'copy' ? 'move' : 'copy' }))} defaultValue={defaults.dragDropMode === 'copy'} />
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed pl-1">
                    {isEn
                      ? 'Only takes effect together with drag & drop above, for drops that don\'t create an alias. Off (default) moves the datapoint to the drop target; on creates a copy there instead, leaving the original in place. Holding Ctrl/Cmd while dropping uses the other mode for that one drop.'
                      : 'Wirkt nur zusammen mit Drag & Drop oben, für Ablagen, die keinen Alias erstellen. Aus (Standard) verschiebt den Datenpunkt zum Ablageziel; an erstellt dort stattdessen eine Kopie, das Original bleibt erhalten. Mit gedrückter Strg-/Cmd-Taste beim Ablegen gilt für diesen einen Drop der jeweils andere Modus.'}
                  </p>
                </div>
                <div className="flex flex-col gap-1">
                  <SettingsToggleRow isEn={isEn} labelEn="Auto-confirm alias from drag & drop" labelDe="Alias per Drag & Drop automatisch bestätigen"
                    value={settingsDraft.dragDropAutoConfirmAlias ?? false} onToggle={() => setSettingsDraft((prev) => ({ ...prev, dragDropAutoConfirmAlias: !prev.dragDropAutoConfirmAlias }))} defaultValue={defaults.dragDropAutoConfirmAlias} />
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed pl-1">
                    {isEn
                      ? 'Only takes effect together with drag & drop above. Skips the Create Alias dialog and submits its auto-picked name, role, unit, room and function immediately. Falls back to showing the dialog, pre-filled with the error, if those defaults turn out invalid (e.g. duplicate id) — a success toast offers an Edit shortcut to the new alias.'
                      : 'Wirkt nur zusammen mit Drag & Drop oben. Überspringt den Alias-anlegen-Dialog und übernimmt sofort die automatisch ermittelten Werte für Name, Rolle, Einheit, Raum und Funktion. Fällt auf den vorausgefüllten Dialog mit Fehlermeldung zurück, falls diese Werte ungültig sind (z. B. doppelte ID) — ein Erfolgs-Toast bietet einen Bearbeiten-Shortcut zum neuen Alias.'}
                  </p>
                </div>
                <div className="flex flex-col gap-1">
                  <SettingsToggleRow isEn={isEn} labelEn="Auto-confirm move/copy from drag & drop" labelDe="Verschieben/Kopieren per Drag & Drop automatisch bestätigen"
                    value={settingsDraft.dragDropAutoConfirmMove ?? false} onToggle={() => setSettingsDraft((prev) => ({ ...prev, dragDropAutoConfirmMove: !prev.dragDropAutoConfirmMove }))} defaultValue={defaults.dragDropAutoConfirmMove} />
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed pl-1">
                    {isEn
                      ? 'Only takes effect together with drag & drop above, for drops that don\'t create an alias. Skips the Move/Copy dialog and submits its auto-picked target immediately. Falls back to showing the dialog, pre-filled with the error, if the target turns out invalid (e.g. already exists).'
                      : 'Wirkt nur zusammen mit Drag & Drop oben, für Ablagen, die keinen Alias erstellen. Überspringt den Verschieben/Kopieren-Dialog und übernimmt sofort das automatisch ermittelte Ziel. Fällt auf den vorausgefüllten Dialog mit Fehlermeldung zurück, falls das Ziel ungültig ist (z. B. bereits vorhanden).'}
                  </p>
                </div>
              </div>

            </div>
          )}
          {/* Tab: Spalten */}
          {settingsTab === 'columns' && (
            <div className="flex flex-col gap-5">

              {/* ── Row height ── */}
              <div className="flex flex-col gap-3">
                <SettingsGroupLabel isEn={isEn} en="Row height" de="Zeilenhöhe" />
                <div className="flex gap-1.5">
                  {(['compact', 'normal', 'comfortable', 'spacious'] as UiRowHeight[]).map((r) => (
                    <button key={r} type="button" onClick={() => setSettingsDraft((prev) => ({ ...prev, rowHeight: r }))}
                      className={`relative flex-1 py-1 text-xs rounded border transition-colors ${settingsDraft.rowHeight === r ? 'bg-blue-500 border-blue-500 text-white' : 'border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'}`}>
                      {r === 'compact' ? (isEn ? 'S' : 'K') : r === 'comfortable' ? (isEn ? 'L' : 'G') : r === 'spacious' ? 'XL' : 'M'}
                      <DefaultDot show={r === defaults.rowHeight} isEn={isEn} />
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-gray-200 dark:border-gray-700" />

              {/* ── Table ── */}
              <div className="flex flex-col gap-3">
                <SettingsGroupLabel isEn={isEn} en="Table" de="Tabelle" />
                <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                  <div className="flex flex-col gap-1">
                    <SettingsToggleRow isEn={isEn} labelEn="Group table by path" labelDe="Tabelle nach Pfad gruppieren"
                      value={settingsDraft.groupByPath} onToggle={() => setSettingsDraft((prev) => ({ ...prev, groupByPath: !prev.groupByPath }))} defaultValue={defaults.groupByPath} />
                    <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed">
                      {isEn
                        ? 'Collapses rows into collapsible groups by their ID path (e.g. adapter instance) instead of one flat list.'
                        : 'Fasst Zeilen anhand ihres ID-Pfads (z. B. Adapter-Instanz) zu auf-/zuklappbaren Gruppen zusammen, statt einer flachen Liste.'}
                    </p>
                  </div>
                  <div className="flex flex-col gap-1">
                    <SettingsToggleRow isEn={isEn} labelEn="Description below name" labelDe="Beschreibung unter Name"
                      value={settingsDraft.showDesc} onToggle={() => setSettingsDraft((prev) => ({ ...prev, showDesc: !prev.showDesc }))} defaultValue={defaults.showDesc} />
                    <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed">
                      {isEn
                        ? "Shows the object's description as a small second line under its name in the table."
                        : 'Zeigt die Beschreibung des Objekts als kleine zweite Zeile unter seinem Namen in der Tabelle an.'}
                    </p>
                  </div>
                  <div className="flex flex-col gap-1">
                    <SettingsToggleRow isEn={isEn} labelEn="Show object icons in Name column" labelDe="Objekt-Icons in der Name-Spalte anzeigen"
                      value={settingsDraft.showObjectIcons} onToggle={() => setSettingsDraft((prev) => ({ ...prev, showObjectIcons: !prev.showObjectIcons }))} defaultValue={defaults.showObjectIcons} />
                    <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed">
                      {isEn
                        ? "Shows the adapter/object icon (from the object's common.icon) in front of the name."
                        : 'Zeigt das Adapter-/Objekt-Icon (aus common.icon des Objekts) vor dem Namen an.'}
                    </p>
                  </div>
                  <div className="flex flex-col gap-1">
                    <SettingsToggleRow isEn={isEn} labelEn="Show type icons" labelDe="Typ-Icons anzeigen"
                      value={settingsDraft.showObjectTypeIcons} onToggle={() => setSettingsDraft((prev) => ({ ...prev, showObjectTypeIcons: !prev.showObjectTypeIcons }))} defaultValue={defaults.showObjectTypeIcons} />
                    <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed">
                      {isEn
                        ? 'Shows a small icon indicating the object type (state, channel, device, …) next to the name.'
                        : 'Zeigt ein kleines Icon für den Objekttyp (State, Channel, Device, …) neben dem Namen an.'}
                    </p>
                  </div>
                  <div className="flex flex-col gap-1">
                    <SettingsToggleRow isEn={isEn} labelEn="Animate group expand/collapse" labelDe="Gruppen-Aufklappen animieren"
                      value={settingsDraft.animateGroupExpand} onToggle={() => setSettingsDraft((prev) => ({ ...prev, animateGroupExpand: !prev.animateGroupExpand }))} defaultValue={defaults.animateGroupExpand} />
                    <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed">
                      {isEn
                        ? 'Plays a smooth slide animation when expanding or collapsing path groups; off applies the change instantly.'
                        : 'Spielt beim Auf-/Zuklappen von Pfadgruppen eine sanfte Schiebe-Animation ab; aus wendet die Änderung sofort an.'}
                    </p>
                  </div>
                  <div className="flex flex-col gap-1">
                    <SettingsToggleRow isEn={isEn} labelEn="Hide alias source/target lines" labelDe="Alias-Quell-/Zielzeilen ausblenden"
                      value={settingsDraft.hideAliasSubRows ?? false} onToggle={() => setSettingsDraft((prev) => ({ ...prev, hideAliasSubRows: !prev.hideAliasSubRows }))} defaultValue={defaults.hideAliasSubRows} />
                    <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed">
                      {isEn
                        ? "Hides the extra sub-rows that show an alias's source/target datapoint beneath the alias row."
                        : 'Blendet die zusätzlichen Unterzeilen aus, die das Quell-/Ziel-Datenpunkt eines Alias unter dessen Zeile anzeigen.'}
                    </p>
                  </div>
                  <div className="flex flex-col gap-1">
                    <SettingsToggleRow isEn={isEn} labelEn="Show unit in Value column" labelDe="Einheit in der Wert-Spalte anzeigen"
                      value={settingsDraft.showUnitInValue ?? false} onToggle={() => setSettingsDraft((prev) => ({ ...prev, showUnitInValue: !prev.showUnitInValue }))} defaultValue={defaults.showUnitInValue} />
                    <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed">
                      {isEn
                        ? 'Appends the unit (e.g. "°C", "W") directly after the value in the Value column — useful when the Unit column is hidden.'
                        : 'Hängt die Einheit (z. B. „°C", „W") direkt hinter den Wert in der Wert-Spalte — nützlich wenn die Einheit-Spalte ausgeblendet ist.'}
                    </p>
                  </div>
                  <div className="flex flex-col gap-1">
                    <SettingsToggleRow isEn={isEn} labelEn="Show ack in Value column" labelDe="Ack in der Wert-Spalte anzeigen"
                      value={settingsDraft.showAckInValue ?? true} onToggle={() => setSettingsDraft((prev) => ({ ...prev, showAckInValue: !(prev.showAckInValue ?? true) }))} defaultValue={defaults.showAckInValue} />
                    <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed">
                      {isEn
                        ? 'Shows the acknowledged indicator (green/yellow dot) inside the Value column — independent of the standalone Ack column.'
                        : 'Zeigt den Ack-Indikator (grüner/gelber Punkt) in der Wert-Spalte — unabhängig von der separaten Ack-Spalte.'}
                    </p>
                  </div>
                  <div className="flex flex-col gap-1">
                    <SettingsToggleRow isEn={isEn} labelEn="Show type in Value column" labelDe="Typ in der Wert-Spalte anzeigen"
                      value={settingsDraft.showTypeInValue ?? true} onToggle={() => setSettingsDraft((prev) => ({ ...prev, showTypeInValue: !(prev.showTypeInValue ?? true) }))} defaultValue={defaults.showTypeInValue} />
                    <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed">
                      {isEn
                        ? 'Shows the object-type icon inside the Value column — independent of the standalone Type column.'
                        : 'Zeigt das Objekttyp-Icon in der Wert-Spalte — unabhängig von der separaten Typ-Spalte.'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="border-t border-gray-200 dark:border-gray-700" />

              {/* ── Visible columns ── */}
              <div className="flex flex-col gap-3">
                <SettingsGroupLabel isEn={isEn} en="Visible columns" de="Angezeigte Spalten" />
                <div className="grid grid-cols-3 gap-1.5">
                  {ALL_COLUMNS.map(({ key }) => {
                    const checked = settingsDraft.visibleCols.includes(key);
                    return (
                      <label key={key} className="flex items-center gap-2 px-2 py-1.5 rounded border border-gray-200 dark:border-gray-700 text-xs text-gray-700 dark:text-gray-300 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => setSettingsDraft((prev) => {
                            const next = checked ? prev.visibleCols.filter((k) => k !== key) : [...prev.visibleCols, key];
                            return { ...prev, visibleCols: next.length > 0 ? next : prev.visibleCols };
                          })}
                          className="w-3.5 h-3.5 accent-blue-500"
                        />
                        <span>{getColumnLabel(key, appSettings.language)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-gray-200 dark:border-gray-700" />

              {/* ── Column widths ── */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <SettingsGroupLabel isEn={isEn} en="Column widths (px)" de="Spaltenbreiten (px)" />
                  <button
                    type="button"
                    onClick={() => setSettingsDraft((prev) => ({ ...prev, customDefaultWidths: {}, customMaxWidths: {} }))}
                    className="text-[10px] text-gray-400 hover:text-red-500 dark:hover:text-red-400 transition-colors"
                  >
                    {isEn ? 'Reset all' : 'Alle zurücksetzen'}
                  </button>
                </div>
                <div className="border border-gray-200 dark:border-gray-700 rounded overflow-hidden">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400">
                        <th className="text-left px-2 py-1 font-medium">{isEn ? 'Column' : 'Spalte'}</th>
                        <th className="text-center px-1 py-1 font-medium w-16">{isEn ? 'Default' : 'Standard'}</th>
                        <th className="text-center px-1 py-1 font-medium w-16">Min</th>
                        <th className="text-center px-1 py-1 font-medium w-16">Max</th>
                      </tr>
                    </thead>
                    <tbody>
                      {CONFIGURABLE_WIDTH_COLS.map((col) => {
                        const builtinDefault = BUILTIN_DEFAULT_WIDTHS[col];
                        const builtinMin = BUILTIN_MIN_WIDTHS[col];
                        const builtinMax = BUILTIN_MAX_WIDTHS[col];
                        const currentDefault = settingsDraft.customDefaultWidths[col] ?? builtinDefault;
                        const currentMin = settingsDraft.customMinWidths[col] ?? builtinMin ?? '';
                        const currentMax = settingsDraft.customMaxWidths[col] ?? builtinMax ?? '';
                        const inputCls = '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none w-14 text-center px-1 py-0.5 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-1 focus:ring-blue-400';
                        return (
                          <tr key={col} className="border-t border-gray-100 dark:border-gray-800">
                            <td className="px-2 py-0.5 text-gray-600 dark:text-gray-400">{getColumnLabel(col, isEn ? 'en' : 'de')}</td>
                            <td className="px-1 py-0.5 text-center">
                              <input type="number" value={currentDefault}
                                onChange={(e) => { const v = parseInt(e.target.value, 10); if (!isNaN(v) && v > 0) setSettingsDraft((prev) => ({ ...prev, customDefaultWidths: { ...prev.customDefaultWidths, [col]: v } })); }}
                                onBlur={(e) => { const v = parseInt(e.target.value, 10); setSettingsDraft((prev) => ({ ...prev, customDefaultWidths: { ...prev.customDefaultWidths, [col]: isNaN(v) || v < 1 ? builtinDefault : v } })); }}
                                className={inputCls} />
                            </td>
                            <td className="px-1 py-0.5 text-center">
                              <input type="number" placeholder="—" value={currentMin}
                                onChange={(e) => { const v = parseInt(e.target.value, 10); if (!isNaN(v) && v > 0) setSettingsDraft((prev) => ({ ...prev, customMinWidths: { ...prev.customMinWidths, [col]: v } })); else if (e.target.value === '') setSettingsDraft((prev) => { const next = { ...prev.customMinWidths }; delete next[col]; return { ...prev, customMinWidths: next }; }); }}
                                className={inputCls} />
                            </td>
                            <td className="px-1 py-0.5 text-center">
                              <input type="number" placeholder="∞" value={currentMax}
                                onChange={(e) => { const v = parseInt(e.target.value, 10); if (!isNaN(v) && v > 0) setSettingsDraft((prev) => ({ ...prev, customMaxWidths: { ...prev.customMaxWidths, [col]: v } })); else if (e.target.value === '') setSettingsDraft((prev) => { const next = { ...prev.customMaxWidths }; delete next[col]; return { ...prev, customMaxWidths: next }; }); }}
                                className={inputCls} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {resetLsCmd && (
                <>
                  <div className="border-t border-gray-200 dark:border-gray-700" />
                  <div className="flex flex-col gap-3">
                    <SettingsGroupLabel isEn={isEn} en="Danger zone" de="Gefahrenzone" />
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-xs text-gray-500 dark:text-gray-400">
                        {isEn
                          ? 'Reset visible columns and column widths to their defaults.'
                          : 'Angezeigte Spalten und Spaltenbreiten auf die Standardwerte zurücksetzen.'}
                      </span>
                      <button
                        onClick={handleResetLs}
                        className="shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-red-600 bg-red-500/10 hover:bg-red-500/20 dark:text-red-400 dark:hover:bg-red-500/20 transition-colors"
                      >
                        <Trash2 size={13} />
                        {isEn ? 'Reset table layout' : 'Tabellenlayout zurücksetzen'}
                      </button>
                    </div>
                  </div>
                </>
              )}

            </div>
          )}

          {/* Tab: StateTree */}
          {settingsTab === 'statetree' && (
            <div className="flex flex-col gap-5">

              {/* ── Tree ── */}
              <div className="flex flex-col gap-3">
                <SettingsGroupLabel isEn={isEn} en="Sidebar tree" de="Seitenbaum" />
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? 'Count badge' : 'Anzahl-Badge'}</span>
                      <DefaultTag isEn={isEn} value={isEn ? 'Objects only' : 'Nur Objekte'} />
                    </div>
                    <select value={settingsDraft.treeCountMode} onChange={(e) => setSettingsDraft((prev) => ({ ...prev, treeCountMode: e.target.value as 'off'|'states'|'objects'|'both' }))}
                      className="h-7 px-2 text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-1 focus:ring-blue-400">
                      <option value="off">{isEn ? 'Off' : 'Aus'}</option>
                      <option value="objects">{isEn ? 'Objects only' : 'Nur Objekte'}</option>
                      <option value="states">{isEn ? 'States only' : 'Nur States'}</option>
                      <option value="both">{isEn ? 'Both (States / Objects)' : 'Beides (States / Objekte)'}</option>
                    </select>
                  </div>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed pl-1">
                    {isEn
                      ? 'Shows a small badge next to each tree node with the number of states and/or objects nested beneath it.'
                      : 'Zeigt neben jedem Baumknoten ein kleines Badge mit der Anzahl der darunter liegenden States und/oder Objekte an.'}
                  </p>
                </div>
              </div>

            </div>
          )}

          {/* Tab: Datenbank */}
          {settingsTab === 'database' && (
            <div className="flex flex-col gap-5">

              {/* ── Deletion safety ── */}
              <div className="flex flex-col gap-3">
                <SettingsGroupLabel isEn={isEn} en="Deletion safety" de="Löschsicherheit" />
                <div className="flex flex-col gap-1">
                  <SettingsToggleRow isEn={isEn} labelEn="Back up database values before deleting" labelDe="DB-Werte vor dem Löschen sichern"
                    value={settingsDraft.dbBackupBeforeDelete ?? true} onToggle={() => setSettingsDraft((prev) => ({ ...prev, dbBackupBeforeDelete: !prev.dbBackupBeforeDelete }))} defaultValue={defaults.dbBackupBeforeDelete} />
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed pl-1">
                    {isEn
                      ? 'Downloads a JSON dump of the affected rows before delete-all, 3-month purge, dedupe, orphan delete and single-row delete. If the export fails, nothing is deleted. Independent of the trash bin below.'
                      : 'Lädt vor Delete-all, 3-Monats-Purge, Dedupe, Orphan-Delete und Einzelzeilen-Löschung einen JSON-Dump der betroffenen Zeilen herunter. Schlägt der Export fehl, wird nichts gelöscht. Unabhängig vom Papierkorb unten.'}
                  </p>
                </div>
                <div className="flex flex-col gap-1">
                  <SettingsToggleRow isEn={isEn} labelEn="Keep deleted data in the trash" labelDe="Gelöschte Daten im Papierkorb behalten"
                    value={settingsDraft.trashEnabled ?? true} onToggle={() => setSettingsDraft((prev) => ({ ...prev, trashEnabled: !prev.trashEnabled }))} defaultValue={defaults.trashEnabled} />
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed pl-1">
                    {isEn
                      ? 'Deleted objects and deleted history rows are kept in the browser (IndexedDB) and can be restored from the trash. If the trash write fails, nothing is deleted.'
                      : 'Gelöschte Objekte und gelöschte History-Zeilen bleiben im Browser (IndexedDB) und lassen sich aus dem Papierkorb wiederherstellen. Schlägt das Schreiben fehl, wird nichts gelöscht.'}
                  </p>
                  <div className="flex items-center gap-4 mt-1 pl-1">
                    <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
                      {isEn ? 'Keep for (days)' : 'Aufbewahren (Tage)'}
                      <input
                        type="number" min={1} max={3650}
                        value={settingsDraft.trashRetentionDays ?? 30}
                        onChange={(e) => setSettingsDraft((prev) => ({ ...prev, trashRetentionDays: Math.max(1, Number(e.target.value) || 30) }))}
                        className="w-20 px-2 py-1 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
                      {isEn ? 'Max size (MB)' : 'Maximalgröße (MB)'}
                      <input
                        type="number" min={1} max={10000}
                        value={settingsDraft.trashMaxMB ?? 200}
                        onChange={(e) => setSettingsDraft((prev) => ({ ...prev, trashMaxMB: Math.max(1, Number(e.target.value) || 200) }))}
                        className="w-20 px-2 py-1 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800"
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div className="border-t border-gray-200 dark:border-gray-700" />

              {/* ── Database dialogs ── */}
              <div className="flex flex-col gap-3">
                <SettingsGroupLabel isEn={isEn} en="Database dialogs" de="Datenbank-Dialoge" />
                <div className="flex flex-col gap-1">
                  <SettingsToggleRow isEn={isEn} labelEn="Show database warning banner" labelDe="DB-Warnhinweis anzeigen"
                    value={settingsDraft.showDbWarning ?? true} onToggle={() => setSettingsDraft((prev) => ({ ...prev, showDbWarning: !prev.showDbWarning }))} defaultValue={defaults.showDbWarning} />
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed pl-1">
                    {isEn
                      ? 'Red banner at the top of the database modals reminding that changes act directly on the database. Can also be dismissed with its X.'
                      : 'Roter Hinweis oben in den Datenbank-Dialogen, dass Änderungen direkt auf die Datenbank wirken. Lässt sich auch über das X schließen.'}
                  </p>
                </div>
              </div>

            </div>
          )}

          {/* Tab: Quick Search */}
          {settingsTab === 'filters' && (
            <div className="flex flex-col gap-5">

              {/* ── Quick search patterns ── */}
              <div className="flex flex-col gap-3">
                <SettingsGroupLabel isEn={isEn} en="Custom quick searches" de="Eigene Schnellsuchen" />
                <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed">
                  {isEn
                    ? 'Add ID patterns (wildcards supported) that appear as quick-search buttons in the sidebar.'
                    : 'ID-Muster hinzufügen (Wildcards unterstützt), die als Schnellsuche-Buttons in der Seitenleiste erscheinen.'}
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newQuickFilter}
                    onChange={(e) => setNewQuickFilter(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') addExtraQuickFilter(); }}
                    placeholder={isEn ? 'e.g. hm-rpc.0.*' : 'z.B. hm-rpc.0.*'}
                    className="flex-1 px-2 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-400 font-mono"
                  />
                  <button onClick={addExtraQuickFilter} className="px-2.5 py-1.5 text-xs rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors">
                    {isEn ? 'Add' : 'Hinzufügen'}
                  </button>
                </div>
                <div className="rounded border border-gray-200 dark:border-gray-700 bg-gray-50/60 dark:bg-gray-800/40">
                  {settingsDraft.extraQuickFilters.length === 0 ? (
                    <div className="px-3 py-2 text-xs text-gray-400 dark:text-gray-500">
                      {isEn ? 'No custom quick searches yet' : 'Noch keine eigenen Schnellsuchen'}
                    </div>
                  ) : (
                    <ul className="divide-y divide-gray-200 dark:divide-gray-700">
                      {settingsDraft.extraQuickFilters.map((patternItem) => (
                        <li key={patternItem} className="flex items-center justify-between gap-2 px-3 py-2">
                          <span className="text-xs font-mono text-gray-700 dark:text-gray-300 truncate">{patternItem}</span>
                          <button
                            onClick={() => setSettingsDraft((prev) => ({ ...prev, extraQuickFilters: prev.extraQuickFilters.filter((p) => p !== patternItem) }))}
                            title={isEn ? 'Remove' : 'Entfernen'}
                            className="shrink-0 p-1 rounded text-gray-400 hover:text-red-500 hover:bg-red-500/10 dark:hover:text-red-400 transition-colors"
                          >
                            <Trash2 size={12} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

            </div>
          )}

          {/* Tab: Verbindungen */}
          {settingsTab === 'connections' && (
            <div className="flex flex-col gap-4">
              <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed">
                {isEn
                  ? 'Manage multiple ioBroker instances. Switch between them via the dropdown in the title bar.'
                  : 'Mehrere ioBroker-Instanzen verwalten. Wechsel über das Dropdown in der Titelleiste.'}
              </p>

              {/* Connection list */}
              <div className="rounded border border-gray-200 dark:border-gray-700 bg-gray-50/60 dark:bg-gray-800/40 overflow-hidden">
                {connections.length === 0 ? (
                  <div className="px-3 py-3 text-xs text-gray-400 dark:text-gray-500">
                    {isEn ? 'No saved connections' : 'Keine gespeicherten Verbindungen'}
                  </div>
                ) : (
                  <ul className="divide-y divide-gray-200 dark:divide-gray-700">
                    {connections.map((conn) => {
                      const isActive = conn.id === activeConnId;
                      const isEditing = editingConn?.id === conn.id;
                      return (
                        <li key={conn.id} className={`flex flex-col ${isActive ? 'bg-blue-500/5' : ''}`}>
                          {/* Collapsed row */}
                          <div className="px-3 py-2.5 flex items-center gap-2">
                            <Server size={12} className={isActive ? 'text-blue-500 dark:text-blue-400 shrink-0' : 'text-gray-400 dark:text-gray-500 shrink-0'} />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-medium text-gray-700 dark:text-gray-200 truncate">{conn.name}</span>
                                {isActive && <span className="shrink-0 px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-blue-500/15 text-blue-600 dark:text-blue-400">{isEn ? 'Active' : 'Aktiv'}</span>}
                              </div>
                              <div className="text-[11px] font-mono text-gray-400 dark:text-gray-500 truncate">{conn.host}</div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {!isActive && (
                                <button
                                  onClick={() => { setSwitchingConnId(conn.id); void switchToConnection(conn); }}
                                  disabled={switchingConnId === conn.id}
                                  title={isEn ? 'Switch to this connection' : 'Zu dieser Verbindung wechseln'}
                                  className="px-2 py-1 text-xs rounded bg-blue-600/10 text-blue-600 dark:text-blue-400 hover:bg-blue-600/20 transition-colors disabled:opacity-50"
                                >
                                  {switchingConnId === conn.id ? <Loader2 size={11} className="animate-spin" /> : (isEn ? 'Switch' : 'Wechseln')}
                                </button>
                              )}
                              <button
                                onClick={() => {
                                  if (isEditing) {
                                    setEditingConn(null);
                                  } else {
                                    const form: EditingConnForm = {
                                      id: conn.id,
                                      name: conn.name,
                                      host: conn.host,
                                      socketHost: conn.socketHost ?? '',
                                      realtimeTransport: conn.realtimeTransport ?? 'socketio',
                                      adminPort: conn.adminPort ?? 8081,
                                    };
                                    setEditingConn(form);
                                    setOriginalEditingConn(form);
                                    setConnHostTestResult(null);
                                    setConnHostTestError(null);
                                    setConnSioTestResult(null);
                                    setConnSioTestError(null);
                                  }
                                }}
                                title={isEditing ? (isEn ? 'Collapse' : 'Einklappen') : (isEn ? 'Edit' : 'Bearbeiten')}
                                className={`p-1 rounded transition-colors ${isEditing ? 'text-blue-500 bg-blue-500/10' : 'text-gray-400 hover:text-blue-500 hover:bg-blue-500/10'}`}
                              >
                                <Pencil size={12} />
                              </button>
                              <button
                                onClick={() => {
                                  const updated = connections.filter((c) => c.id !== conn.id);
                                  setConnectionsState(updated);
                                  setConnections(updated);
                                  if (isEditing) setEditingConn(null);
                                  if (isActive && updated.length > 0) {
                                    setSwitchingConnId(updated[0].id);
                                    void switchToConnection(updated[0]);
                                  }
                                }}
                                title={isEn ? 'Delete' : 'Löschen'}
                                className="p-1 rounded text-gray-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>

                          {/* Expanded edit form */}
                          {isEditing && editingConn && (() => {
                            const isDirty = !originalEditingConn ||
                              editingConn.name !== originalEditingConn.name ||
                              editingConn.host !== originalEditingConn.host ||
                              editingConn.socketHost !== originalEditingConn.socketHost ||
                              editingConn.realtimeTransport !== originalEditingConn.realtimeTransport ||
                              editingConn.adminPort !== originalEditingConn.adminPort;
                            return (
                            <div className="px-3 pb-3 flex flex-col gap-3 border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60 pt-3">

                              {/* Name */}
                              <div className="flex flex-col gap-1">
                                <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? 'Name' : 'Name'}</span>
                                <input
                                  value={editingConn.name}
                                  onChange={(e) => setEditingConn((prev) => prev ? { ...prev, name: e.target.value } : prev)}
                                  placeholder={isEn ? 'e.g. Home' : 'z.B. Zuhause'}
                                  className="px-2 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-blue-400"
                                />
                              </div>

                              {/* REST API host */}
                              <div className="flex flex-col gap-1.5">
                                <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? 'REST API host (ioBroker.rest-api)' : 'REST-API-Host (ioBroker.rest-api)'}</span>
                                <input
                                  value={editingConn.host}
                                  onChange={(e) => { setEditingConn((prev) => prev ? { ...prev, host: e.target.value } : prev); setConnHostTestResult(null); setConnHostTestError(null); }}
                                  placeholder="10.4.0.33:8093"
                                  disabled={connHostTesting}
                                  className={`px-2 py-1.5 text-xs rounded border font-mono bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 placeholder-gray-400 focus:outline-none transition-colors ${
                                    connHostTesting ? 'border-orange-400 bg-orange-50 dark:bg-orange-900/20' : connHostTestError ? 'border-red-400' : 'border-gray-300 dark:border-gray-600 focus:ring-1 focus:ring-blue-400'
                                  }`}
                                />
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={connHostTesting}
                                    onClick={async () => {
                                      const val = editingConn.host.trim();
                                      if (!val) return;
                                      setConnHostTesting(true);
                                      setConnHostTestResult(null);
                                      setConnHostTestError(null);
                                      try {
                                        const testUrl = window.location.protocol === 'https:'
                                          ? '/api/v1/objects?limit=1'
                                          : `http://${val}/v1/objects?limit=1`;
                                        const res = await fetch(testUrl);
                                        if (!res.ok) throw new Error(`HTTP ${res.status}`);
                                        setConnHostTestResult('ok');
                                      } catch {
                                        setConnHostTestResult('error');
                                        setConnHostTestError(isEn ? 'Host not reachable' : 'Host nicht erreichbar');
                                      } finally {
                                        setConnHostTesting(false);
                                      }
                                    }}
                                    className="px-2.5 py-1.5 text-xs rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 transition-colors flex items-center gap-1.5"
                                  >
                                    {connHostTesting
                                      ? <><Loader2 size={12} className="animate-spin" />{isEn ? 'Testing…' : 'Teste…'}</>
                                      : isEn ? 'Test' : 'Testen'
                                    }
                                  </button>
                                  {connHostTestResult === 'ok' && (
                                    <span className="flex items-center gap-1 text-xs text-green-600 dark:text-green-400"><Check size={12} /> {isEn ? 'Connected' : 'Verbunden'}</span>
                                  )}
                                  {connHostTestResult === 'error' && connHostTestError && (
                                    <span className="flex items-center gap-1 text-xs text-red-500"><AlertCircle size={12} /> {connHostTestError}</span>
                                  )}
                                  {editingConn.host.trim() && (
                                    <a
                                      href={`http://${editingConn.host.trim()}/api-doc/`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="ml-auto flex items-center gap-1 text-xs text-blue-500 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
                                    >
                                      <ExternalLink size={11} /> Swagger UI
                                    </a>
                                  )}
                                </div>
                              </div>

                              {/* Realtime transport */}
                              <div className="flex flex-col gap-1">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? 'Realtime transport' : 'Echtzeit-Übertragung'}</span>
                                  <DefaultTag isEn={isEn} value="Socket.IO" />
                                </div>
                                <select
                                  value={editingConn.realtimeTransport}
                                  onChange={(e) => setEditingConn((prev) => prev ? { ...prev, realtimeTransport: e.target.value as 'longpolling' | 'socketio' } : prev)}
                                  className="px-2 py-1.5 text-xs rounded border bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-600 focus:outline-none focus:ring-1 focus:ring-blue-400"
                                >
                                  <option value="longpolling">{isEn ? 'Long polling (REST only, always available)' : 'Long Polling (nur REST, immer verfügbar)'}</option>
                                  <option value="socketio">{isEn ? 'Socket.IO (requires socketio adapter)' : 'Socket.IO (benötigt socketio-Adapter)'}</option>
                                </select>
                              </div>

                              {/* Socket.IO host (only when socketio selected) */}
                              {editingConn.realtimeTransport === 'socketio' && (
                                <div className="flex flex-col gap-1.5">
                                  <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? 'Socket.IO host (optional override)' : 'Socket.IO-Host (optionaler Override)'}</span>
                                  <input
                                    value={editingConn.socketHost}
                                    onChange={(e) => { setEditingConn((prev) => prev ? { ...prev, socketHost: e.target.value } : prev); setConnSioTestResult(null); setConnSioTestError(null); }}
                                    placeholder={`${editingConn.host.trim().split(':')[0] || '10.4.0.33'}:8084`}
                                    className="px-2 py-1.5 text-xs rounded border font-mono bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 placeholder-gray-400 focus:outline-none border-gray-300 dark:border-gray-600 focus:ring-1 focus:ring-blue-400"
                                  />
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      disabled={connSioTesting}
                                      onClick={testConnSocketConnection}
                                      className="px-2.5 py-1.5 text-xs rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 transition-colors flex items-center gap-1.5"
                                    >
                                      {connSioTesting
                                        ? <><Loader2 size={12} className="animate-spin" />{isEn ? 'Testing…' : 'Teste…'}</>
                                        : isEn ? 'Test' : 'Testen'
                                      }
                                    </button>
                                    {connSioTestResult === 'ok' && (
                                      <span className="flex items-center gap-1 text-xs text-green-600 dark:text-green-400"><Check size={12} /> {isEn ? 'Connected' : 'Verbunden'}</span>
                                    )}
                                    {connSioTestResult === 'error' && (
                                      <span className="flex items-center gap-1 text-xs text-red-500"><AlertCircle size={12} /> {connSioTestError}</span>
                                    )}
                                  </div>
                                </div>
                              )}

                              {/* Admin port */}
                              <div className="flex flex-col gap-1">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? 'Admin UI port (ioBroker Admin)' : 'Admin-Port (ioBroker Admin)'}</span>
                                  <DefaultTag isEn={isEn} value={String(defaults.adminPort)} />
                                </div>
                                <input
                                  type="number"
                                  min={1}
                                  max={65535}
                                  value={editingConn.adminPort}
                                  onChange={(e) => { const v = parseInt(e.target.value, 10); if (!isNaN(v)) setEditingConn((prev) => prev ? { ...prev, adminPort: v } : prev); }}
                                  className="w-full px-2 py-1.5 text-xs rounded border font-mono bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 focus:outline-none border-gray-300 dark:border-gray-600 focus:ring-1 focus:ring-blue-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                />
                                {editingConn.host.trim() && (
                                  <a
                                    href={`http://${editingConn.host.trim().split(':')[0]}:${editingConn.adminPort}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="self-start flex items-center gap-1 text-xs text-blue-500 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
                                  >
                                    <ExternalLink size={11} /> ioBroker Admin
                                  </a>
                                )}
                              </div>

                              {/* Save / Cancel buttons */}
                              <div className="flex gap-2 pt-1">
                                <button
                                  onClick={() => {
                                    const name = editingConn.name.trim();
                                    const host = editingConn.host.trim();
                                    if (!name || !host) return;
                                    const updated = connections.map((c) =>
                                      c.id === editingConn.id
                                        ? { ...c, name, host, socketHost: editingConn.socketHost.trim() || undefined, realtimeTransport: editingConn.realtimeTransport, adminPort: editingConn.adminPort }
                                        : c
                                    );
                                    setConnectionsState(updated);
                                    setConnections(updated);
                                    // If editing active connection: update appSettings draft + persist transport/host/adminPort
                                    if (isActive) {
                                      const prevHost = localStorage.getItem('ioBrokerHost') ?? '';
                                      localStorage.setItem('ioBrokerHost', host);
                                      setSettingsDraft((prev) => ({
                                        ...prev,
                                        realtimeTransport: editingConn.realtimeTransport,
                                        socketHost: editingConn.socketHost.trim(),
                                        adminPort: editingConn.adminPort,
                                      }));
                                      if (prevHost !== host) {
                                        // host changed — reload after cache clear
                                        void (async () => {
                                          await clearObjectsCache();
                                          window.location.reload();
                                        })();
                                        return;
                                      }
                                    }
                                    setEditingConn(null);
                                  }}
                                  disabled={!editingConn.name.trim() || !editingConn.host.trim()}
                                  className={`px-2.5 py-1.5 text-xs rounded text-white disabled:opacity-50 transition-colors ${isDirty ? 'bg-amber-500 hover:bg-amber-600 ring-2 ring-amber-400/60' : 'bg-blue-600 hover:bg-blue-700'}`}
                                >
                                  {isEn ? 'Save' : 'Speichern'}
                                </button>
                                <button
                                  onClick={() => setEditingConn(null)}
                                  className="px-2.5 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                                >
                                  {isEn ? 'Cancel' : 'Abbrechen'}
                                </button>
                              </div>
                            </div>
                          );
                          })()}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Add new connection */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? 'Add Connection' : 'Neue Verbindung'}</span>
                <div className="flex gap-2">
                  <input
                    value={newConnName}
                    onChange={(e) => setNewConnName(e.target.value)}
                    placeholder={isEn ? 'Name (e.g. Home)' : 'Name (z.B. Zuhause)'}
                    className="flex-1 px-2 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-blue-400"
                  />
                  <input
                    value={newConnHost}
                    onChange={(e) => setNewConnHost(e.target.value)}
                    placeholder="10.4.0.33:8093"
                    onKeyDown={(e) => { if (e.key === 'Enter') document.getElementById('add-conn-btn')?.click(); }}
                    className="flex-1 px-2 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 placeholder-gray-400 font-mono focus:outline-none focus:ring-1 focus:ring-blue-400"
                  />
                  <button
                    id="add-conn-btn"
                    onClick={() => {
                      const name = newConnName.trim();
                      const host = newConnHost.trim();
                      if (!name || !host) return;
                      const newConn: SavedConnection = { id: Date.now().toString(36) + Math.random().toString(36).slice(2), name, host };
                      const updated = [...connections, newConn];
                      setConnectionsState(updated);
                      setConnections(updated);
                      setNewConnName('');
                      setNewConnHost('');
                    }}
                    disabled={!newConnName.trim() || !newConnHost.trim()}
                    className="p-1.5 rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>

              <div className="border-t border-gray-200 dark:border-gray-700" />

              {/* ── Data ── */}
              <div className="flex flex-col gap-3">
                <SettingsGroupLabel isEn={isEn} en="Data" de="Daten" />
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? 'Auto-refresh objects' : 'Objekte auto-aktualisieren'}</span>
                      <DefaultTag isEn={isEn} value={isEn ? 'Off' : 'Aus'} />
                    </div>
                    <select value={settingsDraft.objectsRefreshInterval} onChange={(e) => setSettingsDraft((prev) => ({ ...prev, objectsRefreshInterval: e.target.value as 'off'|'30s'|'1m'|'5m'|'10m' }))}
                      className="h-7 px-2 text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-1 focus:ring-blue-400">
                      <option value="off">{isEn ? 'Off' : 'Aus'}</option>
                      <option value="30s">30s</option>
                      <option value="1m">1m</option>
                      <option value="5m">5m</option>
                      <option value="10m">10m</option>
                    </select>
                  </div>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed pl-1">
                    {isEn
                      ? 'Periodically reloads the full object list in the background — useful when ioBroker adapters add or remove objects during normal operation.'
                      : 'Lädt die vollständige Objektliste periodisch im Hintergrund neu — nützlich, wenn ioBroker-Adapter während des Betriebs Objekte hinzufügen oder entfernen.'}
                  </p>
                </div>
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
                        {isEn ? 'Reuse cache for up to' : 'Cache wiederverwenden für bis zu'}
                      </span>
                      <DefaultTag isEn={isEn} value={isEn ? '10 loads' : '10 Ladevorgänge'} />
                    </div>
                    <select value={settingsDraft.objectsCacheReloads} onChange={(e) => setSettingsDraft((prev) => ({ ...prev, objectsCacheReloads: e.target.value as 'off'|'5'|'10'|'20'|'50' }))}
                      className="h-7 px-2 text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-1 focus:ring-blue-400">
                      <option value="off">{isEn ? 'Off (always fresh)' : 'Aus (immer frisch)'}</option>
                      <option value="5">{isEn ? '5 loads' : '5 Ladevorgänge'}</option>
                      <option value="10">{isEn ? '10 loads' : '10 Ladevorgänge'}</option>
                      <option value="20">{isEn ? '20 loads' : '20 Ladevorgänge'}</option>
                      <option value="50">{isEn ? '50 loads' : '50 Ladevorgänge'}</option>
                    </select>
                  </div>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed pl-1">
                    {isEn
                      ? 'Stores the object list in IndexedDB and reuses it for up to this many page loads instead of re-downloading it every time. The manual refresh button always forces a fresh fetch.'
                      : 'Speichert die Objektliste in der IndexedDB und verwendet sie für bis zu so viele Seitenladevorgänge wieder, statt sie jedes Mal neu zu laden. Der manuelle Aktualisieren-Button erzwingt immer ein frisches Laden.'}
                  </p>
                </div>
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
                        {isEn ? 'Max. cache age' : 'Max. Cache-Alter'}
                      </span>
                      <DefaultTag isEn={isEn} value={isEn ? '24 hours' : '24 Stunden'} />
                    </div>
                    <select value={settingsDraft.objectsCacheTTL} onChange={(e) => setSettingsDraft((prev) => ({ ...prev, objectsCacheTTL: e.target.value as 'off'|'1h'|'6h'|'24h'|'7d' }))}
                      className="h-7 px-2 text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-1 focus:ring-blue-400">
                      <option value="off">{isEn ? 'Off (no limit)' : 'Aus (kein Limit)'}</option>
                      <option value="1h">{isEn ? '1 hour' : '1 Stunde'}</option>
                      <option value="6h">{isEn ? '6 hours' : '6 Stunden'}</option>
                      <option value="24h">{isEn ? '24 hours' : '24 Stunden'}</option>
                      <option value="7d">{isEn ? '7 days' : '7 Tage'}</option>
                    </select>
                  </div>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed pl-1">
                    {isEn
                      ? "Discards the cached object list once it exceeds this age, even if the load count limit hasn't been reached yet."
                      : 'Verwirft die gecachte Objektliste, sobald sie dieses Alter überschreitet — auch wenn das Lade-Limit noch nicht erreicht wurde.'}
                  </p>
                </div>
                <div className="flex flex-col gap-1">
                  <SettingsToggleRow isEn={isEn} labelEn="Fetch state values for visible rows only" labelDe="State-Werte nur für sichtbare Zeilen laden"
                    value={settingsDraft.loadOnlyVisibleStateValues} onToggle={() => setSettingsDraft((prev) => ({ ...prev, loadOnlyVisibleStateValues: !prev.loadOnlyVisibleStateValues }))} defaultValue={defaults.loadOnlyVisibleStateValues} />
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed pl-1">
                    {isEn
                      ? 'Reduces request size on large result sets by only fetching values for rows scrolled into view (reported by the table virtualizer), instead of every matching row. Rows scrolled into view briefly show as loading. Off by default — fetches values for all rows.'
                      : 'Reduziert die Anfragegröße bei großen Ergebnismengen, indem nur Werte für Zeilen geladen werden, die gerade sichtbar sind (vom Tabellen-Virtualizer gemeldet), statt für alle passenden Zeilen. Neu eingeblendete Zeilen zeigen kurz „lädt". Standardmäßig aus — lädt Werte für alle Zeilen.'}
                  </p>
                </div>
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? 'Value fetch limit' : 'Wert-Abruf-Limit'}</span>
                      <DefaultTag isEn={isEn} value={String(defaults.pageSize)} />
                    </div>
                    <select value={settingsDraft.pageSize} onChange={(e) => setSettingsDraft((prev) => ({ ...prev, pageSize: parseInt(e.target.value, 10) }))}
                      className="h-7 px-2 text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-1 focus:ring-blue-400">
                      {PAGE_SIZE_OPTIONS.map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed pl-1">
                    {isEn
                      ? 'Only used with "Fetch values for visible rows only": how many rows are fetched before the table reports its actual viewport. The table itself always shows all matching rows.'
                      : 'Wird nur mit „Werte nur für sichtbare Zeilen laden" verwendet: für wie viele Zeilen Werte geladen werden, bevor die Tabelle ihren tatsächlichen Sichtbereich meldet. Die Tabelle zeigt immer alle passenden Zeilen.'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Tab: Namespaces */}
          {settingsTab === 'namespaces' && (
            <div className="flex flex-col gap-5">

              {/* ── ID prefix stripping ── */}
              <div className="flex flex-col gap-3">
                <SettingsGroupLabel isEn={isEn} en="Included namespaces" de="Inkludierte Namespaces" />
                <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-relaxed">
                  {isEn
                    ? 'When configured, only objects from these namespaces are fetched from the API — reducing transfer size and processing. Enums (rooms/functions) are always fetched. Empty = fetch everything. Example: "alias.0." fetches only alias objects.'
                    : 'Wenn konfiguriert, werden nur Objekte aus diesen Namespaces von der API abgerufen — weniger Daten, weniger Verarbeitung. Enums (Räume/Funktionen) werden immer geladen. Leer = alles laden. Beispiel: "alias.0." lädt nur Alias-Objekte.'}
                </p>
                <div className="flex items-center gap-2">
                  <NamespaceInput
                    value={newStripPrefix}
                    onChange={setNewStripPrefix}
                    onAdd={addStripPrefix}
                    suggestions={namespaceSuggestions.filter((s) => !(settingsDraft.includeIdPrefixes ?? []).includes(s))}
                    isEn={isEn}
                  />
                  <button onClick={() => addStripPrefix()} className="px-2.5 py-1.5 text-xs rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors">
                    {isEn ? 'Add' : 'Hinzufügen'}
                  </button>
                </div>
                <div className="rounded border border-gray-200 dark:border-gray-700 bg-gray-50/60 dark:bg-gray-800/40">
                  {(settingsDraft.includeIdPrefixes ?? []).length === 0 ? (
                    <div className="px-3 py-2 text-xs text-gray-400 dark:text-gray-500">
                      {isEn ? 'No prefixes configured' : 'Keine Präfixe konfiguriert'}
                    </div>
                  ) : (
                    <ul className="divide-y divide-gray-200 dark:divide-gray-700">
                      {(settingsDraft.includeIdPrefixes ?? []).map((prefix) => (
                        <li key={prefix} className="flex items-center justify-between gap-2 px-3 py-2">
                          <span className="text-xs font-mono text-gray-700 dark:text-gray-300 truncate">{prefix}</span>
                          <button
                            onClick={() => setSettingsDraft((prev) => ({ ...prev, includeIdPrefixes: (prev.includeIdPrefixes ?? []).filter((p) => p !== prefix) }))}
                            title={isEn ? 'Remove' : 'Entfernen'}
                            className="shrink-0 p-1 rounded text-gray-400 hover:text-red-500 hover:bg-red-500/10 dark:hover:text-red-400 transition-colors"
                          >
                            <Trash2 size={12} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

            </div>
          )}
        </div>
        <div className="px-4 py-3 border-t border-gray-200 dark:border-gray-700 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              onClick={resetSettingsToDefault}
              className="px-3 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-600 text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors"
            >
              {isEn ? 'Reset settings' : 'Einstellungen zurücksetzen'}
            </button>
            <ClearLocalStorageButton isEn={isEn} />
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-3 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
            >
              {isEn ? 'Cancel' : 'Abbrechen'}
            </button>
            <button
              onClick={saveSettings}
              className="px-3 py-1.5 text-xs rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors"
            >
              {isEn ? 'Save' : 'Speichern'}
            </button>
          </div>
        </div>
    </Modal>
  );
}

function NamespaceInput({ value, onChange, onAdd, suggestions, isEn }: {
  value: string;
  onChange: (v: string) => void;
  onAdd: (directVal?: string) => void;
  suggestions: string[];
  isEn: boolean;
}) {
  const [open, setOpen] = useState(false);

  const filtered = value.trim()
    ? suggestions.filter((s) => s.toLowerCase().includes(value.toLowerCase()))
    : suggestions;

  const pick = (s: string) => {
    onChange(s);
    setOpen(false);
  };

  return (
    <div className="relative flex-1">
      <input
        type="text"
        value={value}
        onChange={(e) => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { onAdd(); setOpen(false); }
          else if (e.key === 'Escape') setOpen(false);
        }}
        placeholder={isEn ? 'e.g. mqtt.0.' : 'z.B. mqtt.0.'}
        className="w-full px-2 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-400 font-mono"
      />
      {open && filtered.length > 0 && (
        <ul className="absolute left-0 top-full mt-1 z-50 w-full max-h-48 overflow-y-auto rounded border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 shadow-lg">
          {filtered.map((s) => (
            <li key={s}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { pick(s); onAdd(s); }}
                className="w-full px-2.5 py-1.5 text-left text-xs font-mono text-gray-700 dark:text-gray-300 hover:bg-blue-500/10 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
              >
                {s}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ClearLocalStorageButton({ isEn }: { isEn: boolean }) {
  const [open, setOpen] = useState(false);

  const handleConfirm = () => {
    localStorage.clear();
    window.location.reload();
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="px-3 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-600 text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors"
      >
        {isEn ? 'Clear local storage' : 'Local Storage löschen'}
      </button>
      {open && (
        <Modal
          onClose={() => setOpen(false)}
          panelClassName="w-80 p-5 flex flex-col gap-4"
          layer="nested"
          titleId="clear-storage-title"
        >
            <div className="flex flex-col gap-1">
              <span id="clear-storage-title" className="text-sm font-semibold text-gray-800 dark:text-gray-100">
                {isEn ? 'Clear local storage?' : 'Local Storage löschen?'}
              </span>
              <span className="text-xs text-gray-500 dark:text-gray-400">
                {isEn
                  ? 'All settings, column widths, and cached data will be deleted. The page reloads afterwards.'
                  : 'Alle Einstellungen, Spaltenbreiten und gecachte Daten werden gelöscht. Die Seite lädt danach neu.'}
              </span>
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setOpen(false)}
                className="px-3 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
              >
                {isEn ? 'Cancel' : 'Abbrechen'}
              </button>
              <button
                onClick={handleConfirm}
                className="px-3 py-1.5 text-xs rounded bg-red-600 text-white hover:bg-red-700 transition-colors"
              >
                {isEn ? 'Delete & reload' : 'Löschen & neu laden'}
              </button>
            </div>
        </Modal>
      )}
    </>
  );
}

function SettingsGroupLabel({ isEn, en, de }: { isEn: boolean; en: string; de: string }) {
  return (
    <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">
      {isEn ? en : de}
    </div>
  );
}

// Small corner dot marking the option that is the shipped default. bg-current so
// it stays legible on both the selected (filled) and unselected button states.
function DefaultDot({ show, isEn }: { show: boolean; isEn: boolean }) {
  if (!show) return null;
  const title = isEn ? 'Default' : 'Standard';
  return (
    <span
      title={title}
      aria-label={title}
      className="absolute top-1 right-1 w-2 h-2 rounded-full bg-blue-400 ring-1 ring-white/80 shadow-[0_0_6px_1px] shadow-blue-400/70"
    />
  );
}

// Inline pill naming the shipped default value, for controls whose default is a
// concrete value (a port, a transport) rather than an on/off state.
function DefaultTag({ isEn, value }: { isEn: boolean; value: string }) {
  const label = isEn ? 'Default' : 'Standard';
  return (
    <span
      title={`${label}: ${value}`}
      className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700/50 text-[9px] font-medium uppercase tracking-wide text-gray-400 dark:text-gray-500 whitespace-nowrap"
    >
      {label}: {value}
    </span>
  );
}

function SettingsToggleRow({ isEn, labelEn, labelDe, value, onToggle, defaultValue }: {
  isEn: boolean; labelEn: string; labelDe: string; value: boolean; onToggle: () => void; defaultValue?: boolean;
}) {
  const onOff = (v: boolean) => (v ? (isEn ? 'on' : 'an') : (isEn ? 'off' : 'aus'));
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? labelEn : labelDe}</span>
      <div className="flex items-center gap-2 shrink-0">
        {defaultValue !== undefined && (
          <span
            title={`${isEn ? 'Default' : 'Standard'}: ${onOff(defaultValue)}`}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700/50 text-[9px] font-medium uppercase tracking-wide text-gray-400 dark:text-gray-500 whitespace-nowrap"
          >
            {isEn ? 'Default' : 'Standard'}
            <span className={`w-1.5 h-1.5 rounded-full ${defaultValue ? 'bg-blue-500' : 'bg-gray-300 dark:bg-gray-500'}`} />
          </span>
        )}
        <button type="button" onClick={onToggle}
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${value ? 'bg-blue-500' : 'bg-gray-300 dark:bg-gray-600'}`}>
          <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${value ? 'translate-x-5' : 'translate-x-0.5'}`} />
        </button>
      </div>
    </div>
  );
}
