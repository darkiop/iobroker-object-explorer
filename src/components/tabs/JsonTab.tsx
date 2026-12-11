import { useRef, useMemo, useLayoutEffect } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import { applyEdit, indentEdit, dedentEdit, newlineEdit } from '../../utils/textIndent';
import type { TextEdit } from '../../utils/textIndent';
import { errorLineFromMessage } from '../../utils/jsonErrorLine';

type TokenType = 'key' | 'string' | 'number' | 'boolean' | 'null' | 'punctuation' | 'other';
interface Token { type: TokenType; value: string }

function tokenizeJson(raw: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (/\s/.test(ch)) {
      let j = i; while (j < raw.length && /\s/.test(raw[j])) j++;
      tokens.push({ type: 'other', value: raw.slice(i, j) }); i = j; continue;
    }
    if (ch === '"') {
      let j = i + 1;
      while (j < raw.length) {
        if (raw[j] === '\\') j += 2;
        else if (raw[j] === '"') { j++; break; }
        else j++;
      }
      const value = raw.slice(i, j);
      let k = j; while (k < raw.length && (raw[k] === ' ' || raw[k] === '\t')) k++;
      tokens.push({ type: raw[k] === ':' ? 'key' : 'string', value });
      i = j; continue;
    }
    if (ch === '-' || (ch >= '0' && ch <= '9')) {
      let j = i; if (raw[j] === '-') j++;
      while (j < raw.length && /[0-9]/.test(raw[j])) j++;
      if (j < raw.length && raw[j] === '.') { j++; while (j < raw.length && /[0-9]/.test(raw[j])) j++; }
      if (j < raw.length && (raw[j] === 'e' || raw[j] === 'E')) { j++; if (raw[j] === '+' || raw[j] === '-') j++; while (j < raw.length && /[0-9]/.test(raw[j])) j++; }
      tokens.push({ type: 'number', value: raw.slice(i, j) }); i = j; continue;
    }
    if (raw.startsWith('true', i))  { tokens.push({ type: 'boolean', value: 'true'  }); i += 4; continue; }
    if (raw.startsWith('false', i)) { tokens.push({ type: 'boolean', value: 'false' }); i += 5; continue; }
    if (raw.startsWith('null', i))  { tokens.push({ type: 'null',    value: 'null'  }); i += 4; continue; }
    if ('{}[],:'.includes(ch)) { tokens.push({ type: 'punctuation', value: ch }); i++; continue; }
    tokens.push({ type: 'other', value: ch }); i++;
  }
  return tokens;
}

function tokenClass(type: TokenType): string {
  switch (type) {
    case 'key':         return 'text-blue-600 dark:text-blue-300';
    case 'string':      return 'text-green-700 dark:text-green-400';
    case 'number':      return 'text-orange-600 dark:text-orange-400';
    case 'boolean':     return 'text-purple-600 dark:text-purple-400';
    case 'null':        return 'text-gray-400 dark:text-gray-500';
    case 'punctuation': return 'text-gray-500 dark:text-gray-400';
    default:            return 'text-gray-800 dark:text-gray-200';
  }
}

const MONO: CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  fontSize: '12px',
  lineHeight: '1.6',
  padding: '16px',
  margin: 0,
  whiteSpace: 'pre',
  wordBreak: 'normal',
  overflowWrap: 'normal',
  tabSize: 2,
};

/**
 * The gutter shares MONO's vertical metrics — font, size, line height and the
 * top padding — because that is what keeps a number on the same baseline as
 * its line. Only the horizontal box differs.
 *
 * Horizontal padding lives on the wrapper, not here: Preflight makes every box
 * `border-box`, so padding on the element that also carries the `Nch` width
 * would eat that width and wrap every two-digit number one character per line.
 * `whiteSpace: 'nowrap'` is the second guard on the same failure.
 */
const GUTTER: CSSProperties = {
  fontFamily: MONO.fontFamily,
  fontSize: MONO.fontSize,
  lineHeight: MONO.lineHeight,
  paddingTop: MONO.padding,
  margin: 0,
  textAlign: 'right',
  whiteSpace: 'nowrap',
  transformOrigin: '0 0',
};

function JsonEditor({ value, onChange, errorLine }: {
  value: string;
  onChange: (v: string) => void;
  errorLine: number | null;
}) {
  const preRef    = useRef<HTMLPreElement>(null);
  const taRef     = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const tokens    = useMemo(() => tokenizeJson(value), [value]);
  const lineCount = useMemo(() => value.split('\n').length, [value]);
  // Set by an indent edit, applied once the new value has reached the DOM.
  const pendingSelRef = useRef<[number, number] | null>(null);

  useLayoutEffect(() => {
    const sel = pendingSelRef.current;
    if (!sel || !taRef.current) return;
    pendingSelRef.current = null;
    taRef.current.setSelectionRange(sel[0], sel[1]);
  }, [value]);

  /**
   * Writes an edit through `execCommand('insertText')` so the textarea's own
   * undo stack keeps working (Ctrl+Z after a Tab), falling back to a plain
   * onChange where that is unavailable.
   */
  function applyTextEdit(edit: TextEdit) {
    const ta = taRef.current;
    if (!ta) return;
    pendingSelRef.current = [edit.selStart, edit.selEnd];
    ta.setSelectionRange(edit.start, edit.end);
    let inserted: boolean;
    try {
      inserted = document.execCommand('insertText', false, edit.text);
    } catch {
      inserted = false;
    }
    if (!inserted) onChange(applyEdit(ta.value, edit));
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    const ta = taRef.current;
    if (!ta || e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing) return;
    const { selectionStart, selectionEnd, value: raw } = ta;

    if (e.key === 'Tab') {
      const edit = e.shiftKey
        ? dedentEdit(raw, selectionStart, selectionEnd)
        : indentEdit(raw, selectionStart, selectionEnd);
      // Shift+Tab with nothing left to remove falls through, so the key still
      // moves focus out of the editor.
      if (!edit) return;
      e.preventDefault();
      applyTextEdit(edit);
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      applyTextEdit(newlineEdit(raw, selectionStart, selectionEnd));
    }
  }

  function syncScroll() {
    const ta = taRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.style.transform = `translate(${-ta.scrollLeft}px, ${-ta.scrollTop}px)`;
    }
    // The gutter follows vertically only — it does not scroll sideways with the text.
    if (gutterRef.current) gutterRef.current.style.transform = `translateY(${-ta.scrollTop}px)`;
  }

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-gray-50 dark:bg-gray-800">
      <div
        aria-hidden
        className="shrink-0 overflow-hidden select-none px-2 border-r border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-900 text-gray-400 dark:text-gray-500"
        data-testid="json-gutter"
      >
        <div ref={gutterRef} style={{ ...GUTTER, minWidth: `${String(lineCount).length}ch` }}>
          {Array.from({ length: lineCount }, (_, i) => (
            <div key={i} className={i + 1 === errorLine ? 'text-red-500 font-semibold' : undefined}>
              {i + 1}
            </div>
          ))}
        </div>
      </div>
      <div className="relative flex-1 min-w-0 overflow-hidden">
        <pre
          ref={preRef}
          aria-hidden
          className="absolute top-0 left-0 pointer-events-none select-none m-0 border-0 min-w-full min-h-full"
          style={{ ...MONO, overflow: 'visible', transformOrigin: '0 0' }}
        >
          {tokens.map((t, i) => (
            <span key={i} className={tokenClass(t.type)}>{t.value}</span>
          ))}
          {'\n'}
        </pre>
        <textarea
          ref={taRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onScroll={syncScroll}
          spellCheck={false}
          className="absolute inset-0 w-full h-full resize-none bg-transparent text-transparent caret-gray-700 dark:caret-gray-200 focus:outline-none border-0"
          style={MONO}
        />
      </div>
    </div>
  );
}

// ── JsonTab ────────────────────────────────────────────────────────────────

interface JsonTabProps {
  draft: string;
  jsonError: string | null;
  onDraftChange: (v: string) => void;
}

export default function JsonTab({ draft, jsonError, onDraftChange }: JsonTabProps) {
  const errorLine = useMemo(() => errorLineFromMessage(jsonError, draft), [jsonError, draft]);
  return (
    <>
      <JsonEditor value={draft} onChange={onDraftChange} errorLine={errorLine} />
      {jsonError && (
        <div className="px-5 py-2 flex items-center gap-2 text-xs text-red-500 bg-red-50 dark:bg-red-900/20 shrink-0">
          <AlertTriangle size={13} className="shrink-0" />
          {jsonError}
        </div>
      )}
    </>
  );
}
