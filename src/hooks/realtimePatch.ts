import type { QueryClient } from '@tanstack/react-query';
import type { IoBrokerState, IoBrokerObject } from '../types/iobroker';
import { queryKeys } from './queryKeys';

/**
 * Cache patching for pushed realtime events, shared by `useSocketIO` and
 * `useLongPolling` so both transports behave identically.
 *
 * This is a hot path: a busy install pushes hundreds of events per second.
 * Two rules keep it cheap:
 *
 * 1. **Never write what nobody reads.** Writing a `states.detail` entry for
 *    every pushed id added one Query per changed datapoint to the cache, which
 *    made the `setQueriesData` scan on the *next* event more expensive — a
 *    feedback loop that froze the UI after a few minutes.
 * 2. **Coalesce.** Events are buffered and flushed on an interval, so a burst
 *    costs one record copy and one React render instead of one per event.
 */

const OBJECTS_BOOTSTRAP_KEY = ['objects', 'bootstrap'] as const;

/**
 * Flush cadence for buffered pushes. 10 Hz is well below the perception
 * threshold for a value table and far above what a per-event flush can sustain.
 * A timer rather than rAF, so a backgrounded tab still drains its buffer.
 */
export const FLUSH_INTERVAL_MS = 100;

/**
 * Counters for the console probe (`scripts/freeze-probe.js`). Plain increments
 * on the hot path plus two `performance.now()` calls per flush — cheap enough to
 * leave in, and the only way to tell a state-push storm from an object-push storm
 * without a CPU profile.
 */
export const realtimeStats = {
  stateEvents: 0,
  objectEvents: 0,
  stateFlushes: 0,
  objectFlushes: 0,
  stateFlushMs: 0,
  objectFlushMs: 0,
};

/** True if a query for this key already exists in the cache. */
function hasQuery(queryClient: QueryClient, key: readonly unknown[]): boolean {
  return queryClient.getQueryCache().find({ queryKey: key, exact: true }) !== undefined;
}

/**
 * Applies a batch of state changes to every active `states.values` batch query,
 * plus the detail queries that are actually mounted (edit modal open). Copies
 * each batch record at most once, no matter how many ids the batch carries.
 */
function applyStateBatch(queryClient: QueryClient, batch: ReadonlyMap<string, IoBrokerState>): void {
  if (batch.size === 0) return;

  queryClient.setQueriesData<Record<string, IoBrokerState>>(
    { queryKey: queryKeys.states.valuesRoot },
    (old) => {
      if (!old) return old;
      let next: Record<string, IoBrokerState> | undefined;
      for (const [id, state] of batch) {
        if (!(id in old)) continue;
        if (!next) next = { ...old };
        next[id] = state;
      }
      return next ?? old;
    }
  );

  for (const [id, state] of batch) {
    const detailKey = queryKeys.states.detail(id);
    if (hasQuery(queryClient, detailKey)) {
      queryClient.setQueryData<IoBrokerState>(detailKey, state);
    }
  }
}

/**
 * Applies a batch of object changes to `objects.all` (full set),
 * `objects.bootstrap` (state-only fast set used for client-side filtering) and
 * the mounted detail queries. `obj === null` means the object was deleted.
 */
function applyObjectBatch(queryClient: QueryClient, batch: ReadonlyMap<string, IoBrokerObject | null>): void {
  if (batch.size === 0) return;

  const patchSet = (old: Record<string, IoBrokerObject> | undefined) => {
    if (!old) return old;
    let next: Record<string, IoBrokerObject> | undefined;
    for (const [id, obj] of batch) {
      if (obj) {
        if (old[id] === obj) continue;
        if (!next) next = { ...old };
        next[id] = obj;
      } else {
        if (!(id in old)) continue;
        if (!next) next = { ...old };
        delete next[id];
      }
    }
    return next ?? old;
  };

  queryClient.setQueryData<Record<string, IoBrokerObject>>(queryKeys.objects.all, patchSet);
  queryClient.setQueryData<Record<string, IoBrokerObject>>(OBJECTS_BOOTSTRAP_KEY, patchSet);

  for (const [id, obj] of batch) {
    const detailKey = queryKeys.objects.detail(id);
    if (obj) {
      // Same guard as the state path: refresh a detail entry someone is already
      // looking at, never mint a new one per pushed object.
      if (hasQuery(queryClient, detailKey)) {
        queryClient.setQueryData<IoBrokerObject>(detailKey, obj);
      }
    } else {
      queryClient.removeQueries({ queryKey: detailKey });
    }
  }
}

/** Unbuffered single-event patch — writes straight through. */
export function makeApplyStateChange(queryClient: QueryClient) {
  return (id: string, state: IoBrokerState | null) => {
    if (!state) return;
    applyStateBatch(queryClient, new Map([[id, state]]));
  };
}

/** Unbuffered single-event patch — writes straight through. */
export function makeApplyObjectChange(queryClient: QueryClient) {
  return (id: string, obj: IoBrokerObject | null) => {
    applyObjectBatch(queryClient, new Map([[id, obj]]));
  };
}

export interface RealtimePatcher {
  applyStateChange(id: string, state: IoBrokerState | null): void;
  applyObjectChange(id: string, obj: IoBrokerObject | null): void;
  /** Drain the buffer now. */
  flush(): void;
  /** Cancel the pending timer and drop buffered events. Call on unsubscribe. */
  dispose(): void;
}

/**
 * Buffering patcher. Repeated changes to the same id collapse to the newest
 * value, so a chatty datapoint costs no more than a quiet one per flush.
 */
export function createRealtimePatcher(
  queryClient: QueryClient,
  flushIntervalMs: number = FLUSH_INTERVAL_MS,
): RealtimePatcher {
  const pendingStates = new Map<string, IoBrokerState>();
  const pendingObjects = new Map<string, IoBrokerObject | null>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  function flush() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (pendingStates.size > 0) {
      const batch = new Map(pendingStates);
      pendingStates.clear();
      const t = performance.now();
      applyStateBatch(queryClient, batch);
      realtimeStats.stateFlushes++;
      realtimeStats.stateFlushMs += performance.now() - t;
    }
    if (pendingObjects.size > 0) {
      const batch = new Map(pendingObjects);
      pendingObjects.clear();
      const t = performance.now();
      applyObjectBatch(queryClient, batch);
      realtimeStats.objectFlushes++;
      realtimeStats.objectFlushMs += performance.now() - t;
    }
  }

  function schedule() {
    if (timer !== null || disposed) return;
    timer = setTimeout(() => {
      timer = null;
      flush();
    }, flushIntervalMs);
  }

  return {
    applyStateChange(id, state) {
      if (!state || disposed) return;
      realtimeStats.stateEvents++;
      pendingStates.set(id, state);
      schedule();
    },
    applyObjectChange(id, obj) {
      if (disposed) return;
      realtimeStats.objectEvents++;
      pendingObjects.set(id, obj);
      schedule();
    },
    flush,
    dispose() {
      disposed = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      pendingStates.clear();
      pendingObjects.clear();
    },
  };
}
