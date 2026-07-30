import { useCallback, useRef, useState } from 'react';
import {
  fetchDpRowsChunked,
  fetchOrphanRowsChunked,
  getDpValueCount,
  getDpValueCountAllTables,
  fetchDpRowsAllTables,
  tsTableForType,
  insertDpValuesBatch,
  getSourceIdMap,
  getLiveDpIndex,
  resolveDpNumericId,
} from '../api/iobroker';
import {
  buildDump,
  serializeDump,
  parseDump,
  classifyRestoreSeries,
  dumpFilename,
  DB_DUMP_MAX_ROWS,
  type Dump,
  type DumpRow,
  type DumpSeries,
  type DumpTable,
  type DumpTrigger,
  type DumpSeriesInput,
  type RestoreStatus,
} from '../api/dbBackup';
import { useTrash } from './useTrash';
import { estimateHistoryBytes, exceedsTrashCap, type BuildHistoryEntryInput, type TrashSource } from '../api/trash';

export interface RestorePlanSeries {
  index: number;
  series: DumpSeries;
  status: RestoreStatus;
  reason?: string;
}

export interface RestorePlan {
  dump: Dump;
  series: RestorePlanSeries[];
}

export interface RestoreReport {
  inserted: number;
  skipped: number;
  missing: number;
  blocked: number;
  unresolvedSources: number;
  /** Index of the last series written successfully, -1 if none. */
  lastCompleted: number;
  error?: string;
}

export interface BackupProgress {
  phase: 'counting' | 'fetching' | 'writing';
  done: number;
  total: number;
}

export type ExportOutcome =
  | { ok: true; rows: number; truncated: boolean }
  | { ok: false; needsCapDecision: true; total: number; cap: number }
  | { ok: false; needsTrashCapDecision: true; estimatedBytes: number; capMB: number }
  | { ok: false; error: string };

/** Which sinks this export feeds. Defaults to download-only, so the manual
 *  export button keeps working regardless of the delete-guard settings. */
export interface ExportSinks {
  download?: boolean;
  trash?: boolean;
}

export interface ExportNamedArgs {
  id: string;
  type: unknown;
  trigger: DumpTrigger;
  startTs: number | null;
  endTs: number | null;
  /** Set after the user confirmed the cap dialog — exports the newest cap rows. */
  acceptCap?: boolean;
  sinks?: ExportSinks;
  /** Set once the user confirmed the "too large for the trash" prompt; the export
   *  then proceeds with the download sink only. */
  acceptTrashCap?: boolean;
}

export interface ExportAllTablesArgs {
  id: string;
  trigger: DumpTrigger;
  acceptCap?: boolean;
  sinks?: ExportSinks;
  acceptTrashCap?: boolean;
}

export interface ExportOrphanArgs {
  table: DumpTable;
  dbId: number;
  count: number;
  acceptCap?: boolean;
  /** Defaults to the delete-guard trigger; a manual export passes 'manual'. */
  trigger?: DumpTrigger;
  sinks?: ExportSinks;
  acceptTrashCap?: boolean;
}

export interface ExportRowsArgs {
  id: string;
  type: unknown;
  trigger: DumpTrigger;
  rows: DumpRow[];
  sinks?: ExportSinks;
  acceptTrashCap?: boolean;
}

interface Options {
  /** Injected so tests can capture the payload instead of hitting the DOM. */
  onDownload?: (filename: string, text: string) => void;
  /** Injected so tests can observe the trash sink without IndexedDB. */
  onTrashWrite?: (input: BuildHistoryEntryInput) => Promise<void>;
  /** Host label recorded in the dump for provenance. */
  host?: string;
  /** Size cap for one trash entry, in MB. */
  trashMaxMB?: number;
}

function browserDownload(filename: string, text: string) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function useDbBackup(opts: Options = {}) {
  const [progress, setProgress] = useState<BackupProgress | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const download = opts.onDownload ?? browserDownload;
  const host = opts.host ?? '';

  const abort = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const trash = useTrash();
  const trashWrite = opts.onTrashWrite ?? trash.writeHistory;
  const trashMaxMB = opts.trashMaxMB ?? 200;

  const emit = useCallback(
    async (
      trigger: DumpTrigger,
      subject: string,
      truncated: boolean,
      series: DumpSeriesInput[],
      sinks: ExportSinks = { download: true },
    ) => {
      setProgress({ phase: 'writing', done: 1, total: 1 });
      const dump = buildDump({
        trigger,
        truncated,
        createdAt: Date.now(),
        source: { db: 'iobroker', host },
        series,
      });
      if (sinks.download) {
        download(dumpFilename(trigger, subject, new Date()), serializeDump(dump));
      }
      // 'manual' is an export, not a delete — it must never create a trash entry,
      // and it is the one DumpTrigger with no TrashSource counterpart.
      if (sinks.trash && trigger !== 'manual') {
        // Throws on failure — the caller's catch turns that into ok:false, which
        // aborts the delete. An enabled sink that silently drops data is worse
        // than no trash at all.
        await trashWrite({ dump, source: trigger as TrashSource, subject });
      }
    },
    [download, host, trashWrite],
  );

  const exportNamed = useCallback(
    async (args: ExportNamedArgs): Promise<ExportOutcome> => {
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      try {
        setProgress({ phase: 'counting', done: 0, total: 0 });
        const total = await getDpValueCount(args.id, args.type, args.startTs, args.endTs);
        if (total > DB_DUMP_MAX_ROWS && !args.acceptCap) {
          return { ok: false, needsCapDecision: true, total, cap: DB_DUMP_MAX_ROWS };
        }
        const wantsTrash = args.sinks?.trash === true && !args.acceptTrashCap;
        if (wantsTrash) {
          const estimated = estimateHistoryBytes(Math.min(total, DB_DUMP_MAX_ROWS));
          if (exceedsTrashCap(estimated, trashMaxMB)) {
            return { ok: false, needsTrashCapDecision: true, estimatedBytes: estimated, capMB: trashMaxMB };
          }
        }
        const truncated = total > DB_DUMP_MAX_ROWS;
        const capped = Math.min(total, DB_DUMP_MAX_ROWS);

        setProgress({ phase: 'fetching', done: 0, total: capped });
        const rows = await fetchDpRowsChunked(args.id, args.type, {
          startTs: args.startTs,
          endTs: args.endTs,
          cap: DB_DUMP_MAX_ROWS,
          signal: ctrl.signal,
          onProgress: (done) => setProgress({ phase: 'fetching', done, total: capped }),
        });

        await emit(args.trigger, args.id, truncated, [{
          kind: 'named',
          id: args.id,
          table: tsTableForType(args.type) as DumpTable,
          type: String(args.type),
          rows,
        }], { download: args.sinks?.download ?? true, trash: (args.sinks?.trash ?? false) && !args.acceptTrashCap });
        return { ok: true, rows: rows.length, truncated };
      } catch (err) {
        // No partial file is written: half a dump that looks like a backup is the
        // most dangerous outcome.
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      } finally {
        setProgress(null);
        abortRef.current = null;
      }
    },
    [emit, trashMaxMB],
  );

  const exportOrphan = useCallback(
    async (args: ExportOrphanArgs): Promise<ExportOutcome> => {
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      try {
        if (args.count > DB_DUMP_MAX_ROWS && !args.acceptCap) {
          return { ok: false, needsCapDecision: true, total: args.count, cap: DB_DUMP_MAX_ROWS };
        }
        const wantsTrash = args.sinks?.trash === true && !args.acceptTrashCap;
        if (wantsTrash) {
          const estimated = estimateHistoryBytes(Math.min(args.count, DB_DUMP_MAX_ROWS));
          if (exceedsTrashCap(estimated, trashMaxMB)) {
            return { ok: false, needsTrashCapDecision: true, estimatedBytes: estimated, capMB: trashMaxMB };
          }
        }
        const truncated = args.count > DB_DUMP_MAX_ROWS;
        const capped = Math.min(args.count, DB_DUMP_MAX_ROWS);

        setProgress({ phase: 'fetching', done: 0, total: capped });
        const rows = await fetchOrphanRowsChunked(args.table, args.dbId, {
          cap: DB_DUMP_MAX_ROWS,
          signal: ctrl.signal,
          onProgress: (done) => setProgress({ phase: 'fetching', done, total: capped }),
        });

        const type = args.table === 'ts_string' ? 'string' : args.table === 'ts_bool' ? 'boolean' : 'number';
        await emit(args.trigger ?? 'orphan-delete', `${args.table}-${args.dbId}`, truncated, [{
          kind: 'orphan',
          dbId: args.dbId,
          table: args.table,
          type,
          rows,
        }], { download: args.sinks?.download ?? true, trash: (args.sinks?.trash ?? false) && !args.acceptTrashCap });
        return { ok: true, rows: rows.length, truncated };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      } finally {
        setProgress(null);
        abortRef.current = null;
      }
    },
    [emit, trashMaxMB],
  );

  /** Dumps a datapoint's rows from every value table that holds any, as one
   *  series per table. Needed before a full delete: a datapoint whose type
   *  changed leaves rows behind in the previous ts_* table, and a single-table
   *  export would silently miss them. */
  const exportAllTables = useCallback(
    async (args: ExportAllTablesArgs): Promise<ExportOutcome> => {
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      try {
        setProgress({ phase: 'counting', done: 0, total: 0 });
        const total = await getDpValueCountAllTables(args.id);
        if (total > DB_DUMP_MAX_ROWS && !args.acceptCap) {
          return { ok: false, needsCapDecision: true, total, cap: DB_DUMP_MAX_ROWS };
        }
        const wantsTrash = args.sinks?.trash === true && !args.acceptTrashCap;
        if (wantsTrash) {
          const estimated = estimateHistoryBytes(Math.min(total, DB_DUMP_MAX_ROWS));
          if (exceedsTrashCap(estimated, trashMaxMB)) {
            return { ok: false, needsTrashCapDecision: true, estimatedBytes: estimated, capMB: trashMaxMB };
          }
        }
        const truncated = total > DB_DUMP_MAX_ROWS;
        const capped = Math.min(total, DB_DUMP_MAX_ROWS);

        setProgress({ phase: 'fetching', done: 0, total: capped });
        const perTable = await fetchDpRowsAllTables(args.id, {
          cap: DB_DUMP_MAX_ROWS,
          signal: ctrl.signal,
          onProgress: (done) => setProgress({ phase: 'fetching', done, total: capped }),
        });

        const rowCount = perTable.reduce((n, t) => n + t.rows.length, 0);
        await emit(args.trigger, args.id, truncated, perTable.map((t) => ({
          kind: 'named' as const,
          id: args.id,
          table: t.table,
          type: t.table === 'ts_string' ? 'string' : t.table === 'ts_bool' ? 'boolean' : 'number',
          rows: t.rows,
        })), { download: args.sinks?.download ?? true, trash: (args.sinks?.trash ?? false) && !args.acceptTrashCap });
        return { ok: true, rows: rowCount, truncated };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      } finally {
        setProgress(null);
        abortRef.current = null;
      }
    },
    [emit, trashMaxMB],
  );

  /** Dumps rows the caller already holds — used by dedupe, whose scan has to read
   *  the affected rows anyway, so no second pass over the table is needed. */
  const exportRows = useCallback(
    async (args: ExportRowsArgs): Promise<ExportOutcome> => {
      try {
        const wantsTrash = args.sinks?.trash === true && !args.acceptTrashCap;
        if (wantsTrash) {
          const estimated = estimateHistoryBytes(args.rows.length);
          if (exceedsTrashCap(estimated, trashMaxMB)) {
            return { ok: false, needsTrashCapDecision: true, estimatedBytes: estimated, capMB: trashMaxMB };
          }
        }
        await emit(args.trigger, args.id, false, [{
          kind: 'named',
          id: args.id,
          table: tsTableForType(args.type) as DumpTable,
          type: String(args.type),
          rows: args.rows,
        }], { download: args.sinks?.download ?? true, trash: (args.sinks?.trash ?? false) && !args.acceptTrashCap });
        return { ok: true, rows: args.rows.length, truncated: false };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      } finally {
        setProgress(null);
      }
    },
    [emit, trashMaxMB],
  );

  const prepareRestore = useCallback(async (text: string): Promise<RestorePlan> => {
    const dump = parseDump(text);
    const live = await getLiveDpIndex();
    return {
      dump,
      series: dump.series.map((s, index) => ({ index, series: s, ...classifyRestoreSeries(s, live) })),
    };
  }, []);

  const runRestore = useCallback(
    async (plan: RestorePlan, selected: number[]): Promise<RestoreReport> => {
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const chosen = new Set(selected);
      const report: RestoreReport = {
        inserted: 0, skipped: 0, missing: 0, blocked: 0, unresolvedSources: 0, lastCompleted: -1,
      };
      try {
        const sourceIds = await getSourceIdMap();
        const writable = plan.series.filter((s) => chosen.has(s.index));
        const totalRows = writable.reduce((n, s) => n + (s.status === 'ok' ? s.series.rows.length : 0), 0);
        let doneRows = 0;

        for (const entry of writable) {
          if (entry.status === 'missing') { report.missing += 1; continue; }
          if (entry.status === 'blocked') { report.blocked += 1; continue; }

          const s = entry.series;
          const numId = s.kind === 'orphan' ? s.dbId : await resolveDpNumericId(s.id);
          if (numId == null || Number.isNaN(numId)) { report.missing += 1; continue; }

          setProgress({ phase: 'writing', done: doneRows, total: totalRows });
          const res = await insertDpValuesBatch(
            s.table, s.type, numId, s.rows, sourceIds,
            (done) => setProgress({ phase: 'writing', done: doneRows + done, total: totalRows }),
            ctrl.signal,
          );
          report.inserted += res.inserted;
          report.skipped += res.skipped;
          report.unresolvedSources += res.unresolvedSources;
          report.lastCompleted = entry.index;
          doneRows += s.rows.length;
        }
        return report;
      } catch (err) {
        // Blocks written before the failure stay in place. INSERT IGNORE makes a
        // re-run with the same file safe, so the report names the position rather
        // than pretending to roll back.
        return { ...report, error: err instanceof Error ? err.message : String(err) };
      } finally {
        setProgress(null);
        abortRef.current = null;
      }
    },
    [],
  );

  return { progress, abort, exportNamed, exportAllTables, exportOrphan, exportRows, prepareRestore, runRestore };
}
