import { useState, useRef, useMemo } from 'react';
import { X, Plus, SlidersHorizontal, LineChart } from 'lucide-react';
import HistoryChart from '../history/HistoryChart';
import type { ExtraSeries } from '../history/HistoryChart';
import type { IoBrokerObject } from '../../types/iobroker';
import { hasHistory } from '../../api/iobroker';
import Modal from '../ui/Modal';
import ModalTitle from '../ui/ModalTitle';

interface Props {
  stateId: string;
  unit?: string;
  onClose: () => void;
  objects?: Record<string, IoBrokerObject>;
  language?: 'en' | 'de';
  dateFormat?: 'de' | 'us' | 'iso';
  initialExtraSeries?: ExtraSeries[];
  /** Opens the object editor on the Custom tab for `stateId`. Button is hidden
   *  when omitted — call sites that stack this modal on top of another dialog
   *  (DbOverviewModal, DpValuesModal) would push the editor behind that dialog. */
  onOpenCustom?: (id: string) => void;
  /** Tailwind z-index class — raise it when opened from a modal that already sits above z-50. */
  zClass?: string;
}

function getObjectName(obj: IoBrokerObject | undefined): string {
  if (!obj?.common?.name) return '';
  if (typeof obj.common.name === 'string') return obj.common.name;
  return obj.common.name.de || obj.common.name.en || Object.values(obj.common.name)[0] || '';
}

export default function HistoryModal({ stateId, unit, onClose, objects, language = 'en', dateFormat = 'de', initialExtraSeries, onOpenCustom, zClass = 'z-50' }: Props) {
  const isEn = language === 'en';
  const [extraSeries, setExtraSeries] = useState<ExtraSeries[]>(initialExtraSeries ?? []);
  const [addInput, setAddInput] = useState('');
  const [suggestionIdx, setSuggestionIdx] = useState(-1);
  // Opened by an explicit user action only — the modal focus trap autofocuses this
  // input on mount, so reacting to `focus` would pop the list open on every open.
  const [suggestOpen, setSuggestOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);


  const historyIds = useMemo(() => {
    if (!objects) return [];
    return Object.keys(objects)
      .filter(id => id !== stateId && !extraSeries.some(s => s.id === id) && hasHistory(objects[id]))
      .sort();
  }, [objects, stateId, extraSeries]);

  const suggestions = useMemo(() => {
    const q = addInput.trim().toLowerCase();
    if (!q) return historyIds.slice(0, 10);
    return historyIds.filter(id => id.toLowerCase().includes(q)).slice(0, 10);
  }, [historyIds, addInput]);

  // A new suggestion list invalidates the highlighted row.
  const [seenSuggestions, setSeenSuggestions] = useState(suggestions);
  if (suggestions !== seenSuggestions) { setSeenSuggestions(suggestions); setSuggestionIdx(-1); }

  function selectSuggestion(id: string) {
    const obj = objects?.[id];
    const name = getObjectName(obj) || id.split('.').slice(-2).join('.');
    const u = obj?.common?.unit;
    setExtraSeries(prev => [...prev, { id, label: name, unit: u }]);
    setAddInput('');
    setSuggestionIdx(-1);
    setSuggestOpen(false);
    setTimeout(() => inputRef.current?.focus(), 0);
  }

  function addSeries() {
    const id = addInput.trim();
    if (!id || extraSeries.length >= 4 || extraSeries.some(s => s.id === id) || id === stateId) return;
    selectSuggestion(id);
  }

  function removeSeries(id: string) {
    setExtraSeries(prev => prev.filter(s => s.id !== id));
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSuggestOpen(true);
      setSuggestionIdx(i => Math.min(i + 1, suggestions.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSuggestionIdx(i => Math.max(i - 1, -1));
    } else if (e.key === 'Enter') {
      if (suggestionIdx >= 0 && suggestions[suggestionIdx]) {
        selectSuggestion(suggestions[suggestionIdx]);
      } else {
        addSeries();
      }
    }
  }

  const showSuggestions = suggestOpen && suggestions.length > 0;

  // Preview: name of the typed ID (if found in objects and no suggestions shown)
  const previewName = !showSuggestions && addInput.trim() && objects?.[addInput.trim()]
    ? getObjectName(objects[addInput.trim()]) || null
    : null;

  return (
    <Modal
      onClose={onClose}
      panelClassName="w-[95vw] h-[90vh] flex flex-col"
      layer={zClass === 'z-50' ? 'base' : zClass === 'z-70' ? 'top' : 'nested'}
      titleId="history-modal-title"
    >
        {/* Header */}
        <div className="flex items-center gap-2 px-5 py-3 border-b border-gray-200 dark:border-gray-700 shrink-0 flex-wrap">
          {/* Primary ID + extra series chips */}
          <div className="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">
            <ModalTitle
              titleId="history-modal-title"
              icon={<LineChart size={15} className="text-blue-500 shrink-0" />}
              title={isEn ? 'History of:' : 'Verlauf von:'}
              id={stateId}
              className="max-w-sm pr-4"
            />
            {extraSeries.map((s, i) => (
              <span
                key={s.id}
                className="flex items-center gap-0.5 pl-2 pr-1 py-0.5 rounded-full text-xs font-medium border"
                style={{
                  borderColor: ['#10b981','#f59e0b','#ef4444','#8b5cf6'][i],
                  color: ['#10b981','#f59e0b','#ef4444','#8b5cf6'][i],
                  backgroundColor: ['#10b98115','#f59e0b15','#ef444415','#8b5cf615'][i],
                }}
                title={s.id}
              >
                <span className="truncate max-w-[100px]">{s.label}</span>
                <button
                  onClick={() => removeSeries(s.id)}
                  className="ml-0.5 hover:opacity-70 shrink-0"
                >
                  <X size={10} />
                </button>
              </span>
            ))}
          </div>

          {/* Add series input */}
          {extraSeries.length < 4 && (
            <div className="relative flex items-center gap-1 shrink-0">
              <div className="relative">
                <input
                  ref={inputRef}
                  type="text"
                  value={addInput}
                  onChange={(e) => { setAddInput(e.target.value); setSuggestOpen(true); }}
                  onKeyDown={handleKeyDown}
                  onClick={() => setSuggestOpen(true)}
                  onBlur={() => setTimeout(() => setSuggestOpen(false), 100)}
                  placeholder={isEn ? 'Add datapoint ID…' : 'Datenpunkt-ID hinzufügen…'}
                  className="text-xs rounded px-2 py-1 w-80 border bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-200 border-gray-300 dark:border-gray-600 focus:outline-none focus:border-blue-400 placeholder-gray-400 dark:placeholder-gray-500"
                />
                {previewName && (
                  <span className="absolute left-2 -bottom-4 text-[10px] text-green-600 dark:text-green-400 whitespace-nowrap">
                    {previewName}
                  </span>
                )}
                {showSuggestions && (
                  <ul className="absolute top-full left-0 mt-1 w-full z-50 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded shadow-lg max-h-48 overflow-y-auto">
                    {suggestions.map((id, i) => (
                      <li
                        key={id}
                        onMouseDown={(e) => { e.preventDefault(); selectSuggestion(id); }}
                        className={`px-2 py-1 text-xs font-mono cursor-pointer truncate ${
                          i === suggestionIdx
                            ? 'bg-blue-600 text-white'
                            : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700'
                        }`}
                        title={id}
                      >
                        {id}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <button
                onClick={addSeries}
                disabled={!addInput.trim()}
                className="p-1.5 rounded text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 disabled:opacity-30 disabled:cursor-not-allowed"
                title={isEn ? 'Add' : 'Hinzufügen'}
              >
                <Plus size={14} />
              </button>
            </div>
          )}

          {onOpenCustom && (
            <button
              onClick={() => onOpenCustom(stateId)}
              className="flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 shrink-0"
              title={isEn ? 'Open object editor on the Custom tab' : 'Objekt-Editor im Tab Custom öffnen'}
            >
              <SlidersHorizontal size={14} />
              Custom
            </button>
          )}

          <button
            onClick={onClose}
            className="p-1 rounded text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        {/* Chart */}
        <div className="px-5 py-4 flex-1 min-h-0 flex flex-col">
          <HistoryChart
            stateId={stateId}
            unit={unit}
            fillHeight
            extraSeries={extraSeries.length > 0 ? extraSeries : undefined}
            language={language}
            dateFormat={dateFormat}
          />
        </div>
    </Modal>
  );
}
