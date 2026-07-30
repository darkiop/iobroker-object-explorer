import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  updateFunctionMembership, updateFunctionMembershipBatch,
  updateRoomMembership, updateRoomMembershipBatch,
  createEnumObject, renameEnumObject, deleteObject,
} from '../api/iobroker';
import { queryKeys } from './queryKeys';
import { useTrash } from './useTrash';
import type { IoBrokerObject } from '../types/iobroker';

/**
 * Keeps the "listed in a common.members array" set in step with a membership write, so a
 * freshly assigned room or function is not rendered as inherited until the next refetch.
 */
function patchDirectMembers(
  queryClient: ReturnType<typeof useQueryClient>,
  key: readonly string[],
  objectIds: string[],
  assigned: boolean,
) {
  const prev = queryClient.getQueryData<Set<string>>(key);
  if (!prev) return;
  const next = new Set(prev);
  for (const objectId of objectIds) {
    if (assigned) next.add(objectId);
    else next.delete(objectId);
  }
  queryClient.setQueryData(key, next);
}

export function useUpdateFunctionMembership() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ objectId, oldFnEnumId, newFnEnumId }: { objectId: string; oldFnEnumId: string | null; newFnEnumId: string | null }) =>
      updateFunctionMembership(objectId, oldFnEnumId, newFnEnumId),
    onMutate: async ({ objectId, newFnEnumId }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.metadata.functionMap });
      const prev = queryClient.getQueryData<Record<string, string>>(queryKeys.metadata.functionMap);
      const enums = queryClient.getQueryData<Array<{ id: string; name: string }>>(queryKeys.metadata.functionEnums) ?? [];
      const enumNameById = new Map(enums.map((entry) => [entry.id, entry.name]));
      const next: Record<string, string> = { ...(prev ?? {}) };
      if (newFnEnumId) {
        next[objectId] = enumNameById.get(newFnEnumId) ?? next[objectId] ?? '';
      } else {
        delete next[objectId];
      }
      queryClient.setQueryData(queryKeys.metadata.functionMap, next);
      const prevDirect = queryClient.getQueryData<Set<string>>(queryKeys.metadata.functionDirect);
      patchDirectMembers(queryClient, queryKeys.metadata.functionDirect, [objectId], !!newFnEnumId);
      return { prev, prevDirect };
    },
    onError: (_error, _vars, context) => {
      queryClient.setQueryData(queryKeys.metadata.functionMap, context?.prev);
      queryClient.setQueryData(queryKeys.metadata.functionDirect, context?.prevDirect);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.functionMap });
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.functionDirect });
    },
  });
}

export function useUpdateFunctionMembershipBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ objectIds, newFnEnumId }: { objectIds: string[]; newFnEnumId: string | null }) =>
      updateFunctionMembershipBatch(objectIds, newFnEnumId),
    onMutate: async ({ objectIds, newFnEnumId }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.metadata.functionMap });
      const prev = queryClient.getQueryData<Record<string, string>>(queryKeys.metadata.functionMap);
      const enums = queryClient.getQueryData<Array<{ id: string; name: string }>>(queryKeys.metadata.functionEnums) ?? [];
      const enumNameById = new Map(enums.map((entry) => [entry.id, entry.name]));
      const next: Record<string, string> = { ...(prev ?? {}) };
      for (const objectId of objectIds) {
        if (newFnEnumId) {
          next[objectId] = enumNameById.get(newFnEnumId) ?? next[objectId] ?? '';
        } else {
          delete next[objectId];
        }
      }
      queryClient.setQueryData(queryKeys.metadata.functionMap, next);
      const prevDirect = queryClient.getQueryData<Set<string>>(queryKeys.metadata.functionDirect);
      patchDirectMembers(queryClient, queryKeys.metadata.functionDirect, objectIds, !!newFnEnumId);
      return { prev, prevDirect };
    },
    onError: (_error, _vars, context) => {
      queryClient.setQueryData(queryKeys.metadata.functionMap, context?.prev);
      queryClient.setQueryData(queryKeys.metadata.functionDirect, context?.prevDirect);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.functionMap });
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.functionDirect });
    },
  });
}

export function useUpdateRoomMembership() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ objectId, oldRoomEnumId, newRoomEnumId }: { objectId: string; oldRoomEnumId: string | null; newRoomEnumId: string | null }) =>
      updateRoomMembership(objectId, oldRoomEnumId, newRoomEnumId),
    onMutate: async ({ objectId, newRoomEnumId }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.metadata.roomMap });
      const prev = queryClient.getQueryData<Record<string, string>>(queryKeys.metadata.roomMap);
      const enums = queryClient.getQueryData<Array<{ id: string; name: string }>>(queryKeys.metadata.roomEnums) ?? [];
      const enumNameById = new Map(enums.map((entry) => [entry.id, entry.name]));
      const next: Record<string, string> = { ...(prev ?? {}) };
      if (newRoomEnumId) {
        next[objectId] = enumNameById.get(newRoomEnumId) ?? next[objectId] ?? '';
      } else {
        delete next[objectId];
      }
      queryClient.setQueryData(queryKeys.metadata.roomMap, next);
      const prevDirect = queryClient.getQueryData<Set<string>>(queryKeys.metadata.roomDirect);
      patchDirectMembers(queryClient, queryKeys.metadata.roomDirect, [objectId], !!newRoomEnumId);
      return { prev, prevDirect };
    },
    onError: (_error, _vars, context) => {
      queryClient.setQueryData(queryKeys.metadata.roomMap, context?.prev);
      queryClient.setQueryData(queryKeys.metadata.roomDirect, context?.prevDirect);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.roomMap });
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.roomDirect });
    },
  });
}

export function useUpdateRoomMembershipBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ objectIds, newRoomEnumId }: { objectIds: string[]; newRoomEnumId: string | null }) =>
      updateRoomMembershipBatch(objectIds, newRoomEnumId),
    onMutate: async ({ objectIds, newRoomEnumId }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.metadata.roomMap });
      const prev = queryClient.getQueryData<Record<string, string>>(queryKeys.metadata.roomMap);
      const enums = queryClient.getQueryData<Array<{ id: string; name: string }>>(queryKeys.metadata.roomEnums) ?? [];
      const enumNameById = new Map(enums.map((entry) => [entry.id, entry.name]));
      const next: Record<string, string> = { ...(prev ?? {}) };
      for (const objectId of objectIds) {
        if (newRoomEnumId) {
          next[objectId] = enumNameById.get(newRoomEnumId) ?? next[objectId] ?? '';
        } else {
          delete next[objectId];
        }
      }
      queryClient.setQueryData(queryKeys.metadata.roomMap, next);
      const prevDirect = queryClient.getQueryData<Set<string>>(queryKeys.metadata.roomDirect);
      patchDirectMembers(queryClient, queryKeys.metadata.roomDirect, objectIds, !!newRoomEnumId);
      return { prev, prevDirect };
    },
    onError: (_error, _vars, context) => {
      queryClient.setQueryData(queryKeys.metadata.roomMap, context?.prev);
      queryClient.setQueryData(queryKeys.metadata.roomDirect, context?.prevDirect);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.roomMap });
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.roomDirect });
    },
  });
}

export function useCreateEnum() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ enumId, name }: { enumId: string; name: string }) => createEnumObject(enumId, name),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.roomEnums });
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.functionEnums });
      queryClient.invalidateQueries({ queryKey: queryKeys.objects.all });
    },
  });
}

export function useRenameEnum() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ enumId, newName }: { enumId: string; newName: string }) => renameEnumObject(enumId, newName),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.roomEnums });
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.functionEnums });
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.roomMap });
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.functionMap });
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.roomDirect });
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.functionDirect });
      queryClient.invalidateQueries({ queryKey: queryKeys.objects.all });
    },
  });
}

export interface DeleteEnumVars {
  enumId: string;
  permanent?: boolean;
}

export function useDeleteEnum() {
  const queryClient = useQueryClient();
  const { writeObjects } = useTrash();
  return useMutation({
    mutationFn: ({ enumId }: DeleteEnumVars) => deleteObject(enumId),
    onMutate: ({ enumId }: DeleteEnumVars) => {
      const all = queryClient.getQueryData<Record<string, IoBrokerObject>>(queryKeys.objects.all) ?? {};
      const obj = Object.prototype.hasOwnProperty.call(all, enumId) ? all[enumId] : undefined;
      return { snapshot: obj ? { [enumId]: obj } : {} };
    },
    // Written only after the delete succeeded, same rule as the object deletes.
    onSuccess: async (_data, { permanent }, ctx) => {
      if (!permanent) await writeObjects({ objects: ctx?.snapshot ?? {}, source: 'enum' });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.roomEnums });
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.functionEnums });
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.roomMap });
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.functionMap });
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.roomDirect });
      queryClient.invalidateQueries({ queryKey: queryKeys.metadata.functionDirect });
      queryClient.invalidateQueries({ queryKey: queryKeys.objects.all });
    },
  });
}
