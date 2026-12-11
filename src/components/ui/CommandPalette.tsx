import { useMemo, useRef, useState, useEffect } from 'react';
import { Search } from 'lucide-react';
import Modal from './Modal';
import { useCommands, type Command } from '../../context/CommandContext';
import { rankBy } from '../../utils/commandMatch';
import { COMMANDS as TOKEN_PREFIXES, buildSuggestions, cmdColor, cmdLabel } from '../../utils/searchTokens';

const MAX_IDS = 8;

interface Props {
  onClose: () => void;
  language: 'en' | 'de';
  allObjectIds: string[];
  onNavigateTo: (id: string) => void;
  onApplyPattern: (pattern: string) => void;
  roomNames: string[];
  functionNames: string[];
  roleNames: string[];
}

type Row =
  | { kind: 'command'; command: Command }
  | { kind: 'id'; id: string }
  // A token suggestion (room:, function:, …). `keepOpen` prefixes refine the
  // query in place; the rest apply as a filter. `raw` is the free-form fallback
  // for a value that is not in any enum list.
  | { kind: 'token'; insert: string; display: string; keepOpen?: boolean; raw?: boolean };

export default function CommandPalette({
  onClose, language, allObjectIds, onNavigateTo, onApplyPattern,
  roomNames, functionNames, roleNames,
}: Props) {
  const isEn = language === 'en';
  const { commands, dispatch } = useCommands();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { inputRef.current?.focus(); }, []);
  // Typing re-ranks the list, so the highlight goes back to the top row.
  const [seenQuery, setSeenQuery] = useState(query);
  if (query !== seenQuery) { setSeenQuery(query); setActive(0); }

  const rows = useMemo<Row[]>(() => {
    const trimmed = query.trim();
    const lower = trimmed.toLowerCase();

    // Token section is active once a prefix is in play — either fully typed
    // (`room:`) or being typed (`roo` → offer `room:`). Mirrors the SearchBar.
    const hasPrefix = TOKEN_PREFIXES.some((c) => lower.startsWith(c.prefix));
    const prefixInProgress = lower.length >= 1 && !lower.includes(':')
      && TOKEN_PREFIXES.some((c) => c.prefix.startsWith(lower));
    const tokenActive = hasPrefix || prefixInProgress;

    const suggestions = tokenActive
      ? buildSuggestions(trimmed, roomNames, functionNames, roleNames, allObjectIds, false)
      : [];
    const tokenRows: Row[] = suggestions.map((s) => ({
      kind: 'token', insert: s.insert, display: s.display, keepOpen: s.keepOpen,
    }));

    // Free-form fallback: a value typed past the colon that matched no enum
    // entry still applies verbatim (e.g. `room:Kitchen` with no room list).
    const hasValue = hasPrefix && trimmed.length > trimmed.indexOf(':') + 1;
    if (hasValue && !suggestions.some((s) => s.insert === trimmed)) {
      tokenRows.push({ kind: 'token', insert: trimmed, display: trimmed, raw: true });
    }

    const cmdRows: Row[] = rankBy(
      commands,
      trimmed,
      (c) => [isEn ? c.titleEn : c.titleDe, ...(c.keywords ?? [])].join(' ')
    ).map((command) => ({ kind: 'command', command }));

    const idRows: Row[] = trimmed.length < 2 ? [] :
      rankBy(allObjectIds, trimmed, (id) => id)
        .slice(0, MAX_IDS)
        .map((id) => ({ kind: 'id', id }));

    return [...tokenRows, ...cmdRows, ...idRows];
  }, [query, commands, allObjectIds, isEn, roomNames, functionNames, roleNames]);

  function activate(row: Row) {
    if (row.kind === 'command') { dispatch(row.command); onClose(); return; }
    if (row.kind === 'id') { onNavigateTo(row.id); onClose(); return; }
    // token
    if (row.keepOpen) { setQuery(row.insert); return; } // refine in place, stay open
    onApplyPattern(row.insert);
    onClose();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, rows.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const row = rows[active];
      if (row) activate(row);
    }
  }

  return (
    <Modal
      onClose={onClose}
      layer="top"
      panelClassName="w-full max-w-xl flex flex-col max-h-[60vh] self-start mt-[12vh]"
      titleId="command-palette-label"
    >
      <span id="command-palette-label" className="sr-only">
        {isEn ? 'Command palette' : 'Befehlspalette'}
      </span>
      <div className="flex items-center gap-2 px-4 py-3 border-b border-gray-200 dark:border-gray-700">
        <Search size={16} className="text-gray-400 shrink-0" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={isEn ? 'Search commands, datapoints, filters…' : 'Befehle, Datenpunkte, Filter suchen…'}
          className="flex-1 bg-transparent text-sm text-gray-800 dark:text-gray-100 placeholder-gray-400 focus:outline-none"
        />
      </div>
      <div className="overflow-y-auto py-1">
        {rows.length === 0 && (
          <div className="px-4 py-6 text-center text-xs text-gray-400">
            {isEn ? 'No matches' : 'Keine Treffer'}
          </div>
        )}
        {rows.map((row, i) => {
          const key = row.kind === 'command' ? `c:${row.command.id}`
            : row.kind === 'id' ? `i:${row.id}`
            : `t:${row.raw ? 'raw:' : ''}${row.keepOpen ? 'k:' : ''}${row.insert}`;
          const Icon = row.kind === 'command' ? row.command.icon : undefined;
          const badge = row.kind === 'token' ? cmdLabel(row.insert) : undefined;
          const label = row.kind === 'command' ? (isEn ? row.command.titleEn : row.command.titleDe)
            : row.kind === 'id' ? row.id
            : row.raw ? `${isEn ? 'Apply filter' : 'Filter anwenden'}: ${row.insert}`
            : row.keepOpen ? row.insert
            : row.display;
          return (
            <button
              key={key}
              onMouseEnter={() => setActive(i)}
              onClick={() => activate(row)}
              className={`w-full flex items-center gap-2 px-4 py-1.5 text-left text-xs ${
                i === active
                  ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                  : 'text-gray-700 dark:text-gray-300'
              }`}
            >
              {Icon && <Icon size={14} className="shrink-0" />}
              {badge && (
                <span className={`shrink-0 px-1 py-0.5 rounded text-[10px] font-sans ${cmdColor(row.kind === 'token' ? row.insert : '')}`}>
                  {badge}
                </span>
              )}
              <span className={row.kind === 'id' ? 'font-mono truncate' : 'truncate'}>{label}</span>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}
