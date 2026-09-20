import { useState, useRef, useEffect } from 'react';
import { ChevronDown, AlertTriangle } from 'lucide-react';
import { DEVICE_TEMPLATES, DEVICE_TEMPLATES_BY_KEY } from '../../utils/deviceTemplates';
import type { TemplateRow } from '../../utils/templateSelection';
import { setRowChecked, setAllChecked, renameRow, checkedCount } from '../../utils/templateSelection';

const LISTBOX_ID = 'device-template-listbox';
function optionId(key: string): string {
  return `device-template-option-${key}`;
}

interface Props {
  templateKey: string;
  rows: TemplateRow[];
  /** The id typed into the modal's ID field — collisions are relative to it. */
  parentId: string;
  existingIds: Set<string>;
  language: 'en' | 'de';
  onTemplateChange: (key: string) => void;
  onRowsChange: (rows: TemplateRow[]) => void;
}

export default function DeviceTemplatePicker({
  templateKey, rows, parentId, existingIds, language, onTemplateChange, onRowsChange,
}: Props) {
  const isEn = language === 'en';
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const selected = DEVICE_TEMPLATES_BY_KEY.get(templateKey);
  const label = selected ? (isEn ? selected.label.en : selected.label.de) : '';
  const visible = filter.trim()
    ? DEVICE_TEMPLATES.filter((t) =>
        `${t.label.en} ${t.label.de} ${t.key}`.toLowerCase().includes(filter.toLowerCase()))
    : DEVICE_TEMPLATES;

  useEffect(() => {
    function onOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  function toggleOpen() {
    setOpen((o) => !o);
    setFilter('');
    setActiveIndex(-1);
  }

  function selectTemplate(key: string) {
    onTemplateChange(key);
    setOpen(false);
  }

  // Indicator states are listed last, behind a separator — they are the same
  // five on almost every template and would otherwise bury the real ones.
  const main = rows.filter((r) => !r.source.indicator);
  const indicators = rows.filter((r) => r.source.indicator);

  function renderRow(row: TemplateRow) {
    return (
      <div key={row.source.name} className="flex items-center gap-2 px-2 py-1">
        <input
          type="checkbox"
          aria-label={row.source.name}
          checked={row.checked}
          disabled={row.collision}
          onChange={(e) => onRowsChange(setRowChecked(rows, row.source.name, e.target.checked))}
          className="shrink-0 disabled:opacity-40"
        />
        <input
          type="text"
          value={row.name}
          aria-label={`${isEn ? 'ID segment for' : 'ID-Segment für'} ${row.source.name}`}
          onChange={(e) => onRowsChange(renameRow(rows, row.source.name, e.target.value, parentId, existingIds))}
          className={`w-28 shrink-0 px-1 py-0.5 text-xs rounded border bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 ${
            row.error ? 'border-red-400 dark:border-red-600' : 'border-gray-300 dark:border-gray-600'
          }`}
        />
        {/* The template's own state key, shown only once the row no longer
            carries it — until then the input beside it says the same thing. */}
        {row.name !== row.source.name && (
          <span className="shrink-0 font-mono text-[11px] text-gray-400 dark:text-gray-500" title={isEn ? 'template state' : 'Vorlagen-State'}>
            ← {row.source.name}
          </span>
        )}
        <span className="flex-1 min-w-0 truncate text-xs text-gray-500 dark:text-gray-400">{row.source.role}</span>
        <span className="shrink-0 text-xs text-gray-400 dark:text-gray-500">{row.source.type}</span>
        {row.source.unit && <span className="shrink-0 text-xs text-gray-400 dark:text-gray-500">{row.source.unit}</span>}
        {row.source.write && <span className="shrink-0 text-xs text-gray-400 dark:text-gray-500" title={isEn ? 'writable' : 'schreibbar'}>W</span>}
        {row.collision && (
          <span className="shrink-0 flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
            <AlertTriangle size={11} />{isEn ? 'exists' : 'existiert'}
          </span>
        )}
        {row.error === 'invalid' && <span className="shrink-0 text-xs text-red-500">{isEn ? 'invalid' : 'ungültig'}</span>}
        {row.error === 'duplicate' && <span className="shrink-0 text-xs text-red-500">{isEn ? 'duplicate' : 'doppelt'}</span>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? 'Device type' : 'Gerätetyp'}</span>
      <div className="relative" ref={dropdownRef}>
        <button
          type="button"
          onClick={toggleOpen}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={LISTBOX_ID}
          className="w-full flex items-center justify-between px-2 py-1.5 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-xs text-gray-700 dark:text-gray-200"
        >
          <span>{label}</span>
          <ChevronDown size={14} />
        </button>
        {open && (
          <div className="absolute z-10 left-0 right-0 mt-1 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 shadow-lg">
            <input
              type="text"
              autoFocus
              value={filter}
              placeholder={isEn ? 'Filter…' : 'Filtern…'}
              onChange={(e) => { setFilter(e.target.value); setActiveIndex(-1); }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIndex((i) => Math.min(i + 1, visible.length - 1)); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIndex((i) => Math.max(i - 1, -1)); }
                else if (e.key === 'Enter') {
                  if (activeIndex >= 0 && visible[activeIndex]) { e.preventDefault(); selectTemplate(visible[activeIndex].key); }
                } else if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); }
              }}
              aria-activedescendant={activeIndex >= 0 && visible[activeIndex] ? optionId(visible[activeIndex].key) : undefined}
              className="w-full px-2 py-1 text-xs border-b border-gray-200 dark:border-gray-700 bg-transparent text-gray-700 dark:text-gray-200"
            />
            <div id={LISTBOX_ID} role="listbox" className="max-h-48 overflow-y-auto">
              {visible.map((t, i) => (
                <button
                  key={t.key}
                  id={optionId(t.key)}
                  type="button"
                  role="option"
                  aria-selected={t.key === templateKey}
                  onClick={() => selectTemplate(t.key)}
                  onMouseEnter={() => setActiveIndex(i)}
                  className={`w-full text-left px-2 py-1 text-xs ${
                    i === activeIndex
                      ? 'bg-blue-600 text-white'
                      : t.key === templateKey
                        ? 'text-blue-600 dark:text-blue-400 hover:bg-gray-100 dark:hover:bg-gray-700'
                        : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700'
                  }`}
                >
                  {isEn ? t.label.en : t.label.de}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between mt-1">
        <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
          {isEn ? 'States' : 'States'}{' '}
          <span className="font-normal">
            {checkedCount(rows)} {isEn ? 'of' : 'von'} {rows.length}
          </span>
        </span>
        <div className="flex gap-1">
          <button type="button" onClick={() => onRowsChange(setAllChecked(rows, true))}
            className="px-2 py-0.5 text-xs rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700">
            {isEn ? 'All' : 'Alle'}
          </button>
          <button type="button" onClick={() => onRowsChange(setAllChecked(rows, false))}
            className="px-2 py-0.5 text-xs rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700">
            {isEn ? 'None' : 'Keine'}
          </button>
        </div>
      </div>
      <div className="max-h-56 overflow-y-auto rounded border border-gray-200 dark:border-gray-700 divide-y divide-gray-100 dark:divide-gray-700/60">
        {main.map(renderRow)}
        {indicators.length > 0 && (
          <div className="px-2 py-1 text-xs text-gray-400 dark:text-gray-500 bg-gray-50 dark:bg-gray-800/60">
            {isEn ? 'Indicators' : 'Indikatoren'}
          </div>
        )}
        {indicators.map(renderRow)}
      </div>
    </div>
  );
}
