/**
 * `common.states` — the value→label map that makes an enumerated datapoint
 * readable. ioBroker accepts three encodings for it:
 *
 *   {"0":"off","1":"on"}   object form — what admin writes
 *   ["off","on"]           array form  — the index is the value
 *   "0:off;1:on"           string form — semicolon-separated pairs
 *
 * Everything here is pure: consumers read any of the three encodings and
 * write back the object form through these helpers, so the two legacy
 * encodings are understood — and produced — in exactly one place.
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
