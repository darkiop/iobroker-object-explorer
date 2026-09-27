import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2, AlertTriangle, AlertCircle, CircleDot, Check } from 'lucide-react';
import { parseStates, statesToValue } from '../../utils/commonStates';
import type { StateEntry, Issue, IssueKind } from '../../utils/commonStates';

// Deliberately without a width, unlike the `inputCls` in the sibling tabs this
// was copied from: each field below sets its own, and a `w-full` in here would
// win over it. Two width utilities on one element are resolved by their order
// in the generated stylesheet, not in the class attribute — `.w-full` is
// emitted after `.w-32`, so both fields went to 100% and the label field was
// pushed out of the row entirely. jsdom computes no layout, so no test sees it.
const inputCls = 'px-2.5 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-400 dark:focus:ring-blue-500';

const ISSUE_TEXT: Record<IssueKind, { en: string; de: string }> = {
  'empty-key': { en: 'Key is missing', de: 'Schlüssel fehlt' },
  'duplicate-key': { en: 'Duplicate key', de: 'Schlüssel doppelt' },
  'non-numeric-key': { en: 'Key is not a number, but the datapoint is', de: 'Schlüssel ist keine Zahl, der Datenpunkt aber schon' },
};

export interface StatesTabProps {
  /** Must be referentially stable while unchanged: raw mode reads a new array
   *  reference as a foreign replacement and re-serialises the textarea. */
  draft: StateEntry[];
  setDraft: (entries: StateEntry[]) => void;
  /** Computed by the editor, which also gates Save on the errors in here. */
  issues: Issue[];
  /** The live `state.val`, for the read-only "current" marker. */
  currentVal: unknown;
  language: 'en' | 'de';
  /** Raised while raw mode holds text that does not parse. The editor blocks
   *  Save on it: the draft still carries the last good parse, so saving now
   *  would quietly persist something other than what is on screen. */
  onRawInvalidChange?: (invalid: boolean) => void;
}

export default function StatesTab({ draft, setDraft, issues, currentVal, language, onRawInvalidChange }: StatesTabProps) {
  const isEn = language === 'en';
  // Focus is handed to the key input of a freshly added row. A ref rather than
  // state: the row that needs focus does not exist yet at the moment `add()`
  // runs, and a callback ref lets the input claim its own focus the instant it
  // mounts, with no extra render (an effect + setState round-trip would need
  // one, and — worse — calling setState from inside an effect body is exactly
  // the cascading-render pattern react-hooks/set-state-in-effect flags).
  const pendingFocusRef = useRef<number | null>(null);

  // Raw mode is UI state, not draft state: making the toggle part of the draft
  // would count switching modes as an edit and trip the editor's dirty gate.
  // Both are lost when the editor switches tabs and unmounts this component —
  // the canonical map survives in the draft, an unparsable half-typed JSON
  // does not, and that is the intended trade.
  const [rawMode, setRawMode] = useState(false);
  const [rawText, setRawText] = useState('');
  const [rawError, setRawError] = useState<string | null>(null);

  // The editor cannot see `rawError` on its own — it only holds the draft —
  // so it needs an explicit signal to keep Save disabled while the textarea
  // is unparsable and the draft still carries the last good parse.
  useEffect(() => { onRawInvalidChange?.(rawError !== null); }, [rawError, onRawInvalidChange]);
  // Switching editor tabs unmounts this component, and the editor must not be
  // left with a Save button disabled by an error that is no longer on screen.
  // This one has to stay *below* the effect above: an unstable callback prop
  // makes React run this cleanup — reporting `false` — and then that effect's
  // setup, which restores the real value in the same flush. Swap the order and
  // a still-visible error would be withdrawn.
  useEffect(() => () => onRawInvalidChange?.(false), [onRawInvalidChange]);

  // The editor can replace `draft` under us — the stale banner's "Discard and
  // reload". The textarea has to follow, or it keeps showing (and the next
  // keystroke re-commits) the text from before the reload. State, not a ref
  // (a ref read during render is impure, and it does not participate in the
  // render-phase-update mechanism this relies on — the `seenEnums` block in
  // ObjectEditor is the same idiom): tracks the exact array reference this tab
  // last handed to `setDraft`, so an incoming draft that is what *we* just
  // emitted (round-tripped through the parent's state) does not re-trigger a
  // reformat mid-typing — only a draft that arrived from somewhere else does.
  const [lastEmitted, setLastEmitted] = useState(draft);
  if (rawMode && draft !== lastEmitted) {
    setLastEmitted(draft);
    setRawText(JSON.stringify(statesToValue(draft) ?? {}, null, 2));
    setRawError(null);
  }

  function toggleRaw() {
    if (rawMode) { setRawMode(false); setRawError(null); return; }
    // A plain JS object enumerates integer-like keys first, in ascending
    // order, ahead of everything else in insertion order — so a draft mixing
    // numeric and non-numeric keys (`foo`, `0`, `2`, an order parseStates
    // leaves alone since it only sorts when every key is numeric) comes back
    // reordered here, and reparsing any edit bakes that order into the draft.
    setRawText(JSON.stringify(statesToValue(draft) ?? {}, null, 2));
    setRawError(null);
    setRawMode(true);
    setLastEmitted(draft);
  }

  function onRawChange(text: string) {
    setRawText(text);
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      setRawError((isEn ? 'Invalid JSON: ' : 'Ungültiges JSON: ') + (e instanceof Error ? e.message : String(e)));
      return;
    }
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      setRawError(isEn ? 'Expected a JSON object of value → label.' : 'JSON-Objekt aus Wert → Bezeichnung erwartet.');
      return;
    }
    if (Object.values(parsed).some((v) => v !== null && typeof v === 'object')) {
      setRawError(isEn
        ? 'Each label must be a plain value, not an object or list.'
        : 'Jede Bezeichnung muss ein einfacher Wert sein, kein Objekt und keine Liste.');
      return;
    }
    setRawError(null);
    // A pasted map may carry numbers as labels; parseStates stringifies them.
    // Duplicate keys cannot survive JSON.parse — the last one wins per the
    // JSON spec — so a duplicate pasted here collapses silently and never
    // reaches validateStates's duplicate-key error, unlike one typed in the
    // rows.
    const next = parseStates(parsed as Record<string, string>);
    // The host may hand this exact array straight back as the next `draft`
    // prop, and the render-phase guard above must recognise it as its own
    // round trip, not a foreign change.
    setLastEmitted(next);
    setDraft(next);
  }

  function focusIfPending(index: number) {
    return (el: HTMLInputElement | null) => {
      if (el && pendingFocusRef.current === index) {
        el.focus();
        pendingFocusRef.current = null;
      }
    };
  }

  const currentKey = currentVal === undefined || currentVal === null ? null : String(currentVal);

  function patch(index: number, part: Partial<StateEntry>) {
    setDraft(draft.map((entry, i) => (i === index ? { ...entry, ...part } : entry)));
  }

  function remove(index: number) {
    setDraft(draft.filter((_, i) => i !== index));
  }

  function add() {
    pendingFocusRef.current = draft.length;
    setDraft([...draft, { key: '', label: '' }]);
  }

  // The worst issue on a row decides its icon: an error hides a warning on the
  // same row, because the error is what blocks the save.
  function issueFor(index: number): Issue | undefined {
    const rowIssues = issues.filter((issue) => issue.index === index);
    return rowIssues.find((issue) => issue.severity === 'error') ?? rowIssues[0];
  }

  return (
    <div className="flex-1 min-h-0 overflow-auto px-5 py-4">
      <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
        {isEn
          ? 'Value list for this datapoint (common.states): the raw value on the left, the label shown for it on the right.'
          : 'Werteliste dieses Datenpunkts (common.states): links der Rohwert, rechts die Bezeichnung dafür.'}
      </p>

      {rawMode ? (
        <div className="flex flex-col gap-2 mb-3">
          <textarea
            data-testid="states-raw"
            value={rawText}
            onChange={(e) => onRawChange(e.target.value)}
            spellCheck={false}
            rows={12}
            aria-label={isEn ? 'Value list as JSON' : 'Werteliste als JSON'}
            className="w-full font-mono text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 p-2 focus:outline-none focus:ring-1 focus:ring-blue-400 dark:focus:ring-blue-500"
          />
          {rawError && (
            <div data-testid="states-raw-error" className="text-xs text-red-500 dark:text-red-400">{rawError}</div>
          )}
          {!rawError && issues.some((issue) => issue.severity === 'error') && (
            <div data-testid="states-raw-row-errors" className="text-xs text-amber-600 dark:text-amber-400">
              {isEn
                ? 'Some rows have errors that this view cannot show — switch back to the list to fix them.'
                : 'Einige Zeilen haben Fehler, die diese Ansicht nicht zeigt — zum Beheben zurück zur Liste wechseln.'}
            </div>
          )}
        </div>
      ) : draft.length === 0 ? (
        <div data-testid="states-empty" className="text-sm text-gray-500 dark:text-gray-400 mb-3">
          {isEn ? 'No value list configured.' : 'Keine Werteliste konfiguriert.'}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5 mb-3">
          <div aria-hidden="true" className="flex items-center gap-2 text-xs uppercase tracking-wide text-gray-400 dark:text-gray-500">
            <span className="w-32 shrink-0">{isEn ? 'Value' : 'Wert'}</span>
            <span className="flex-1">{isEn ? 'Label' : 'Bezeichnung'}</span>
            <span className="w-16 shrink-0" />
          </div>
          {draft.map((entry, index) => {
            const issue = issueFor(index);
            return (
              <div key={index} className="flex items-center gap-2">
                <input
                  ref={focusIfPending(index)}
                  data-testid={`states-key-${index}`}
                  value={entry.key}
                  onChange={(e) => patch(index, { key: e.target.value })}
                  aria-label={isEn ? `Value ${index + 1}` : `Wert ${index + 1}`}
                  className={`${inputCls} w-32 shrink-0 font-mono`}
                />
                <input
                  data-testid={`states-label-${index}`}
                  value={entry.label}
                  onChange={(e) => patch(index, { label: e.target.value })}
                  aria-label={isEn ? `Label ${index + 1}` : `Bezeichnung ${index + 1}`}
                  className={`${inputCls} flex-1 min-w-0`}
                />
                <div className="w-16 shrink-0 flex items-center gap-1.5">
                  {issue && (
                    <span
                      data-testid={`states-issue-${index}`}
                      data-severity={issue.severity}
                      role="img"
                      title={isEn ? ISSUE_TEXT[issue.kind].en : ISSUE_TEXT[issue.kind].de}
                      aria-label={isEn ? ISSUE_TEXT[issue.kind].en : ISSUE_TEXT[issue.kind].de}
                      className={issue.severity === 'error' ? 'text-red-500 dark:text-red-400' : 'text-amber-500 dark:text-amber-400'}
                    >
                      {issue.severity === 'error' ? <AlertCircle size={14} /> : <AlertTriangle size={14} />}
                    </span>
                  )}
                  {currentKey !== null && entry.key.trim() === currentKey && (
                    <span
                      data-testid={`states-current-${index}`}
                      role="img"
                      title={isEn ? 'Current value' : 'Aktueller Wert'}
                      aria-label={isEn ? 'Current value' : 'Aktueller Wert'}
                      className="flex items-center text-blue-500 dark:text-blue-400"
                    >
                      <CircleDot size={12} />
                    </span>
                  )}
                  <button
                    type="button"
                    data-testid={`states-delete-${index}`}
                    onClick={() => remove(index)}
                    title={isEn ? 'Remove entry' : 'Eintrag entfernen'}
                    aria-label={isEn ? `Remove entry ${index + 1}` : `Eintrag ${index + 1} entfernen`}
                    className="ml-auto p-1 rounded text-gray-400 hover:text-red-500 dark:hover:text-red-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!rawMode && (
        <button
          type="button"
          data-testid="states-add"
          onClick={add}
          className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
        >
          <Plus size={12} />
          {isEn ? 'Add entry' : 'Eintrag hinzufügen'}
        </button>
      )}

      <label className="inline-flex items-center gap-2 mt-4 cursor-pointer select-none">
        <input
          type="checkbox"
          data-testid="states-raw-toggle"
          checked={rawMode}
          onChange={toggleRaw}
          className="sr-only peer"
        />
        {/* The real input is `sr-only`, which takes the browser's own focus
            ring with it — `peer-focus` is what puts one back, or tabbing to
            this toggle lands on nothing visible at all. */}
        <span className={`w-4 h-4 rounded border flex items-center justify-center transition-colors peer-focus:ring-1 peer-focus:ring-blue-400 dark:peer-focus:ring-blue-500 ${rawMode ? 'bg-amber-500 border-amber-500' : 'bg-white border-gray-300 dark:bg-gray-700 dark:border-gray-600'}`}>
          {rawMode && <Check size={11} className="text-white" strokeWidth={3} />}
        </span>
        <span className="text-xs text-gray-500 dark:text-gray-400">
          {isEn ? 'Edit as JSON' : 'Als JSON bearbeiten'}
        </span>
      </label>
    </div>
  );
}
