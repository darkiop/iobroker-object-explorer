import { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import { X, Save, Wrench, Trash2, Copy, PenLine, FolderInput, Lock, AlertTriangle } from 'lucide-react';
import { usePutObject, useExtendObject, useStateDetail, useSetState, useAllRoles, useAllUnits, useDeleteObject, useAllObjects, useAliasMap, useRoomEnums, useFunctionEnums, useUpdateRoomMembership, useUpdateFunctionMembership, useCustomSupportedInstances, useObjectFresh, useScriptUsages } from '../../hooks/useStates';
import { hasHistory, findCustomReferences } from '../../api/iobroker';
import DeleteConfirmDialog from '../modals/DeleteConfirmDialog';
import CopyDatapointModal from '../modals/CopyDatapointModal';
import RenameDatapointModal from '../modals/RenameDatapointModal';
import MoveDatapointModal from '../modals/MoveDatapointModal';
import type { IoBrokerObject, IoBrokerObjectCommon } from '../../types/iobroker';
import { useToast } from '../../context/ToastContext';
import { useAppSettingsContext } from '../../context/UIContext';
import { useSelectionContext } from '../../context/SelectionContext';
import ModalTitle from '../ui/ModalTitle';
import DetailsTab from '../tabs/DetailsTab';
const HistoryTab = lazy(() => import('../tabs/HistoryTab'));
import JsonTab from '../tabs/JsonTab';
import AliasTab from '../tabs/AliasTab';
import CustomTab from '../tabs/CustomTab';
import UsageTab from '../tabs/UsageTab';
import SmartNameTab, { initSmartNameDraft, smartNameDraftToValue } from '../tabs/SmartNameTab';
import StatesTab from '../tabs/StatesTab';
import { useDerivedDraft } from './useDerivedDraft';
import { parseStates, statesToValue, validateStates } from '../../utils/commonStates';
import { getLocalizedName } from '../../utils/i18n';

interface Props {
  id: string;
  obj: IoBrokerObject;
  onClose: () => void;
  onOpenHistory?: () => void;
  language?: 'en' | 'de';
  dateFormat?: 'de' | 'us' | 'iso';
  initialTab?: 'details' | 'history' | 'json' | 'alias' | 'states' | 'custom' | 'usage' | 'smartname';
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

type Tab = 'details' | 'history' | 'json' | 'alias' | 'states' | 'custom' | 'usage' | 'smartname';

/** The alias tab's editable state, kept as one value so "was it touched?" has
 *  an answer — see `useDerivedDraft`. */
interface AliasDraft {
  separateIds: boolean;
  id: string;
  readId: string;
  writeId: string;
  read: string;
  write: string;
}

/** Structural comparison for the object-shaped drafts. They are small and flat;
 *  a serialize-and-compare is cheaper to read than a hand-rolled deep equal. */
const deepEqual = <T,>(a: T, b: T) => JSON.stringify(a) === JSON.stringify(b);

// Tabs `handleSave` actually knows how to save. Details/History/Usage have
// no draft of their own — the old full-screen dialog fell back to onClose()
// on Save for those, but that fallback was deliberately dropped, so without
// this the footer button just did nothing on those three tabs.
const SAVEABLE_TABS: ReadonlySet<Tab> = new Set(['json', 'alias', 'states', 'custom', 'smartname']);

export default function ObjectEditor({
  id, obj, onClose, onOpenHistory, language = 'en', dateFormat = 'de', initialTab,
  onRelocated, onRelocateArmed, onDirtyChange,
}: Props) {
  const isEn = language === 'en';
  const showToast = useToast();
  const { appSettings } = useAppSettingsContext();
  const { setSelectedId } = useSelectionContext();
  const adminBaseUrl = (() => {
    const raw = localStorage.getItem('ioBrokerHost') ?? window.__CONFIG__?.ioBrokerHost ?? '';
    const host = raw ? raw.split(':')[0] : window.location.hostname;
    return `http://${host}:${appSettings.adminPort}`;
  })();
  const [tab, setTab] = useState<Tab>(initialTab ?? 'details');
  const serializedObj = useMemo(() => JSON.stringify(obj, null, 2), [obj]);
  const json = useDerivedDraft(serializedObj);
  const draft = json.draft;
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [expertMode, setExpertMode] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showCopy, setShowCopy] = useState(false);
  const [showRename, setShowRename] = useState(false);
  const [showMove, setShowMove] = useState(false);

  // Custom Settings tab state. `common.custom` is stripped from the bulk object
  // list, so the tab pulls the object again on first open; from then on the
  // draft follows `obj` like the others.
  const [customDraftLoaded, setCustomDraftLoaded] = useState(false);
  const { data: freshObj, isFetching: customLoading } = useObjectFresh(id, tab === 'custom' && !customDraftLoaded);
  const customSource = useMemo<NonNullable<IoBrokerObjectCommon['custom']>>(
    () => (freshObj ?? obj).common?.custom ?? {},
    [freshObj, obj],
  );
  const custom = useDerivedDraft(customSource, deepEqual);
  const customDraft = custom.draft;
  const [shownAdapters, setShownAdapters] = useState<Set<string>>(
    () => new Set(Object.keys(obj.common.custom ?? {}))
  );
  const [expandedAdapters, setExpandedAdapters] = useState<Set<string>>(() => new Set());
  // The adapter list is what the fetched object says; the draft itself is
  // adopted by the hook above (it is untouched at this point — the tab has
  // just been opened for the first time). Runs during render, once, gated by
  // the same flag that used to gate the effect.
  if (freshObj && !customDraftLoaded) {
    setShownAdapters(new Set(Object.keys(freshObj.common?.custom ?? {})));
    setExpandedAdapters(new Set());
    setCustomDraftLoaded(true);
  }

  // Alias tab state. One draft object rather than six useStates, because the
  // whole point is to know whether *the alias* was touched — six independent
  // pieces cannot answer that. AliasTab keeps its field-per-prop shape; the
  // setters below just patch the one draft.
  const aliasSource = useMemo<AliasDraft>(() => {
    const alias = obj.common.alias;
    const separateIds = typeof alias?.id === 'object';
    return {
      separateIds,
      id: typeof alias?.id === 'string' ? alias.id : '',
      readId: separateIds ? (alias!.id as { read?: string }).read ?? '' : '',
      writeId: separateIds ? (alias!.id as { write?: string }).write ?? '' : '',
      read: alias?.read ?? '',
      write: alias?.write ?? '',
    };
  }, [obj.common.alias]);
  const aliasDraft = useDerivedDraft(aliasSource, deepEqual);
  const alias = aliasDraft.draft;
  const patchAlias = (patch: Partial<AliasDraft>) => aliasDraft.setDraft({ ...alias, ...patch });

  // SmartName tab state. Hoisted out of the dependency arrays below: an
  // optional-chained member expression as a dep is opaque to the compiler,
  // which then cannot prove the memoization is safe to keep.
  const rawSmartName = obj.common?.smartName;
  const smartNameSource = useMemo(() => initSmartNameDraft(rawSmartName), [rawSmartName]);
  const smartName = useDerivedDraft(smartNameSource, deepEqual);
  const smartNameDraft = smartName.draft;

  // States tab. `rawStates` and `commonType` are hoisted for the same reason
  // as `rawSmartName` above.
  const rawStates = obj.common?.states;
  const commonType = obj.common?.type;
  const statesSource = useMemo(() => parseStates(rawStates), [rawStates]);
  const states = useDerivedDraft(statesSource, deepEqual);
  const statesDraft = states.draft;
  const statesIssues = useMemo(
    () => validateStates(statesDraft, commonType),
    [statesDraft, commonType],
  );
  const statesHasErrors = statesIssues.some((issue) => issue.severity === 'error');
  const [statesRawInvalid, setStatesRawInvalid] = useState(false);
  const statesSaveBlocked = statesHasErrors || statesRawInvalid;
  // Only where ioBroker evaluates the map. Same shape of gate as the alias
  // tab's `id.startsWith('alias.')`.
  const showStatesTab = obj.type === 'state' && (commonType === 'number' || commonType === 'string');
  // The Details tab can change `common.type` under us, which can take the
  // States tab's own button out of the tab bar. Leaving `tab` on 'states'
  // would render a body nothing points at, so fall back to Details. Nothing
  // clears the draft itself, though — if the type flips back to number/string
  // the tab reappears showing whatever was pending, untouched.
  if (tab === 'states' && !showStatesTab) setTab('details');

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
  const { data: scriptUsages, isFetching: scriptsFetching, refetch: refetchScripts } = useScriptUsages(id, tab === 'usage');
  const { data: aliasMap } = useAliasMap();
  const aliasUsages = useMemo(() => aliasMap?.get(id) ?? [], [aliasMap, id]);
  // Gated like scriptUsages above — an O(n) scan over allObjects, so it only
  // runs while the Usage tab is actually open, not on every editor open.
  const customUsages = useMemo(
    () => (tab === 'usage' ? findCustomReferences(id, allObjects ?? {}) : []),
    [tab, id, allObjects],
  );

  const isWritable = obj.common?.write === true;

  // Trimmed so a desc of nothing but whitespace stays invisible.
  const desc = getLocalizedName(obj.common?.desc, language).trim();

  // Whichever draft the visible tab owns — the stale banner and its reload
  // button are shared, so they need to address the right one.
  const activeDraft =
    tab === 'json' ? json
    : tab === 'alias' ? aliasDraft
    : tab === 'states' ? states
    : tab === 'custom' ? custom
    : tab === 'smartname' ? smartName
    : null;

  // Follow the object's enum membership — a different id, or a room/function
  // change pushed in from a row edit or another client.
  const objEnums = obj.enums;
  const [seenEnums, setSeenEnums] = useState({ id, enums: objEnums });
  if (seenEnums.id !== id || seenEnums.enums !== objEnums) {
    setSeenEnums({ id, enums: objEnums });
    setRoomEnumId(Object.keys(objEnums ?? {}).find((enumId) => enumId.startsWith('enum.rooms.')) ?? null);
    setFnEnumId(Object.keys(objEnums ?? {}).find((enumId) => enumId.startsWith('enum.functions.')) ?? null);
  }


  // Each draft compares against what it was derived from, not against a
  // hand-rolled copy of that derivation — the alias branch used to restate the
  // whole shape of `common.alias` a second time and could drift from it.
  const isDirty = useMemo(() => {
    if (tab === 'json') return draft !== serializedObj;
    if (tab === 'alias') return !deepEqual(alias, aliasSource);
    if (tab === 'states') return !deepEqual(statesDraft, statesSource);
    if (tab === 'custom') return !deepEqual(customDraft, customSource);
    if (tab === 'smartname') {
      return !deepEqual(smartNameDraftToValue(smartNameDraft), rawSmartName);
    }
    return false;
  }, [tab, draft, serializedObj, alias, aliasSource, customDraft, customSource, rawSmartName, smartNameDraft, statesDraft, statesSource]);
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
    json.markOwnChange();
    putObject.mutate({ id, obj: parsed }, {
      onSuccess: () => showToast(isEn ? 'Saved' : 'Gespeichert', 'success'),
      onError: (err) => {
        // Nothing was written, so the next object change is somebody else's
        // again.
        json.cancelOwnChange();
        setJsonError((isEn ? 'Save failed: ' : 'Speichern fehlgeschlagen: ') + String(err));
      },
    });
  }

  function handleSaveCustom() {
    custom.markOwnChange();
    putObject.mutate({ id, obj: { ...obj, common: { ...obj.common, custom: customDraft } } }, {
      onSuccess: () => showToast(isEn ? 'Saved' : 'Gespeichert', 'success'),
      onError: (err) => {
        // Nothing was written, so the next object change is somebody else's
        // again (B-46).
        custom.cancelOwnChange();
        showToast((isEn ? 'Save failed: ' : 'Speichern fehlgeschlagen: ') + String(err), 'error');
      },
    });
  }

  function handleSaveAlias() {
    aliasDraft.markOwnChange();
    const newCommon = { ...obj.common };
    const formulas = {
      ...(alias.read.trim() ? { read: alias.read.trim() } : {}),
      ...(alias.write.trim() ? { write: alias.write.trim() } : {}),
    };
    if (alias.separateIds) {
      const rId = alias.readId.trim();
      const wId = alias.writeId.trim();
      if (rId || wId) {
        newCommon.alias = {
          id: { ...(rId ? { read: rId } : {}), ...(wId ? { write: wId } : {}) },
          ...formulas,
        };
      } else {
        delete newCommon.alias;
      }
    } else {
      const trimmedId = alias.id.trim();
      if (trimmedId) {
        newCommon.alias = { id: trimmedId, ...formulas };
      } else {
        delete newCommon.alias;
      }
    }
    putObject.mutate({ id, obj: { ...obj, common: newCommon } }, {
      onSuccess: () => showToast(isEn ? 'Saved' : 'Gespeichert', 'success'),
      onError: (err) => {
        // Nothing was written, so the next object change is somebody else's
        // again (B-46).
        aliasDraft.cancelOwnChange();
        showToast((isEn ? 'Save failed: ' : 'Speichern fehlgeschlagen: ') + String(err), 'error');
      },
    });
  }

  function handleSaveSmartName() {
    smartName.markOwnChange();
    const val = smartNameDraftToValue(smartNameDraft);
    const newCommon: IoBrokerObjectCommon = { ...obj.common };
    if (val === undefined) {
      delete (newCommon as unknown as Record<string, unknown>)['smartName'];
    } else {
      (newCommon as unknown as Record<string, unknown>)['smartName'] = val;
    }
    putObject.mutate({ id, obj: { ...obj, common: newCommon } }, {
      onSuccess: () => showToast(isEn ? 'Saved' : 'Gespeichert', 'success'),
      onError: (err) => {
        // Nothing was written, so the next object change is somebody else's
        // again (B-46).
        smartName.cancelOwnChange();
        showToast((isEn ? 'Save failed: ' : 'Speichern fehlgeschlagen: ') + String(err), 'error');
      },
    });
  }

  function handleSaveStates() {
    // The button is disabled in this state; this is the belt to that braces.
    if (statesSaveBlocked) return;
    states.markOwnChange();
    const value = statesToValue(statesDraft);
    const newCommon: IoBrokerObjectCommon = { ...obj.common };
    if (value === undefined) {
      delete newCommon.states;
    } else {
      newCommon.states = value;
    }
    // putObject, not extendObject: extend merges, so a removed key would
    // survive the write.
    putObject.mutate({ id, obj: { ...obj, common: newCommon } }, {
      onSuccess: () => showToast(isEn ? 'Saved' : 'Gespeichert', 'success'),
      onError: (err) => {
        // Nothing was written, so the next object change is somebody else's
        // again — without this, useDerivedDraft reads the still-armed flag as
        // "untouched" and a foreign change would silently overwrite the draft
        // instead of raising the stale banner.
        states.cancelOwnChange();
        showToast((isEn ? 'Save failed: ' : 'Speichern fehlgeschlagen: ') + String(err), 'error');
      },
    });
  }

  function handleSave() {
    if (tab === 'json') { handleSaveJson(); return; }
    if (tab === 'alias') { handleSaveAlias(); return; }
    if (tab === 'states') { handleSaveStates(); return; }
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
          <div className="px-5 py-3 border-b border-gray-200 dark:border-gray-700 shrink-0">
          <div className="flex items-center justify-between">
            <ModalTitle
              titleId="object-edit-title"
              icon={obj.common?.write === false
                ? <Lock size={13} className="text-red-500 dark:text-red-400 shrink-0" />
                : <PenLine size={15} className="text-blue-500 shrink-0" />}
              title={isEn ? 'Edit object:' : 'Objekt bearbeiten:'}
              id={id}
              className="pr-4"
            />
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

          {/* Description — the read-only rendering of `common.desc`, which the
              Details tab also offers as an editable field. Plain text with the
              line breaks kept, never HTML or markdown: the value comes from
              whatever adapter created the object. It sits inside the header
              block rather than in a band of its own, so it reads as a subtitle
              under the id instead of competing with the tab bar for a second
              separator. Capped in height so a long description still cannot
              push the tabs out of view. */}
          {desc && (
            <div
              data-testid="editor-desc"
              className="mt-1.5 text-[11px] leading-snug text-gray-400 dark:text-gray-500 whitespace-pre-wrap break-words max-h-20 overflow-y-auto"
            >
              {desc}
            </div>
          )}
          </div>

          {/* Tabs */}
          <div className="flex border-b border-gray-200 dark:border-gray-700 shrink-0 px-5">
            {(['details', ...(hasHistory(obj) ? ['history'] : []), 'json', ...(id.startsWith('alias.') ? ['alias'] : []), ...(showStatesTab ? ['states'] : []), 'custom', 'smartname', 'usage'] as Tab[]).map((t) => (
              <button
                key={t}
                onClick={() => { setTab(t); setJsonError(null); }}
                className={`px-4 py-2 text-xs font-medium transition-colors border-b-2 -mb-px ${
                  tab === t
                    ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                    : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                }`}
              >
                {t === 'details' ? 'Details' : t === 'history' ? (isEn ? 'History' : 'Verlauf') : t === 'json' ? 'JSON' : t === 'alias' ? 'Alias' : t === 'states' ? 'States' : t === 'custom' ? 'Custom' : t === 'smartname' ? 'SmartName' : (isEn ? 'Usage' : 'Verwendung')}
              </button>
            ))}
          </div>

          {/* Content */}
          <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
            {/* One banner for whichever draft tab is showing, rather than four
                copies inside the tabs: every one of them can go stale the same
                way — the object moved on while edits were pending (B-23/B-40). */}
            {activeDraft?.stale && (
              <div className="px-5 py-2 flex items-center gap-2 text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border-b border-amber-200 dark:border-amber-700/40 shrink-0">
                <AlertTriangle size={13} className="shrink-0" />
                <span className="flex-1">
                  {isEn
                    ? 'The object changed while you were editing. Saving overwrites that change.'
                    : 'Das Objekt hat sich während der Bearbeitung geändert. Speichern überschreibt diese Änderung.'}
                </span>
                <button
                  data-testid="draft-stale-reload"
                  onClick={() => { activeDraft.reload(); setJsonError(null); }}
                  className="px-2 py-0.5 rounded border border-amber-300 dark:border-amber-700/60 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors"
                >
                  {isEn ? 'Discard and reload' : 'Verwerfen und neu laden'}
                </button>
              </div>
            )}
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
                onDraftChange={(v) => { json.setDraft(v); setJsonError(null); }}
              />
            )}

            {tab === 'alias' && (
              <AliasTab
                obj={obj}
                language={language}
                allStateIds={allStateIds}
                aliasSeparateIds={alias.separateIds}
                setAliasSeparateIds={(v) => patchAlias({ separateIds: v })}
                aliasId={alias.id}
                setAliasId={(v) => patchAlias({ id: v })}
                aliasReadId={alias.readId}
                setAliasReadId={(v) => patchAlias({ readId: v })}
                aliasWriteId={alias.writeId}
                setAliasWriteId={(v) => patchAlias({ writeId: v })}
                aliasRead={alias.read}
                setAliasRead={(v) => patchAlias({ read: v })}
                aliasWrite={alias.write}
                setAliasWrite={(v) => patchAlias({ write: v })}
              />
            )}

            {tab === 'states' && (
              <StatesTab
                draft={statesDraft}
                setDraft={states.setDraft}
                issues={statesIssues}
                currentVal={state?.val}
                language={language}
                onRawInvalidChange={setStatesRawInvalid}
              />
            )}

            {tab === 'custom' && (
              <CustomTab
                language={language}
                customDraft={customDraft}
                setCustomDraft={custom.setDraft}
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
                setDraft={smartName.setDraft}
                language={language}
              />
            )}

            {tab === 'usage' && (
              <UsageTab
                language={language}
                adminBaseUrl={adminBaseUrl}
                scriptUsages={scriptUsages}
                scriptsFetching={scriptsFetching}
                refetchScripts={refetchScripts}
                aliasUsages={aliasUsages}
                customUsages={customUsages}
                onNavigateToAlias={setSelectedId}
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
                disabled={putObject.isPending || !SAVEABLE_TABS.has(tab) || (tab === 'states' && statesSaveBlocked)}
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
