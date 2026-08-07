import { useCallback, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  commitEntry, listEntries, readPayload, deleteEntries, clearTrash, markRestored,
} from '../api/trashStore';
import {
  buildObjectsEntry, buildHistoryEntry, planEviction, sumBytes,
  type BuildObjectsEntryInput, type BuildHistoryEntryInput, type TrashPayload,
} from '../api/trash';
import { useAppSettingsContext } from '../context/UIContext';
import { queryKeys } from './queryKeys';

export function useTrash() {
  const queryClient = useQueryClient();
  const { appSettings } = useAppSettingsContext();

  // No `now` here: every consumer below stamps its own `Date.now()` at call
  // time, which is what eviction actually wants — a timestamp frozen at the
  // last settings change would be stale by the time anything is written. It
  // also keeps render pure, `Date.now()` being an impure call.
  const evictionOpts = useMemo(() => ({
    retentionDays: appSettings.trashRetentionDays,
    maxMB: appSettings.trashMaxMB,
  }), [appSettings.trashRetentionDays, appSettings.trashMaxMB]);

  const entriesQuery = useQuery({
    queryKey: queryKeys.trash.list,
    queryFn: listEntries,
    staleTime: 0,
  });

  const invalidate = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: queryKeys.trash.root });
  }, [queryClient]);

  const writeObjects = useCallback(async (input: BuildObjectsEntryInput) => {
    if (!appSettings.trashEnabled) return;
    if (Object.keys(input.objects).length === 0) return;
    await commitEntry(buildObjectsEntry(input), { ...evictionOpts, now: Date.now() });
    invalidate();
  }, [appSettings.trashEnabled, evictionOpts, invalidate]);

  const writeHistory = useCallback(async (input: BuildHistoryEntryInput) => {
    await commitEntry(buildHistoryEntry(input), { ...evictionOpts, now: Date.now() });
    invalidate();
  }, [evictionOpts, invalidate]);

  const removeEntry = useMutation({
    mutationFn: (id: string) => deleteEntries([id]),
    onSuccess: invalidate,
  });

  const empty = useMutation({
    mutationFn: () => clearTrash(),
    onSuccess: invalidate,
  });

  const setRestored = useCallback(async (id: string) => {
    await markRestored(id, Date.now());
    invalidate();
  }, [invalidate]);

  /** Drops what is past the retention age or over the size cap. Called once on
   *  mount from App.tsx, so a browser that sat closed for months cleans up. */
  const sweep = useCallback(async () => {
    const metas = await listEntries();
    const drop = planEviction(metas, { ...evictionOpts, now: Date.now() });
    if (drop.length === 0) return;
    await deleteEntries(drop);
    invalidate();
  }, [evictionOpts, invalidate]);

  const entries = entriesQuery.data ?? [];

  return {
    entries,
    isLoading: entriesQuery.isLoading,
    totalBytes: sumBytes(entries),
    writeObjects,
    writeHistory,
    readPayload: readPayload as (id: string) => Promise<TrashPayload | null>,
    removeEntry,
    empty,
    setRestored,
    sweep,
  };
}
