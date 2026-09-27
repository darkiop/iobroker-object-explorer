/**
 * `common.states` — the value→label map that makes an enumerated datapoint
 * readable. ioBroker accepts three encodings for it:
 *
 *   {"0":"off","1":"on"}   object form — what admin writes
 *   ["off","on"]           array form  — the index is the value
 *   "0:off;1:on"           string form — semicolon-separated pairs
 *
 * Everything here is pure: consumers read any of the three encodings and
 * write back the object form through these helpers, so all three encodings
 * are read — and the object form produced — in exactly one place. `parseStates`
 * serves the whole-list read; `lookupStateLabel` serves a single-value read.
 */

export type StatesRaw = Record<string, string> | string[] | string | undefined;

/** One row of the map, the shape the editor tab drafts in. */
export interface StateEntry {
  key: string;
  label: string;
}

// Deliberately loose: `Number(key)` also accepts "1e3" and "0x1F". Real
// ioBroker keys are plain integers, and tightening this buys nothing —
// Task 3 reuses this helper for a validation warning, not a parser.
const isNumericKey = (key: string) => key !== '' && Number.isFinite(Number(key));

function parseStatesString(raw: string): StateEntry[] {
  const out: StateEntry[] = [];
  for (const segment of raw.split(';')) {
    const trimmed = segment.trim();
    if (!trimmed) continue;
    // Only the *first* colon separates — a label may contain one.
    const sep = trimmed.indexOf(':');
    if (sep === -1) {
      // No separator: the segment is both the value and its own label. Keeping
      // it visible beats dropping data the user could fix by hand.
      out.push({ key: trimmed, label: trimmed });
      continue;
    }
    out.push({ key: trimmed.slice(0, sep).trim(), label: trimmed.slice(sep + 1).trim() });
  }
  return out;
}

export function parseStates(raw: StatesRaw): StateEntry[] {
  if (raw === undefined || raw === null) return [];
  let entries: StateEntry[];
  if (typeof raw === 'string') {
    entries = parseStatesString(raw);
  } else if (Array.isArray(raw)) {
    entries = raw.map((label, index) => ({ key: String(index), label: String(label).trim() }));
  } else if (typeof raw === 'object') {
    // Object.entries yields own enumerable properties only, so a `__proto__`
    // key that arrived through JSON.parse shows up as an ordinary entry.
    entries = Object.entries(raw).map(([key, label]) => ({ key: key.trim(), label: String(label).trim() }));
  } else {
    return [];
  }
  // A `number` datapoint's keys are numbers; when they all are, show them in
  // numeric order regardless of the source order. A mixed set keeps its order,
  // because there is no order to restore.
  if (entries.length > 1 && entries.every((entry) => isNumericKey(entry.key))) {
    // `entries` is always a freshly allocated local array at this point, never
    // a reference the caller holds, so sorting in place is safe — and worth
    // it, since parseStates sits on a per-table-row hot path (Task 4).
    entries.sort((a, b) => Number(a.key) - Number(b.key));
  }
  return entries;
}

/**
 * The editor always writes the object form: the legacy encodings convert
 * losslessly, nothing in the app or in ioBroker prefers them, and keeping the
 * source encoding would mean three serializers and three test paths.
 *
 * @returns `undefined` for an empty map, so the caller deletes
 *          `common.states` instead of writing `{}`.
 */
export function statesToValue(entries: StateEntry[]): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  let written = 0;
  for (const entry of entries) {
    const key = entry.key.trim();
    if (!key) continue;
    // A key named `__proto__` has to land as data rather than reach the
    // prototype — the rule utils/exportSchema.ts already applies to dynamic
    // key writes. A duplicate key overwrites; validateStates blocks the save
    // before that can happen silently.
    Object.defineProperty(out, key, {
      value: entry.label.trim(),
      enumerable: true,
      writable: true,
      configurable: true,
    });
    written++;
  }
  return written > 0 ? out : undefined;
}

export type IssueKind = 'empty-key' | 'duplicate-key' | 'non-numeric-key';

export interface Issue {
  /** Index into the entry list the issue belongs to. */
  index: number;
  kind: IssueKind;
  severity: 'error' | 'warn';
}

/**
 * An `error` makes the map unusable and blocks the save; a `warn` is only
 * suspicious. A non-numeric key on a `number` datapoint is the warning case:
 * it is almost always a mistake, but an adapter may declare a type the keys do
 * not follow, and refusing to save would leave that map uneditable.
 *
 * The returned order is unspecified — a duplicate pair's later index is
 * pushed before its earlier one — so callers must filter by `index` rather
 * than rely on array position.
 */
export function validateStates(entries: StateEntry[], commonType?: string): Issue[] {
  const issues: Issue[] = [];
  const firstSeenAt = new Map<string, number>();
  entries.forEach((entry, index) => {
    const key = entry.key.trim();
    if (!key) {
      issues.push({ index, kind: 'empty-key', severity: 'error' });
      return;
    }
    const first = firstSeenAt.get(key);
    if (first === undefined) {
      firstSeenAt.set(key, index);
    } else {
      issues.push({ index, kind: 'duplicate-key', severity: 'error' });
      // Mark the original too, or the user sees only half of the pair and has
      // to guess which other row collides.
      if (!issues.some((i) => i.index === first && i.kind === 'duplicate-key')) {
        issues.push({ index: first, kind: 'duplicate-key', severity: 'error' });
      }
    }
    if (commonType === 'number' && !isNumericKey(key)) {
      issues.push({ index, kind: 'non-numeric-key', severity: 'warn' });
    }
  });
  return issues;
}

/**
 * The label for one value, or `undefined` when the map has none.
 *
 * The object form is a single own-property read with no allocation: this runs
 * once per rendered row of a virtualized table, where the code it replaces was
 * a plain index. A miss on that fast path falls through to `parseStates`, so a
 * whitespace-padded key still matches — the two read paths must agree, and the
 * array and string encodings always pay for `parseStates`.
 */
export function lookupStateLabel(raw: StatesRaw, val: unknown): string | undefined {
  if (raw === undefined || raw === null || val === undefined || val === null) return undefined;
  const key = String(val);
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    // Fast path: one own-property read, no allocation. This runs once per
    // rendered row of a virtualized table, where the code it replaces was a
    // plain index.
    if (Object.prototype.hasOwnProperty.call(raw, key)) return String(raw[key]).trim();
    // A miss means either the value is not in the map at all, or the map has a
    // whitespace-padded key that `parseStates` would trim to match. Falling
    // through keeps the two read paths agreeing instead of re-implementing the
    // normalization here; it costs an allocation only on the miss.
  }
  return parseStates(raw).find((entry) => entry.key === key)?.label;
}
