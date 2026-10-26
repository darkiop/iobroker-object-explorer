import { useState } from 'react';
import { X, CircleHelp, Search, Keyboard, MousePointerClick, CheckSquare, ArrowLeftRight, History, Mic2, Code2, Wand2, ChevronDown, BarChart2, Columns2, TrendingUp, PanelLeft, FolderTree, Table2, SlidersHorizontal, FilePenLine, Settings, LineChart, Wifi, Filter, Lock, Bookmark, Wrench, Move, FolderX, Database, Hash, Copy, Download, Unlink, Upload, Archive, Rows3, Server, AlignLeft } from 'lucide-react';
import Modal from '../ui/Modal';

interface Props {
  onClose: () => void;
  language?: 'en' | 'de';
}

const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);

interface Shortcut {
  keys: string[];
  descEn: string;
  descDe: string;
}

interface SearchCommand {
  example: string;
  descEn: string;
  descDe: string;
}

const SHORTCUTS: Shortcut[] = [
  { keys: [isMac ? '⌘ K' : 'Ctrl K'], descEn: 'Open command palette', descDe: 'Befehlspalette öffnen' },
  { keys: [isMac ? '⌘ B' : 'Ctrl B'], descEn: 'Toggle sidebar', descDe: 'Seitenleiste ein-/ausblenden' },
  { keys: [isMac ? '⌘ F' : 'Ctrl F'], descEn: 'Focus search', descDe: 'Suche fokussieren' },
  { keys: [isMac ? '⌘ .' : 'Ctrl .'], descEn: 'Open settings', descDe: 'Einstellungen öffnen' },
  { keys: ['?'], descEn: 'Show this help', descDe: 'Diese Hilfe anzeigen' },
  { keys: ['Esc'], descEn: 'Close modal / object editor / deselect', descDe: 'Modal / Objekt-Editor schließen / Auswahl aufheben' },
  { keys: ['↑', '↓'], descEn: 'Navigate rows (drawer follows if open)', descDe: 'Zeilen navigieren (Drawer zieht mit, falls offen)' },
  { keys: ['Enter'], descEn: 'Open focused row in the object editor', descDe: 'Fokussierte Zeile im Objekt-Editor öffnen' },
  { keys: ['Tab'], descEn: 'Switch active panel (dual-pane mode)', descDe: 'Aktives Panel wechseln (Zwei-Panel-Ansicht)' },
  { keys: ['Tab', 'Shift Tab'], descEn: 'Indent / dedent in the JSON tab (Shift Tab with nothing to remove leaves the editor)', descDe: 'Im JSON-Tab ein-/ausrücken (Shift Tab ohne Einrückung verlässt den Editor)' },
  { keys: ['Enter'], descEn: 'JSON tab: keep the indent, open a block between { and }', descDe: 'JSON-Tab: Einrückung halten, zwischen { und } einen Block öffnen' },
  { keys: ['Esc'], descEn: 'Clear focused column filter input, or (table focused) every column filter in that pane', descDe: 'Fokussierten Spaltenfilter leeren, oder (Tabelle fokussiert) alle Spaltenfilter dieses Panes' },
];

const SEARCH_COMMANDS: SearchCommand[] = [
  { example: 'hm-rpc.*', descEn: 'Wildcard ID pattern', descDe: 'Wildcard-ID-Muster' },
  { example: 'room:Wohnzimmer', descEn: 'Filter by room', descDe: 'Nach Raum filtern' },
  { example: 'function:Licht', descEn: 'Filter by function', descDe: 'Nach Funktion filtern' },
  { example: 'type:state', descEn: 'Filter by object type', descDe: 'Nach Objekttyp filtern' },
  { example: 'role:value.temperature', descEn: 'Filter by role', descDe: 'Nach Rolle filtern' },
  { example: 'id:alias.*', descEn: 'Filter by ID pattern', descDe: 'Nach ID-Muster filtern' },
  { example: 'name:Temperatur', descEn: 'Filter by name', descDe: 'Nach Name filtern' },
  { example: 'desc:Fenster', descEn: 'Filter by description', descDe: 'Nach Beschreibung filtern' },
  { example: 'room:Bad function:Licht', descEn: 'Combine filters', descDe: 'Filter kombinieren' },
];

// Searchable keywords per accordion (EN + DE terms) for the help freetext search.
const SECTION_KEYWORDS: Record<string, string> = {
  layout: 'layout navigation sidebar seitenleiste collapse einklappen fullscreen vollbild maximize minimize theme design dark light abyss catppuccin frappe macchiato mocha hell dunkel language sprache filter history verlauf back forward zurück vorwärts expert mode expertenmodus wrench schraubenschlüssel saved filters gespeicherte filter bookmark lesezeichen connection verbindung host badge resize divider trenner ctrl cmd strg esc pwa install installieren app standalone offline cache zwischenspeicher update aktualisierung neue version download connections verbindungen server dropdown switch wechseln multiple instances mehrere instanzen manage connections verbindungen verwalten admin link ioBroker admin',
  features: 'features quick search schnellsuche quick filters schnellfilter alias aliase virtual conversion formula formel history verlauf sql adapter script skript usage verwendung javascript smartname voice sprachsteuerung alexa google home custom settings value wert column spalte indicators symbole trend arrow pfeil up down threshold grenzwert min max boolean toggle switch button url dangling verwaiste auto-confirm autobestätigen toast edit bearbeiten shortcut drag drop drag&drop ziehen ablegen move verschieben copy kopieren folder ordner tree baum single-pane einzel-panel dual-pane zwei-panel dragdropmode',
  tree: 'object tree objektbaum baum node knoten folder ordner device gerät channel kanal datapoint datenpunkt icon color farbe yellow blue green indigo magnifier lupe copy kopieren expand collapse aufklappen einklappen smartname mikrofon context menu kontextmenü rename move delete auto alias',
  table: 'datapoint table datenpunkt tabelle column spalte resize fit auto-fit stretch strecken reset sort sortieren header filter row zeile virtual rendering virtuelles darstellung rows unit value ack timestamp group path gruppieren picker hover icons symbole copy id kopieren rename umbenennen move verschieben delete löschen edit bearbeiten alias sub-row source target unterzeile quelle ziel link navigate springt jumps other panel anderes panel cross-panel',
  batch: 'batch editing mehrfachbearbeitung bulk checkbox select role unit room function rolle einheit raum funktion combo apply',
  context: 'context menu kontextmenü right-click rechtsklick copy id name value kopieren history filter edit room function value object rename move create alias delete open other panel find replace targets suchen ersetzen ziele group row folder device channel gruppenzeile ordner gerät kanal optimize löschen select all',
  toolbar: 'toolbar werkzeugleiste new neu create export json csv clipboard zwischenablage import enum enums statistics statistik treestats script index optimize optimieren alias replace ersetzen null schema felder fields spalten columns verlustfrei lossless excel tools werkzeuge overflow menu menü more mehr weitere virtual folders virtuelle ordner database datenbank trash papierkorb view toggles ansicht schalter umschalten description beschreibung ausblenden hide alias sub-rows unterzeilen group grouped gruppiert flat flach shorten paths pfade kürzen greyed ausgegraut disabled deaktiviert highlight hervorhebung blue blau default voreinstellung standard deviates weicht ab icon symbol tooltip stretch strecken column picker spaltenauswahl',
  editing: 'editing edit object operations operationen bearbeiten editor drawer resizable divider trenner ziehen resize breite width details json alias custom settings tabs read write conversion formula formel tester create auto alias find replace suchen ersetzen copy rename move delete datapoint kopieren umbenennen verschieben löschen import bulk progress saved toast gespeichert stays open bleibt offen arrow keys pfeiltasten follow folgt escape schließt dialog vollbild fullscreen modal surface oberfläche frozen eingefroren toggle umschalten setting einstellung lock locked locking gesperrt sperrt sperren inline cell zelle zellen read-only schreibgeschützt pencil stift switch schalter trigger zap auslöser batch bar sammelleiste dual-pane zwei-panel forces erzwingt override usage verwendung incoming alias references eingehende alias-referenzen custom-field mentions custom-feld-erwähnungen script skript scripts skripte javascript reload neu laden states zustände value list werteliste label bezeichnung enum aufzählung common.states edit as json als json bearbeiten textarea paste einfügen duplicate doppelt current value aktueller wert gutter zeilennummern line numbers spalte rot red markiert marked syntaxfehler parse error position indent einrücken einrückung tab shift+tab tabstopp dedent ausrücken enter newline zeilenumbruch block klammer brace undo rückgängig ctrl+z fokus focus trap falle description beschreibung desc untertitel subtitle kopfbereich header read-only nur-lesen grau grey dezent muted mehrzeilig multiline',
  dualpane: 'dual-pane dual pane zwei-panel-ansicht zwei panel ansicht side by side nebeneinander freecommander active aktives tab independent unabhängig cross-panel open in other panel single-pane turns on einzel-panel schaltet ein group row folder device channel gruppenzeile column reset filters hidden column tooltip drawer right slot rechter slot editor hides blendet aus dialog forces erzwingt forced forciert override overrides no effect keine wirkung frozen eingefroren surface oberfläche editorasmodal alias source target sub-row link quelle ziel unterzeile navigate jump springt focus fokus switches wechselt',
  settings: 'settings einstellungen connections verbindungen rest api host port admin swagger socket transport realtime general allgemein theme language date format datum font schrift toolbar labels beschriftungen header button expert mode wrench expertenmodus schraubenschlüssel admin link default alias filter startup value fetch limit wert abruf cache ttl auto-refresh objects objekte automatisch aktualisieren reuse cache wiederverwenden statelist row height zeilenhöhe columns spalten reset table layout tabellenlayout zurücksetzen show unit ack type in value column statetree tree count badge anzahl-badge database datenbank tab trash papierkorb retention aufbewahrung warning banner warnhinweis quick search schnellsuche quick filters schnellfilter namespaces includeidprefixes id prefix präfix draft save speichern backup sicherung db-werte database values before deleting vor dem löschen sichern object editor as dialog objekt-editor als dialog drawer vollbild fullscreen editorasmodal dual-pane zwei-panel overrides forces erzwingt no effect keine wirkung switch connection wechseln migration default connection',
  optimize: 'optimize optimieren metadata metadaten missing fehlend quality room function role name description unit min max type batch fix scan',
  virtualfolders: 'virtual folder virtueller ordner ghost synthetic path pfad intermediate zwischenpfad no object kein objekt alias missing fehlend filter',
  history: 'history chart verlauf diagramm sql time range zeitraum preset aggregation average min max line area bar multi series vergleich compare period periode week month zoom pan stats badge export png delete löschen',
  database: 'database datenbank sql sql.0 overview übersicht datapoints datenpunkte stored values gespeicherte werte count zählen ts_number ts_bool ts_string rename umbenennen delete löschen size größe stats statistik value count wertanzahl rows zeilen edit bearbeiten timestamp zeitstempel raw epoch copy sql kopieren abfrage query datapoints table tabelle numeric id numerische column filter spaltenfilter filtern status ok logging off aus orphan verwaist unknown unbekannt age alter date datum range bereich clear filters filter löschen row count zeilenanzahl oldest ältester since seit span zeitraum orphan rows verwaiste zeilen leftover übrig dangling scan scannen rescan neu gruppen groups cleanup aufräumen refresh aktualisieren neu laden reload backup sicherung sichern dump json export exportieren download herunterladen restore wiederherstellen zurückspielen import einlesen datei file safety netz undo rückgängig clear leeren eraser radierer remove entfernen completely vollständig komplett purge dedupe duplikate trash papierkorb restore wiederherstellen undelete gelöscht retention aufbewahren indexeddb',
  connection: 'connection live updates verbindung echtzeit realtime long polling socket.io transport host badge refresh fallback 30 seconds sekunden no auth authentifizierung login token warning warnung trusted network multiple connections mehrere verbindungen server dropdown switch wechseln manage connections verbindungen verwalten default migration migriert clears cache reload neu laden',
  keys: 'keyboard shortcuts tastenkürzel keys tasten ctrl cmd strg esc tab enter arrow pfeil up down left right sidebar search settings help row panel column filter drawer editor follow folgt selection auswahl',
  search: 'search commands suchbefehle pattern muster wildcard room function type role id name desc description filter combine kombinieren',
};

export default function HelpModal({ onClose, language = 'en' }: Props) {
  const isEn = language === 'en';
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [query, setQuery] = useState('');


  const toggle = (key: string) => setOpenKey((prev) => (prev === key ? null : key));

  const q = query.trim().toLowerCase();
  const searching = q !== '';
  const matches = (id: string) => !searching || (SECTION_KEYWORDS[id] ?? '').includes(q);
  const anyMatch = Object.keys(SECTION_KEYWORDS).some(matches);

  return (
    <Modal
      onClose={onClose}
      panelClassName="w-full max-w-6xl max-h-[90vh] overflow-y-auto"
      titleId="help-modal-title"
    >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-200 dark:border-gray-700 sticky top-0 bg-white dark:bg-gray-900 z-10">
          <div id="help-modal-title" className="flex items-center gap-2 text-sm font-semibold text-gray-800 dark:text-gray-100">
            <CircleHelp size={15} className="text-gray-400" />
            {isEn ? 'Help' : 'Hilfe'}
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
          >
            <X size={15} />
          </button>
        </div>

        {/* Freetext search */}
        <div className="px-5 pt-3 pb-2 sticky top-[49px] bg-white dark:bg-gray-900 z-10">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isEn ? 'Search help…' : 'Hilfe durchsuchen…'}
              className="w-full pl-8 pr-8 py-1.5 text-sm rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400"
            />
            {searching && (
              <button
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                title={isEn ? 'Clear' : 'Leeren'}
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        <div className="px-5 py-4 pt-2 space-y-1">

          {/* App overview — not collapsible */}
          {!searching && (
            <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed px-1 pb-3">
              {isEn
                ? 'ioBroker Object Explorer browses, filters and edits the objects and states of an ioBroker installation. State values refresh every 30 seconds. A click on a row opens the editor.'
                : 'Der ioBroker Object Explorer durchsucht, filtert und bearbeitet die Objekte und Zustände einer ioBroker-Installation. Zustandswerte werden alle 30 Sekunden aktualisiert. Ein Klick auf eine Zeile öffnet den Editor.'}
            </p>
          )}

          {searching && !anyMatch && (
            <p className="text-sm text-gray-500 dark:text-gray-400 px-1 py-6 text-center">
              {isEn ? `No help topics match “${query}”.` : `Keine Hilfethemen passen zu „${query}“.`}
            </p>
          )}

          {/* Layout & Navigation */}
          <AccordionItem
            id="layout"
            open={openKey === 'layout'}
            onToggle={() => toggle('layout')}
            match={matches('layout')}
            searching={searching}
            icon={<PanelLeft size={13} />}
            label={isEn ? 'Layout & Navigation' : 'Layout & Navigation'}
          >
            <div className="space-y-4">
              <SubSection icon={<PanelLeft size={12} />} label={isEn ? 'Sidebar' : 'Seitenleiste'}>
                {isEn ? (
                  <>The header button toggles the sidebar (<Kbd>{isMac ? '⌘ B' : 'Ctrl B'}</Kbd>). Drag the divider between sidebar and table to resize it (180–600 px). Both are saved in the browser.</>
                ) : (
                  <>Der Header-Button blendet die Seitenleiste ein und aus (<Kbd>{isMac ? '⌘ B' : 'Strg B'}</Kbd>). Den Trenner zwischen Seitenleiste und Tabelle ziehen ändert die Breite (180–600 px). Beides wird im Browser gespeichert.</>
                )}
              </SubSection>
              <SubSection icon={<Columns2 size={12} />} label={isEn ? 'Fullscreen' : 'Vollbild'}>
                {isEn ? (
                  <>The Maximize/Minimize button in the header switches to fullscreen. <Kbd>Esc</Kbd> leaves it again.</>
                ) : (
                  <>Der Maximieren/Minimieren-Button im Header schaltet in den Vollbildmodus. <Kbd>Esc</Kbd> verlässt ihn wieder.</>
                )}
              </SubSection>
              <SubSection icon={<SlidersHorizontal size={12} />} label={isEn ? 'Theme & language' : 'Design & Sprache'}>
                {isEn
                  ? 'Settings offers six themes (Light / Dark / Abyss / Catppuccin Frappé / Macchiato / Mocha) and the UI language (EN / DE). The language switches all labels, dialogs and tooltips. Both are saved in the browser.'
                  : 'Die Einstellungen bieten sechs Designs (Hell / Dunkel / Abyss / Catppuccin Frappé / Macchiato / Mocha) und die Oberflächensprache (EN / DE). Die Sprache stellt alle Beschriftungen, Dialoge und Tooltips um. Beides wird im Browser gespeichert.'}
              </SubSection>
              <SubSection icon={<ArrowLeftRight size={12} />} label={isEn ? 'Filter history' : 'Filter-Verlauf'}>
                {isEn
                  ? 'The back and forward arrows next to the app title step through previously applied search filters, like browser history for the filter state.'
                  : 'Die Zurück- und Vorwärts-Pfeile neben dem App-Titel gehen durch zuvor angewendete Suchfilter, wie eine Browser-Historie für den Filterzustand.'}
              </SubSection>
              <SubSection icon={<Wrench size={12} />} label={isEn ? 'Expert mode' : 'Expertenmodus'}>
                {isEn
                  ? 'The wrench icon in the header (left of Settings) toggles expert mode. It turns amber while active and enables free-form value input and raw editing.'
                  : 'Das Schraubenschlüssel-Symbol im Header (links von den Einstellungen) schaltet den Expertenmodus. Es wird bernsteinfarben, solange dieser aktiv ist, und erlaubt freie Werteingabe und Rohbearbeitung.'}
              </SubSection>
              <SubSection icon={<Bookmark size={12} />} label={isEn ? 'Saved filters' : 'Gespeicherte Filter'}>
                {isEn
                  ? 'The bookmark icon in the search bar names and saves a filter combination for later reuse.'
                  : 'Das Lesezeichen-Symbol in der Suchleiste benennt und speichert eine Filterkombination zur späteren Wiederverwendung.'}
              </SubSection>
              <SubSection icon={<Server size={12} />} label={isEn ? 'Connections' : 'Verbindungen'}>
                {isEn
                  ? 'The Server-icon dropdown in the header lists every saved ioBroker instance, checkmarks the active one, and switches on click. Next to it, the host badge shows connection status (connected/disconnected) and the active host, read-only. Add, edit or remove instances in Settings → Connections — see "Connection & live updates" below.'
                  : 'Das Server-Icon-Dropdown im Header listet alle gespeicherten ioBroker-Instanzen, markiert die aktive und wechselt per Klick. Daneben zeigt das Host-Badge den Verbindungsstatus (verbunden/getrennt) und den aktiven Host, schreibgeschützt. Instanzen hinzufügen, bearbeiten oder entfernen unter Einstellungen → Verbindungen — siehe „Verbindung & Live-Updates" weiter unten.'}
              </SubSection>
              <SubSection icon={<Download size={12} />} label={isEn ? 'Install as an app' : 'Als App installieren'}>
                {isEn
                  ? 'Browsers that support it show a download icon in the header. It installs the Explorer as a standalone app with its own window and launcher entry. An installed app also runs offline: the interface loads from the cache and the objects and values last viewed stay readable. Editing needs a connection. After a new version is deployed, a toast offers to reload.'
                  : 'Browser, die das unterstützen, zeigen ein Download-Symbol im Header. Damit wird der Explorer als eigenständige App mit eigenem Fenster und Starter-Eintrag installiert. Eine installierte App läuft auch offline: Die Oberfläche lädt aus dem Cache, zuletzt angesehene Objekte und Werte bleiben lesbar. Zum Bearbeiten ist eine Verbindung nötig. Nach einer neuen Version bietet eine Meldung das Neuladen an.'}
              </SubSection>
            </div>
          </AccordionItem>

          {/* Aliases + History + Script + SmartName */}
          <AccordionItem
            id="features"
            open={openKey === 'features'}
            onToggle={() => toggle('features')}
            match={matches('features')}
            searching={searching}
            icon={<ArrowLeftRight size={13} />}
            label={isEn ? 'Features & Quick search' : 'Features & Schnellsuche'}
          >
            <div className="space-y-4">
              <SubSection icon={<ArrowLeftRight size={12} />} label={isEn ? 'Aliases' : 'Aliase'}>
                {isEn
                  ? 'Aliases (alias.0.*) are virtual datapoints pointing at a real source object, with optional read/write conversion formulas in JavaScript. The Alias column shows which objects have an alias pointing at them.'
                  : 'Aliase (alias.0.*) sind virtuelle Datenpunkte, die auf ein echtes Quellobjekt zeigen, mit optionalen Lese-/Schreib-Konvertierungsformeln in JavaScript. Die Alias-Spalte zeigt, auf welche Objekte ein Alias zeigt.'}
              </SubSection>
              <SubSection icon={<Move size={12} />} label={isEn ? 'Drag & drop' : 'Drag & Drop'}>
                {isEn
                  ? 'Settings → Drag & Drop tab → "Drag & drop", off by default. Drag a datapoint row, a group header, or a tree folder and drop it on another row, group header, or tree folder — in dual-pane view that includes dragging between the two panes, but it also works within a single pane or onto the sidebar tree. Dropping a non-alias datapoint on an alias.0.* row or folder opens the Create Alias dialog, pre-filled with the target path plus the source name, so 0_userdata.0.test-2 dropped on alias.0.test1 suggests alias.0.test1.test-2 — unchanged from before. Any other drop (including an alias dropped on alias.0.*) instead moves or copies the datapoint to the drop target — see "Drag & drop copies instead of moving" below to switch which, or hold Ctrl/Cmd while dropping to use the other mode for that one drop. The target is highlighted green while hovering; dropping back onto the datapoint\'s own current folder does nothing. Default is off because the native draggable attribute can delay row clicks slightly. "Auto-confirm alias from drag & drop" and "Auto-confirm move/copy from drag & drop" (both off by default) skip their respective dialog and submit the pre-filled values right away; if the suggested id already exists or the request fails, it falls back to the dialog with the error shown, and a success toast offers an Edit shortcut straight to the result.'
                  : 'Einstellungen → Tab „Drag & Drop" → „Drag & Drop", standardmäßig aus. Eine Datenpunktzeile, einen Gruppen-Header oder einen Baumordner ziehen und auf einer anderen Zeile, einem Gruppen-Header oder Baumordner ablegen — in der Zwei-Panel-Ansicht auch zwischen den beiden Panels, es funktioniert aber auch innerhalb eines Panels oder auf dem Seitenleisten-Baum. Das Ablegen eines Nicht-Alias-Datenpunkts auf einer alias.0.*-Zeile oder einem alias.0.*-Ordner öffnet den Alias-erstellen-Dialog, vorausgefüllt mit Zielpfad plus Name der Quelle: 0_userdata.0.test-2 auf alias.0.test1 abgelegt ergibt den Vorschlag alias.0.test1.test-2 — unverändert wie bisher. Jedes andere Ablegen (auch ein Alias auf alias.0.*) verschiebt oder kopiert den Datenpunkt stattdessen zum Ablageziel — siehe „Drag & Drop kopiert statt zu verschieben" unten, um das umzustellen, oder halte beim Ablegen Strg/Cmd gedrückt, um für diesen einen Drop den anderen Modus zu nutzen. Das Ziel wird beim Überfahren grün hervorgehoben; das Ablegen im eigenen aktuellen Ordner des Datenpunkts bewirkt nichts. Standardmäßig aus, weil das native draggable-Attribut Klicks leicht verzögern kann. „Alias per Drag & Drop automatisch bestätigen" und „Verschieben/Kopieren per Drag & Drop automatisch bestätigen" (beide standardmäßig aus) überspringen den jeweiligen Dialog und übernehmen die vorausgefüllten Werte sofort; existiert die vorgeschlagene ID bereits oder schlägt die Anfrage fehl, fällt es auf den Dialog mit Fehlermeldung zurück, und ein Erfolgs-Toast bietet einen Bearbeiten-Shortcut zum Ergebnis.'}
              </SubSection>
              <SubSection icon={<History size={12} />} label={isEn ? 'History' : 'Verlauf'}>
                {isEn
                  ? 'States with a history adapter configured (e.g. sql.0) get a history icon in the table. It opens the full-screen History modal: time range and aggregation, up to 4 extra series side by side, an overlay of the previous period (±1 week / ±1 month), mouse-wheel zoom, drag to pan, min/max/avg/last badges, deletion of single data points and PNG export. History data is fetched on demand and cached for the session. sql.0 adapter only.'
                  : 'Zustände mit konfiguriertem History-Adapter (z. B. sql.0) bekommen ein Verlauf-Symbol in der Tabelle. Es öffnet das Vollbild-Verlaufs-Modal: Zeitraum und Aggregation, bis zu 4 zusätzliche Reihen nebeneinander, ein überlagerter Vorzeitraum (±1 Woche / ±1 Monat), Zoom per Mausrad, Verschieben per Ziehen, Badges für Min/Max/Durchschnitt/Letzter Wert, Löschen einzelner Datenpunkte und PNG-Export. Verlaufsdaten werden bei Bedarf geladen und für die Sitzung gecacht. Nur sql.0-Adapter.'}
              </SubSection>
              <SubSection icon={<Code2 size={12} />} label={isEn ? 'Script usage' : 'Skriptverwendung'}>
                {isEn
                  ? 'The "Script" scan in the toolbar searches every JavaScript adapter script for references to each datapoint ID. Afterwards the Script column shows which states are used in scripts. Results are cached locally and can be refreshed manually.'
                  : 'Der „Skript"-Scan in der Werkzeugleiste durchsucht alle JavaScript-Adapter-Skripte nach Verweisen auf Datenpunkt-IDs. Danach zeigt die Skript-Spalte, welche Zustände in Skripten verwendet werden. Ergebnisse werden lokal gecacht und lassen sich manuell aktualisieren.'}
              </SubSection>
              <SubSection icon={<Mic2 size={12} />} label={isEn ? 'SmartName / Voice control' : 'SmartName / Sprachsteuerung'}>
                {isEn
                  ? 'States with common.smartName set are reachable through voice assistants (Alexa, Google Home). The "SmartName" quick filter in the toolbar shows only those states. The SmartName column can be switched on in the column picker.'
                  : 'Zustände mit gesetztem common.smartName sind über Sprach­assistenten (Alexa, Google Home) erreichbar. Der Schnellfilter „SmartName" in der Werkzeugleiste zeigt nur diese Zustände. Die SmartName-Spalte lässt sich in der Spaltenauswahl einschalten.'}
              </SubSection>
              <SubSection icon={<TrendingUp size={12} />} label={isEn ? 'Value column indicators' : 'Symbole in der Wert-Spalte'}>
                {isEn
                  ? 'The Value column carries inline indicators. A green up or red down arrow appears when a numeric value rose or fell since the last refresh. A warning triangle marks values near (yellow) or outside (red) the configured min/max range. A pencil on hover opens the value editor. Booleans are coloured green for true and red for false, null values are greyed out. Outside expert mode, writable datapoints with role "switch" render a toggle and role "button" a lightning trigger. Values with role "url" become clickable links.'
                  : 'Die Wert-Spalte trägt eingebettete Symbole. Ein grüner Aufwärts- oder roter Abwärtspfeil erscheint, wenn ein Zahlenwert seit der letzten Aktualisierung gestiegen oder gefallen ist. Ein Warndreieck markiert Werte nahe (gelb) oder außerhalb (rot) des konfigurierten Min/Max-Bereichs. Ein Stift beim Überfahren öffnet den Werte-Editor. Booleans sind grün für true und rot für false eingefärbt, null-Werte ausgegraut. Außerhalb des Expertenmodus zeigen beschreibbare Datenpunkte mit Rolle „switch" einen Umschalter und mit Rolle „button" einen Blitz-Auslöser. Werte mit Rolle „url" werden zu anklickbaren Links.'}
              </SubSection>
              <SubSection icon={<CheckSquare size={12} />} label={isEn ? 'Custom functions (enabled flag)' : 'Benutzerdefinierte Funktionen (enabled-Flag)'}>
                {isEn
                  ? 'States with common.custom entries (adapter-specific config such as history or IoT settings) are picked out by the "Custom" quick filter. The "Custom Settings" tab in the object editor shows and edits that config directly.'
                  : 'Zustände mit common.custom-Einträgen (adapter­spezifische Konfiguration, etwa Verlauf oder IoT-Einstellungen) hebt der Schnellfilter „Custom" hervor. Der Tab „Custom Settings" im Objekteditor zeigt und bearbeitet diese Konfiguration direkt.'}
              </SubSection>
              <SubSection icon={<Filter size={12} />} label={isEn ? 'Quick search' : 'Schnellsuche'}>
                {isEn
                  ? 'The sidebar has quick-search buttons for frequent namespaces. Own patterns go into Settings → Quick Search. History, SmartName and Custom each have a toggle with a count badge. "Dangling Aliases" lists alias.0.* objects whose target no longer exists, which pairs well with bulk delete. They can be combined.'
                  : 'Die Seitenleiste hat Schnellsuche-Buttons für häufige Namensräume. Eigene Muster kommen unter Einstellungen → Schnellsuche hinzu. History, SmartName und Custom haben je einen Schalter mit Anzahl-Badge. „Verwaiste Aliase" listet alias.0.*-Objekte, deren Ziel nicht mehr existiert, was sich gut mit der Mehrfachlöschung verbindet. Sie lassen sich kombinieren.'}
              </SubSection>
            </div>
          </AccordionItem>

          {/* Object Tree */}
          <AccordionItem
            id="tree"
            open={openKey === 'tree'}
            onToggle={() => toggle('tree')}
            match={matches('tree')}
            searching={searching}
            icon={<FolderTree size={13} />}
            label={isEn ? 'Object tree' : 'Objektbaum'}
          >
            <div className="space-y-4">
              <SubSection icon={<FolderTree size={12} />} label={isEn ? 'Node types' : 'Knotentypen'}>
                {isEn
                  ? 'The sidebar tree mirrors the ioBroker object hierarchy. Icon colours mark the node type: folder yellow, device light blue, channel indigo, datapoint without history green, datapoint with history blue. A microphone marks datapoints with a configured SmartName.'
                  : 'Der Baum in der Seitenleiste bildet die ioBroker-Objekthierarchie ab. Die Icon-Farbe markiert den Knotentyp: Ordner gelb, Gerät hellblau, Kanal indigo, Datenpunkt ohne History grün, Datenpunkt mit History blau. Ein Mikrofon markiert Datenpunkte mit konfiguriertem SmartName.'}
              </SubSection>
              <SubSection icon={<Search size={12} />} label={isEn ? 'Navigation actions' : 'Navigationsaktionen'}>
                {isEn
                  ? 'The magnifier on a folder sets its path as the search filter and expands the tree fully. The copy icon puts the ID or the pattern (e.g. folder.*) on the clipboard. Expand-all and Collapse-all sit in the sidebar toolbar. A right-click on a node opens the context menu: copy ID, set as filter, edit, rename, move, delete, plus "Auto-create aliases…" on devices and channels and "Find & Replace in targets…" on alias.* nodes.'
                  : 'Die Lupe an einem Ordner setzt dessen Pfad als Suchfilter und klappt den Baum voll auf. Das Kopier-Symbol legt die ID oder das Muster (z. B. folder.*) in die Zwischenablage. Alle aufklappen und Alle einklappen sitzen in der Seitenleisten-Werkzeugleiste. Ein Rechtsklick auf einen Knoten öffnet das Kontextmenü: ID kopieren, als Filter setzen, bearbeiten, umbenennen, verschieben, löschen, dazu „Aliase automatisch erstellen…" bei Geräten und Kanälen und „Suchen & Ersetzen in Zielen…" bei alias.*-Knoten.'}
              </SubSection>
            </div>
          </AccordionItem>

          {/* Datapoint table */}
          <AccordionItem
            id="table"
            open={openKey === 'table'}
            onToggle={() => toggle('table')}
            match={matches('table')}
            searching={searching}
            icon={<Table2 size={13} />}
            label={isEn ? 'Datapoint table' : 'Datenpunkt-Tabelle'}
          >
            <div className="space-y-4">
              <SubSection icon={<Columns2 size={12} />} label={isEn ? 'Columns' : 'Spalten'}>
                {isEn
                  ? 'The columns are indicator icons (write-protected, history, SmartName, alias), ID, Name, Room, Function, Role, Type, Value, Unit, Ack and Last Update. Name, Room, Function, Role, Type, Value and Unit are editable inline. The column picker switches columns on and off, at least one has to stay visible. The selection is saved in the browser.'
                  : 'Die Spalten sind Indikator-Icons (schreibgeschützt, History, SmartName, Alias), ID, Name, Raum, Funktion, Rolle, Typ, Wert, Einheit, Ack und Letzte Aktualisierung. Name, Raum, Funktion, Rolle, Typ, Wert und Einheit sind direkt editierbar. Die Spaltenauswahl schaltet Spalten ein und aus, mindestens eine muss sichtbar bleiben. Die Auswahl wird im Browser gespeichert.'}
              </SubSection>
              <SubSection icon={<SlidersHorizontal size={12} />} label={isEn ? 'Resize & fit' : 'Größe & Anpassung'}>
                {isEn
                  ? 'Drag the edge of a column header to resize it, 40 px minimum. A double-click on the edge fits the column to its content. "Stretch to 100%" widens the content columns to fill the table, "Reset settings" restores default widths, visibility and filters. Widths are saved in the browser.'
                  : 'Den Rand eines Spaltenkopfs ziehen ändert die Breite, mindestens 40 px. Ein Doppelklick auf den Rand passt die Spalte an ihren Inhalt an. „Auf 100% strecken" verbreitert die Inhaltsspalten auf die volle Tabellenbreite, „Einstellungen zurücksetzen" stellt Standardbreiten, Sichtbarkeit und Filter wieder her. Breiten werden im Browser gespeichert.'}
              </SubSection>
              <SubSection icon={<Filter size={12} />} label={isEn ? 'Sort & filter' : 'Sortieren & filtern'}>
                {isEn
                  ? 'A click on a column header sorts ascending or descending, shown by an arrow. The filter row below the headers takes free text for ID, Name, Room, Function, Role, Value and Unit. The icon columns (write-protected, history, SmartName, alias) filter by click toggle. Active filters get a blue border and can be cleared one by one or all at once.'
                  : 'Ein Klick auf einen Spaltenkopf sortiert auf- oder absteigend, angezeigt durch einen Pfeil. Die Filterzeile unter den Köpfen nimmt Freitext für ID, Name, Raum, Funktion, Rolle, Wert und Einheit. Die Icon-Spalten (schreibgeschützt, History, SmartName, Alias) filtern per Klick-Umschaltung. Aktive Filter bekommen einen blauen Rand und lassen sich einzeln oder gesammelt löschen.'}
              </SubSection>
              <SubSection icon={<Table2 size={12} />} label={isEn ? 'Rendering' : 'Darstellung'}>
                {isEn
                  ? 'There is no pagination. The table shows every matching row and renders virtually, so only visible rows exist in the DOM no matter the total. The row count stands below the table.'
                  : 'Es gibt keine Seitenaufteilung. Die Tabelle zeigt alle Treffer und rendert virtuell, es liegen also unabhängig von der Gesamtzahl nur sichtbare Zeilen im DOM. Die Zeilenanzahl steht unter der Tabelle.'}
              </SubSection>
              <SubSection icon={<FilePenLine size={12} />} label={isEn ? 'Row hover icons' : 'Zeilen-Symbole beim Hover'}>
                {isEn
                  ? 'Hovering the ID cell reveals five small icons: copy the ID to clipboard, rename the datapoint, move it to a new path, delete it, and edit the object — each opens its dialog directly, without going through the object editor or the right-click context menu first.'
                  : 'Beim Überfahren der ID-Zelle erscheinen fünf kleine Symbole: ID in die Zwischenablage kopieren, Datenpunkt umbenennen, an einen neuen Pfad verschieben, löschen und das Objekt bearbeiten — jedes öffnet seinen Dialog direkt, ohne den Umweg über den Objekt-Editor oder das Rechtsklick-Kontextmenü.'}
              </SubSection>
              <SubSection icon={<ArrowLeftRight size={12} />} label={isEn ? 'Alias source/target links' : 'Alias-Quelle/Ziel-Links'}>
                {isEn
                  ? 'When alias sub-rows aren\'t hidden, an alias row shows its source beneath it, and a datapoint that has aliases shows each one as a target. Clicking either id searches the table for it. In dual-pane view this instead sets the *other* panel\'s ID column filter to that id and switches focus there, leaving its search pattern untouched — see "Cross-panel operations" under Dual-pane view.'
                  : 'Solange die Alias-Unterzeilen nicht ausgeblendet sind, zeigt eine Alias-Zeile darunter ihre Quelle, und ein Datenpunkt mit Aliasen zeigt jeden davon als Ziel. Ein Klick auf eine der beiden IDs sucht die Tabelle danach. In der Zwei-Panel-Ansicht setzt stattdessen der Klick den ID-Spaltenfilter des anderen Panels auf diese ID und der Fokus wechselt dorthin, ohne dessen Suchmuster zu verändern — siehe „Panel-übergreifende Operationen" unter Zwei-Panel-Ansicht.'}
              </SubSection>
            </div>
          </AccordionItem>

          {/* Batch editing */}
          <AccordionItem
            id="batch"
            open={openKey === 'batch'}
            onToggle={() => toggle('batch')}
            match={matches('batch')}
            searching={searching}
            icon={<CheckSquare size={13} />}
            label={isEn ? 'Batch editing' : 'Mehrfachbearbeitung'}
          >
            <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
              {isEn
                ? 'Ticking the checkbox on several rows selects them. A bar appears at the bottom of the table and sets Role, Unit, Room and Function for all selected rows at once.'
                : 'Die Checkbox mehrerer Zeilen anhaken wählt sie aus. Am unteren Tabellenrand erscheint eine Leiste, die Rolle, Einheit, Raum und Funktion für alle gewählten Zeilen auf einmal setzt.'}
            </p>
          </AccordionItem>

          {/* Context menu */}
          <AccordionItem
            id="context"
            open={openKey === 'context'}
            onToggle={() => toggle('context')}
            match={matches('context')}
            searching={searching}
            icon={<MousePointerClick size={13} />}
            label={isEn ? 'Context menu' : 'Kontextmenü'}
          >
            <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
              {isEn
                ? 'A right-click on a table row or a tree node opens the context menu. Actions: copy ID, name or value, show history, set as filter (optionally with Optimize), edit room, function, value or object, open in the other panel (turns dual-pane on first if it’s off), copy, rename or move the datapoint, create an alias (on non-alias datapoints), find & replace in alias targets (on `alias.*` datapoints), and delete the datapoint.'
                : 'Ein Rechtsklick auf eine Tabellenzeile oder einen Baumknoten öffnet das Kontextmenü. Aktionen: ID, Name oder Wert kopieren, Verlauf anzeigen, als Filter setzen (optional mit Optimieren), Raum, Funktion, Wert oder Objekt bearbeiten, im anderen Panel öffnen (schaltet bei Bedarf zuerst die Zwei-Panel-Ansicht ein), Datenpunkt kopieren, umbenennen oder verschieben, Alias erstellen (bei Nicht-Alias-Datenpunkten), Suchen & Ersetzen in Alias-Zielen (bei `alias.*`-Datenpunkten) und Datenpunkt löschen.'}
            </p>
            <div className="mt-3">
              <SubSection icon={<FolderTree size={12} />} label={isEn ? 'Folder / device / channel group rows' : 'Ordner-/Geräte-/Kanal-Gruppenzeilen'}>
                {isEn
                  ? 'Right-clicking a group-separator row in the grouped table view opens a menu scoped to that path: copy path, set as filter, expand/collapse the group, select/deselect all its datapoints, auto-create aliases, find & replace in alias targets (on `alias.*` groups), open in the other panel, Optimize…, and delete every datapoint in the group.'
                  : 'Ein Rechtsklick auf eine Gruppentrenner-Zeile in der gruppierten Tabellenansicht öffnet ein auf diesen Pfad bezogenes Menü: Pfad kopieren, als Filter setzen, Gruppe auf-/zuklappen, alle Datenpunkte der Gruppe aus-/abwählen, Aliase automatisch erstellen, Suchen & Ersetzen in Alias-Zielen (bei `alias.*`-Gruppen), im anderen Panel öffnen, Optimieren… und alle Datenpunkte der Gruppe löschen.'}
              </SubSection>
            </div>
          </AccordionItem>

          {/* Toolbar */}
          <AccordionItem
            id="toolbar"
            open={openKey === 'toolbar'}
            onToggle={() => toggle('toolbar')}
            match={matches('toolbar')}
            searching={searching}
            icon={<SlidersHorizontal size={13} />}
            label={isEn ? 'Toolbar' : 'Werkzeugleiste'}
          >
            <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
              {isEn
                ? 'On the left of the table toolbar: + New (create a datapoint, ID pre-filled from the search pattern), Export (filtered datapoints as a JSON file, a CSV file or JSON on the clipboard), Import (datapoints from a JSON file) and Tools (…) with the analysis tools: Manage enums, Namespace statistics, Refresh script index, Optimize, Find virtual folders, Database overview and Trash. Whatever is not in that menu is one Ctrl K away. If a checked row is an alias, an Alias-Replace button appears for find & replace in alias targets.'
                : 'Links in der Tabellen-Werkzeugleiste: + Neu (Datenpunkt anlegen, ID aus dem Suchmuster vorbelegt), Export (gefilterte Datenpunkte als JSON-Datei, CSV-Datei oder JSON in der Zwischenablage), Import (Datenpunkte aus einer JSON-Datei) und Werkzeuge (…) mit den Analyse-Werkzeugen: Enums verwalten, Namespace-Statistik, Skript-Index aktualisieren, Optimieren, Virtuelle Ordner finden, Datenbank-Übersicht und Papierkorb. Was nicht in diesem Menü steht, ist über Strg K erreichbar. Ist eine markierte Zeile ein Alias, erscheint ein Alias-Ersetzen-Button für Suchen & Ersetzen in Alias-Zielen.'}
            </p>
            <div className="mt-3">
              <SubSection icon={<Rows3 size={12} />} label={isEn ? 'View toggles on the right' : 'Ansichts-Schalter rechts'}>
                {isEn
                  ? 'Four toggles sit at the right end: hide the description under the name, hide the alias source/target sub-rows, switch between the grouped and the flat table, and shorten the group headers to their last path segment. Next to them "Stretch columns to 100%" and the column picker. Each toggle keeps one fixed icon in both positions. The tooltip says what the next click does, the blue highlight says where the setting stands. Blue means the setting differs from the default, so an untouched toolbar shows no blue at all. "Shorten paths" also appears in the flat view, but greyed out, since there are no group headers to shorten there. It stays in place instead of disappearing so the buttons beside it do not jump on every view switch.'
                  : 'Am rechten Rand sitzen vier Schalter: Beschreibung unter dem Namen ausblenden, Alias-Quell- und Zielzeilen ausblenden, zwischen gruppierter und flacher Tabelle wechseln und die Gruppenüberschriften auf das letzte Pfadsegment kürzen. Daneben „Spalten auf 100% strecken" und die Spaltenauswahl. Jeder Schalter behält in beiden Stellungen ein festes Symbol. Der Tooltip sagt, was der nächste Klick tut, die blaue Hervorhebung, wie die Einstellung gerade steht. Blau heißt, die Einstellung weicht von der Voreinstellung ab, eine nie angefasste Werkzeugleiste zeigt also gar kein Blau. „Pfade kürzen" erscheint auch in der flachen Ansicht, dort aber ausgegraut, weil es keine Gruppenüberschriften zum Kürzen gibt. Der Schalter bleibt stehen, statt zu verschwinden, damit die Buttons daneben beim Umschalten nicht springen.'}
              </SubSection>
            </div>
            <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed mt-3">
              {isEn
                ? 'JSON vs CSV: JSON is the lossless format. It lists every field an ioBroker object can have (_id, type, all of common, native, from, user, ts, plus extras such as acl), writes empty ones as null so it stays visible what can be filled in, keeps nested values like common.states or common.alias intact, and can be re-imported unchanged because the importer ignores null. CSV is the readable format for Excel or Sheets: nine flat columns (id, name, type, role, unit, room, function, read, write), empty values as empty strings, nothing nested. CSV does carry room and function, which JSON does not, since those live in the enums and not on the object. There is no CSV import.'
                : 'JSON gegen CSV: JSON ist das verlustfreie Format. Es führt jedes Feld auf, das ein ioBroker-Objekt haben kann (_id, type, das komplette common, native, from, user, ts, dazu Zusatzfelder wie acl), schreibt leere als null, damit sichtbar bleibt, was sich füllen lässt, behält verschachtelte Werte wie common.states oder common.alias und lässt sich unverändert wieder importieren, weil der Import null ignoriert. CSV ist das lesbare Format für Excel oder Sheets: neun flache Spalten (id, name, type, role, unit, room, function, read, write), leere Werte als leerer String, nichts Verschachteltes. CSV enthält dafür Raum und Funktion, die im JSON fehlen, weil sie in den Enums stehen und nicht am Objekt. Einen CSV-Import gibt es nicht.'}
            </p>
          </AccordionItem>

          {/* Editing & datapoint operations */}
          <AccordionItem
            id="editing"
            open={openKey === 'editing'}
            onToggle={() => toggle('editing')}
            match={matches('editing')}
            searching={searching}
            icon={<FilePenLine size={13} />}
            label={isEn ? 'Editing & datapoint operations' : 'Bearbeiten & Datenpunkt-Operationen'}
          >
            <div className="space-y-4">
              <SubSection icon={<FilePenLine size={12} />} label={isEn ? 'Object editor' : 'Objekt-Editor'}>
                {isEn
                  ? 'A click on a row, "Edit object" in the context menu, the folder pencil in the tree or Ctrl K → "Toggle object editor" opens the editor. By default it is a resizable drawer on the right, with the table still visible beside it. Drag the divider to resize it, double-click resets it, and the width is remembered. With the drawer open, ↑/↓ in the table moves the selection and the drawer follows at once. Escape closes it and asks first if there are unsaved changes. On narrow screens it takes the full width. Settings → General → "Open the object editor as a dialog" switches to the older full-screen dialog instead, which covers the table, so arrow keys only move the focus ring there. Dual-pane view forces the dialog regardless of that setting, because two lists plus a drawer would leave nothing usable of either; see "Object editor" under Dual-pane view. Changing the setting or dual-pane itself takes effect the next time the editor is opened. If the drawer is already open, switching dual-pane on leaves it standing until it is closed, so an unfinished edit is not dropped.'
                  : 'Ein Klick auf eine Zeile, „Objekt bearbeiten" im Kontextmenü, der Ordner-Stift im Baum oder Strg K → „Objekt-Editor ein/aus" öffnet den Editor. Standardmäßig als größenveränderbarer Drawer rechts, die Tabelle bleibt daneben sichtbar. Den Trenner ziehen ändert die Breite, ein Doppelklick setzt sie zurück, und die Breite wird gemerkt. Bei geöffnetem Drawer verschiebt ↑/↓ in der Tabelle die Auswahl und der Drawer zieht sofort mit. Escape schließt ihn und fragt vorher nach, wenn es ungespeicherte Änderungen gibt. Auf schmalen Bildschirmen nimmt er die volle Breite ein. Einstellungen → Allgemein → „Objekt-Editor als Dialog öffnen" schaltet stattdessen auf den früheren Vollbild-Dialog, der die Tabelle verdeckt, Pfeiltasten bewegen dort nur den Fokusrahmen. Die Zwei-Panel-Ansicht erzwingt den Dialog unabhängig von dieser Einstellung, weil zwei Listen plus Drawer beide unbrauchbar wären; siehe „Objekt-Editor" unter Zwei-Panel-Ansicht. Eine Änderung der Einstellung oder des Zwei-Panel-Modus wirkt erst beim nächsten Öffnen des Editors. Ist der Drawer schon offen, bleibt er beim Einschalten der Zwei-Panel-Ansicht stehen, bis er geschlossen wird, damit keine unfertige Bearbeitung verloren geht.'}
              </SubSection>
              <SubSection icon={<AlignLeft size={12} />} label={isEn ? 'Description under the title' : 'Beschreibung unter dem Titel'}>
                {isEn
                  ? 'If the object has a description, it is shown read-only in small grey type directly under the object id, so it is readable on every tab and not only on Details. Line breaks are kept, a long description scrolls inside its own area, and objects without one show nothing at all. The Details tab keeps the editable description field — that is still where it is changed.'
                  : 'Hat das Objekt eine Beschreibung, wird sie klein und grau direkt unter der Objekt-ID schreibgeschützt angezeigt, damit sie in jedem Tab lesbar ist und nicht nur unter „Details". Zeilenumbrüche bleiben erhalten, eine lange Beschreibung scrollt in ihrem eigenen Bereich, und bei Objekten ohne Beschreibung erscheint nichts. Das bearbeitbare Beschreibungsfeld bleibt im Tab „Details" — dort wird sie weiterhin geändert.'}
              </SubSection>
              <SubSection icon={<Lock size={12} />} label={isEn ? 'Inline cell editing while the drawer is open' : 'Inline-Bearbeitung bei geöffnetem Drawer'}>
                {isEn
                  ? 'While the drawer is open, the table\'s inline editors for Name, Role, Unit, Type, Value, Room and Function turn read-only: the pencil icons disappear and a click on the cell does nothing, because the drawer already edits that row. Two things keep working: the boolean switch and the ⚡ trigger in the Value column, which act on the datapoint directly rather than through an editor popup, and the batch bar for checked rows. Only the drawer locks the cells. Behind the dialog the table is unreachable anyway.'
                  : 'Bei geöffnetem Drawer werden die Inline-Editoren der Tabelle für Name, Rolle, Einheit, Typ, Wert, Raum und Funktion schreibgeschützt: die Stift-Icons verschwinden und ein Klick auf die Zelle bewirkt nichts, weil der Drawer diese Zeile bereits bearbeitet. Zwei Dinge funktionieren weiter: der Ein/Aus-Schalter und der ⚡-Auslöser in der Wert-Spalte, die direkt auf den Datenpunkt wirken statt über ein Editor-Popup, sowie die Sammel-Leiste für markierte Zeilen. Nur der Drawer sperrt die Zellen. Hinter dem Dialog ist die Tabelle ohnehin nicht erreichbar.'}
              </SubSection>
              <SubSection icon={<Table2 size={12} />} label={isEn ? 'Tabs & saving' : 'Tabs & Speichern'}>
                {isEn
                  ? 'Up to eight tabs. Details (name, type, role, unit, description, min/max, read/write and a live value control; fields save individually when left), JSON (raw editor with a line-number gutter, Tab/Shift+Tab indentation and an indent-keeping Enter, saves with PUT; a parse error marks its line red), Alias (alias.* ids only: set or remove the target, separate read/write IDs, JS conversion formulas with an inline tester), States (number and string datapoints only: the value list, see below), Custom Settings (adapter-specific common.custom config), SmartName, Usage (everything referencing this datapoint: incoming alias links, common.custom mentions on other objects, and javascript.0 scripts, with a Reload button for the script scan; VIS views, Node-RED flows and Blockly are not covered) and History (only when history is configured). Saving in JSON, Alias, States, Custom Settings or SmartName shows a "Saved" toast and leaves the editor open. Renaming or moving follows the object to its new id instead of closing, deleting closes it.'
                  : 'Bis zu acht Tabs. Details (Name, Typ, Rolle, Einheit, Beschreibung, Min/Max, Lesen/Schreiben und eine Live-Wertsteuerung; Felder speichern einzeln beim Verlassen), JSON (Roh-Editor mit Zeilennummern-Spalte, Tab/Shift+Tab-Einrückung und einem Enter, das die Einrückung hält, speichert per PUT; ein Syntaxfehler markiert seine Zeile rot), Alias (nur bei alias.*-IDs: Ziel setzen oder entfernen, getrennte Lese- und Schreib-IDs, JS-Konvertierungsformeln mit Inline-Tester), States (nur bei Zahl- und Text-Datenpunkten: die Werteliste, siehe unten), Custom Settings (adapterspezifische common.custom-Konfiguration), SmartName, Verwendung (alles, was auf diesen Datenpunkt verweist: eingehende Alias-Links, common.custom-Erwähnungen bei anderen Objekten und javascript.0-Skripte, mit einem Neu-laden-Button für den Skript-Scan; VIS-Views, Node-RED-Flows und Blockly werden nicht erfasst) und History (nur bei konfiguriertem Verlauf). Speichern in JSON, Alias, States, Custom Settings oder SmartName zeigt eine „Gespeichert"-Meldung und lässt den Editor offen. Umbenennen oder Verschieben folgt dem Objekt zur neuen ID, statt zu schließen, Löschen schließt ihn.'}
              </SubSection>
              <SubSection icon={<Rows3 size={12} />} label={isEn ? 'States tab — the value list' : 'Tab „States" — die Werteliste'}>
                {isEn
                  ? 'The States tab edits the value list of an enumerated datapoint: one row per entry, the raw value on the left and the label shown for it on the right, with buttons to add and remove rows. The row matching the current value carries a small blue dot — read-only, values are still set in the Details tab or the value dialog. The tab only appears on number and string datapoints, because those are the only ones the list applies to. "Edit as JSON" swaps the rows for the same list as JSON, which is the quicker way to paste a whole list from an adapter\'s documentation; a typo there shows an error and is not saved. An empty value or the same value twice blocks saving, and saving an empty list removes the value list from the object.'
                  : 'Der Tab „States" bearbeitet die Werteliste eines Datenpunkts mit festen Zuständen: eine Zeile pro Eintrag, links der Rohwert, rechts die Bezeichnung dafür, dazu Knöpfe zum Hinzufügen und Entfernen. Die Zeile des aktuellen Werts trägt einen kleinen blauen Punkt — nur zur Anzeige, gesetzt werden Werte weiterhin im Tab „Details" oder im Wert-Dialog. Der Tab erscheint nur bei Zahl- und Text-Datenpunkten, weil die Liste nur dort gilt. „Als JSON bearbeiten" zeigt dieselbe Liste als JSON, was beim Einfügen einer ganzen Liste aus einer Adapter-Dokumentation schneller ist; ein Tippfehler darin zeigt einen Fehler und wird nicht gespeichert. Ein leerer Wert oder derselbe Wert zweimal blockiert das Speichern, und eine leer gespeicherte Liste entfernt die Werteliste aus dem Objekt.'}
              </SubSection>
              <SubSection icon={<Wand2 size={12} />} label={isEn ? 'Aliases' : 'Aliase'}>
                {isEn
                  ? 'Create alias (right-click) builds an alias.0.* object pointing at the source. Auto-create aliases (right-click a device or channel) creates aliases for all child states under a base path in one go, optionally with a room and function. Find & Replace in alias targets rewrites a string across all alias.id values and shows a preview first, which helps after swapping a device.'
                  : 'Alias erstellen (Rechtsklick) legt ein alias.0.*-Objekt an, das auf die Quelle zeigt. Aliase automatisch erstellen (Rechtsklick auf Gerät oder Kanal) erzeugt in einem Durchgang Aliase für alle Kind-Zustände unter einem Basispfad, optional mit Raum und Funktion. Suchen & Ersetzen in Alias-Zielen ersetzt einen String über alle alias.id-Werte und zeigt vorher eine Vorschau, was nach einem Gerätetausch hilft.'}
              </SubSection>
              <SubSection icon={<FilePenLine size={12} />} label={isEn ? 'Copy / Rename / Move / Delete' : 'Kopieren / Umbenennen / Verschieben / Löschen'}>
                {isEn
                  ? 'Copy datapoint duplicates it under a new ID, taking over type, role, unit, read/write, min/max, description and states. Rename and Move change the ID or path of object and state, checked against existing IDs. Import reads datapoints from a JSON file and shows a preview; null fields are ignored, so an export file can be re-imported unchanged. Delete removes a single datapoint via the trash icon, or several at once through the checkbox selection, with a progress indicator and a confirmation. Unless the trash keeps them, deletes cannot be undone.'
                  : 'Datenpunkt kopieren dupliziert ihn unter einer neuen ID und übernimmt Typ, Rolle, Einheit, Lesen/Schreiben, Min/Max, Beschreibung und States. Umbenennen und Verschieben ändern ID oder Pfad von Objekt und State, geprüft gegen bestehende IDs. Import liest Datenpunkte aus einer JSON-Datei und zeigt eine Vorschau; null-Felder werden ignoriert, eine Exportdatei lässt sich also unverändert wieder importieren. Löschen entfernt einen einzelnen Datenpunkt über das Papierkorb-Symbol oder per Checkbox-Auswahl mehrere auf einmal, mit Fortschrittsanzeige und Bestätigung. Sofern der Papierkorb sie nicht aufbewahrt, ist ein Löschen nicht rückgängig zu machen.'}
              </SubSection>
            </div>
          </AccordionItem>

          {/* Settings */}
          <AccordionItem
            id="settings"
            open={openKey === 'settings'}
            onToggle={() => toggle('settings')}
            match={matches('settings')}
            searching={searching}
            icon={<Settings size={13} />}
            label={isEn ? 'Settings' : 'Einstellungen'}
          >
            <div className="space-y-4">
              <SubSection icon={<Server size={12} />} label={isEn ? 'Connections' : 'Verbindungen'}>
                {isEn
                  ? 'Manages multiple saved ioBroker instances — name, REST API host with a "Test" button and a Swagger UI link, realtime transport (Socket.IO by default, Long Polling as fallback), Socket host override, and Admin UI port with a direct admin link. Switch instantly from a row\'s "Switch" button or the header dropdown; saving a changed host on the active connection clears the object cache and reloads. A previously single host is auto-migrated into one "Default" connection. This tab also holds the object-cache settings that apply regardless of how many connections exist: auto-refresh objects, cache reuse (by reload count and by age), fetch values for visible rows only, and the value fetch limit.'
                  : 'Verwaltet mehrere gespeicherte ioBroker-Instanzen — Name, REST-API-Host mit „Testen"-Button und Swagger-UI-Link, Echtzeit-Transport (Socket.IO als Standard, Long-Polling als Fallback), Socket-Host-Überschreibung und Admin-UI-Port mit direktem Admin-Link. Sofortiger Wechsel über den „Wechseln"-Button einer Zeile oder das Kopfzeilen-Dropdown; das Speichern eines geänderten Hosts der aktiven Verbindung leert den Objekt-Cache und lädt neu. Ein zuvor einzelner Host wird automatisch zu einer Verbindung „Default". Dieser Tab enthält außerdem die Cache-Einstellungen, die unabhängig von der Anzahl der Verbindungen gelten: Objekte automatisch aktualisieren, Cache-Wiederverwendung (nach Ladevorgängen und nach Alter), Werte nur für sichtbare Zeilen laden und das Wert-Abruf-Limit.'}
              </SubSection>
              <SubSection icon={<SlidersHorizontal size={12} />} label={isEn ? 'General' : 'Allgemein'}>
                {isEn
                  ? 'Theme, language, date format, font size for table and tree, toolbar button labels, whether the expert-mode wrench and the ioBroker Admin link show in the header, whether the object editor opens as a resizable drawer (default) or a full-screen dialog, and whether the app starts filtered to alias.0.* or to everything. With dual-pane view on, the "Open the object editor as a dialog" toggle has no visible effect, since dual-pane uses the dialog either way.'
                  : 'Design, Sprache, Datumsformat, Schriftgröße für Tabelle und Baum, Toolbar-Beschriftungen, ob der Expertenmodus-Schraubenschlüssel und der ioBroker-Admin-Link in der Kopfzeile erscheinen, ob der Objekt-Editor als größenveränderbarer Drawer (Standard) oder als Vollbild-Dialog öffnet, und ob die App gefiltert auf alias.0.* oder auf alles startet. Bei aktiver Zwei-Panel-Ansicht hat der Schalter „Objekt-Editor als Dialog öffnen" keine sichtbare Wirkung, weil die Zwei-Panel-Ansicht so oder so den Dialog nutzt.'}
              </SubSection>
              <SubSection icon={<Move size={12} />} label={isEn ? 'Drag & Drop' : 'Drag & Drop'}>
                {isEn
                  ? 'Turns on dragging rows/folders onto each other, off by default (the native draggable attribute adds a slight click delay). Choose whether a non-alias drop moves or copies the datapoint (Ctrl/Cmd held on drop flips it for that drop), and set independent auto-confirm toggles for the alias dialog and the move/copy dialog — see the "Aliases" and "Copy / Rename / Move / Delete" sections above for what those dialogs do.'
                  : 'Schaltet das Ziehen von Zeilen/Ordnern aufeinander ein, standardmäßig aus (das native draggable-Attribut verzögert Klicks leicht). Legt fest, ob ein Nicht-Alias-Drop den Datenpunkt verschiebt oder kopiert (Strg/Cmd beim Ablegen kehrt es für diesen Drop um), und setzt unabhängige Auto-Bestätigen-Schalter für den Alias-Dialog und den Verschieben/Kopieren-Dialog — was diese Dialoge tun, steht oben unter „Aliase" und „Kopieren / Umbenennen / Verschieben / Löschen".'}
              </SubSection>
              <SubSection icon={<Columns2 size={12} />} label={isEn ? 'StateList' : 'StateList'}>
                {isEn
                  ? 'Row height, switch each table column on or off and set its default/minimum/maximum width, group-by-path, description below the name, object and type icons, group-expand animation, hide alias source/target sub-rows, and show unit/ack/type inside the Value column (independent of the standalone Unit/Ack/Type columns). A "Reset table layout" button in a danger zone reverts visible columns and widths to their defaults.'
                  : 'Zeilenhöhe, jede Tabellenspalte ein-/ausschalten und ihre Standard-/Mindest-/Maximalbreite setzen, Nach-Pfad-gruppieren, Beschreibung unter dem Namen, Objekt- und Typ-Icons, Gruppen-Aufklapp-Animation, Alias-Quell-/Zielzeilen ausblenden, sowie Einheit/Ack/Typ in der Wert-Spalte anzeigen (unabhängig von den eigenständigen Einheit-/Ack-/Typ-Spalten). Ein „Tabellenlayout zurücksetzen"-Button in einer Gefahrenzone setzt angezeigte Spalten und Breiten auf die Standardwerte zurück.'}
              </SubSection>
              <SubSection icon={<FolderTree size={12} />} label={isEn ? 'StateTree' : 'StateTree'}>
                {isEn
                  ? 'One setting: the tree node count badge (off, objects only, states only, or both), showing how many states and/or objects sit beneath each tree node.'
                  : 'Eine Einstellung: das Anzahl-Badge im Baum (aus, nur Objekte, nur States oder beides), das zeigt, wie viele States und/oder Objekte unter jedem Baumknoten liegen.'}
              </SubSection>
              <SubSection icon={<Database size={12} />} label={isEn ? 'Database' : 'Datenbank'}>
                {isEn
                  ? 'Back up database values before deleting (downloads a JSON dump of affected rows first; a failed export aborts the delete), keep deleted data in the trash with a configurable retention (days) and size cap (MB), and whether the red warning banner shows on the database dialogs.'
                  : 'DB-Werte vor dem Löschen sichern (lädt zuerst einen JSON-Dump der betroffenen Zeilen; ein fehlgeschlagener Export bricht das Löschen ab), gelöschte Daten im Papierkorb behalten mit einstellbarer Aufbewahrung (Tage) und Größenobergrenze (MB), sowie ob der rote Warnhinweis in den Datenbank-Dialogen erscheint.'}
              </SubSection>
              <SubSection icon={<Filter size={12} />} label={isEn ? 'Quick Search' : 'Schnellsuche'}>
                {isEn
                  ? 'Add own ID patterns with wildcards, which show up as extra quick-search buttons in the sidebar; remove them individually without affecting the built-in ones (Aliases, SmartName, Custom, History, Script).'
                  : 'Eigene ID-Muster mit Wildcards hinzufügen, die als zusätzliche Schnellsuche-Buttons in der Seitenleiste erscheinen; einzeln entfernbar, ohne die eingebauten (Aliase, SmartName, Custom, History, Script) zu beeinflussen.'}
              </SubSection>
              <SubSection icon={<Hash size={12} />} label={isEn ? 'Namespaces' : 'Namespaces'}>
                {isEn
                  ? 'Restricts which objects are fetched from the API at all, by ID prefix (e.g. "alias.0." fetches only alias objects) — reduces transfer size and processing on large installs. Empty means everything is fetched; enums (rooms/functions) are always fetched regardless.'
                  : 'Schränkt ein, welche Objekte überhaupt von der API geladen werden, per ID-Präfix (z. B. „alias.0." lädt nur Alias-Objekte) — reduziert Übertragungsgröße und Verarbeitung bei großen Installationen. Leer bedeutet, alles wird geladen; Enums (Räume/Funktionen) werden immer geladen.'}
              </SubSection>
              <p className="text-xs text-gray-400 dark:text-gray-500">
                {isEn
                  ? 'Changes are a draft and apply on "Save" — except a saved connection\'s own edit form, which saves independently. Expert mode, toolbar labels and group-by-path are the exception among the rest and take effect immediately.'
                  : 'Änderungen sind ein Entwurf und greifen bei „Speichern" — außer beim Bearbeitungsformular einer Verbindung, das eigenständig speichert. Expertenmodus, Toolbar-Beschriftungen und Nach-Pfad-gruppieren sind davon ausgenommen und wirken sofort.'}
              </p>
            </div>
          </AccordionItem>

          {/* Dual-pane */}
          <AccordionItem
            id="dualpane"
            open={openKey === 'dualpane'}
            onToggle={() => toggle('dualpane')}
            match={matches('dualpane')}
            searching={searching}
            icon={<Columns2 size={13} />}
            label={isEn ? 'Dual-pane view' : 'Zwei-Panel-Ansicht'}
          >
            <div className="space-y-3 text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
              <p>
                {isEn
                  ? 'The dual-pane view puts two independent tables side by side, the way a dual-pane file manager such as FreeCommander does. It is toggled with the'
                  : 'Die Zwei-Panel-Ansicht stellt zwei unabhängige Tabellen nebeneinander, wie es ein Zwei-Panel-Dateimanager à la FreeCommander tut. Umgeschaltet wird sie über den'}
                {' '}<Columns2 size={12} className="inline-block align-middle" />{' '}
                {isEn ? 'button in the header.' : 'Button in der Titelleiste.'}
              </p>
              <SubSection icon={<MousePointerClick size={12} />} label={isEn ? 'Active panel' : 'Aktives Panel'}>
                {isEn ? (
                  <>A click on a panel makes it active, marked by a blue top border. Sidebar search and tree navigation always drive the active panel. <Kbd>Tab</Kbd> outside an input switches between the panels.</>
                ) : (
                  <>Ein Klick auf ein Panel macht es aktiv, erkennbar an der blauen Linie oben. Suchfeld und Baumnavigation der Seitenleiste steuern immer das aktive Panel. <Kbd>Tab</Kbd> außerhalb eines Eingabefelds wechselt zwischen den Panels.</>
                )}
              </SubSection>
              <SubSection icon={<CheckSquare size={12} />} label={isEn ? 'Independent settings per panel' : 'Unabhängige Einstellungen pro Panel'}>
                {isEn
                  ? 'Each panel has its own search pattern, column filters, tree scope, visible columns and flat or grouped view. All of it is stored separately in localStorage. In dual-pane mode both panels start with a reduced column set (ID, Room, Function, Type, Role, Value, Unit) to save horizontal space. Each panel\'s toolbar also shows its own search pattern as a small chip (with a ✕ to clear it) whenever one is set, since the sidebar search box only ever reflects the active panel.'
                  : 'Jedes Panel hat ein eigenes Suchmuster, eigene Spaltenfilter, einen eigenen Baumbereich, eigene sichtbare Spalten und eine eigene flache oder gruppierte Ansicht. Alles wird getrennt im localStorage abgelegt. Im Zwei-Panel-Modus starten beide Panels mit einem reduzierten Spaltensatz (ID, Raum, Funktion, Typ, Rolle, Wert, Einheit), um Breite zu sparen. Die Werkzeugleiste jedes Panels zeigt außerdem dessen eigenes Suchmuster als kleinen Chip (mit ✕ zum Zurücksetzen), sobald eines gesetzt ist, da das Suchfeld der Seitenleiste immer nur das aktive Panel widerspiegelt.'}
              </SubSection>
              <SubSection icon={<ArrowLeftRight size={12} />} label={isEn ? 'Cross-panel operations' : 'Panel-übergreifende Operationen'}>
                {isEn
                  ? 'Right-click a row or a folder/device/channel group row → "Open in other panel" moves the other panel to that namespace. Works in single-pane too — it turns dual-pane on first. "Reset Filters" in the header resets both panels at once. Clicking an alias\'s Source/Target sub-row link (see Datapoint Table → "Alias source/target links") sets the *other* panel\'s ID column filter to that id and switches focus there while dual-pane is on, instead of searching the panel you clicked in.'
                  : 'Rechtsklick auf eine Zeile oder eine Ordner-/Geräte-/Kanal-Gruppenzeile → „Im anderen Panel öffnen" führt das andere Panel in diesen Namespace. Funktioniert auch im Einzel-Panel-Modus — die Zwei-Panel-Ansicht wird dabei zuerst eingeschaltet. „Filter zurücksetzen" in der Kopfzeile setzt beide Panels auf einmal zurück. Auch ein Klick auf den Alias-Quelle/Ziel-Link einer Unterzeile (siehe Datenpunkt-Tabelle → „Alias-Quelle/Ziel-Links") setzt bei aktiver Zwei-Panel-Ansicht den ID-Spaltenfilter des anderen Panels auf diese ID und wechselt dorthin den Fokus, statt das angeklickte Panel zu durchsuchen.'}
              </SubSection>
              <SubSection icon={<Search size={12} />} label={isEn ? 'Hidden column tooltips' : 'Ausgeblendete Spalten im Tooltip'}>
                {isEn
                  ? 'Values of hidden columns such as Name, Ack or Timestamp appear at the top of the row hover tooltip, highlighted in blue.'
                  : 'Werte ausgeblendeter Spalten wie Name, Ack oder Zeitstempel erscheinen blau hervorgehoben am Anfang des Zeilen-Tooltips.'}
              </SubSection>
              <SubSection icon={<FilePenLine size={12} />} label={isEn ? 'Object editor' : 'Objekt-Editor'}>
                {isEn
                  ? 'With dual-pane view on, the object editor always opens as the full-screen dialog, even with Settings → General → "Open the object editor as a dialog" switched off, because two lists plus a resizable drawer would leave nothing usable of either. A drawer that was already open before dual-pane was switched on stays open next to both panels until it is closed. The surface is only re-resolved once the editor is closed, so a layout change never drops an unfinished edit.'
                  : 'Bei aktiver Zwei-Panel-Ansicht öffnet der Objekt-Editor immer als Vollbild-Dialog, auch wenn Einstellungen → Allgemein → „Objekt-Editor als Dialog öffnen" ausgeschaltet ist, denn zwei Listen plus ein größenveränderbarer Drawer wären beide unbrauchbar. Ein Drawer, der vor dem Einschalten der Zwei-Panel-Ansicht schon offen war, bleibt neben beiden Panels stehen, bis er geschlossen wird. Die Oberfläche wird erst nach dem Schließen neu bestimmt, eine Layout-Änderung verwirft also nie eine unfertige Bearbeitung.'}
              </SubSection>
            </div>
          </AccordionItem>

          {/* Keyboard shortcuts */}
          <AccordionItem
            id="keys"
            open={openKey === 'keys'}
            onToggle={() => toggle('keys')}
            match={matches('keys')}
            searching={searching}
            icon={<Keyboard size={13} />}
            label={isEn ? 'Keyboard shortcuts' : 'Tastenkürzel'}
          >
            <div className="space-y-2">
              {SHORTCUTS.map((s) => (
                <div key={s.descEn} className="grid grid-cols-[1fr_280px] items-center gap-4">
                  <span className="text-sm text-gray-600 dark:text-gray-300">
                    {isEn ? s.descEn : s.descDe}
                  </span>
                  <div className="flex items-center gap-1">
                    {s.keys.map((k) => (
                      <kbd
                        key={k}
                        className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-mono font-medium bg-gray-100 dark:bg-gray-700 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 shadow-sm"
                      >
                        {k}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </AccordionItem>

          {/* Optimize */}
          <AccordionItem
            id="optimize"
            open={openKey === 'optimize'}
            onToggle={() => toggle('optimize')}
            match={matches('optimize')}
            searching={searching}
            icon={<BarChart2 size={13} />}
            label={isEn ? 'Optimize' : 'Optimieren'}
          >
            <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
              {isEn
                ? 'The Optimize button in the toolbar checks the datapoints under a chosen path, or the current table selection, for missing metadata: room, function, role, name, description, unit, min/max, type and SmartName. Results are sorted by number of issues. Checking rows sets room, function, role or unit for all of them at once.'
                : 'Der Optimieren-Button in der Werkzeugleiste prüft die Datenpunkte unter einem gewählten Pfad oder der aktuellen Tabellenauswahl auf fehlende Metadaten: Raum, Funktion, Rolle, Name, Beschreibung, Einheit, Min/Max, Typ und SmartName. Die Ergebnisse sind nach Anzahl der Probleme sortiert. Markierte Zeilen lassen sich in Raum, Funktion, Rolle oder Einheit auf einmal setzen.'}
            </p>
          </AccordionItem>

          {/* Virtual Folders */}
          <AccordionItem
            id="virtualfolders"
            open={openKey === 'virtualfolders'}
            onToggle={() => toggle('virtualfolders')}
            match={matches('virtualfolders')}
            searching={searching}
            icon={<FolderX size={13} />}
            label={isEn ? 'Virtual Folders' : 'Virtuelle Ordner'}
          >
            <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
              {isEn
                ? 'The "Virtual Folders" button in the toolbar finds folder paths that appear in the table tree without a real ioBroker object behind them. Such nodes arise whenever the ID of a child object contains intermediate path segments: alias.0.beschattung.terrasse exists as a tree node because alias.0.beschattung.terrasse.schliessen exists, while the folder itself has no object. In the table they are drawn italic and dimmed. The filter input, pre-filled with "alias.0.", narrows the list, and the filter icon on a row sets the table\'s ID filter to that path.'
                : 'Der Button „Virtuelle Ordner" in der Werkzeugleiste findet Ordnerpfade, die im Tabellenbaum auftauchen, ohne dass ein echtes ioBroker-Objekt dahintersteht. Solche Knoten entstehen, sobald die ID eines Kind-Objekts Zwischenpfad-Segmente enthält: alias.0.beschattung.terrasse existiert als Baumknoten, weil es alias.0.beschattung.terrasse.schliessen gibt, während der Ordner selbst kein Objekt hat. In der Tabelle werden sie kursiv und gedimmt dargestellt. Das mit „alias.0." vorbelegte Filterfeld schränkt die Liste ein, und das Filter-Icon einer Zeile setzt den ID-Filter der Tabelle auf diesen Pfad.'}
            </p>
          </AccordionItem>

          {/* History chart */}
          <AccordionItem
            id="history"
            open={openKey === 'history'}
            onToggle={() => toggle('history')}
            match={matches('history')}
            searching={searching}
            icon={<LineChart size={13} />}
            label={isEn ? 'History chart' : 'Verlaufsdiagramm'}
          >
            <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
              {isEn
                ? 'The history icon on a datapoint opens the full-screen chart. Pick a time range (1 h, 6 h, 24 h, 7 d, 30 d, 1 year or a custom range), a chart type (line, area, bar) and an aggregation (none, average, min+max, min, max). Up to 4 extra datapoints can be overlaid for comparison, plus a previous period (±1 week or ±1 month). Min, max, avg and last are shown as badges. The mouse wheel zooms, dragging pans, and the chart exports as PNG. A single value, the visible range or the whole history can be deleted after a confirmation. History needs the sql.0 adapter.'
                : 'Das Verlaufs-Symbol eines Datenpunkts öffnet das Vollbild-Diagramm. Zeitraum (1 h, 6 h, 24 h, 7 d, 30 d, 1 Jahr oder ein eigener Bereich), Diagrammtyp (Linie, Fläche, Balken) und Aggregation (keine, Durchschnitt, Min+Max, Min, Max) sind wählbar. Bis zu 4 zusätzliche Datenpunkte lassen sich zum Vergleich überlagern, dazu ein vorheriger Zeitraum (±1 Woche oder ±1 Monat). Min, Max, Durchschnitt und letzter Wert stehen als Badges darüber. Das Mausrad zoomt, Ziehen verschiebt, und das Diagramm lässt sich als PNG exportieren. Einzelwert, sichtbarer Bereich oder die gesamte Historie lassen sich nach einer Bestätigung löschen. Der Verlauf braucht den sql.0-Adapter.'}
            </p>
          </AccordionItem>

          {/* Database (sql.0) */}
          <AccordionItem
            id="database"
            open={openKey === 'database'}
            onToggle={() => toggle('database')}
            match={matches('database')}
            searching={searching}
            icon={<Database size={13} />}
            label={isEn ? 'Database (sql.0)' : 'Datenbank (sql.0)'}
          >
            <div className="space-y-4">
              <SubSection icon={<Database size={12} />} label={isEn ? 'Overview' : 'Übersicht'}>
                {isEn
                  ? 'The "Database" button in the toolbar lists every datapoint physically stored in the sql.0 database, regardless of the current history config: a datapoint can still hold rows in the DB long after logging was switched off. The header shows the total value-row count and the database size. A click on a column header sorts by Name, numeric DB id, type or timestamp. "Raw ts" shows timestamps as raw epoch milliseconds. "Refresh" re-reads the list from the database, which is worth doing after a rename or a delete so the counts are current.'
                  : 'Der „Datenbank"-Button in der Werkzeugleiste listet alle Datenpunkte, die physisch in der sql.0-Datenbank liegen, unabhängig von der aktuellen History-Konfiguration: Ein Datenpunkt kann noch lange Zeilen in der DB haben, nachdem das Logging abgeschaltet wurde. Der Kopf zeigt die Gesamtzahl der Wert-Zeilen und die Datenbankgröße. Ein Klick auf einen Spaltenkopf sortiert nach Name, numerischer DB-ID, Typ oder Zeitstempel. „Roh-ts" zeigt Zeitstempel als Roh-Epoch-Millisekunden. „Aktualisieren" liest die Liste neu aus der Datenbank, was sich nach einem Umbenennen oder Löschen lohnt, damit die Zahlen stimmen.'}
              </SubSection>
              <SubSection icon={<Filter size={12} />} label={isEn ? 'Filtering the list' : 'Liste filtern'}>
                {isEn
                  ? 'Every column has its own filter field right under the header. Text columns match on substrings, the status column offers a dropdown (OK, Logging off, Orphan, Unknown), and date columns take an age range instead of a typed date. Filters combine, each one narrowing the result further. The header counts how many datapoints are left of the total, and "Clear filters" resets them all.'
                  : 'Jede Spalte hat ein eigenes Filterfeld direkt unter der Überschrift. Textspalten treffen auf Teilstrings, die Status-Spalte bietet eine Auswahlliste (OK, Logging aus, Verwaist, Unbekannt), und Datumsspalten nehmen einen Altersbereich statt eines getippten Datums. Filter wirken zusammen und grenzen das Ergebnis weiter ein. Der Kopf zeigt, wie viele Datenpunkte von der Gesamtzahl übrig sind, „Filter löschen" setzt alle zurück.'}
              </SubSection>
              <SubSection icon={<Hash size={12} />} label={isEn ? 'Value counts' : 'Wertanzahl'}>
                {isEn
                  ? 'The # icon on a row counts how many values that datapoint has stored. It loads on demand, because counting everything up front is too slow. "Count and Sort desc" counts all shown datapoints and then sorts by count, highest first.'
                  : 'Das #-Symbol in einer Zeile zählt, wie viele Werte dieser Datenpunkt gespeichert hat. Es lädt bei Bedarf, weil ein Zählen aller Zeilen im Voraus zu langsam wäre. „Zählen & absteigend sortieren" zählt alle angezeigten Datenpunkte und sortiert dann nach Anzahl, größte zuerst.'}
              </SubSection>
              <SubSection icon={<Table2 size={12} />} label={isEn ? 'Stored values' : 'Gespeicherte Werte'}>
                {isEn
                  ? 'A click on a datapoint name opens its stored value rows, paginated, newest first, out of the type-specific ts_* table. They can be filtered by timestamp range, edited one value at a time and deleted row by row. The badge names the source table (ts_number, ts_bool or ts_string). Beside it the header states how many rows are stored and how far back they reach ("since …"), which tells apart a datapoint recording for years from one that started yesterday. With a timestamp filter active the count refers to the filtered range. The toolbar there also adds a row by hand, exports the shown values as a JSON file, deletes everything older than three months ("> 3M") and removes consecutive duplicate values ("Dedupe", keeping the first of each run). The last two cannot be undone and state the exact number of affected rows beforehand.'
                  : 'Ein Klick auf einen Datenpunkt-Namen öffnet dessen gespeicherte Wert-Zeilen, seitenweise, neueste zuerst, aus der typspezifischen ts_*-Tabelle. Sie lassen sich nach Zeitstempel-Bereich filtern, einzeln bearbeiten und zeilenweise löschen. Das Badge nennt die Quell-Tabelle (ts_number, ts_bool oder ts_string). Daneben nennt der Kopf die Zahl der gespeicherten Zeilen und wie weit sie zurückreichen („seit …"), was einen seit Jahren aufzeichnenden Datenpunkt von einem seit gestern unterscheidet. Bei aktivem Zeitstempel-Filter bezieht sich die Anzahl auf den gefilterten Bereich. Die dortige Werkzeugleiste legt außerdem eine Zeile von Hand an, exportiert die angezeigten Werte als JSON-Datei, löscht alles älter als drei Monate („> 3M") und entfernt aufeinanderfolgende gleiche Werte („Dedupe", der erste einer Serie bleibt). Die letzten beiden lassen sich nicht rückgängig machen und nennen vorher die genaue Zahl der betroffenen Zeilen.'}
              </SubSection>
              <SubSection icon={<Unlink size={12} />} label={isEn ? 'Orphan value rows' : 'Verwaiste Wert-Zeilen'}>
                {isEn
                  ? 'The "Orphan rows" button looks for stored values whose datapoint no longer exists in the database, left over from datapoints deleted or renamed outside the app. The adapter can never reach those rows again, so they only occupy space. The scan starts on its own when the view opens and reports its progress; the button runs it again, for instance after a group was deleted. Hits are grouped by table and DB id with a row count each, and the SQL button copies the matching query. Deleting a group removes those value rows for good.'
                  : 'Der Button „Verwaiste Zeilen" sucht gespeicherte Werte, deren Datenpunkt es in der Datenbank nicht mehr gibt, Überbleibsel von Datenpunkten, die außerhalb der App gelöscht oder umbenannt wurden. Der Adapter erreicht diese Zeilen nie wieder, sie belegen also nur Platz. Der Scan startet von selbst, sobald die Ansicht öffnet, und zeigt seinen Fortschritt; der Button startet ihn erneut, etwa nach dem Löschen einer Gruppe. Die Treffer sind nach Tabelle und DB-ID gruppiert, jeweils mit Zeilenanzahl, und der SQL-Button kopiert die passende Abfrage. Das Löschen einer Gruppe entfernt diese Wert-Zeilen endgültig.'}
              </SubSection>
              <SubSection icon={<FilePenLine size={12} />} label={isEn ? 'Rename & delete in DB' : 'Umbenennen & Löschen in der DB'}>
                {isEn
                  ? 'Hovering a row reveals its actions. The pencil renames the datapoint in the database only: the history survives and the ioBroker object stays untouched. The eraser clears all stored values but leaves the datapoint itself in the database, so new values keep landing on the same entry. The trash removes the datapoint from the database completely, its values in every value table and its entry in the datapoints list. Both deletes ask first and cannot be undone.'
                  : 'Beim Überfahren einer Zeile erscheinen ihre Aktionen. Der Stift benennt den Datenpunkt nur in der Datenbank um: Die History bleibt erhalten, das ioBroker-Objekt bleibt unberührt. Der Radierer leert alle gespeicherten Werte, lässt den Datenpunkt selbst aber in der Datenbank stehen, neue Werte landen weiter auf demselben Eintrag. Der Papierkorb entfernt den Datenpunkt vollständig aus der Datenbank, seine Werte in allen Werte-Tabellen und seinen Eintrag in der Datenpunkt-Liste. Beide Löschungen fragen vorher nach und lassen sich nicht rückgängig machen.'}
              </SubSection>
              <SubSection icon={<Download size={12} />} label={isEn ? 'Backup before deleting' : 'Sicherung vor dem Löschen'}>
                {isEn
                  ? 'Settings → General → "Back up database values before deleting" is on by default. The four destructive database actions then download a JSON file with exactly the rows about to disappear: clearing or removing a datapoint, the 3-month purge, dedupe and deleting an orphan group. If that download fails, nothing is deleted. Very large datapoints stop to ask, since the export has an upper row limit; above it the choice is to save only the newest rows or to cancel.'
                  : 'Einstellungen → Allgemein → „DB-Werte vor dem Löschen sichern" ist standardmäßig an. Die vier zerstörenden Datenbank-Aktionen laden dann zuerst eine JSON-Datei mit genau den Zeilen herunter, die gleich verschwinden: Datenpunkt leeren oder entfernen, 3-Monats-Purge, Dedupe und das Löschen einer verwaisten Gruppe. Schlägt der Download fehl, wird nichts gelöscht. Sehr große Datenpunkte fragen nach, denn der Export hat eine Zeilen-Obergrenze; darüber steht die Wahl zwischen nur den neuesten Zeilen und Abbrechen.'}
              </SubSection>
              <SubSection icon={<Archive size={12} />} label={isEn ? 'Trash' : 'Papierkorb'}>
                {isEn
                  ? 'Settings → General → "Keep deleted data in the trash" is on by default and works independently of the file download. Deleted objects and deleted history rows stay in the browser (IndexedDB) and can be restored from the trash one entry at a time. It opens from the toolbar\'s overflow menu or with Ctrl+K → "Trash". Entries expire after the configured number of days, and the oldest fall out once the size cap is reached. A single delete that exceeds the cap on its own asks whether to delete without a trash entry. Every delete confirmation names which of the two cases applies and carries a "Delete permanently (skip the trash)" checkbox, off by default, so a delete stays recoverable unless decided otherwise. Order matters on restore: object first, then its history. While the datapoint is missing from the database, the history restore reports "missing".'
                  : 'Einstellungen → Allgemein → „Gelöschte Daten im Papierkorb behalten" ist standardmäßig an und arbeitet unabhängig vom Datei-Download. Gelöschte Objekte und gelöschte History-Zeilen bleiben im Browser (IndexedDB) und lassen sich einzeln aus dem Papierkorb wiederherstellen. Zu öffnen ist er über das Überlauf-Menü der Werkzeugleiste oder mit Strg+K → „Papierkorb". Einträge verfallen nach der eingestellten Anzahl Tage, und bei Erreichen der Größengrenze fallen die ältesten heraus. Überschreitet eine einzelne Löschung die Grenze allein, wird gefragt, ob ohne Papierkorb-Eintrag gelöscht wird. Jeder Löschdialog benennt, welcher der beiden Fälle eintritt, und hat eine Checkbox „Unwiderruflich löschen (ohne Papierkorb)", standardmäßig aus, ein Löschen bleibt also wiederherstellbar, sofern nicht anders entschieden. Beim Wiederherstellen zählt die Reihenfolge: zuerst das Objekt, dann seine History. Solange der Datenpunkt in der Datenbank fehlt, meldet die History-Wiederherstellung „missing".'}
              </SubSection>
              <SubSection icon={<Download size={12} />} label={isEn ? 'Export without deleting' : 'Exportieren ohne Löschen'}>
                {isEn
                  ? 'The same JSON file can also be downloaded on its own. The download icon on a row of the overview saves that datapoint\'s complete values, "Export" in the stored-values view saves whatever the active timestamp filter selects, and the download icon on an orphan group saves that group. That way the rows can be inspected before deciding about the delete.'
                  : 'Dieselbe JSON-Datei lässt sich auch einzeln herunterladen. Das Download-Symbol in einer Zeile der Übersicht sichert alle Werte dieses Datenpunkts, „Export" in der Werte-Ansicht sichert, was der aktive Zeitstempel-Filter auswählt, und das Download-Symbol an einer verwaisten Gruppe sichert diese Gruppe. So lassen sich die Zeilen ansehen, bevor über das Löschen entschieden wird.'}
              </SubSection>
              <SubSection icon={<Upload size={12} />} label={isEn ? 'Restore from a dump' : 'Aus einer Sicherung wiederherstellen'}>
                {isEn
                  ? 'The "Restore" button in the header takes such a JSON file back in. After picking the file, every series in it is checked against the database and listed with a status. "ok" can be written. "missing" means the datapoint no longer exists in the database; the restore never re-creates datapoints, so let the adapter record the ID again first. "blocked" marks an orphan series whose internal number now belongs to a different datapoint, which would mix foreign values into a live series. Only "ok" series are preselected and any of them can be unchecked. Writing skips rows that are already there, so the same file can be applied twice without harm and an interrupted run can simply be repeated.'
                  : 'Der Button „Restore" im Kopf nimmt so eine JSON-Datei wieder an. Nach Auswahl der Datei wird jede Serie darin gegen die Datenbank geprüft und mit Status aufgelistet. „ok" kann geschrieben werden. „missing" heißt, dass es den Datenpunkt in der Datenbank nicht mehr gibt; die Wiederherstellung legt nie Datenpunkte an, also erst den Adapter die ID wieder aufzeichnen lassen. „blocked" kennzeichnet eine verwaiste Serie, deren interne Nummer inzwischen einem anderen Datenpunkt gehört, was fremde Werte in eine laufende Serie mischen würde. Vorausgewählt sind nur „ok"-Serien, jede davon lässt sich abwählen. Beim Schreiben werden vorhandene Zeilen übersprungen, dieselbe Datei schadet also auch zweimal nicht und ein abgebrochener Lauf lässt sich einfach wiederholen.'}
              </SubSection>
              <SubSection icon={<Copy size={12} />} label={isEn ? 'Copy SQL' : 'SQL kopieren'}>
                {isEn
                  ? 'The "SQL" button copies the underlying query to the clipboard: in the overview an equivalent aggregate query, in the stored-values view the exact query for the current datapoint, page and timestamp filter. From there it can be run or adapted in the sql.0 adapter or a DB tool.'
                  : 'Der „SQL"-Button kopiert die zugrundeliegende Abfrage in die Zwischenablage: in der Übersicht eine äquivalente Aggregat-Abfrage, in der Werte-Ansicht die exakte Abfrage für den aktuellen Datenpunkt, die Seite und den Zeitstempel-Filter. Von dort lässt sie sich im sql.0-Adapter oder einem DB-Tool ausführen oder anpassen.'}
              </SubSection>
              <div className="flex items-start gap-1.5 text-amber-600 dark:text-amber-400 text-sm">
                <Lock size={13} className="mt-0.5 shrink-0" />
                <span>
                  {isEn
                    ? 'Requires a running sql.0 adapter. The database name defaults to "iobroker". Writes to the DB (rename, delete, value edits) cannot be undone.'
                    : 'Erfordert einen laufenden sql.0-Adapter. Der Datenbankname ist standardmäßig „iobroker". Schreibvorgänge in der DB (Umbenennen, Löschen, Wert-Änderungen) lassen sich nicht rückgängig machen.'}
                </span>
              </div>
            </div>
          </AccordionItem>

          {/* Connection & live updates */}
          <AccordionItem
            id="connection"
            open={openKey === 'connection'}
            onToggle={() => toggle('connection')}
            match={matches('connection')}
            searching={searching}
            icon={<Wifi size={13} />}
            label={isEn ? 'Connection & live updates' : 'Verbindung & Live-Updates'}
          >
            <div className="space-y-3 text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
              <p>
                {isEn
                  ? 'The browser talks to the ioBroker REST API directly. The host (ip:port) is set per saved connection in Settings → Connections, with a "Test" button. State values update live, by default through the optional Socket.io transport or through long polling against the REST adapter as fallback. Without a working live transport the app falls back to refreshing values every 30 seconds or so. The connection badge shows which transport is active.'
                  : 'Der Browser spricht direkt mit der ioBroker-REST-API. Der Host (ip:port) wird pro gespeicherter Verbindung unter Einstellungen → Verbindungen mit einem „Testen"-Button gesetzt. Zustandswerte aktualisieren sich live, standardmäßig über den optionalen Socket.io-Transport oder per Long-Polling gegen den REST-Adapter als Fallback. Ohne funktionierenden Live-Transport aktualisiert die App die Werte etwa alle 30 Sekunden. Das Verbindungs-Badge zeigt, welcher Transport aktiv ist.'}
              </p>
              <p>
                {isEn
                  ? 'Multiple ioBroker instances can be saved and switched between: the Server-icon dropdown in the header lists every saved connection, checkmarks the active one, and switches on click — no confirmation dialog. A single previously configured host is automatically wrapped into one connection named "Default" the first time the app loads with this feature, so nothing needs to change for an existing single-instance setup. Add, edit, test or delete connections from Settings → Connections; "Manage connections..." at the bottom of the dropdown opens it directly. Switching connections clears the cached object list and reloads the page.'
                  : 'Mehrere ioBroker-Instanzen lassen sich speichern und wechseln: Das Server-Icon-Dropdown in der Kopfzeile listet alle gespeicherten Verbindungen, markiert die aktive und wechselt per Klick — ohne Bestätigungsdialog. Ein zuvor einzeln konfigurierter Host wird beim ersten Start mit dieser Funktion automatisch zu einer Verbindung namens „Default" — an einem bestehenden Einzel-Setup ändert sich also nichts. Verbindungen lassen sich unter Einstellungen → Verbindungen hinzufügen, bearbeiten, testen oder löschen; „Verbindungen verwalten..." am Ende des Dropdowns öffnet das direkt. Ein Verbindungswechsel leert den zwischengespeicherten Objekt-Cache und lädt die Seite neu.'}
              </p>
              <div className="flex items-start gap-1.5 text-amber-600 dark:text-amber-400">
                <Lock size={13} className="mt-0.5 shrink-0" />
                <span>
                  {isEn
                    ? 'No authentication: neither the REST API nor Socket.io supports a login or token. Use this dashboard on a trusted network only, and never expose the adapters to the internet.'
                    : 'Keine Authentifizierung: Weder die REST-API noch Socket.io unterstützen Login oder Token. Dieses Dashboard nur in einem vertrauenswürdigen Netzwerk nutzen und die Adapter niemals ins Internet stellen.'}
                </span>
              </div>
            </div>
          </AccordionItem>

          {/* Search commands */}
          <AccordionItem
            id="search"
            open={openKey === 'search'}
            onToggle={() => toggle('search')}
            match={matches('search')}
            searching={searching}
            icon={<Search size={13} />}
            label={isEn ? 'Search commands' : 'Suchbefehle'}
          >
            <div className="space-y-1.5">
              {SEARCH_COMMANDS.map((c) => (
                <div key={c.example} className="grid grid-cols-[1fr_280px] items-center gap-4">
                  <span className="text-sm text-gray-600 dark:text-gray-300">
                    {isEn ? c.descEn : c.descDe}
                  </span>
                  <code className="text-xs font-mono bg-gray-100 dark:bg-gray-800 text-blue-600 dark:text-blue-400 px-1.5 py-0.5 rounded border border-gray-200 dark:border-gray-700 whitespace-nowrap">
                    {c.example}
                  </code>
                </div>
              ))}
            </div>
          </AccordionItem>


        </div>
    </Modal>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-mono font-medium bg-gray-100 dark:bg-gray-700 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 shadow-sm align-middle">
      {children}
    </kbd>
  );
}

function SubSection({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1">
        {icon}
        {label}
      </div>
      <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">{children}</p>
    </div>
  );
}

function AccordionItem({
  id, open, onToggle, icon, label, children, match = true, searching = false,
}: {
  id: string;
  open: boolean;
  onToggle: () => void;
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
  match?: boolean;
  searching?: boolean;
}) {
  if (!match) return null;
  const isOpen = searching ? true : open;
  return (
    <div className="border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between px-4 py-2.5 text-left bg-gray-50 dark:bg-gray-800/50 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
        aria-expanded={isOpen}
        aria-controls={`accordion-${id}`}
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-gray-600 dark:text-gray-300 uppercase tracking-wide">
          {icon}
          {label}
        </div>
        <ChevronDown
          size={14}
          className={`text-gray-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>
      {isOpen && (
        <div id={`accordion-${id}`} className="px-4 py-3 bg-white dark:bg-gray-900">
          {children}
        </div>
      )}
    </div>
  );
}
