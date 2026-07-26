import type { IoBrokerObject } from '../types/iobroker';

/**
 * Every field a datapoint can carry in this app, in the order they are declared
 * in types/iobroker.ts. Exports emit all of them; fields the object doesn't have
 * become null, so the file shows the full structure and can be filled in by hand.
 */
export const COMMON_SCHEMA_KEYS = [
  'name', 'type', 'role', 'unit', 'read', 'write', 'min', 'max', 'step', 'states',
  'custom', 'desc', 'members', 'smartName', 'alias', 'enabled', 'supportCustoms',
  'source', 'engineType', 'icon',
] as const;

export const OBJECT_SCHEMA_KEYS = ['_id', 'type', 'common', 'native', 'from', 'user', 'ts'] as const;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * Fill an object up to the full schema. Missing fields become null, unknown
 * fields survive behind the schema keys, `enums` (derived, not part of the
 * object) is dropped. `id` always wins over obj._id.
 */
export function applyExportSchema(obj: IoBrokerObject | undefined, id: string): Record<string, unknown> {
  const src = asRecord(obj);
  const srcCommon = asRecord(src.common);

  const common: Record<string, unknown> = {};
  for (const key of COMMON_SCHEMA_KEYS) common[key] = srcCommon[key] ?? null;
  for (const [key, value] of Object.entries(srcCommon)) {
    if (!(key in common)) common[key] = value;
  }

  const out: Record<string, unknown> = {};
  for (const key of OBJECT_SCHEMA_KEYS) {
    if (key === '_id') out._id = id;
    else if (key === 'common') out.common = common;
    else out[key] = src[key] ?? null;
  }
  for (const [key, value] of Object.entries(src)) {
    if (key === 'enums' || key in out) continue;
    out[key] = value;
  }
  return out;
}
