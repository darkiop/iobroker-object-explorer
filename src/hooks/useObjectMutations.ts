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

/**
 * Marks the rename/move mutation, which is the one operation that makes an id
 * disappear *while the editor is meant to follow it*. `useEditorSelection`
 * watches this key to tell that apart from a delete-from-elsewhere — see the
 * vanish effect there (B-28).
 */
export const RELOCATE_MUTATION_KEY = ['relocate-datapoint'] as const;

export function useRenameDatapoint() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: RELOCATE_MUTATION_KEY,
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
