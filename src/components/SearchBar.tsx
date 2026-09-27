import React, { useState, useRef, useCallback, useImperativeHandle, forwardRef } from 'react';
import { X, Check } from 'lucide-react';
import {
  buildSuggestions,
  getTokenAtCursor,
  cmdColor,
  cmdLabel,
  type Suggestion,
} from '../utils/searchTokens';

const SEARCH_ALL = '*';

interface SearchBarProps {
  onSearch: (pattern: string) => void;
  initialPattern?: string;
  onReset?: () => void;
  fulltextEnabled?: boolean;
  onFulltextChange?: (enabled: boolean) => void;
  exactEnabled?: boolean;
  onExactChange?: (enabled: boolean) => void;
  idSuggestEnabled?: boolean;
  onIdSuggestChange?: (enabled: boolean) => void;
  language?: 'en' | 'de';
  roomNames?: string[];
  functionNames?: string[];
  roleNames?: string[];
  allObjectIds?: string[];
  saveButton?: React.ReactNode;
}

export interface SearchBarHandle {
  focus: () => void;
}

function CheckToggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="inline-flex items-center gap-1.5 text-xs text-gray-400 dark:text-gray-500 cursor-pointer select-none px-0.5 w-fit">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="sr-only peer" />
      {/* `peer-focus` is not decoration: the real input is `sr-only`, which
          takes the browser's own focus ring with it (B-48). */}
      <span className={`w-4 h-4 rounded border flex items-center justify-center transition-colors peer-focus:ring-1 peer-focus:ring-blue-400 dark:peer-focus:ring-blue-500 ${
        checked ? 'bg-blue-500 border-blue-500' : 'bg-gray-100 dark:bg-gray-700 border-gray-400 dark:border-gray-500'
      }`}>
        {checked && <Check size={11} className="text-white" strokeWidth={3} />}
      </span>
      {label}
    </label>
  );
}

const SearchBar = forwardRef<SearchBarHandle, SearchBarProps>(function SearchBar({
  onSearch,
  initialPattern,
  onReset,
  fulltextEnabled = false,
  onFulltextChange,
  exactEnabled = false,
  onExactChange,
  idSuggestEnabled = false,
  onIdSuggestChange,
  language = 'en',
  roomNames = [],
  functionNames = [],
  roleNames = [],
  allObjectIds = [],
  saveButton,
}: SearchBarProps, ref) {
  const [value, setValue] = useState(
    () => (initialPattern && initialPattern !== SEARCH_ALL ? initialPattern : '')
  );
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);

  useImperativeHandle(ref, () => ({ focus: () => { inputRef.current?.focus(); inputRef.current?.select(); } }), []);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const isEn = language === 'en';

  // Follow the pattern when it changes from outside (saved filter, tree scope,
  // history navigation). Applied during render, so the input never paints one
  // frame of the previous pattern first.
  const [seenPattern, setSeenPattern] = useState(initialPattern);
  if (initialPattern !== seenPattern) {
    setSeenPattern(initialPattern);
    if (initialPattern === SEARCH_ALL) setValue('');
    else if (initialPattern) setValue(initialPattern);
  }

  const closeSuggestions = useCallback(() => {
    setSuggestions([]);
    setActiveIndex(-1);
  }, []);

  const recompute = useCallback((val: string, cursor: number) => {
    if (fulltextEnabled) { closeSuggestions(); return; }
    const { token } = getTokenAtCursor(val, cursor);
    const next = buildSuggestions(token, roomNames, functionNames, roleNames, allObjectIds, idSuggestEnabled);
    setSuggestions(next);
    setActiveIndex(-1);
  }, [fulltextEnabled, idSuggestEnabled, allObjectIds, roomNames, functionNames, roleNames, closeSuggestions]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setValue(val);
    recompute(val, e.target.selectionStart ?? val.length);
  };

  const applySuggestion = useCallback((s: Suggestion) => {
    const cursor = inputRef.current?.selectionStart ?? value.length;
    const { start, end } = getTokenAtCursor(value, cursor);
    const newValue = value.slice(0, start) + s.insert + value.slice(end) + (s.keepOpen ? '' : ' ');
    const trimmed = newValue.trim();
    setValue(trimmed);

    if (s.autoSubmit) {
      closeSuggestions();
      onSearch(trimmed || SEARCH_ALL);
      return;
    }

    // Recompute synchronously so the value list appears immediately (same path as typing).
    // rAF only restores focus + caret after React commits the new input value.
    const caret = start + s.insert.length;
    if (s.keepOpen) {
      recompute(newValue, caret);
    } else {
      closeSuggestions();
    }

    requestAnimationFrame(() => {
      if (!inputRef.current) return;
      const pos = caret + (s.keepOpen ? 0 : 1);
      inputRef.current.focus();
      inputRef.current.setSelectionRange(pos, pos);
    });
  }, [value, closeSuggestions, onSearch, recompute]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    } else if ((e.key === 'Enter' || e.key === 'Tab') && activeIndex >= 0) {
      e.preventDefault();
      applySuggestion(suggestions[activeIndex]);
    } else if (e.key === 'Escape') {
      closeSuggestions();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (suggestions.length > 0 && activeIndex >= 0) {
      applySuggestion(suggestions[activeIndex]);
      return;
    }
    closeSuggestions();
    onSearch(value.trim() || SEARCH_ALL);
  };

  const handleClear = () => {
    setValue('');
    closeSuggestions();
    if (onReset) { onReset(); } else { onSearch(SEARCH_ALL); }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2.5">
      <div className="flex">
        <div className="relative flex-1">
          <input
            ref={inputRef}
            type="text"
            value={value}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onFocus={(e) => {
              e.target.select();
              recompute(e.target.value, e.target.selectionStart ?? e.target.value.length);
            }}
            onBlur={(e) => {
              if (!dropdownRef.current?.contains(e.relatedTarget as Node)) closeSuggestions();
            }}
            placeholder={fulltextEnabled ? (isEn ? 'Full text' : 'Freitext') : (isEn ? 'ID (use * wildcard)' : 'ID (mit * als Wildcard)')}
            className="w-full px-3 py-2 pr-8 bg-white border border-gray-300 rounded-l-md text-gray-900 placeholder-gray-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100 dark:placeholder-gray-500"
          />
          {value !== '' && (
            <button type="button" onClick={handleClear}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
              title={isEn ? 'Reset filters' : 'Filter zurücksetzen'}
            >
              <X size={16} strokeWidth={2.5} />
            </button>
          )}

          {/* Autocomplete dropdown */}
          {suggestions.length > 0 && (
            <div ref={dropdownRef}
              className="absolute left-0 right-0 top-full mt-0.5 z-50 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded-md shadow-lg overflow-hidden max-h-60 overflow-y-auto"
            >
              {suggestions.map((s, i) => (
                <button
                  key={s.insert}
                  type="button"
                  tabIndex={-1}
                  onMouseDown={(e) => { e.preventDefault(); applySuggestion(s); }}
                  className={`w-full text-left px-3 py-1.5 text-xs font-mono flex items-center gap-2 transition-colors ${
                    i === activeIndex
                      ? 'bg-blue-500 text-white'
                      : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                  }`}
                >
                  <span className={`shrink-0 text-xs px-1 py-0.5 rounded font-sans ${i === activeIndex ? 'bg-blue-400 text-white' : cmdColor(s.insert)}`}>
                    {cmdLabel(s.insert)}
                  </span>
                  <span className="truncate">{s.display}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <button type="submit"
          className="px-4 py-2 bg-gray-200/50 text-gray-500 border border-gray-300/50 border-l-0 hover:bg-gray-200 dark:bg-gray-700/50 dark:text-gray-400 dark:border-gray-600/50 dark:hover:bg-gray-700 rounded-r-md transition-colors text-sm font-medium"
        >
          {isEn ? 'Search' : 'Suchen'}
        </button>
      </div>
      <div className="flex items-center gap-3 flex-wrap">
        <CheckToggle checked={fulltextEnabled} onChange={(v) => onFulltextChange?.(v)} label={isEn ? 'Full text' : 'Volltext'} />
        <CheckToggle checked={exactEnabled} onChange={(v) => onExactChange?.(v)} label={isEn ? 'Exact' : 'Exakt'} />
        <CheckToggle checked={idSuggestEnabled} onChange={(v) => onIdSuggestChange?.(v)} label={isEn ? 'Suggestions' : 'Vorschläge'} />
        {saveButton && <div className="ml-auto">{saveButton}</div>}
      </div>
    </form>
  );
});

export default SearchBar;
