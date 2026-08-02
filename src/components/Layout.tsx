import { useState, useCallback, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Sun, Moon, Eclipse, Flower2, PanelLeftClose, PanelLeftOpen, Settings, CircleHelp, Maximize, Minimize, RefreshCw, ExternalLink, Info, WifiOff, FilterX, Columns2, ArrowLeft, ArrowRight, Server, ChevronDown, Check, Download, Play, Pause } from 'lucide-react';
import { getConnections, getActiveConnectionId, switchToConnection } from '../api/iobroker';
import type { SavedConnection } from '../api/iobroker';
import { useTheme } from '../context/ThemeContext';
import HostConnectedButton from './HostConnectedButton';
import { useUIContext } from '../context/UIContext';
import { useFilterContext } from '../context/FilterContext';
import { useSelectionContext } from '../context/SelectionContext';
import { useInstallPrompt } from '../hooks/useInstallPrompt';
import { formatTooltipTime } from './history/HistoryChartUtils';
import Modal from './ui/Modal';

const LS_HOST_KEY = 'ioBrokerHost';
const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);

interface LayoutProps {
  sidebar: React.ReactNode;
  children: React.ReactNode;
  apiConnected?: boolean;
  realtimeTransport?: 'longpolling' | 'socketio';
  realtimeStatus?: { supported: boolean | null; connected: boolean };
  realtimeFallback?: boolean;
  browserOffline?: boolean;
  lastUpdated?: number;
  onManualRefresh?: () => void;
  /** true when live communication is paused */
  paused?: boolean;
  /** toggles the paused flag */
  onTogglePause?: () => void;
  onConfirmScriptRefresh?: () => void;
  headerExtra?: React.ReactNode;
  onExtraReset?: () => void;
  onFocusSearch?: () => void;
}

const LS_SIDEBAR_WIDTH = 'iobroker-explorer-sidebar-width';
const LS_SIDEBAR_COLLAPSED = 'iobroker-explorer-sidebar-collapsed';

export default function Layout({ sidebar, children, apiConnected = true, realtimeTransport, realtimeStatus, realtimeFallback = false, browserOffline = false, lastUpdated, onManualRefresh, paused = false, onTogglePause, onConfirmScriptRefresh, headerExtra, onExtraReset, onFocusSearch }: LayoutProps) {
  const {
    appSettings, confirmScriptRefresh, scriptLastUpdated,
    setConfirmScriptRefresh, openSettings, setShortcutsOpen, setPaletteOpen,
    persistSettings,
  } = useUIContext();
  const { handleSidebarToggle, hasAnyFilter, resetAllFilters, canGoBack, goBack, canGoForward, goForward } = useFilterContext();
  const { canInstall, install } = useInstallPrompt();
  const language = appSettings.language;
  const adminPort = appSettings.adminPort;
  const onSidebarToggle = handleSidebarToggle;
  const onOpenSettings = openSettings;
  const onShowShortcuts = () => setShortcutsOpen(true);
  const onCancelScriptRefresh = () => setConfirmScriptRefresh(false);
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const stored = parseInt(localStorage.getItem(LS_SIDEBAR_WIDTH) ?? '', 10);
    return Number.isFinite(stored) ? Math.max(180, Math.min(600, stored)) : 360;
  });
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
  const [collapsed, setCollapsed] = useState(() =>
    window.innerWidth < 768 ? true : localStorage.getItem(LS_SIDEBAR_COLLAPSED) === 'true'
  );
  const dragging = useRef(false);
  const startX = useRef(0);
  const startWidth = useRef(0);
  const sidebarWidthRef = useRef(sidebarWidth);
  const collapsedRef = useRef(collapsed);
  const { editorOpen, editorSurface } = useSelectionContext();
  /** Set when this component auto-collapsed the sidebar for the drawer, so
   *  close can restore it — and a manual toggle in between can disclaim it. */
  const autoCollapsedRef = useRef(false);
  const { theme, cycle } = useTheme();
  const [isFullscreen, setIsFullscreen] = useState(!!document.fullscreenElement);

  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  useEffect(() => {
    const handler = () => {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
      if (mobile) {
        setCollapsed(true);
        if (onSidebarToggle) setTimeout(onSidebarToggle, 0);
      }
    };
    window.addEventListener('resize', handler);
    return () => window.removeEventListener('resize', handler);
  }, [onSidebarToggle]);

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen();
    } else {
      void document.exitFullscreen();
    }
  }

  const currentHost = localStorage.getItem(LS_HOST_KEY) ?? window.__CONFIG__?.ioBrokerHost ?? '';
  const [connections] = useState<SavedConnection[]>(() => getConnections());
  const [activeConnId] = useState<string | null>(() => getActiveConnectionId());
  const activeConn = connections.find((c) => c.id === activeConnId) ?? connections[0] ?? null;
  const [connDropdownOpen, setConnDropdownOpen] = useState(false);
  const connDropdownRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!connDropdownOpen) return;
    const close = (e: MouseEvent) => {
      if (!connDropdownRef.current?.contains(e.target as Node)) setConnDropdownOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [connDropdownOpen]);

  useEffect(() => {
    sidebarWidthRef.current = sidebarWidth;
  }, [sidebarWidth]);

  useEffect(() => {
    collapsedRef.current = collapsed;
  }, [collapsed]);

  // Auto-collapse the sidebar while the drawer is open to make room, but
  // only in memory: LS_SIDEBAR_COLLAPSED is the user's stated preference and
  // must not be overwritten by this. Restore on close only if we were the
  // ones who collapsed it — a manual toggle in between clears the ref below.
  //
  // The full-screen dialog surface already covers the sidebar itself, so it
  // never needs the extra room — `wantCollapsed` stays false for it. Reads
  // `editorSurface`, not `appSettings.editorAsModal` directly: the surface is
  // frozen for the lifetime of an open editor (see SelectionContext), so
  // flipping the setting mid-session does *not* retroactively collapse or
  // restore the sidebar — that only happens the next time the editor opens.
  const wantCollapsed = editorOpen && editorSurface === 'drawer';
  useEffect(() => {
    if (wantCollapsed) {
      if (!collapsedRef.current) {
        autoCollapsedRef.current = true;
        setCollapsed(true);
        if (onSidebarToggle) setTimeout(onSidebarToggle, 210);
      }
    } else if (autoCollapsedRef.current) {
      autoCollapsedRef.current = false;
      setCollapsed(false);
      if (onSidebarToggle) setTimeout(onSidebarToggle, 210);
    }
  }, [wantCollapsed, onSidebarToggle]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'b') {
        e.preventDefault();
        autoCollapsedRef.current = false;
        setCollapsed((c) => {
          const next = !c;
          localStorage.setItem(LS_SIDEBAR_COLLAPSED, String(next));
          if (onSidebarToggle) setTimeout(onSidebarToggle, 210);
          return next;
        });
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onSidebarToggle]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl/Cmd+K must open the palette even from the search box, so it is
      // checked before the input early-return below.
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setPaletteOpen(true);
        return;
      }
      const tag = (e.target as HTMLElement).tagName;
      const editable = (e.target as HTMLElement).isContentEditable;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || editable) return;
      if (e.key === '?') {
        e.preventDefault();
        onShowShortcuts?.();
      }
      if (e.key === '.' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        onOpenSettings?.();
      }
      if (e.key === 'f' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        onFocusSearch?.();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onShowShortcuts, onOpenSettings, onFocusSearch, setPaletteOpen]);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    dragging.current = true;
    startX.current = e.clientX;
    startWidth.current = sidebarWidthRef.current;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const handleMouseMove = (e: MouseEvent) => {
      if (!dragging.current) return;
      const newWidth = startWidth.current + (e.clientX - startX.current);
      setSidebarWidth(Math.max(180, Math.min(600, newWidth)));
    };

    const handleMouseUp = () => {
      dragging.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      setSidebarWidth((w) => { localStorage.setItem(LS_SIDEBAR_WIDTH, String(w)); return w; });
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  }, []);

  return (
    <>
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[9999] focus:px-4 focus:py-2 focus:rounded focus:bg-blue-600 focus:text-white focus:text-sm focus:font-medium focus:shadow-lg"
    >
      {language === 'en' ? 'Skip to main content' : 'Zum Hauptinhalt springen'}
    </a>
    <div className="h-screen flex flex-col bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100">
      {/* Header */}
      <header className="relative flex items-center justify-between px-4 py-3 bg-gray-100 border-b border-gray-200 dark:bg-gray-800 dark:border-gray-700 shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={() => { autoCollapsedRef.current = false; setCollapsed((c) => { const next = !c; localStorage.setItem(LS_SIDEBAR_COLLAPSED, String(next)); return next; }); if (onSidebarToggle) setTimeout(onSidebarToggle, 210); }}
            className={`p-1.5 rounded-lg transition-colors ${collapsed ? 'text-blue-600 bg-blue-500/15 hover:bg-blue-500/25 dark:text-blue-400 dark:bg-blue-500/20 dark:hover:bg-blue-500/30' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-700'}`}
            title={collapsed ? (language === 'en' ? `Expand sidebar (${isMac ? '⌘B' : 'Ctrl+B'})` : `Sidebar ausklappen (${isMac ? '⌘B' : 'Ctrl+B'})`) : (language === 'en' ? `Collapse sidebar (${isMac ? '⌘B' : 'Ctrl+B'})` : `Sidebar einklappen (${isMac ? '⌘B' : 'Ctrl+B'})`)}
            aria-label={collapsed ? (language === 'en' ? 'Expand sidebar' : 'Sidebar ausklappen') : (language === 'en' ? 'Collapse sidebar' : 'Sidebar einklappen')}
          >
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
          <img src="/favicon.svg" alt="" className="w-6 h-6 shrink-0" />
          <h1 className="hidden sm:flex items-center gap-2 text-lg font-semibold text-gray-900 dark:text-white">
            ioBroker Object Explorer
            {import.meta.env.DEV && (
              <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-500 text-black" title="Development build">DEV</span>
            )}
          </h1>
          <div className="hidden sm:block w-px h-4 bg-gray-300 dark:bg-gray-600" />
          <button
            onClick={goBack}
            disabled={!canGoBack}
            title={language === 'en' ? 'Back (filter history)' : 'Zurück (Filter-Verlauf)'}
            className="hidden sm:block p-1.5 rounded-lg text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            <ArrowLeft size={15} />
          </button>
          <button
            onClick={goForward}
            disabled={!canGoForward}
            title={language === 'en' ? 'Forward (filter history)' : 'Vorwärts (Filter-Verlauf)'}
            className="hidden sm:block p-1.5 rounded-lg text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            <ArrowRight size={15} />
          </button>
        </div>
        {hasAnyFilter && (
          <div className="absolute left-1/2 -translate-x-1/2 pointer-events-none">
            <button
              onClick={() => { resetAllFilters(); onExtraReset?.(); }}
              className="pointer-events-auto flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-amber-500/15 text-amber-600 hover:bg-amber-500/25 dark:text-amber-400 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 transition-colors border border-amber-400/30"
              title={language === 'en' ? 'Reset all filters' : 'Alle Filter zurücksetzen'}
            >
              <FilterX size={13} />
              {language === 'en' ? 'Reset Filters' : 'Filter zurücksetzen'}
            </button>
          </div>
        )}
        <div className="flex items-center gap-3">
          {connections.length > 0 && (
            <div ref={connDropdownRef} className="relative">
              <button
                onClick={() => setConnDropdownOpen((v) => !v)}
                className="flex items-center gap-1.5 px-2 py-1 rounded-md text-xs transition-colors text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700"
                title={language === 'en' ? 'Switch connection' : 'Verbindung wechseln'}
              >
                <Server size={12} className="shrink-0 text-gray-400 dark:text-gray-500" />
                <span className="max-w-[100px] truncate hidden sm:inline">{activeConn?.name ?? currentHost}</span>
                <ChevronDown size={11} className={`shrink-0 text-gray-400 transition-transform ${connDropdownOpen ? 'rotate-180' : ''}`} />
              </button>
              {connDropdownOpen && (
                <div className="absolute right-0 top-full mt-1 z-50 min-w-[200px] rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-xl overflow-hidden">
                  <div className="px-3 py-2 border-b border-gray-100 dark:border-gray-700">
                    <span className="text-[11px] font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wide">
                      {language === 'en' ? 'Connections' : 'Verbindungen'}
                    </span>
                  </div>
                  <ul>
                    {connections.map((conn) => {
                      const isActive = conn.id === activeConnId || conn.id === activeConn?.id;
                      return (
                        <li key={conn.id}>
                          <button
                            onClick={() => {
                              if (isActive) { setConnDropdownOpen(false); return; }
                              void switchToConnection(conn);
                            }}
                            className={`w-full px-3 py-2.5 text-left flex items-center gap-2.5 transition-colors ${
                              isActive
                                ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                                : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                            }`}
                          >
                            <Server size={12} className="shrink-0 opacity-60" />
                            <div className="flex-1 min-w-0">
                              <div className="text-xs font-medium truncate">{conn.name}</div>
                              <div className="text-[11px] font-mono text-gray-400 dark:text-gray-500 truncate">{conn.host}</div>
                            </div>
                            {isActive && <Check size={12} className="shrink-0" />}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="px-3 py-2 border-t border-gray-100 dark:border-gray-700">
                    <button
                      onClick={() => { setConnDropdownOpen(false); openSettings(); }}
                      className="text-[11px] text-blue-500 dark:text-blue-400 hover:underline"
                    >
                      {language === 'en' ? 'Manage connections...' : 'Verbindungen verwalten...'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          <HostConnectedButton
            apiConnected={apiConnected}
            realtimeTransport={realtimeTransport}
            realtimeStatus={realtimeStatus}
            realtimeFallback={realtimeFallback}
            paused={paused}
            lastUpdated={lastUpdated}
          />
          <div className="hidden sm:block w-px h-4 bg-gray-300 dark:bg-gray-600" />
          <span className="hidden sm:inline text-[10px] font-mono text-gray-400 dark:text-gray-600 select-none" title="App version">v{__APP_VERSION__}</span>
          {import.meta.env.DEV && __GIT_BRANCH__ && (
            <span className="hidden sm:inline text-[10px] font-mono text-amber-500 dark:text-amber-400 select-none" title="Git branch">⎇ {__GIT_BRANCH__}</span>
          )}
          <div className="hidden sm:block w-px h-4 bg-gray-300 dark:bg-gray-600" />
          {onTogglePause && (
            <button
              onClick={onTogglePause}
              className={`p-1.5 rounded-lg transition-colors ${paused ? 'text-amber-600 bg-amber-500/15 hover:bg-amber-500/25 dark:text-amber-400 dark:bg-amber-500/20 dark:hover:bg-amber-500/30' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-700'}`}
              title={paused ? (language === 'en' ? 'Resume communication' : 'Kommunikation fortsetzen') : (language === 'en' ? 'Pause communication' : 'Kommunikation pausieren')}
              aria-label={paused ? (language === 'en' ? 'Resume communication' : 'Kommunikation fortsetzen') : (language === 'en' ? 'Pause communication' : 'Kommunikation pausieren')}
            >
              {paused ? <Play size={16} /> : <Pause size={16} />}
            </button>
          )}
          {onManualRefresh && (
            <button
              onClick={onManualRefresh}
              disabled={paused}
              className={`p-1.5 rounded-lg transition-colors ${paused ? 'text-gray-300 dark:text-gray-600 cursor-not-allowed' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-700'}`}
              title={paused ? (language === 'en' ? 'Paused — resume to refresh' : 'Pausiert — zum Aktualisieren fortsetzen') : (language === 'en' ? 'Refresh' : 'Aktualisieren')}
              aria-label={language === 'en' ? 'Refresh' : 'Aktualisieren'}
            >
              <RefreshCw size={16} />
            </button>
          )}
          <div className="hidden sm:block w-px h-4 bg-gray-300 dark:bg-gray-600" />
          {currentHost && appSettings.showAdminLink && (
            <a
              href={`http://${currentHost.split(':')[0]}:${adminPort}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:block p-1.5 rounded-lg text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-700 transition-colors"
              title={language === 'en' ? 'Open ioBroker Admin' : 'ioBroker Admin öffnen'}
              aria-label={language === 'en' ? 'Open ioBroker Admin' : 'ioBroker Admin öffnen'}
            >
              <ExternalLink size={16} />
            </a>
          )}
          <button
            onClick={cycle}
            className="hidden sm:block p-1.5 rounded-lg transition-colors text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-700"
            title={theme === 'light' ? 'Dark Mode' : theme === 'dark' ? 'Abyss Mode' : theme === 'abyss' ? 'Catppuccin Frappé Mode' : theme === 'catppuccin-frappe' ? 'Catppuccin Macchiato Mode' : theme === 'catppuccin-macchiato' ? 'Catppuccin Mocha Mode' : 'Light Mode'}
            aria-label={theme === 'light' ? 'Dark Mode' : theme === 'dark' ? 'Abyss Mode' : theme === 'abyss' ? 'Catppuccin Frappé Mode' : theme === 'catppuccin-frappe' ? 'Catppuccin Macchiato Mode' : theme === 'catppuccin-macchiato' ? 'Catppuccin Mocha Mode' : 'Light Mode'}
          >
            {theme === 'light' ? <Moon size={16} /> : theme === 'dark' ? <Eclipse size={16} /> : theme === 'abyss' ? <Flower2 size={16} /> : theme === 'catppuccin-frappe' ? <Flower2 size={16} /> : theme === 'catppuccin-macchiato' ? <Flower2 size={16} /> : <Sun size={16} />}
          </button>
          <div className="hidden sm:block w-px h-4 bg-gray-300 dark:bg-gray-600" />
          <button
            onClick={() => persistSettings({ ...appSettings, panel2Open: !appSettings.panel2Open })}
            className={`hidden sm:block p-1.5 rounded-lg transition-colors ${appSettings.panel2Open ? 'text-blue-600 bg-blue-500/15 hover:bg-blue-500/25 dark:text-blue-400 dark:bg-blue-500/20 dark:hover:bg-blue-500/30' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-700'}`}
            title={language === 'en' ? 'Dual pane view' : 'Zwei-Panel-Ansicht'}
            aria-label={language === 'en' ? 'Dual pane view' : 'Zwei-Panel-Ansicht'}
          >
            <Columns2 size={16} />
          </button>
          {headerExtra}
          {canInstall && (
            <button
              onClick={install}
              className="hidden sm:block p-1.5 rounded-lg text-blue-600 hover:text-blue-700 hover:bg-blue-100 dark:text-blue-400 dark:hover:text-blue-300 dark:hover:bg-blue-900/30 transition-colors"
              title={language === 'en' ? 'Install app' : 'App installieren'}
              aria-label={language === 'en' ? 'Install app' : 'App installieren'}
            >
              <Download size={16} />
            </button>
          )}
          <button
            onClick={onShowShortcuts}
            className="hidden sm:block p-1.5 rounded-lg text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-700 transition-colors"
            title={language === 'en' ? 'Help (?)' : 'Hilfe (?)'}
            aria-label={language === 'en' ? 'Help' : 'Hilfe'}
          >
            <CircleHelp size={16} />
          </button>
          <button
            onClick={toggleFullscreen}
            className="hidden sm:block p-1.5 rounded-lg text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-700 transition-colors"
            title={isFullscreen ? (language === 'en' ? 'Exit fullscreen' : 'Vollbild beenden') : (language === 'en' ? 'Fullscreen' : 'Vollbild')}
            aria-label={isFullscreen ? (language === 'en' ? 'Exit fullscreen' : 'Vollbild beenden') : (language === 'en' ? 'Fullscreen' : 'Vollbild')}
          >
            {isFullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
          </button>
          <button
            onClick={onOpenSettings}
            className="p-1.5 rounded-lg text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-700 transition-colors"
            title={language === 'en' ? `Settings (${isMac ? '⌘.' : 'Ctrl+.'})` : `Einstellungen (${isMac ? '⌘.' : 'Ctrl+.'})`}
            aria-label={language === 'en' ? 'Settings' : 'Einstellungen'}
          >
            <Settings size={16} />
          </button>
        </div>
      </header>

      {/* Body */}
      <div className="flex flex-1 overflow-hidden relative">
        {/* Mobile backdrop */}
        {isMobile && !collapsed && (
          <div
            className="fixed inset-0 z-30 bg-black/40"
            onClick={() => { setCollapsed(true); if (onSidebarToggle) setTimeout(onSidebarToggle, 210); }}
          />
        )}

        {/* Sidebar – flex on desktop, fixed drawer on mobile */}
        <aside
          className={`border-r border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900 overflow-hidden shrink-0 transition-[width,transform] duration-200 ${
            isMobile
              ? 'fixed top-0 left-0 h-full z-40 pt-[52px]'
              : ''
          }`}
          style={isMobile
            ? { width: sidebarWidth, transform: collapsed ? `translateX(-${sidebarWidth}px)` : 'translateX(0)' }
            : { width: collapsed ? 0 : sidebarWidth }
          }
        >
          {sidebar}
        </aside>

        {/* Resize Handle – desktop only, nur wenn ausgeklappt */}
        {!isMobile && !collapsed && (
          <div
            className="w-1 shrink-0 cursor-col-resize hover:bg-blue-500/50 active:bg-blue-500/70 transition-colors"
            onMouseDown={handleMouseDown}
          />
        )}

        {/* Main Content */}
        <main id="main-content" className="flex-1 overflow-hidden flex flex-col bg-white dark:bg-gray-900">
          <div className="flex-1 overflow-hidden p-0 flex flex-col">{children}</div>
        </main>
      </div>
    </div>
    {paused && (
      <div className="pointer-events-none fixed inset-0 z-[9998] ring-4 ring-inset ring-amber-500/70 dark:ring-amber-400/60" aria-hidden="true" />
    )}
    {confirmScriptRefresh && (
      <Modal
        onClose={onCancelScriptRefresh}
        panelClassName="w-full max-w-sm p-6 flex flex-col gap-4"
        titleId="script-refresh-title"
      >
          <div className="flex items-start gap-3">
            <Info size={18} className="text-blue-500 shrink-0 mt-0.5" />
            <div>
              <p id="script-refresh-title" className="text-sm font-semibold text-gray-800 dark:text-gray-100 mb-1">
                {language === 'en' ? 'Refresh script index?' : 'Skript-Index aktualisieren?'}
              </p>
              {scriptLastUpdated && (
                <p className="text-xs text-gray-400 dark:text-gray-500 font-mono mb-1">
                  {language === 'en' ? 'Last update:' : 'Zuletzt:'} {formatTooltipTime(scriptLastUpdated, appSettings.dateFormat)}
                </p>
              )}
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {language === 'en'
                  ? 'This scans the source code of all scripts and may take several seconds depending on the number of scripts and datapoints.'
                  : 'Dieser Vorgang durchsucht den gesamten Quellcode aller Skripte und kann je nach Anzahl der Skripte und Datenpunkte mehrere Sekunden dauern.'}
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              onClick={onCancelScriptRefresh}
              className="px-4 py-1.5 text-xs rounded-lg border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
            >
              {language === 'en' ? 'Cancel' : 'Abbrechen'}
            </button>
            <button
              onClick={onConfirmScriptRefresh}
              className="px-4 py-1.5 text-xs rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium"
            >
              {language === 'en' ? 'Continue' : 'Fortfahren'}
            </button>
          </div>
      </Modal>
    )}
    {(browserOffline || !apiConnected) && createPortal(
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm">
        <div className="flex flex-col items-center gap-4 px-8 py-7 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl max-w-sm w-full mx-4 text-center">
          {browserOffline
            ? <WifiOff size={36} className="text-gray-400 dark:text-gray-500" />
            : <WifiOff size={36} className="text-amber-500 animate-pulse" />
          }
          <div>
            <p className="text-sm font-semibold text-gray-800 dark:text-gray-100 mb-1">
              {browserOffline
                ? (language === 'en' ? 'No internet connection' : 'Keine Internetverbindung')
                : (language === 'en' ? 'ioBroker unreachable' : 'ioBroker nicht erreichbar')
              }
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {browserOffline
                ? (language === 'en' ? 'Check your network and try again.' : 'Netzwerkverbindung prüfen und erneut versuchen.')
                : (language === 'en' ? 'Retrying in the background…' : 'Verbindung wird im Hintergrund wiederhergestellt…')
              }
            </p>
          </div>
          {!browserOffline && (
            <div className="flex items-center gap-1.5 text-xs text-gray-400 dark:text-gray-500 font-mono">
              <RefreshCw size={11} className="animate-spin" style={{ animationDuration: '2s' }} />
              {currentHost}
            </div>
          )}
        </div>
      </div>,
      document.body
    )}
    </>
  );
}
