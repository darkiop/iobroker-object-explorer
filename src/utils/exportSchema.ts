import type { IoBrokerObject, IoBrokerObjectCommon } from '../types/iobroker';

/**
 * Every field a datapoint can carry in this app, in the order they are declared
 * in types/iobroker.ts. Exports emit all of them; fields the object doesn't have
 * become null, so the file shows the full structure and can be filled in by hand.
 */
export const COMMON_SCHEMA_KEYS = [
  'name', 'type', 'role', 'unit', 'read', 'write', 'min', 'max', 'step', 'states',
  'custom', 'desc', 'members', 'smartName', 'alias', 'enabled', 'supportCustoms',
  'source', 'engineType', 'icon',
] as const satisfies readonly (keyof IoBrokerObjectCommon)[];

export const OBJECT_SCHEMA_KEYS = ['_id', 'type', 'common', 'native', 'from', 'user', 'ts'] as const satisfies readonly (keyof IoBrokerObject)[];

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

const hasOwn = (obj: Record<string, unknown>, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(obj, key);

// A plain `target[key] = value` invokes the inherited `__proto__` accessor when
// key === '__proto__', reassigning the object's prototype instead of creating an
// own property — and `JSON.parse` really does produce an own `__proto__` key, so
// this is reachable from imported files. defineProperty always creates a real own
// property, keeping the result a plain object for JSON.stringify / toEqual.
const setKey = (target: Record<string, unknown>, key: string, value: unknown): void => {
  Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
};

/**
 * Fill an object up to the full schema. Missing fields become null, unknown
 * fields survive behind the schema keys, `enums` (derived, not part of the
 * object) is dropped. `id` always wins over obj._id.
 *
 * Own-property checks/reads throughout (`hasOwn` instead of `in`/bracket
 * access) so a source field named e.g. `toString` or `constructor` isn't
 * shadowed by Object.prototype and silently dropped.
 */
export function applyExportSchema(obj: IoBrokerObject | undefined, id: string): Record<string, unknown> {
  const src = asRecord(obj);
  const srcCommon = asRecord(src.common);

  const common: Record<string, unknown> = {};
  for (const key of COMMON_SCHEMA_KEYS) setKey(common, key, hasOwn(srcCommon, key) ? (srcCommon[key] ?? null) : null);
  for (const [key, value] of Object.entries(srcCommon)) {
    if (!hasOwn(common, key)) setKey(common, key, value);
  }

  const out: Record<string, unknown> = {};
  for (const key of OBJECT_SCHEMA_KEYS) {
    if (key === '_id') out._id = id;
    else if (key === 'common') out.common = common;
    else setKey(out, key, hasOwn(src, key) ? (src[key] ?? null) : null);
  }
  for (const [key, value] of Object.entries(src)) {
    if (key === 'enums' || hasOwn(out, key)) continue;
    setKey(out, key, value);
  }
  return out;
}

/**
 * Build the export payload for a list of ids: Record<id, full schema object>.
 *
 * Both the write into `out` and the read from `objects` go through `setKey`/
 * `hasOwn` — `ids` is a list of datapoint IDs, which are arbitrary user/adapter-
 * controlled strings. A plain `out[id] = ...` would reassign the prototype for
 * `id === '__proto__'`, and a plain `objects[id]` for a missing id would resolve
 * to an inherited `Object.prototype` member (e.g. `id === 'toString'`) instead
 * of `undefined`.
 */
export function buildExportPayload(
  ids: string[],
  objects: Record<string, IoBrokerObject>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const id of ids) {
    const obj = hasOwn(objects, id) ? objects[id] : undefined;
    setKey(out, id, applyExportSchema(obj, id));
  }
  return out;
}

/**
 * Remove null-valued keys recursively. Import uses this so the null placeholders
 * an export writes never reach ioBroker. Array elements are kept as-is — dropping
 * a null element would shift every following index.
 *
 * Note on the generic: `T` describes the shape going in, not what comes out — a
 * field typed `number | null` reads as absent (`undefined`) after stripping, not
 * `null`, since the key itself is removed.
 */
export function stripNulls<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => (v === null ? v : stripNulls(v))) as unknown as T;
  }
  if (value === null || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
    if (v === null) continue;
    setKey(out, key, stripNulls(v));
  }
  return out as unknown as T;
}
