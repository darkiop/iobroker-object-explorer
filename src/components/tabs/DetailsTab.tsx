import { useState } from 'react';
import type { ReactNode } from 'react';
import { Lock, ChevronDown, Check, Zap } from 'lucide-react';
import { formatTimestamp, formatValue } from '../../utils/format';
import type { IoBrokerObject, IoBrokerState } from '../../types/iobroker';
import { getRoleColor } from '../../utils/roleColor';
import { roleMatches } from '../../utils/roleMatch';
import { validateNumberRange } from '../../utils/validation';

const SELECT_CLS = 'w-full bg-gray-50/70 text-gray-700 text-sm rounded-md px-2.5 py-1.5 border border-gray-200 focus:border-gray-300 focus:outline-none focus:ring-1 focus:ring-gray-300/70 disabled:opacity-50 dark:bg-gray-800/70 dark:text-gray-200 dark:border-gray-700 dark:focus:border-gray-600 dark:focus:ring-gray-600/60 transition-colors';

const STATE_TYPES = ['number', 'string', 'boolean', 'array', 'object', 'mixed'] as const;

function getObjectName(common: { name: string | Record<string, string> } | undefined): string {
  if (!common?.name) return '';
  if (typeof common.name === 'string') return common.name;
  return common.name.de || common.name.en || Object.values(common.name)[0] || '';
}

function InlineInputRow({ label, value, onSave, isPending }: { label: string; value: string; onSave: (v: string) => void; isPending: boolean }) {
  // Reset the draft when the saved value changes underneath us. Adjusted during
  // render rather than in an effect: an effect would commit the stale draft
  // first and repaint, and setState in an effect cascades renders.
  const [draft, setDraft] = useState(value);
  const [seenValue, setSeenValue] = useState(value);
  if (value !== seenValue) { setSeenValue(value); setDraft(value); }
  return (
    <div className="flex gap-3 py-0.5 border-b border-gray-200 dark:border-gray-800 items-center">
      <span className="text-gray-400 dark:text-gray-500 text-xs w-32 shrink-0 uppercase tracking-wide">{label}</span>
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { if (draft !== value) onSave(draft); }}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); else if (e.key === 'Escape') setDraft(value); }}
        disabled={isPending}
        className={SELECT_CLS}
      />
    </div>
  );
}

function InlineNumberRow({ label, value, onSave, onClear, isPending }: { label: string; value: number | undefined; onSave: (v: number) => void; onClear: () => void; isPending: boolean }) {
  const [draft, setDraft] = useState(value !== undefined ? String(value) : '');
  const [seenValue, setSeenValue] = useState(value);
  if (value !== seenValue) { setSeenValue(value); setDraft(value !== undefined ? String(value) : ''); }
  function commit() {
    if (draft === '') { onClear(); return; }
    const n = parseFloat(draft);
    if (!isNaN(n) && n !== value) onSave(n);
  }
  return (
    <div className="flex gap-3 py-0.5 border-b border-gray-200 dark:border-gray-800 items-center">
      <span className="text-gray-400 dark:text-gray-500 text-xs w-32 shrink-0 uppercase tracking-wide">{label}</span>
      <input
        type="number"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); else if (e.key === 'Escape') setDraft(value !== undefined ? String(value) : ''); }}
        disabled={isPending}
        placeholder="—"
        className={SELECT_CLS + ' [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none'}
      />
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex gap-3 py-1 border-b border-gray-200 dark:border-gray-800">
      <span className="text-gray-400 dark:text-gray-500 text-xs w-32 shrink-0 uppercase tracking-wide flex items-center gap-1">
        <Lock size={9} className="shrink-0 opacity-50" />
        {label}
      </span>
      <span className="text-gray-800 dark:text-gray-200 text-sm break-all">{value}</span>
    </div>
  );
}

function SectionHeader({ label, first = false }: { label: string; first?: boolean }) {
  return (
    <div className={`flex items-center gap-2 ${first ? 'mb-1' : 'mt-3 mb-1'}`}>
      <span className="text-[10px] font-semibold uppercase tracking-widest text-gray-400 dark:text-gray-500 shrink-0">{label}</span>
      <div className="flex-1 h-px bg-gray-200 dark:bg-gray-700" />
    </div>
  );
}

function BooleanSelectControl({ val, onSet, isPending, disabled }: { val: unknown; onSet: (v: unknown) => void; isPending: boolean; disabled?: boolean }) {
  const draft = String(Boolean(val));
  return (
    <select
      value={draft}
      onChange={(e) => onSet(e.target.value === 'true')}
      disabled={isPending || disabled}
      className="bg-white text-gray-800 text-sm rounded px-2 py-0.5 border border-gray-300 focus:border-blue-500 focus:outline-none disabled:opacity-50 dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600"
    >
      <option value="true">true</option>
      <option value="false">false</option>
    </select>
  );
}

function ButtonControl({ onSet, isPending, disabled, language = 'en' }: { onSet: (v: unknown) => void; isPending: boolean; disabled?: boolean; language?: 'en' | 'de' }) {
  const isEn = language === 'en';
  return (
    <button
      onClick={() => onSet(true)}
      disabled={isPending || disabled}
      title={isEn ? 'Trigger' : 'Auslösen'}
      className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded disabled:opacity-50 transition-colors"
    >
      <Zap size={13} />
    </button>
  );
}

function NumberControl({ val, onSet, isPending, unit, min, max, language = 'en' }: { val: unknown; onSet: (v: unknown) => void; isPending: boolean; unit?: string; min?: number; max?: number; language?: 'en' | 'de' }) {
  const [draft, setDraft] = useState(String(val ?? ''));
  const [error, setError] = useState<string | null>(null);
  const [seenVal, setSeenVal] = useState(val);
  if (val !== seenVal) { setSeenVal(val); setDraft(String(val ?? '')); setError(null); }
  function commit() {
    const n = Number(draft);
    if (isNaN(n)) return;
    const rangeError = validateNumberRange(n, min, max, language);
    if (rangeError) { setError(rangeError); return; }
    setError(null);
    onSet(n);
  }
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center gap-1.5">
        <input type="number" min={min} max={max} value={draft} onChange={(e) => { setDraft(e.target.value); setError(null); }} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} onBlur={commit} disabled={isPending} className={`w-32 bg-white text-gray-800 text-sm rounded px-2 py-0.5 border ${error ? 'border-red-500' : 'border-gray-300'} focus:border-blue-500 focus:outline-none disabled:opacity-50 dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600`} />
        {unit && <span className="text-gray-500 dark:text-gray-400 text-sm">{unit}</span>}
      </div>
      {error && <span className="text-red-500 text-xs">{error}</span>}
    </div>
  );
}

function StringControl({ val, onSet, isPending, unit, language = 'en' }: { val: unknown; onSet: (v: unknown) => void; isPending: boolean; unit?: string; language?: 'en' | 'de' }) {
  const isEn = language === 'en';
  const [draft, setDraft] = useState(String(val ?? ''));
  const [seenVal, setSeenVal] = useState(val);
  if (val !== seenVal) { setSeenVal(val); setDraft(String(val ?? '')); }
  return (
    <div className="flex items-center gap-1.5 flex-1 min-w-0">
      <input type="text" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') onSet(draft); }} disabled={isPending} className="flex-1 min-w-0 bg-white text-gray-800 text-sm rounded px-2 py-0.5 border border-gray-300 focus:border-blue-500 focus:outline-none disabled:opacity-50 dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600" />
      <button onClick={() => onSet(draft)} disabled={isPending} className="text-green-500 hover:text-green-600 dark:text-green-400 disabled:opacity-50 shrink-0" title={isEn ? 'Send' : 'Senden'}><Check size={14} /></button>
      {unit && <span className="text-gray-500 dark:text-gray-400 text-sm shrink-0">{unit}</span>}
    </div>
  );
}

function ExpertControl({ val, onSet, isPending, unit, type, min, max, language = 'en' }: { val: unknown; onSet: (v: unknown) => void; isPending: boolean; unit?: string; type?: string; min?: number; max?: number; language?: 'en' | 'de' }) {
  const isEn = language === 'en';
  const [draft, setDraft] = useState(String(val ?? ''));
  const [error, setError] = useState<string | null>(null);
  const [seenVal, setSeenVal] = useState(val);
  if (val !== seenVal) { setSeenVal(val); setDraft(String(val ?? '')); setError(null); }
  function commit(raw: string) {
    if (type === 'boolean') onSet(raw === 'true');
    else if (type === 'number') {
      const n = Number(raw);
      if (isNaN(n)) return;
      const rangeError = validateNumberRange(n, min, max, language);
      if (rangeError) { setError(rangeError); return; }
      setError(null);
      onSet(n);
    }
    else onSet(raw);
  }
  if (type === 'boolean') {
    return (
      <div className="flex items-center gap-1.5">
        <select value={draft} onChange={(e) => { setDraft(e.target.value); commit(e.target.value); }} disabled={isPending} className="bg-white text-gray-800 text-sm rounded px-2 py-0.5 border border-gray-300 focus:border-blue-500 focus:outline-none disabled:opacity-50 dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600">
          <option value="true">true</option>
          <option value="false">false</option>
        </select>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center gap-1.5">
        <input type={type === 'number' ? 'number' : 'text'} min={type === 'number' ? min : undefined} max={type === 'number' ? max : undefined} value={draft} onChange={(e) => { setDraft(e.target.value); setError(null); }} onKeyDown={(e) => { if (e.key === 'Enter') commit(draft); }} disabled={isPending} className={`w-32 bg-white text-gray-800 text-sm rounded px-2 py-0.5 border ${error ? 'border-red-500' : 'border-gray-300'} focus:border-blue-500 focus:outline-none disabled:opacity-50 dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600`} />
        <button onClick={() => commit(draft)} disabled={isPending} className="text-green-500 hover:text-green-600 dark:text-green-400 disabled:opacity-50" title={isEn ? 'Send' : 'Senden'}><Check size={14} /></button>
        {unit && <span className="text-gray-500 dark:text-gray-400 text-sm">{unit}</span>}
      </div>
      {error && <span className="text-red-500 text-xs">{error}</span>}
    </div>
  );
}

// ── DetailsTab ─────────────────────────────────────────────────────────────

interface DetailsTabProps {
  id: string;
  obj: IoBrokerObject;
  language: 'en' | 'de';
  dateFormat: 'de' | 'us' | 'iso';
  expertMode: boolean;
  roomEnumId: string | null;
  fnEnumId: string | null;
  roles: string[];
  units: string[];
  roomEnums: Array<{ id: string; name: string }>;
  fnEnums: Array<{ id: string; name: string }>;
  state: IoBrokerState | undefined;
  extendPending: boolean;
  setValuePending: boolean;
  setRoomPending: boolean;
  setFunctionPending: boolean;
  onExtend: (common: Record<string, unknown>) => void;
  onSetValue: (val: unknown) => void;
  onSetRoom: (roomId: string | null) => void;
  onSetFunction: (fnId: string | null) => void;
}

export default function DetailsTab({
  id, obj, language, dateFormat, expertMode,
  roomEnumId, fnEnumId, roles, units, roomEnums, fnEnums,
  state, extendPending, setValuePending, setRoomPending, setFunctionPending,
  onExtend, onSetValue, onSetRoom, onSetFunction,
}: DetailsTabProps) {
  const isEn = language === 'en';
  const role = obj.common?.role ?? '';
  const type = obj.common?.type ?? '';
  const isWritable = obj.common?.write === true;
  const isButton = roleMatches(role, 'button');

  const [editValue, setEditValue] = useState(false);
  const [frozenVal, setFrozenVal] = useState<unknown>(undefined);

  // Selecting a different object drops any half-finished value edit.
  const [seenId, setSeenId] = useState(id);
  if (id !== seenId) { setSeenId(id); setEditValue(false); setFrozenVal(undefined); }

  function saveField(field: string, value: string) {
    onExtend({ [field]: value });
  }

  const selectDropdownCls = 'w-full appearance-none scheme-light dark:scheme-dark [&>option]:bg-white [&>option]:text-gray-900 dark:[&>option]:bg-gray-800 dark:[&>option]:text-gray-200 bg-gray-50/70 text-gray-700 text-sm rounded-md pl-2.5 pr-8 py-1.5 border border-gray-200 focus:border-gray-300 focus:outline-none focus:ring-1 focus:ring-gray-300/70 disabled:opacity-50 dark:bg-gray-800/70 dark:text-gray-200 dark:border-gray-700 dark:focus:border-gray-600 dark:focus:ring-gray-600/60 transition-colors';
  const labelCls = 'text-gray-400 dark:text-gray-500 text-xs w-32 shrink-0 uppercase tracking-wide';
  const rowCls = 'flex gap-3 py-0.5 border-b border-gray-200 dark:border-gray-800 items-center';

  return (
    <div className="px-4 py-3 overflow-y-auto flex-1 flex flex-col gap-1">

      {/* ── Live Value (top) ── */}
      {state && (
        <div className="flex flex-col mb-2">
          <SectionHeader label={isEn ? 'Live value' : 'Aktueller Wert'} first />
          <div className={rowCls + ' py-1'}>
            <span className={labelCls}>{isEn ? 'Value' : 'Wert'}</span>
            <div className="flex-1 flex items-center gap-2 min-w-0">
              {editValue ? (
                <>
                  {expertMode ? (
                    <ExpertControl val={frozenVal} onSet={onSetValue} isPending={setValuePending} unit={obj.common?.unit} type={type} min={obj.common?.min} max={obj.common?.max} language={language} />
                  ) : isButton ? (
                    <ButtonControl onSet={onSetValue} isPending={setValuePending} disabled={!isWritable} language={language} />
                  ) : isWritable && type === 'number' ? (
                    <NumberControl val={frozenVal} onSet={onSetValue} isPending={setValuePending} unit={obj.common?.unit} min={obj.common?.min} max={obj.common?.max} language={language} />
                  ) : isWritable && type === 'boolean' ? (
                    <BooleanSelectControl val={frozenVal} onSet={onSetValue} isPending={setValuePending} disabled={!isWritable} />
                  ) : isWritable && (type === 'string' || type === 'mixed') ? (
                    <StringControl val={frozenVal} onSet={onSetValue} isPending={setValuePending} unit={obj.common?.unit} language={language} />
                  ) : (
                    <span className="font-mono text-gray-400 dark:text-gray-500 text-sm">{isEn ? 'Read-only' : 'Schreibgeschützt'}</span>
                  )}
                  <button
                    onClick={() => setEditValue(false)}
                    className="shrink-0 text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                    title={isEn ? 'Cancel' : 'Abbrechen'}
                  >✕</button>
                </>
              ) : (
                <>
                  {roleMatches(role, 'url') && typeof state.val === 'string' && state.val.startsWith('http') ? (
                    <a href={state.val} target="_blank" rel="noopener noreferrer" className="font-mono font-bold text-blue-500 hover:text-blue-600 dark:text-blue-400 dark:hover:text-blue-300 underline break-all text-base">
                      {formatValue(state.val, true)}
                    </a>
                  ) : (
                    <span className="font-mono font-bold text-gray-900 dark:text-white text-base">
                      {formatValue(state.val, true)}
                      {obj.common?.unit && <span className="text-gray-500 dark:text-gray-400 ml-1 text-sm font-normal">{obj.common.unit}</span>}
                    </span>
                  )}
                  {(isWritable || expertMode || isButton) && (
                    <label className="inline-flex items-center gap-1.5 ml-2 cursor-pointer select-none shrink-0">
                      <input
                        type="checkbox"
                        onChange={() => { setFrozenVal(state.val); setEditValue(true); }}
                        className="sr-only peer"
                      />
                      <span className="w-3.5 h-3.5 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 flex items-center justify-center peer-focus:ring-1 peer-focus:ring-blue-400" />
                      <span className="text-xs text-gray-400 dark:text-gray-500">{isEn ? 'Set' : 'Setzen'}</span>
                    </label>
                  )}
                </>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-4">
            <DetailRow
              label="Acknowledged"
              value={<span className={state.ack ? 'text-green-500 dark:text-green-400' : 'text-yellow-500 dark:text-yellow-400'}>{state.ack ? (isEn ? 'Yes' : 'Ja') : (isEn ? 'No' : 'Nein')}</span>}
            />
            <DetailRow label={isEn ? 'Quality' : 'Qualität'} value={state.q} />
            <DetailRow label={isEn ? 'Timestamp' : 'Zeitstempel'} value={formatTimestamp(state.ts, dateFormat)} />
            <DetailRow label={isEn ? 'Last change' : 'Letzte Änderung'} value={formatTimestamp(state.lc, dateFormat)} />
            <DetailRow label={isEn ? 'From' : 'Von'} value={state.from || '—'} />
          </div>
          {state.c && <DetailRow label={isEn ? 'Comment' : 'Kommentar'} value={state.c} />}
        </div>
      )}

      {/* ── 2-column grid ── */}
      <div className="grid grid-cols-2 gap-x-5">

        {/* LEFT: Identity + Type & Role */}
        <div className="flex flex-col">

          {/* ── Identity ── */}
          <SectionHeader label={isEn ? 'Identity' : 'Identität'} first={!state} />
          <InlineInputRow label="Name" value={getObjectName(obj.common)} onSave={(v) => saveField('name', v)} isPending={extendPending} />
          <div className={rowCls}>
            <span className={labelCls + ' flex items-center gap-1'}>
              <Lock size={9} className="shrink-0 opacity-50" />
              {isEn ? 'Object type' : 'Objekttyp'}
            </span>
            <input readOnly value={obj.type} className={SELECT_CLS + ' cursor-default'} />
          </div>
          <InlineInputRow
            label={isEn ? 'Description' : 'Beschreibung'}
            value={typeof obj.common?.desc === 'string' ? obj.common.desc : obj.common?.desc ? JSON.stringify(obj.common.desc) : ''}
            onSave={(v) => saveField('desc', v)}
            isPending={extendPending}
          />

          {/* ── Type & Role ── */}
          <SectionHeader label={isEn ? 'Type & Role' : 'Typ & Rolle'} />
          <div className={rowCls}>
            <span className={labelCls}>{isEn ? 'Role' : 'Rolle'}</span>
            <div className="flex-1 relative">
              <select
                value={obj.common?.role || ''}
                onChange={(e) => saveField('role', e.target.value)}
                disabled={extendPending}
                className={`${selectDropdownCls} ${obj.common?.role ? getRoleColor(obj.common.role) : 'text-gray-700 dark:text-gray-200'}`}
              >
                <option value="">{isEn ? 'No role' : 'Keine Rolle'}</option>
                {roles.map((roleEntry) => (
                  <option key={roleEntry} value={roleEntry}>{roleEntry}</option>
                ))}
              </select>
              <ChevronDown size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-300 dark:text-gray-500" />
            </div>
          </div>
          {obj.type === 'state' && (
            <>
              <div className={rowCls}>
                <span className={labelCls}>{isEn ? 'Value type' : 'Werttyp'}</span>
                <div className="flex-1 relative">
                  <select
                    value={obj.common?.type || ''}
                    onChange={(e) => saveField('type', e.target.value)}
                    disabled={extendPending}
                    className={selectDropdownCls}
                  >
                    <option value="">{isEn ? 'No type' : 'Kein Typ'}</option>
                    {STATE_TYPES.map((stateType) => (
                      <option key={stateType} value={stateType}>{stateType}</option>
                    ))}
                  </select>
                  <ChevronDown size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-300 dark:text-gray-500" />
                </div>
              </div>
              <div className={rowCls}>
                <span className={labelCls}>{isEn ? 'Unit' : 'Einheit'}</span>
                <div className="flex-1 relative">
                  <select
                    value={obj.common?.unit || ''}
                    onChange={(e) => saveField('unit', e.target.value)}
                    disabled={extendPending}
                    className={selectDropdownCls}
                  >
                    <option value="">{isEn ? 'No unit' : 'Keine Einheit'}</option>
                    {units.map((unitEntry) => (
                      <option key={unitEntry} value={unitEntry}>{unitEntry}</option>
                    ))}
                  </select>
                  <ChevronDown size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-300 dark:text-gray-500" />
                </div>
              </div>
            </>
          )}
        </div>

        {/* RIGHT: Permissions & Range + Smart Home */}
        <div className="flex flex-col">

          {/* ── Permissions & Range (state only) ── */}
          {obj.type === 'state' && (
            <>
              <SectionHeader label={isEn ? 'Permissions & Range' : 'Berechtigungen & Bereich'} first={!state} />
              <div className={rowCls}>
                <span className={labelCls}>{isEn ? 'Read / Write' : 'Lesen / Schreiben'}</span>
                <div className="flex items-center gap-4 text-sm text-gray-700 dark:text-gray-200">
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={obj.common?.read !== false}
                      onChange={(e) => onExtend({ read: e.target.checked })}
                      disabled={extendPending}
                      className="sr-only peer"
                    />
                    <span className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                      obj.common?.read !== false ? 'bg-blue-600 border-blue-600' : 'bg-white border-gray-300 dark:bg-gray-700 dark:border-gray-600'
                    } ${extendPending ? 'opacity-50' : 'peer-focus:ring-1 peer-focus:ring-blue-400 dark:peer-focus:ring-blue-500'}`}>
                      {obj.common?.read !== false && <Check size={11} className="text-white" strokeWidth={3} />}
                    </span>
                    <span>{isEn ? 'Read' : 'Lesen'}</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={obj.common?.write === true}
                      onChange={(e) => onExtend({ write: e.target.checked })}
                      disabled={extendPending}
                      className="sr-only peer"
                    />
                    <span className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                      obj.common?.write === true ? 'bg-blue-600 border-blue-600' : 'bg-white border-gray-300 dark:bg-gray-700 dark:border-gray-600'
                    } ${extendPending ? 'opacity-50' : 'peer-focus:ring-1 peer-focus:ring-blue-400 dark:peer-focus:ring-blue-500'}`}>
                      {obj.common?.write === true && <Check size={11} className="text-white" strokeWidth={3} />}
                    </span>
                    <span>{isEn ? 'Write' : 'Schreiben'}</span>
                  </label>
                </div>
              </div>
              {type === 'number' && (
                <>
                  <InlineNumberRow label="Min" value={obj.common?.min} onSave={(v) => onExtend({ min: v })} onClear={() => onExtend({ min: undefined })} isPending={extendPending} />
                  <InlineNumberRow label="Max" value={obj.common?.max} onSave={(v) => onExtend({ max: v })} onClear={() => onExtend({ max: undefined })} isPending={extendPending} />
                  <InlineNumberRow label="Step" value={obj.common?.step} onSave={(v) => onExtend({ step: v })} onClear={() => onExtend({ step: undefined })} isPending={extendPending} />
                </>
              )}
            </>
          )}

          {/* ── Smart Home ── */}
          <SectionHeader label="Smart Home" first={obj.type !== 'state' && !state} />
          <div className={rowCls}>
            <span className={labelCls}>{isEn ? 'Room' : 'Raum'}</span>
            <div className="flex-1 relative">
              <select
                value={roomEnumId ?? ''}
                onChange={(e) => onSetRoom(e.target.value || null)}
                disabled={setRoomPending}
                className={selectDropdownCls}
              >
                <option value="">{isEn ? 'No room' : 'Kein Raum'}</option>
                {roomEnums.map((roomEntry) => (
                  <option key={roomEntry.id} value={roomEntry.id}>{roomEntry.name}</option>
                ))}
              </select>
              <ChevronDown size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-300 dark:text-gray-500" />
            </div>
          </div>
          <div className={rowCls}>
            <span className={labelCls}>{isEn ? 'Function' : 'Funktion'}</span>
            <div className="flex-1 relative">
              <select
                value={fnEnumId ?? ''}
                onChange={(e) => onSetFunction(e.target.value || null)}
                disabled={setFunctionPending}
                className={selectDropdownCls}
              >
                <option value="">{isEn ? 'No function' : 'Keine Funktion'}</option>
                {fnEnums.map((fnEntry) => (
                  <option key={fnEntry.id} value={fnEntry.id}>{fnEntry.name}</option>
                ))}
              </select>
              <ChevronDown size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-300 dark:text-gray-500" />
            </div>
          </div>

        </div>
      </div>{/* end grid */}

    </div>
  );
}
