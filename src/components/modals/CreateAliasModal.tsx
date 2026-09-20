import { useState, useEffect, useRef, useMemo } from 'react';
import { X, Link2, ArrowRight } from 'lucide-react';
import { useCreateDatapoint, useRoomEnums, useFunctionEnums, useAllRoles, useAllUnits } from '../../hooks/useStates';
import type { IoBrokerObject } from '../../types/iobroker';
import Modal from '../ui/Modal';

interface Props {
  sourceId?: string;
  sourceObj: IoBrokerObject | undefined;
  existingIds: Set<string>;
  onClose: () => void;
  onCreated?: (aliasId: string) => void;
  language?: 'en' | 'de';
  initialAliasId?: string;
  /** Submits the auto-picked defaults immediately on mount, without ever
   *  rendering the form — used for the drag-and-drop entry point when
   *  `AppSettings.dragDropAutoConfirmAlias` is on. Falls back to rendering
   *  normally, pre-filled with the error, if validation or the create
   *  request itself fails. */
  autoConfirm?: boolean;
}

const ALIAS_PREFIX = 'alias.0.';

function suggestAliasSuffix(sourceId: string): string {
  const parts = sourceId.split('.');
  return parts.length > 2 ? parts.slice(2).join('.') : sourceId;
}

function getObjectName(obj: IoBrokerObject | undefined): string {
  if (!obj?.common?.name) return '';
  if (typeof obj.common.name === 'string') return obj.common.name;
  return obj.common.name.de || obj.common.name.en || Object.values(obj.common.name)[0] || '';
}


export default function CreateAliasModal({ sourceId = '', sourceObj, existingIds, onClose, onCreated, language = 'en', initialAliasId, autoConfirm = false }: Props) {
  const isEn = language === 'en';
  const freeSource = sourceId === '';
  const autoConfirmedRef = useRef(false);
  const [autoConfirmFailed, setAutoConfirmFailed] = useState(false);
  const [localSourceId, setLocalSourceId] = useState(sourceId);
  const [aliasId, setAliasId] = useState(() => {
    if (initialAliasId?.startsWith(ALIAS_PREFIX)) return initialAliasId.slice(ALIAS_PREFIX.length);
    return suggestAliasSuffix(sourceId);
  });
  const [name, setName] = useState(() => getObjectName(sourceObj));
  const [role, setRole] = useState(() => (sourceObj?.common?.role as string) ?? '');
  const [unit, setUnit] = useState(() => (sourceObj?.common?.unit as string) ?? '');
  const [roomEnumId, setRoomEnumId] = useState<string>(
    () => Object.keys(sourceObj?.enums ?? {}).find((id) => id.startsWith('enum.rooms.')) ?? ''
  );
  const [functionEnumId, setFunctionEnumId] = useState<string>(
    () => Object.keys(sourceObj?.enums ?? {}).find((id) => id.startsWith('enum.functions.')) ?? ''
  );
  const [aliasRead, setAliasRead] = useState('');
  const [aliasWrite, setAliasWrite] = useState('');
  const [sourceSuggestionsOpen, setSourceSuggestionsOpen] = useState(false);
  const [sourceActiveIndex, setSourceActiveIndex] = useState(-1);
  const [aliasSuggestionsOpen, setAliasSuggestionsOpen] = useState(false);
  const [aliasActiveIndex, setAliasActiveIndex] = useState(-1);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const create = useCreateDatapoint();
  const { data: roomEnums = [] } = useRoomEnums();
  const { data: functionEnums = [] } = useFunctionEnums();
  const { data: allRoles = [] } = useAllRoles();
  const { data: allUnits = [] } = useAllUnits();

  const srcCommon = sourceObj?.common;
  const srcType   = srcCommon?.type   ?? 'mixed';
  const srcRead   = srcCommon?.read   !== false;
  const srcWrite  = srcCommon?.write  !== false;
  const aliasIdsSorted = useMemo(
    () => [...existingIds].filter((id) => id.startsWith(ALIAS_PREFIX)).sort(),
    [existingIds]
  );
  const fullAliasId = ALIAS_PREFIX + aliasId;
  const filteredAliasSuggestions = aliasId.trim()
    ? aliasIdsSorted.filter((id) => id.toLowerCase().startsWith(fullAliasId.toLowerCase())).slice(0, 30)
    : aliasIdsSorted.slice(0, 30);
  const sourceIdsSorted = useMemo(
    () => [...existingIds].filter((id) => !id.startsWith('alias.0.')).sort(),
    [existingIds]
  );
  const filteredSourceSuggestions = localSourceId.trim()
    ? sourceIdsSorted.filter((id) => id.toLowerCase().includes(localSourceId.toLowerCase())).slice(0, 30)
    : [];

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    const len = el.value.length;
    const lastDot = el.value.lastIndexOf('.');
    el.setSelectionRange(lastDot >= 0 ? lastDot + 1 : 0, len);
  }, []);


  function validate(): string {
    const suffix = aliasId.trim();
    if (!suffix) return isEn ? 'Alias ID is required.' : 'Alias-ID ist erforderlich.';
    const id = ALIAS_PREFIX + suffix;
    if (existingIds.has(id)) return isEn ? `"${id}" already exists.` : `„${id}" existiert bereits.`;
    if (!name.trim()) return isEn ? 'Name is required.' : 'Name ist erforderlich.';
    return '';
  }

  function submitCreate(): void {
    const err = validate();
    if (err) {
      setError(err);
      if (autoConfirm) setAutoConfirmFailed(true);
      return;
    }

    create.mutate(
      {
        id: fullAliasId,
        roomEnumId: roomEnumId || null,
        functionEnumId: functionEnumId || null,
        common: {
          name: name.trim(),
          type: srcType as 'number' | 'string' | 'boolean' | 'mixed',
          role: role.trim() || undefined,
          unit: unit.trim() || undefined,
          read: srcRead,
          write: srcWrite,
          ...(srcCommon?.min !== undefined ? { min: srcCommon.min } : {}),
          ...(srcCommon?.max !== undefined ? { max: srcCommon.max } : {}),
          ...(srcCommon?.step !== undefined ? { step: srcCommon.step } : {}),
          ...(srcCommon?.states !== undefined ? { states: srcCommon.states } : {}),
          ...(srcCommon?.desc !== undefined ? { desc: srcCommon.desc } : {}),
          alias: {
            id: localSourceId,
            read: aliasRead.trim() || undefined,
            write: aliasWrite.trim() || undefined,
          },
        },
      },
      {
        onSuccess: () => {
          onCreated?.(fullAliasId);
          onClose();
        },
        onError: (err) => {
          setError(String(err));
          if (autoConfirm) setAutoConfirmFailed(true);
        },
      }
    );
  }

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    submitCreate();
  }

  // Runs once on mount for the drag-and-drop entry point: submits the
  // already-computed defaults immediately, no user interaction. The ref
  // guard survives React StrictMode's dev-only double effect invocation.
  // Falls through to the normal form (see submitCreate's failure paths)
  // if the defaults are invalid or the request itself fails.
  useEffect(() => {
    if (!autoConfirm || autoConfirmedRef.current) return;
    autoConfirmedRef.current = true;
    submitCreate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const labelCls = 'text-xs font-medium text-gray-500 dark:text-gray-400';
  const inputCls = 'px-2.5 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-400 dark:focus:ring-blue-500';

  // Auto-confirming: render nothing while the request is in flight or has
  // already succeeded (onClose unmounts this). Only surfaces the form if
  // submitCreate hit a validation or request error (autoConfirmFailed).
  if (autoConfirm && !autoConfirmFailed) return null;

  return (
    <Modal
      onClose={onClose}
      panelClassName="w-full max-w-2xl"
      titleId="create-alias-title"
    >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-700">
          <div className="flex items-center gap-2">
            <Link2 size={15} className="text-amber-500" />
            <h2 id="create-alias-title" className="text-sm font-semibold text-gray-800 dark:text-gray-100">{isEn ? 'Create alias' : 'Alias anlegen'}</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleCreate} className="px-5 py-4 flex flex-col gap-4">
          {/* Source → Alias visualization */}
          <div className="flex items-center gap-2 bg-gray-50 dark:bg-gray-800/60 rounded-lg px-3 py-2.5 text-xs">
            <div className="flex-1 min-w-0">
              <div className="text-gray-400 dark:text-gray-500 mb-0.5">{isEn ? 'Source' : 'Quelle'}</div>
              {freeSource ? (
                <div className="relative">
                  <input
                    type="text"
                    value={localSourceId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setLocalSourceId(val);
                      setSourceActiveIndex(-1);
                      setSourceSuggestionsOpen(true);
                      if (!aliasId || aliasId === suggestAliasSuffix(localSourceId)) {
                        setAliasId(suggestAliasSuffix(val));
                      }
                    }}
                    onFocus={() => setSourceSuggestionsOpen(true)}
                    onBlur={() => setTimeout(() => setSourceSuggestionsOpen(false), 150)}
                    onKeyDown={(e) => {
                      if (!sourceSuggestionsOpen || filteredSourceSuggestions.length === 0) return;
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setSourceActiveIndex((i) => Math.min(i + 1, filteredSourceSuggestions.length - 1));
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setSourceActiveIndex((i) => Math.max(i - 1, -1));
                      } else if (e.key === 'Enter' && sourceActiveIndex >= 0) {
                        e.preventDefault();
                        const picked = filteredSourceSuggestions[sourceActiveIndex];
                        setLocalSourceId(picked);
                        if (!aliasId || aliasId === suggestAliasSuffix(localSourceId)) setAliasId(suggestAliasSuffix(picked));
                        setSourceSuggestionsOpen(false);
                        setSourceActiveIndex(-1);
                      } else if (e.key === 'Escape') {
                        setSourceSuggestionsOpen(false);
                      }
                    }}
                    placeholder={isEn ? 'e.g. hm-rpc.0.ABC.STATE' : 'z.B. hm-rpc.0.ABC.STATE'}
                    className="w-full font-mono bg-transparent border-b border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 focus:outline-none focus:border-blue-400"
                  />
                  {sourceSuggestionsOpen && filteredSourceSuggestions.length > 0 && (
                    <ul className="absolute top-full left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded shadow-lg z-50 text-sm">
                      {filteredSourceSuggestions.map((suggestion, i) => (
                        <li
                          key={suggestion}
                          onMouseDown={() => {
                            setLocalSourceId(suggestion);
                            if (!aliasId || aliasId === suggestAliasSuffix(localSourceId)) setAliasId(suggestAliasSuffix(suggestion));
                            setSourceSuggestionsOpen(false);
                            setSourceActiveIndex(-1);
                          }}
                          onMouseEnter={() => setSourceActiveIndex(i)}
                          className={`px-2.5 py-1 cursor-pointer font-mono text-xs ${
                            i === sourceActiveIndex
                              ? 'bg-blue-600 text-white'
                              : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700'
                          }`}
                        >
                          {suggestion}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : (
                <div className="font-mono text-gray-700 dark:text-gray-300 truncate" title={localSourceId}>{localSourceId}</div>
              )}
            </div>
            <ArrowRight size={14} className="text-amber-400 shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="text-gray-400 dark:text-gray-500 mb-0.5">{isEn ? 'Alias' : 'Alias'}</div>
              <div className="font-mono text-amber-600 dark:text-amber-400 truncate" title={fullAliasId}>{aliasId ? fullAliasId : '—'}</div>
            </div>
          </div>

          {/* Source properties */}
          {srcCommon && (
            <div className="grid grid-cols-4 gap-1.5 bg-gray-50 dark:bg-gray-800/60 rounded-lg px-3 py-2">
              {[
                [isEn ? 'Type' : 'Typ', srcType],
                [isEn ? 'Read' : 'Lesen', srcRead ? (isEn ? 'yes' : 'ja') : (isEn ? 'no' : 'nein')],
                [isEn ? 'Write' : 'Schreiben', srcWrite ? (isEn ? 'yes' : 'ja') : (isEn ? 'no' : 'nein')],
              ].map(([label, val]) => (
                <div key={label}>
                  <div className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wide">{label}</div>
                  <div className="text-xs text-gray-600 dark:text-gray-300 font-mono">{val}</div>
                </div>
              ))}
            </div>
          )}

          {/* Alias ID */}
          <div className="flex flex-col gap-1 relative">
            <label className={labelCls}>{isEn ? 'Alias ID' : 'Alias-ID'} <span className="text-red-500">*</span></label>
            <div className={`${inputCls} flex items-center gap-0 p-0 overflow-hidden`}>
              <span className="px-2.5 py-1.5 font-mono text-sm text-gray-400 dark:text-gray-500 bg-gray-100 dark:bg-gray-700 border-r border-gray-300 dark:border-gray-600 select-none shrink-0">
                {ALIAS_PREFIX}
              </span>
              <input
                ref={inputRef}
                type="text"
                value={aliasId}
                onChange={(e) => { setAliasId(e.target.value); setError(''); setAliasActiveIndex(-1); setAliasSuggestionsOpen(true); }}
                onFocus={() => setAliasSuggestionsOpen(true)}
                onBlur={() => setTimeout(() => setAliasSuggestionsOpen(false), 150)}
                onKeyDown={(e) => {
                  if (!aliasSuggestionsOpen || filteredAliasSuggestions.length === 0) return;
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setAliasActiveIndex((i) => Math.min(i + 1, filteredAliasSuggestions.length - 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setAliasActiveIndex((i) => Math.max(i - 1, -1));
                  } else if (e.key === 'Enter' && aliasActiveIndex >= 0) {
                    e.preventDefault();
                    setAliasId(filteredAliasSuggestions[aliasActiveIndex].slice(ALIAS_PREFIX.length));
                    setAliasSuggestionsOpen(false);
                    setAliasActiveIndex(-1);
                  } else if (e.key === 'Escape') {
                    setAliasSuggestionsOpen(false);
                  }
                }}
                className="flex-1 px-2.5 py-1.5 font-mono text-sm bg-transparent focus:outline-none text-gray-800 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500"
                placeholder={isEn ? 'my.datapoint' : 'mein.datenpunkt'}
                spellCheck={false}
              />
            </div>
            {aliasSuggestionsOpen && filteredAliasSuggestions.length > 0 && (
              <ul className="absolute top-full left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded shadow-lg z-50 text-sm">
                {filteredAliasSuggestions.map((suggestion, i) => (
                  <li
                    key={suggestion}
                    onMouseDown={() => {
                      setAliasId(suggestion.slice(ALIAS_PREFIX.length));
                      setAliasSuggestionsOpen(false);
                      setAliasActiveIndex(-1);
                    }}
                    onMouseEnter={() => setAliasActiveIndex(i)}
                    className={`px-2.5 py-1 cursor-pointer font-mono text-xs ${
                      i === aliasActiveIndex
                        ? 'bg-blue-600 text-white'
                        : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700'
                    }`}
                  >
                    {suggestion}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Name */}
          <div className="flex flex-col gap-1">
            <label className={labelCls}>Name <span className="text-red-500">*</span></label>
            <input
              type="text"
              value={name}
              onChange={(e) => { setName(e.target.value); setError(''); }}
              className={inputCls}
              placeholder={isEn ? 'Display name' : 'Anzeigename'}
            />
          </div>

          {/* Role + Unit */}
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className={labelCls}>{isEn ? 'Role' : 'Rolle'}</label>
              <datalist id="create-alias-roles">
                {allRoles.map((r) => <option key={r} value={r} />)}
              </datalist>
              <input
                type="text"
                list="create-alias-roles"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className={`${inputCls} font-mono`}
                placeholder={isEn ? 'e.g. level.temperature' : 'z.B. level.temperature'}
                spellCheck={false}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className={labelCls}>{isEn ? 'Unit' : 'Einheit'}</label>
              <datalist id="create-alias-units">
                {allUnits.map((u) => <option key={u} value={u} />)}
              </datalist>
              <input
                type="text"
                list="create-alias-units"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className={`${inputCls} font-mono`}
                placeholder=""
                spellCheck={false}
              />
            </div>
          </div>

          {/* Room + Function */}
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className={labelCls}>{isEn ? 'Room' : 'Raum'}</label>
              <select
                value={roomEnumId}
                onChange={(e) => setRoomEnumId(e.target.value)}
                className={`${inputCls} w-full`}
              >
                <option value="">{isEn ? '— None —' : '— Kein Raum —'}</option>
                {roomEnums.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className={labelCls}>{isEn ? 'Function' : 'Funktion'}</label>
              <select
                value={functionEnumId}
                onChange={(e) => setFunctionEnumId(e.target.value)}
                className={`${inputCls} w-full`}
              >
                <option value="">{isEn ? '— None —' : '— Keine Funktion —'}</option>
                {functionEnums.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className={labelCls}>
              {isEn ? 'Read formula' : 'Lese-Formel'} (alias.read){' '}
              <span className="text-gray-400 dark:text-gray-500 font-normal">- {isEn ? 'optional' : 'optional'}</span>
            </label>
            <input
              type="text"
              value={aliasRead}
              onChange={(e) => { setAliasRead(e.target.value); setError(''); }}
              className={`${inputCls} font-mono`}
              placeholder="val / 10"
              spellCheck={false}
            />
            <p className="text-[11px] text-gray-400 dark:text-gray-500">
              {isEn ? 'JavaScript expression for read conversion. Variable:' : 'JavaScript-Ausdruck zur Konvertierung beim Lesen. Variable:'}{' '}
              <code className="font-mono bg-gray-100 dark:bg-gray-700 px-1 rounded">val</code>
            </p>
          </div>

          <div className="flex flex-col gap-1">
            <label className={labelCls}>
              {isEn ? 'Write formula' : 'Schreib-Formel'} (alias.write){' '}
              <span className="text-gray-400 dark:text-gray-500 font-normal">- {isEn ? 'optional' : 'optional'}</span>
            </label>
            <input
              type="text"
              value={aliasWrite}
              onChange={(e) => { setAliasWrite(e.target.value); setError(''); }}
              className={`${inputCls} font-mono`}
              placeholder="val * 10"
              spellCheck={false}
            />
            <p className="text-[11px] text-gray-400 dark:text-gray-500">
              {isEn ? 'JavaScript expression for write conversion. Variable:' : 'JavaScript-Ausdruck zur Konvertierung beim Schreiben. Variable:'}{' '}
              <code className="font-mono bg-gray-100 dark:bg-gray-700 px-1 rounded">val</code>
            </p>
          </div>

          {/* Error */}
          {error && (
            <p className="text-xs text-red-500 dark:text-red-400 bg-red-50 dark:bg-red-900/20 rounded px-3 py-2">
              {error}
            </p>
          )}

          {/* Buttons */}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
            >
              {isEn ? 'Cancel' : 'Abbrechen'}
            </button>
            <button
              type="submit"
              disabled={create.isPending}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded bg-amber-500 hover:bg-amber-600 text-white font-medium transition-colors disabled:opacity-50"
            >
              <Link2 size={13} />
              {create.isPending ? (isEn ? 'Creating...' : 'Erstelle...') : (isEn ? 'Create alias' : 'Alias anlegen')}
            </button>
          </div>
        </form>
    </Modal>
  );
}
