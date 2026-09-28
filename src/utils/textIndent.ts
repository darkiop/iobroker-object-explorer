/**
 * Indentation edits for a plain <textarea> used as a JSON editor.
 *
 * Every function returns a single contiguous replacement rather than a whole
 * new document, so the caller can hand it to `document.execCommand('insertText')`
 * and keep the textarea's native undo stack intact.
 */

/** One level of indentation — the same width `JSON.stringify(obj, null, 2)` emits. */
export const INDENT = '  ';

export interface TextEdit {
  /** Start of the replaced range in the old value. */
  start: number;
  /** End (exclusive) of the replaced range in the old value. */
  end: number;
  /** What the range becomes. */
  text: string;
  /** Selection start in the new value. */
  selStart: number;
  /** Selection end in the new value. */
  selEnd: number;
}

export function applyEdit(value: string, edit: TextEdit): string {
  return value.slice(0, edit.start) + edit.text + value.slice(edit.end);
}

/** Start offset of the line `pos` sits on. */
function lineStartOf(value: string, pos: number): number {
  return value.lastIndexOf('\n', pos - 1) + 1;
}

/** End offset (exclusive, before the line break) of the line `pos` sits on. */
function lineEndOf(value: string, pos: number): number {
  const nl = value.indexOf('\n', pos);
  return nl === -1 ? value.length : nl;
}

/**
 * The line starts covered by a selection. A selection that ends exactly on a
 * line start does not include that line — it ends on the break of the line
 * before it.
 */
function selectedLineStarts(value: string, start: number, end: number): number[] {
  const firstStart = lineStartOf(value, start);
  const lastPos = end > start && lineStartOf(value, end) === end ? end - 1 : end;
  const starts: number[] = [];
  for (let s = firstStart; s <= lineStartOf(value, lastPos); s = lineEndOf(value, s) + 1) {
    starts.push(s);
    if (lineEndOf(value, s) >= value.length) break;
  }
  return starts;
}

/**
 * Maps a caret offset from the old value into the new one, given how much each
 * line gained (`delta > 0`) or lost (`delta < 0`) at its start. A caret inside
 * a removed run lands on the line start.
 */
function shiftPos(pos: number, lines: { lineStart: number; delta: number }[]): number {
  let shift = 0;
  for (const { lineStart, delta } of lines) {
    if (delta > 0) {
      if (pos >= lineStart) shift += delta;
    } else if (delta < 0) {
      const removed = -delta;
      if (pos >= lineStart + removed) shift += delta;
      else if (pos > lineStart) shift -= pos - lineStart;
    }
  }
  return pos + shift;
}

/**
 * Tab. An empty selection or one inside a single line pads to the next tab
 * stop; a selection spanning lines indents each of them (blank lines stay
 * blank). Never returns null — Tab always produces an edit.
 */
export function indentEdit(value: string, start: number, end: number): TextEdit | null {
  const spansLines = value.slice(start, end).includes('\n');

  if (!spansLines) {
    const col = start - lineStartOf(value, start);
    const text = ' '.repeat(INDENT.length - (col % INDENT.length));
    const pos = start + text.length;
    return { start, end, text, selStart: pos, selEnd: pos };
  }

  const starts = selectedLineStarts(value, start, end);
  const blockStart = starts[0];
  const blockEnd = lineEndOf(value, starts[starts.length - 1]);
  const deltas = starts.map((lineStart) => ({
    lineStart,
    delta: lineEndOf(value, lineStart) === lineStart ? 0 : INDENT.length,
  }));

  const text = starts
    .map((lineStart, i) => {
      const line = value.slice(lineStart, lineEndOf(value, lineStart));
      return deltas[i].delta === 0 ? line : INDENT + line;
    })
    .join('\n');

  return {
    start: blockStart,
    end: blockEnd,
    text,
    selStart: shiftPos(start, deltas),
    selEnd: shiftPos(end, deltas),
  };
}

/**
 * Shift+Tab. Removes up to one indent level (or a single tab) from every line
 * the selection touches. Returns null when no line has anything to remove, so
 * the caller can let the key fall through and move focus instead.
 */
export function dedentEdit(value: string, start: number, end: number): TextEdit | null {
  const starts = selectedLineStarts(value, start, end);

  const removals = starts.map((lineStart) => {
    const line = value.slice(lineStart, lineEndOf(value, lineStart));
    if (line.startsWith('\t')) return 1;
    const spaces = line.length - line.replace(/^ +/, '').length;
    return Math.min(spaces, INDENT.length);
  });

  if (removals.every((n) => n === 0)) return null;

  const blockStart = starts[0];
  const blockEnd = lineEndOf(value, starts[starts.length - 1]);
  const text = starts
    .map((lineStart, i) => value.slice(lineStart + removals[i], lineEndOf(value, lineStart)))
    .join('\n');
  const deltas = starts.map((lineStart, i) => ({ lineStart, delta: -removals[i] }));

  return {
    start: blockStart,
    end: blockEnd,
    text,
    selStart: shiftPos(start, deltas),
    selEnd: shiftPos(end, deltas),
  };
}

/**
 * Enter. Carries the current line's indent over, adds one level when the
 * cursor follows an opening `{`/`[`, and pushes a directly following `}`/`]`
 * onto its own line at the outer level.
 */
export function newlineEdit(value: string, start: number, end: number): TextEdit {
  const lineStart = lineStartOf(value, start);
  const before = value.slice(lineStart, start);
  const indent = (before.match(/^[ \t]*/) ?? [''])[0];

  const lastCode = before.trimEnd().slice(-1);
  const opens = lastCode === '{' || lastCode === '[';
  const closes = opens && (value[end] === '}' || value[end] === ']');

  const inner = opens ? indent + INDENT : indent;
  const text = closes ? `\n${inner}\n${indent}` : `\n${inner}`;
  const pos = start + 1 + inner.length;

  return { start, end, text, selStart: pos, selEnd: pos };
}
