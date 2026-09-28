/**
 * Locates the line a JSON parse error points at, for the JSON editor's gutter.
 *
 * `JSON.parse` messages are engine-specific and the position is not always
 * given the same way: V8 appends `(line 3 column 5)` to a `position 42`,
 * older V8 only has the position, SpiderMonkey reports `line 3 column 5` with
 * no position at all. A message with neither — a save failure, say — has no
 * line to point at.
 */
export function errorLineFromMessage(message: string | null | undefined, value: string): number | null {
  if (!message) return null;

  const lineCount = value.split('\n').length;
  const clamp = (n: number) => (n >= 1 ? Math.min(n, lineCount) : null);

  const byLine = /\bline (\d+)/i.exec(message);
  if (byLine) return clamp(Number(byLine[1]));

  const byPos = /\bposition (\d+)/i.exec(message);
  if (byPos) {
    const pos = Number(byPos[1]);
    let line = 1;
    for (let i = 0; i < Math.min(pos, value.length); i++) if (value[i] === '\n') line++;
    return clamp(line);
  }

  return null;
}
