import { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react';
import { X, Save, Wrench, Trash2, Copy, PenLine, FolderInput, Lock } from 'lucide-react';
import { usePutObject, useExtendObject, useStateDetail, useSetState, useAllRoles, useAllUnits, useDeleteObject, useAllObjects, useRoomEnums, useFunctionEnums, useUpdateRoomMembership, useUpdateFunctionMembership, useCustomSupportedInstances, useObjectFresh, useScriptUsages } from '../../hooks/useStates';
import { hasHistory } from '../../api/iobroker';
import DeleteConfirmDialog from '../modals/DeleteConfirmDialog';
import CopyDatapointModal from '../modals/CopyDatapointModal';
import RenameDatapointModal from '../modals/RenameDatapointModal';
import MoveDatapointModal from '../modals/MoveDatapointModal';
import type { IoBrokerObject, IoBrokerObjectCommon } from '../../types/iobroker';
import { useToast } from '../../context/ToastContext';
import { useAppSettingsContext } from '../../context/UIContext';
import { ColoredId } from '../../utils/coloredId';
import DetailsTab from '../tabs/DetailsTab';
const HistoryTab = lazy(() => import('../tabs/HistoryTab'));
import JsonTab from '../tabs/JsonTab';
import AliasTab from '../tabs/AliasTab';
import CustomTab from '../tabs/CustomTab';
import ScriptsTab from '../tabs/ScriptsTab';
import SmartNameTab, { initSmartNameDraft, smartNameDraftToValue, type SmartNameDraft } from '../tabs/SmartNameTab';

interface Props {
  id: string;
  obj: IoBrokerObject;
  onClose: () => void;
  onOpenHistory?: () => void;
  language?: 'en' | 'de';
  dateFormat?: 'de' | 'us' | 'iso';
  initialTab?: 'details' | 'history' | 'json' | 'alias' | 'custom' | 'scripts' | 'smartname';
  /** Called after a rename or move so the host can follow the object to its
   *  new id instead of closing. */
  onRelocated?: (newId: string) => void;
  /** Announces an open rename/move dialog to the host. The host's "object
   *  disappeared" guard has to stand down for that window: the old id leaves
   *  the object map before `onRelocated` fires (B-28). */
  onRelocateArmed?: (armed: boolean) => void;
  /** Mirrors the unsaved state of the four draft tabs to the host, which needs
   *  it to gate a selection change and a close request (Escape, the X button,
   *  the Cancel button — none of them prompt on their own; the host does). */
  onDirtyChange?: (dirty: boolean) => void;
}

type Tab = 'details' | 'history' | 'json' | 'alias' | 'custom' | 'scripts' | 'smartname';

// Tabs `handleSave` actually knows how to save. Details/History/Scripts have
// no draft of their own — the old full-screen dialog fell back to onClose()
// on Save for those, but that fallback was deliberately dropped, so without
// this the footer button just did nothing on those three tabs.
const SAVEABLE_TABS: ReadonlySet<Tab> = new Set(['json', 'alias', 'custom', 'smartname']);

export default function ObjectEditor({
  id, obj, onClose, onOpenHistory, language = 'en', dateFormat = 'de', initialTab,
  onRelocated, onRelocateArmed, onDirtyChange,
}: Props) {
  const isEn = language === 'en';
  const showToast = useToast();
  const { appSettings } = useAppSettingsContext();
  const adminBaseUrl = (() => {
    const raw = localStorage.getItem('ioBrokerHost') ?? window.__CONFIG__?.ioBrokerHost ?? '';
    const host = raw ? raw.split(':')[0] : window.location.hostname;
    return `http://${host}:${appSettings.adminPort}`;
  })();
  const [tab, setTab] = useState<Tab>(initialTab ?? 'details');
  const serializedObj = useMemo(() => JSON.stringify(obj, null, 2), [obj]);
  const [draft, setDraft] = useState(serializedObj);
  const [jsonError, setJsonError] = useState<string | null>(null);
  /** The object moved on while the JSON draft carried unsaved edits — saving
   *  now would push the stale snapshot over the newer object (B-23). */
  const [jsonStale, setJsonStale] = useState(false);
  const [expertMode, setExpertMode] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showCopy, setShowCopy] = useState(false);
  const [showRename, setShowRename] = useState(false);
  const [showMove, setShowMove] = useState(false);

  // Custom Settings tab state
  const [customDraftLoaded, setCustomDraftLoaded] = useState(false);
  const [customDraft, setCustomDraft] = useState<NonNullable<IoBrokerObjectCommon['custom']>>(
    () => obj.common.custom ?? {}
  );
  const [shownAdapters, setShownAdapters] = useState<Set<string>>(
    () => new Set(Object.keys(obj.common.custom ?? {}))
  );
  const [expandedAdapters, setExpandedAdapters] = useState<Set<string>>(() => new Set());
  const { data: freshObj, isFetching: customLoading } = useObjectFresh(id, tab === 'custom' && !customDraftLoaded);
  useEffect(() => {
    if (freshObj && !customDraftLoaded) {
      const custom = freshObj.common?.custom ?? {};
      setCustomDraft(custom);
      setShownAdapters(new Set(Object.keys(custom)));
      setExpandedAdapters(new Set());
      setCustomDraftLoaded(true);
    }
  }, [freshObj, customDraftLoaded]);

  // Alias tab state
  const [aliasSeparateIds, setAliasSeparateIds] = useState(() => typeof obj.common.alias?.id === 'object');
  const [aliasId, setAliasId] = useState(() => typeof obj.common.alias?.id === 'string' ? obj.common.alias.id : '');
  const [aliasReadId, setAliasReadId] = useState(() => typeof obj.common.alias?.id === 'object' ? (obj.common.alias.id.read ?? '') : '');
  const [aliasWriteId, setAliasWriteId] = useState(() => typeof obj.common.alias?.id === 'object' ? (obj.common.alias.id.write ?? '') : '');
  const [aliasRead, setAliasRead] = useState(obj.common.alias?.read ?? '');
  const [aliasWrite, setAliasWrite] = useState(obj.common.alias?.write ?? '');
  // SmartName tab state
  const [smartNameDraft, setSmartNameDraft] = useState<SmartNameDraft>(() => initSmartNameDraft(obj.common?.smartName));

  const [roomEnumId, setRoomEnumId] = useState<string | null>(() => {
    const hit = Object.keys(obj.enums ?? {}).find((enumId) => enumId.startsWith('enum.rooms.'));
    return hit ?? null;
  });
  const [fnEnumId, setFnEnumId] = useState<string | null>(() => {
    const hit = Object.keys(obj.enums ?? {}).find((enumId) => enumId.startsWith('enum.functions.'));
    return hit ?? null;
  });

  const putObject = usePutObject();
  const extend = useExtendObject();
  const { data: state } = useStateDetail(id);
  const setStateMutation = useSetState();
  const { data: roles } = useAllRoles();
  const { data: units } = useAllUnits();
  const { data: roomEnums = [] } = useRoomEnums();
  const { data: fnEnums = [] } = useFunctionEnums();
  const deleteObject = useDeleteObject();
  const updateRoom = useUpdateRoomMembership();
  const updateFn = useUpdateFunctionMembership();
  const { data: allObjects } = useAllObjects();
  const existingIds = useMemo(() => new Set(Object.keys(allObjects ?? {})), [allObjects]);
  const allStateIds = useMemo(
    () => Object.entries(allObjects ?? {}).filter(([, o]) => o?.type === 'state').map(([id]) => id).sort(),
    [allObjects],
  );
  const { data: customInstances = [] } = useCustomSupportedInstances();
  const { data: scriptUsages, isFetching: scriptsFetching, refetch: refetchScripts } = useScriptUsages(id, tab === 'scripts');

  const isWritable = obj.common?.write === true;

  useEffect(() => {
    const nextRoom = Object.keys(obj.enums ?? {}).find((enumId) => enumId.startsWith('enum.rooms.')) ?? null;
    const nextFn = Object.keys(obj.enums ?? {}).find((enumId) => enumId.startsWith('enum.functions.')) ?? null;
    setRoomEnumId(nextRoom);
    setFnEnumId(nextFn);
  }, [id, obj.enums]);

  // The JSON draft is seeded once at mount, and the editor is keyed by the
  // *shown id* — so it survives the object changing underneath it. Details-tab
  // edits save per field, which is exactly that case: `obj` came back from the
  // query cache while the textarea still held the pre-edit snapshot. Three
  // things followed from that (B-23): the JSON tab showed stale content, it
  // reported itself dirty although nobody had typed there (arming the discard
  // gate and blocking selection-following), and Save PUT the old snapshot back,
  // silently undoing the Details edit.
  //
  // Re-seeding only while the draft is untouched is what keeps this safe: the
  // ref holds the serialization the draft was seeded from, so "untouched" is
  // `draft === lastSeeded`. Keying the whole editor on a revision instead would
  // remount it and throw away every other tab's draft on each keystroke.
  const seededFromRef = useRef(serializedObj);
  // Saving from this tab changes the object too, and that change arrives here
  // the same way an external one does — the mutation patches the query cache,
  // `obj` comes back different, and the draft is by definition "touched". Left
  // to itself the effect below then warns the user about their own save. This
  // flag says "the next change is mine": adopt it and move on. It is set right
  // before the PUT rather than in its success handler so no ordering between
  // the cache patch and the callback can slip past it, and it is cleared by
  // whoever consumes it — the effect on the next object, or the next keystroke
  // if the save changed nothing at all.
  const savingOwnDraftRef = useRef(false);
  useEffect(() => {
    if (seededFromRef.current === serializedObj) return;
    const untouched = draft === seededFromRef.current || savingOwnDraftRef.current;
    savingOwnDraftRef.current = false;
    seededFromRef.current = serializedObj;
    if (untouched) setDraft(serializedObj);
    // Typed-in edits are never discarded silently. The draft stays, and the
    // banner in the JSON tab says the object moved on — the user decides
    // whether to keep typing or reload.
    else setJsonStale(true);
  }, [serializedObj, draft]);

  const isDirty = useMemo(() => {
    if (tab === 'json') return draft !== serializedObj;
    if (tab === 'alias') {
      const orig = obj.common.alias;
      if (aliasSeparateIds) {
        return aliasReadId !== (typeof orig?.id === 'object' ? (orig.id.read ?? '') : '')
          || aliasWriteId !== (typeof orig?.id === 'object' ? (orig.id.write ?? '') : '')
          || aliasRead !== (orig?.read ?? '')
          || aliasWrite !== (orig?.write ?? '');
      }
      return aliasId !== (typeof orig?.id === 'string' ? orig.id : '')
        || aliasRead !== (orig?.read ?? '')
        || aliasWrite !== (orig?.write ?? '');
    }
    if (tab === 'custom') {
      return JSON.stringify(customDraft) !== JSON.stringify(obj.common.custom ?? {});
    }
    if (tab === 'smartname') {
      const orig = obj.common?.smartName;
      const next = smartNameDraftToValue(smartNameDraft);
      return JSON.stringify(orig) !== JSON.stringify(next);
    }
    return false;
  }, [tab, draft, serializedObj, obj, aliasSeparateIds, aliasId, aliasReadId, aliasWriteId, aliasRead, aliasWrite, customDraft, smartNameDraft]);
  useEffect(() => { onDirtyChange?.(isDirty); }, [isDirty, onDirtyChange]);

  // Arm the host's relocation guard for as long as a rename or move dialog is
  // up. Disarming on close covers cancel and a failed rename; a successful one
  // disarms through `relocate()` itself, in the same batch as the id change
  // (B-28). Unmounting the editor mid-dialog clears it too.
  useEffect(() => {
    const armed = showRename || showMove;
    onRelocateArmed?.(armed);
    return armed ? () => onRelocateArmed?.(false) : undefined;
  }, [showRename, showMove, onRelocateArmed]);

  function handleExtend(common: Record<string, unknown>) {
    extend.mutate({ id, common });
  }

  function handleSetValue(val: unknown) {
    setStateMutation.mutate({ id, val });
  }

  function handleSaveJson() {
    let parsed: IoBrokerObject;
    try {
      parsed = JSON.parse(draft);
    } catch (e) {
      setJsonError((isEn ? 'Invalid JSON: ' : 'Ungültiges JSON: ') + (e instanceof Error ? e.message : String(e)));
      return;
    }
    setJsonError(null);
    savingOwnDraftRef.current = true;
    putObject.mutate({ id, obj: parsed }, {
      // What was saved is now what the object says, so the conflict the banner
      // warned about is resolved either way — the user chose to overwrite.
      onSuccess: () => { setJsonStale(false); showToast(isEn ? 'Saved' : 'Gespeichert', 'success'); },
      onError: (err) => {
        // Nothing was written, so the next object change is somebody else's
        // again.
        savingOwnDraftRef.current = false;
        setJsonError((isEn ? 'Save failed: ' : 'Speichern fehlgeschlagen: ') + String(err));
      },
    });
  }

  function handleSaveCustom() {
    putObject.mutate({ id, obj: { ...obj, common: { ...obj.common, custom: customDraft } } }, {
      onSuccess: () => showToast(isEn ? 'Saved' : 'Gespeichert', 'success'),
      onError: (err) => showToast((isEn ? 'Save failed: ' : 'Speichern fehlgeschlagen: ') + String(err), 'error'),
    });
  }

  function handleSaveAlias() {
    const newCommon = { ...obj.common };
    const formulas = {
      ...(aliasRead.trim() ? { read: aliasRead.trim() } : {}),
      ...(aliasWrite.trim() ? { write: aliasWrite.trim() } : {}),
    };
    if (aliasSeparateIds) {
      const rId = aliasReadId.trim();
      const wId = aliasWriteId.trim();
      if (rId || wId) {
        newCommon.alias = {
          id: { ...(rId ? { read: rId } : {}), ...(wId ? { write: wId } : {}) },
          ...formulas,
        };
      } else {
        delete newCommon.alias;
      }
    } else {
      const trimmedId = aliasId.trim();
      if (trimmedId) {
        newCommon.alias = { id: trimmedId, ...formulas };
      } else {
        delete newCommon.alias;
      }
    }
    putObject.mutate({ id, obj: { ...obj, common: newCommon } }, {
      onSuccess: () => showToast(isEn ? 'Saved' : 'Gespeichert', 'success'),
      onError: (err) => showToast((isEn ? 'Save failed: ' : 'Speichern fehlgeschlagen: ') + String(err), 'error'),
    });
  }

  function handleSaveSmartName() {
    const val = smartNameDraftToValue(smartNameDraft);
    const newCommon: IoBrokerObjectCommon = { ...obj.common };
    if (val === undefined) {
      delete (newCommon as unknown as Record<string, unknown>)['smartName'];
    } else {
      (newCommon as unknown as Record<string, unknown>)['smartName'] = val;
    }
    putObject.mutate({ id, obj: { ...obj, common: newCommon } }, {
      onSuccess: () => showToast(isEn ? 'Saved' : 'Gespeichert', 'success'),
      onError: (err) => showToast((isEn ? 'Save failed: ' : 'Speichern fehlgeschlagen: ') + String(err), 'error'),
    });
  }

  function handleSave() {
    if (tab === 'json') { handleSaveJson(); return; }
    if (tab === 'alias') { handleSaveAlias(); return; }
    if (tab === 'custom') { handleSaveCustom(); return; }
    if (tab === 'smartname') { handleSaveSmartName(); return; }
  }

  function handleSetRoom(nextRoomEnumId: string | null) {
    const oldRoomEnumId = roomEnumId;
    if (oldRoomEnumId === nextRoomEnumId) return;
    setRoomEnumId(nextRoomEnumId);
    updateRoom.mutate(
      { objectId: id, oldRoomEnumId, newRoomEnumId: nextRoomEnumId },
      { onError: () => setRoomEnumId(oldRoomEnumId) }
    );
  }

  function handleSetFunction(nextFnEnumId: string | null) {
    const oldFnEnumId = fnEnumId;
    if (oldFnEnumId === nextFnEnumId) return;
    setFnEnumId(nextFnEnumId);
    updateFn.mutate(
      { objectId: id, oldFnEnumId, newFnEnumId: nextFnEnumId },
      { onError: () => setFnEnumId(oldFnEnumId) }
    );
  }

  return (
    <>
      {showCopy && (
        <CopyDatapointModal
          sourceId={id}
          sourceObj={obj}
          existingIds={existingIds}
          language={language}
          onClose={() => setShowCopy(false)}
        />
      )}
      {showRename && (
        <RenameDatapointModal
          sourceId={id}
          sourceObj={obj}
          sourceState={state}
          existingIds={existingIds}
          language={language}
          onClose={() => setShowRename(false)}
          onRenamed={(newId: string) => { setShowRename(false); onRelocated?.(newId); }}
        />
      )}
      {showMove && (
        <MoveDatapointModal
          sourceId={id}
          sourceObj={obj}
          sourceState={state}
          existingIds={existingIds}
          language={language}
          onClose={() => setShowMove(false)}
          onMoved={(newId: string) => { setShowMove(false); onRelocated?.(newId); }}
        />
      )}
      {confirmDelete && (
        <DeleteConfirmDialog
          title={isEn ? 'Delete 1 datapoint' : '1 Datenpunkt löschen'}
          message={id}
          count={1}
          onConfirm={(permanent) => {
            deleteObject.mutate({ id, permanent }, {
              // The object is gone; there is nothing left to discard. Clear
              // the host's dirty flag first (a plain ref write, not a state
              // update, so it lands before onClose reads it) or the host's
              // own gate would mistake this delete for an unsaved draft and
              // prompt again instead of closing.
              onSuccess: () => { onDirtyChange?.(false); onClose(); },
            });
            setConfirmDelete(false);
          }}
          onCancel={() => setConfirmDelete(false)}
          language={language}
        />
      )}
      <div className="flex flex-col h-full min-h-0 min-w-0">
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-3 border-b border-gray-200 dark:border-gray-700 shrink-0">
            <span id="object-edit-title" className="font-semibold text-sm text-gray-700 dark:text-gray-200 truncate pr-4 flex items-center gap-1.5">
              {obj.common?.write === false && (
                <Lock size={13} className="text-red-500 dark:text-red-400 shrink-0" />
              )}
              {isEn ? 'Edit object:' : 'Objekt bearbeiten:'}{' '}
              <ColoredId id={id} className="font-mono text-xs" />
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {isWritable && (
                <button
                  onClick={() => setExpertMode((e) => !e)}
                  title={expertMode ? (isEn ? 'Disable expert mode' : 'Expertenmodus deaktivieren') : (isEn ? 'Expert mode' : 'Expertenmodus')}
                  className={`p-1.5 rounded-lg transition-colors ${
                    expertMode
                      ? 'text-orange-400 bg-orange-400/10 hover:bg-orange-400/20'
                      : 'text-gray-500 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-700'
                  }`}
                >
                  <Wrench size={15} />
                </button>
              )}
              {/* The only close affordance in the editor since B-35 removed the
                  drawer's duplicate — it carries the label the other one had. */}
              <button
                onClick={onClose}
                aria-label={isEn ? 'Close editor' : 'Editor schließen'}
                title={isEn ? 'Close editor' : 'Editor schließen'}
                className="p-1 rounded text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex border-b border-gray-200 dark:border-gray-700 shrink-0 px-5">
            {(['details', ...(hasHistory(obj) ? ['history'] : []), 'json', ...(id.startsWith('alias.') ? ['alias'] : []), 'custom', 'smartname', 'scripts'] as Tab[]).map((t) => (
              <button
                key={t}
                onClick={() => { setTab(t); setJsonError(null); }}
                className={`px-4 py-2 text-xs font-medium transition-colors border-b-2 -mb-px ${
                  tab === t
                    ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                    : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                }`}
              >
                {t === 'details' ? 'Details' : t === 'history' ? (isEn ? 'History' : 'Verlauf') : t === 'json' ? 'JSON' : t === 'alias' ? 'Alias' : t === 'custom' ? 'Custom' : t === 'smartname' ? 'SmartName' : (isEn ? 'Scripts' : 'Skripte')}
              </button>
            ))}
          </div>

          {/* Content */}
          <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
            {tab === 'details' && (
              <DetailsTab
                id={id}
                obj={obj}
                language={language}
                dateFormat={dateFormat}
                expertMode={expertMode}
                roomEnumId={roomEnumId}
                fnEnumId={fnEnumId}
                roles={roles ?? []}
                units={units ?? []}
                roomEnums={roomEnums}
                fnEnums={fnEnums}
                state={state}
                extendPending={extend.isPending}
                setValuePending={setStateMutation.isPending}
                setRoomPending={updateRoom.isPending}
                setFunctionPending={updateFn.isPending}
                onExtend={handleExtend}
                onSetValue={handleSetValue}
                onSetRoom={handleSetRoom}
                onSetFunction={handleSetFunction}
              />
            )}

            {tab === 'history' && (
              <Suspense fallback={null}>
                <HistoryTab
                  id={id}
                  obj={obj}
                  language={language}
                  dateFormat={dateFormat}
                  onOpenHistory={onOpenHistory}
                />
              </Suspense>
            )}

            {tab === 'json' && (
              <JsonTab
                draft={draft}
                jsonError={jsonError}
                onDraftChange={(v) => { setDraft(v); setJsonError(null); savingOwnDraftRef.current = false; }}
                stale={jsonStale}
                onReload={() => { setDraft(serializedObj); setJsonStale(false); setJsonError(null); }}
                language={language}
              />
            )}

            {tab === 'alias' && (
              <AliasTab
                obj={obj}
                language={language}
                allStateIds={allStateIds}
                aliasSeparateIds={aliasSeparateIds}
                setAliasSeparateIds={setAliasSeparateIds}
                aliasId={aliasId}
                setAliasId={setAliasId}
                aliasReadId={aliasReadId}
                setAliasReadId={setAliasReadId}
                aliasWriteId={aliasWriteId}
                setAliasWriteId={setAliasWriteId}
                aliasRead={aliasRead}
                setAliasRead={setAliasRead}
                aliasWrite={aliasWrite}
                setAliasWrite={setAliasWrite}
              />
            )}

            {tab === 'custom' && (
              <CustomTab
                language={language}
                customDraft={customDraft}
                setCustomDraft={setCustomDraft}
                shownAdapters={shownAdapters}
                setShownAdapters={setShownAdapters}
                expandedAdapters={expandedAdapters}
                setExpandedAdapters={setExpandedAdapters}
                customLoading={customLoading}
                customDraftLoaded={customDraftLoaded}
                customInstances={customInstances}
              />
            )}

            {tab === 'smartname' && (
              <SmartNameTab
                draft={smartNameDraft}
                setDraft={setSmartNameDraft}
                language={language}
              />
            )}

            {tab === 'scripts' && (
              <ScriptsTab
                id={id}
                language={language}
                adminBaseUrl={adminBaseUrl}
                scriptUsages={scriptUsages}
                scriptsFetching={scriptsFetching}
                refetchScripts={refetchScripts}
              />
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between gap-2 px-5 py-3 border-t border-gray-200 dark:border-gray-700 shrink-0">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded border border-red-300 dark:border-red-700/50 text-red-500 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                title={isEn ? 'Delete datapoint' : 'Datenpunkt löschen'}
              >
                <Trash2 size={12} />
                {isEn ? 'Delete' : 'Löschen'}
              </button>
              <button
                type="button"
                onClick={() => setShowCopy(true)}
                className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                title={isEn ? 'Copy datapoint' : 'Datenpunkt kopieren'}
              >
                <Copy size={12} />
                {isEn ? 'Copy' : 'Kopieren'}
              </button>
              <button
                type="button"
                onClick={() => setShowRename(true)}
                className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                title={isEn ? 'Rename datapoint' : 'Datenpunkt umbenennen'}
              >
                <PenLine size={12} />
                {isEn ? 'Rename' : 'Umbenennen'}
              </button>
              <button
                type="button"
                onClick={() => setShowMove(true)}
                className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                title={isEn ? 'Move datapoint' : 'Datenpunkt verschieben'}
              >
                <FolderInput size={12} />
                {isEn ? 'Move' : 'Verschieben'}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={onClose}
                className="px-4 py-1.5 text-sm rounded-lg border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
              >
                {isEn ? 'Cancel' : 'Abbrechen'}
              </button>
              <button
                onClick={handleSave}
                disabled={putObject.isPending || !SAVEABLE_TABS.has(tab)}
                className="flex items-center gap-1.5 px-4 py-1.5 text-sm rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium transition-colors disabled:opacity-50"
              >
                <Save size={14} />
                {putObject.isPending ? (isEn ? 'Saving…' : 'Speichern…') : (isEn ? 'Save' : 'Speichern')}
              </button>
            </div>
          </div>
      </div>
    </>
  );
}
