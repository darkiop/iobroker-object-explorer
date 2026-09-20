import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  deleteHistoryEntry, deleteHistoryRange, deleteHistoryAll, extendObject,
  putFullObject, createObject, deleteObject, deleteObjectsMany, renameDatapoint,
  setState, updateRoomMembership, updateFunctionMembership, importDatapoints,
  getScriptUsedIds, clearScriptUsedIdsCache,
} from '../api/iobroker';
import type { IoBrokerObject, IoBrokerObjectCommon, IoBrokerState } from '../types/iobroker';
import { queryKeys } from './queryKeys';
import { useTrash } from './useTrash';

export function useDeleteHistory() {
  const queryClient = useQueryClient();
  return {
    deleteEntry: useMutation({
      mutationFn: ({ id, ts }: { id: string; ts: number }) => deleteHistoryEntry(id, ts),
      onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.history.root }),
    }),
    deleteRange: useMutation({
      mutationFn: ({ id, start, end }: { id: string; start: number; end: number }) => deleteHistoryRange(id, start, end),
      onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.history.root }),
    }),
    deleteAll: useMutation({
      mutationFn: ({ id }: { id: string }) => deleteHistoryAll(id),
      onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.history.root }),
    }),
  };
}

export function useExtendObject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, common }: { id: string; common: Partial<IoBrokerObjectCommon> }) =>
      extendObject(id, { common }),
    onSuccess: (_data, { id, common }) => {
      queryClient.setQueryData(queryKeys.objects.detail(id), (old: IoBrokerObject | undefined) =>
        old ? { ...old, common: { ...old.common, ...common } } : old
      );
      queryClient.setQueriesData(
        { queryKey: queryKeys.objects.root },
        (old: Record<string, IoBrokerObject> | undefined) => {
          if (!old || !old[id]) return old;
          return { ...old, [id]: { ...old[id], common: { ...old[id].common, ...common } } };
        }
      );
    },
  });
}

export function useSetState() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, val, ack }: { id: string; val: unknown; ack?: boolean }) => setState(id, val, ack),
    onMutate: async ({ id, val, ack }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.states.valuesRoot });
      await queryClient.cancelQueries({ queryKey: queryKeys.states.detail(id) });

      const prevBatch = queryClient.getQueriesData<Record<string, IoBrokerState>>({ queryKey: queryKeys.states.valuesRoot });
      const prevDetail = queryClient.getQueryData<IoBrokerState>(queryKeys.states.detail(id));

      const now = Date.now();

      queryClient.setQueriesData<Record<string, IoBrokerState>>(
        { queryKey: queryKeys.states.valuesRoot },
        (old) => {
          if (!old || !(id in old)) return old;
          return { ...old, [id]: { ...old[id], val, ts: now, ack: ack ?? false } };
        }
      );

      if (prevDetail) {
        queryClient.setQueryData<IoBrokerState>(
          queryKeys.states.detail(id),
          { ...prevDetail, val, ts: now, ack: ack ?? false }
        );
      }

      return { prevBatch, prevDetail };
    },
    onError: (_error, { id }, context) => {
      if (context?.prevBatch) {
        for (const [queryKey, data] of context.prevBatch) {
          queryClient.setQueryData(queryKey, data);
        }
      }
      if (context?.prevDetail) {
        queryClient.setQueryData(queryKeys.states.detail(id), context.prevDetail);
      }
    },
    onSettled: (_data, _error, { id }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.states.detail(id) });
    },
  });
}

export function useCreateDatapoint() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, common, initialValue, objectType = 'state', roomEnumId, functionEnumId }: {
      id: string;
      common: Partial<IoBrokerObjectCommon>;
      initialValue?: string;
      objectType?: 'state' | 'folder' | 'device' | 'channel';
      roomEnumId?: string | null;
      functionEnumId?: string | null;
    }) => {
      await createObject(id, common, objectType);
      if (objectType === 'state' && initialValue !== undefined && initialValue !== '') {
        await setState(id, initialValue);
      }
      if (roomEnumId) {
        await updateRoomMembership(id, null, roomEnumId);
      }
      if (functionEnumId) {
        await updateFunctionMembership(id, null, functionEnumId);
      }
    },
    onSuccess: (_data, { id, common, objectType = 'state' }) => {
      queryClient.setQueriesData(
        { queryKey: queryKeys.objects.root },
        (old: Record<string, IoBrokerObject> | undefined) => {
          if (!old) return old;
          return {
            ...old,
            [id]: {
              _id: id,
              type: objectType,
              common: common as IoBrokerObjectCommon,
              native: {},
            } as IoBrokerObject,
          };
        }
      );
    },
    onSettled: (_data, _error, vars) => {
      if (vars.roomEnumId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.metadata.roomMap });
        queryClient.invalidateQueries({ queryKey: queryKeys.metadata.roomDirect });
      }
      if (vars.functionEnumId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.metadata.functionMap });
        queryClient.invalidateQueries({ queryKey: queryKeys.metadata.functionDirect });
      }
    },
  });
}

export interface CreateManyItem {
  id: string;
  objectType: 'state' | 'folder' | 'device' | 'channel';
  common: Partial<IoBrokerObjectCommon>;
}

export interface CreateManyResult {
  created: string[];
  failed: { id: string; message: string }[];
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Creates a parent object and its children in one run.
 *
 * Three deliberate differences from `useCreateDatapoint`:
 *  - it never rejects. Every failure is collected into `CreateManyResult.failed`
 *    so the dialog can show a per-id report and offer a retry of just those.
 *  - the children run sequentially. Each `createObject` is its own REST request;
 *    a 24-state template fired in parallel is needless pressure on one instance,
 *    and a partial failure would no longer be readable in order.
 *  - the cache is patched once at the end, not once per object. Patching per
 *    object would be N cache writes and N renders across the whole table — the
 *    pattern realtimePatch.ts exists to avoid.
 *
 * No `setState` call: template states get no initial value. A state without a
 * value is valid in ioBroker, and an invented default would be a claim about the
 * device that nothing supports.
 */
export function useCreateObjectsMany() {
  const queryClient = useQueryClient();
  return useMutation<CreateManyResult, never, { parent: CreateManyItem; children: CreateManyItem[] }>({
    mutationFn: async ({ parent, children }) => {
      const created: string[] = [];
      const failed: { id: string; message: string }[] = [];

      try {
        await createObject(parent.id, parent.common, parent.objectType);
        created.push(parent.id);
      } catch (e) {
        const message = errorMessage(e);
        failed.push({ id: parent.id, message });
        for (const c of children) {
          failed.push({ id: c.id, message: `Parent ${parent.id} failed: ${message}` });
        }
        return { created, failed };
      }

      for (const c of children) {
        try {
          await createObject(c.id, c.common, c.objectType);
          created.push(c.id);
        } catch (e) {
          failed.push({ id: c.id, message: errorMessage(e) });
        }
      }
      return { created, failed };
    },
    onSuccess: (result, { parent, children }) => {
      if (result.created.length === 0) return;
      const byId = new Map<string, CreateManyItem>([parent, ...children].map((i) => [i.id, i]));
      queryClient.setQueriesData(
        { queryKey: queryKeys.objects.root },
        (old: Record<string, IoBrokerObject> | undefined) => {
          // `objects.root` is a prefix, so this also matches objects.detail(id),
          // whose cached value is a single IoBrokerObject rather than a map of
          // them. Spreading that and adding id keys would corrupt the entry, so
          // skip anything that looks like one object instead of a record.
          if (!old || '_id' in old) return old;
          const next = { ...old };
          for (const id of result.created) {
            const item = byId.get(id);
            if (!item) continue;
            next[id] = {
              _id: id,
              type: item.objectType,
              common: item.common as IoBrokerObjectCommon,
              native: {},
            } as IoBrokerObject;
          }
          return next;
        }
      );
    },
  });
}

export function useImportDatapoints() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ data, existingIds }: { data: Record<string, IoBrokerObject>; existingIds?: Set<string> }) => importDatapoints(data, existingIds),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.objects.root });
    },
  });
}

/** Reads the object bodies out of the cached `allObjects` map. The delete
 *  endpoint returns nothing, so the snapshot has to be taken before the call. */
function snapshotObjects(
  queryClient: ReturnType<typeof useQueryClient>,
  ids: string[],
): Record<string, IoBrokerObject> {
  const all = queryClient.getQueryData<Record<string, IoBrokerObject>>(queryKeys.objects.all) ?? {};
  const out: Record<string, IoBrokerObject> = {};
  for (const id of ids) {
    if (Object.prototype.hasOwnProperty.call(all, id)) out[id] = all[id];
  }
  return out;
}

function dropFromObjectCaches(
  queryClient: ReturnType<typeof useQueryClient>,
  ids: Set<string>,
) {
  queryClient.setQueriesData(
    { queryKey: queryKeys.objects.root },
    (old: Record<string, IoBrokerObject> | undefined) => {
      if (!old) return old;
      let touched = false;
      const next = { ...old };
      for (const id of ids) {
        if (id in next) { delete next[id]; touched = true; }
      }
      return touched ? next : old;
    }
  );
}

/** `permanent` bypasses the trash — the delete confirmations offer it as an
 *  opt-in checkbox, so the default stays recoverable. */
export interface DeleteObjectVars {
  id: string;
  permanent?: boolean;
}

export function useDeleteObject() {
  const queryClient = useQueryClient();
  const { writeObjects } = useTrash();
  return useMutation({
    mutationFn: ({ id }: DeleteObjectVars) => deleteObject(id),
    onMutate: ({ id }: DeleteObjectVars) => ({ snapshot: snapshotObjects(queryClient, [id]) }),
    // Written only after the delete succeeded — a trash entry for an object that
    // is still live would offer a restore that does nothing.
    onSuccess: async (_data, { id, permanent }, ctx) => {
      if (!permanent) await writeObjects({ objects: ctx?.snapshot ?? {}, source: 'row' });
      dropFromObjectCaches(queryClient, new Set([id]));
    },
  });
}

/** Deletes a checked set in one mutation. Exists so the trash holds one entry
 *  for the whole batch instead of one per id. */
export function useDeleteObjectsMany() {
  const queryClient = useQueryClient();
  const { writeObjects } = useTrash();
  return useMutation({
    mutationFn: ({ ids }: { ids: string[]; permanent?: boolean }) => deleteObjectsMany(ids),
    onMutate: ({ ids }: { ids: string[]; permanent?: boolean }) => ({ snapshot: snapshotObjects(queryClient, ids) }),
    onSuccess: async (_data, { ids, permanent }, ctx) => {
      if (!permanent) await writeObjects({ objects: ctx?.snapshot ?? {}, source: 'multi' });
      dropFromObjectCaches(queryClient, new Set(ids));
    },
  });
}

export interface DeleteSubtreeVars {
  id: string;
  allObjects: Record<string, IoBrokerObject>;
  permanent?: boolean;
}

export function useDeleteSubtree() {
  const queryClient = useQueryClient();
  const { writeObjects } = useTrash();
  return useMutation({
    mutationFn: ({ id, allObjects }: DeleteSubtreeVars) => {
      const prefix = id + '.';
      const ids = Object.keys(allObjects).filter(k => k === id || k.startsWith(prefix));
      return deleteObjectsMany(ids.length > 0 ? ids : [id]);
    },
    onMutate: ({ id, allObjects }: DeleteSubtreeVars) => {
      const prefix = id + '.';
      const ids = Object.keys(allObjects).filter(k => k === id || k.startsWith(prefix));
      return { snapshot: snapshotObjects(queryClient, ids.length > 0 ? ids : [id]) };
    },
    onSuccess: async (_data, { id, allObjects, permanent }, ctx) => {
      if (!permanent) await writeObjects({ objects: ctx?.snapshot ?? {}, source: 'subtree', subject: id });
      const prefix = id + '.';
      const idsToRemove = new Set(Object.keys(allObjects).filter(k => k === id || k.startsWith(prefix)));
      idsToRemove.add(id);
      dropFromObjectCaches(queryClient, idsToRemove);
    },
  });
}

export function useRenameDatapoint() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ oldId, newId, obj, currentVal }: {
      oldId: string;
      newId: string;
      obj: IoBrokerObject;
      currentVal?: { val: unknown; ack?: boolean };
    }) => renameDatapoint(oldId, newId, obj, currentVal),
    onSuccess: (_data, { oldId, newId, obj }) => {
      queryClient.setQueriesData(
        { queryKey: queryKeys.objects.root },
        (old: Record<string, IoBrokerObject> | undefined) => {
          if (!old) return old;
          const next = { ...old };
          delete next[oldId];
          next[newId] = { ...obj, _id: newId };
          return next;
        }
      );
    },
  });
}

export function usePutObject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, obj }: { id: string; obj: IoBrokerObject }) => putFullObject(id, obj),
    onSuccess: (_data, { id, obj }) => {
      queryClient.setQueriesData(
        { queryKey: queryKeys.objects.root },
        (old: Record<string, IoBrokerObject> | undefined) =>
          old ? { ...old, [id]: obj } : old
      );
      queryClient.setQueryData(queryKeys.objects.detail(id), obj);
    },
  });
}

export function useRefreshScriptUsedIds(allObjectIds: string[]) {
  const queryClient = useQueryClient();
  return () => {
    clearScriptUsedIdsCache();
    queryClient.invalidateQueries({ queryKey: queryKeys.scripts.sources });
    queryClient.fetchQuery({
      queryKey: queryKeys.scripts.sources,
      queryFn: () => getScriptUsedIds(allObjectIds, true),
      staleTime: 0,
    });
  };
}
