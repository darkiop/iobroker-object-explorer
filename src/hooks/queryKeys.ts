import { useState, useEffect } from 'react';
import type { HistoryOptions } from '../types/iobroker';

/**
 * FNV-1a digest of an id list, base36.
 *
 * `states.values` keys used to embed the full id array. React Query re-serializes
 * every query key with JSON.stringify on each render, so with a few thousand rows
 * that meant >1 MB of string churn per render — a main driver of the UI freezing
 * up over time. Row count plus digest identifies the set just as well.
 *
 * Hashes without joining the ids first, so no large intermediate string is built.
 */
export function digestIds(ids: readonly string[]): string {
  let h = 0x811c9dc5;
  for (const id of ids) {
    for (let i = 0; i < id.length; i++) {
      h ^= id.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    // Separator byte, so ['ab','c'] and ['a','bc'] don't collide.
    h ^= 0x1f;
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export const queryKeys = {
  objects: {
    root: ['objects'] as const,
    all: ['objects', 'all'] as const,
    filtered: (pattern: string, fulltext: boolean, exact: boolean, fieldFilters?: { id?: string; name?: string; desc?: string }) => ['objects', 'filtered', pattern, fulltext, exact, fieldFilters?.id, fieldFilters?.name, fieldFilters?.desc] as const,
    detail: (id: string) => ['objects', 'detail', id] as const,
  },
  states: {
    valuesRoot: ['states', 'values'] as const,
    // Size + digest instead of the raw id array — see digestIds() above.
    values: (ids: readonly string[]) => ['states', 'values', ids.length, digestIds(ids)] as const,
    detail: (id: string) => ['states', 'detail', id] as const,
  },
  history: {
    root: ['history'] as const,
    dpOverview: ['history', 'dpOverview'] as const,
    detail: (id: string, options: HistoryOptions) =>
      ['history', 'detail', id, options.start, options.end, options.aggregate] as const,
  },
  metadata: {
    roles: ['metadata', 'roles'] as const,
    units: ['metadata', 'units'] as const,
    roomMap: ['metadata', 'rooms', 'map'] as const,
    roomEnums: ['metadata', 'rooms', 'enums'] as const,
    roomDirect: ['metadata', 'rooms', 'direct'] as const,
    functionMap: ['metadata', 'functions', 'map'] as const,
    functionEnums: ['metadata', 'functions', 'enums'] as const,
    functionDirect: ['metadata', 'functions', 'direct'] as const,
  },
  scripts: {
    usages: (objectId: string) => ['scripts', 'usages', objectId] as const,
    sources: ['scripts', 'sources'] as const,
  },
  trash: {
    root: ['trash'] as const,
    list: ['trash', 'list'] as const,
  },
};

export function usePageVisible() {
  const [visible, setVisible] = useState(() => !document.hidden);
  useEffect(() => {
    const handler = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', handler);
    return () => document.removeEventListener('visibilitychange', handler);
  }, []);
  return visible;
}
