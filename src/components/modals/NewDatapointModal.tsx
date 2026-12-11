import { useState, useRef, useEffect } from 'react';
import { X, FileText, Folder, Cpu, Layers, Hash, CaseSensitive, ToggleLeft, Shapes, Eye, Pencil, Brackets, File, FileJson, Box } from 'lucide-react';
import { useCreateDatapoint, useCreateObjectsMany, useAllRoles, useAllUnits } from '../../hooks/useStates';
import type { CreateManyItem } from '../../hooks/useObjectMutations';
import { isValidIoBrokerId } from '../../utils/validation';
import { getTypeColor } from '../../utils/typeColor';
import { useToast } from '../../context/ToastContext';
import DeviceTemplatePicker from './DeviceTemplatePicker';
import { DEVICE_TEMPLATES, DEVICE_TEMPLATES_BY_KEY } from '../../utils/deviceTemplates';
import type { TemplateRow } from '../../utils/templateSelection';
import { initialSelection, revalidate, selectedCreateItems, hasBlockingError } from '../../utils/templateSelection';
import Modal from '../ui/Modal';

const STATE_TYPES = ['array', 'boolean', 'file', 'json', 'mixed', 'number', 'object', 'string'] as const;
const OBJECT_TYPES = ['device', 'channel', 'state', 'folder'] as const;
const OBJECT_TYPE_ICONS: Record<typeof OBJECT_TYPES[number], typeof FileText> = {
  state: FileText, folder: Folder, device: Cpu, channel: Layers,
};
const OBJECT_TYPE_LABELS: Record<typeof OBJECT_TYPES[number], { en: string; de: string }> = {
  state:   { en: 'State',   de: 'State' },
  folder:  { en: 'Folder',  de: 'Ordner' },
  device:  { en: 'Device',  de: 'Gerät' },
  channel: { en: 'Channel', de: 'Kanal' },
};
// Matches the Type column's per-type color in the state list (getTypeColor).
// The bg/border tints aren't derivable from that text-only helper, so they're
// spelled out here as literal Tailwind classes (dynamic construction from the
// type name wouldn't survive Tailwind's content scan).
const OBJECT_TYPE_ACTIVE_BG: Record<typeof OBJECT_TYPES[number], string> = {
  device:  'bg-sky-500/15 border-sky-400 dark:border-sky-500',
  channel: 'bg-indigo-500/15 border-indigo-400 dark:border-indigo-500',
  folder:  'bg-yellow-500/15 border-yellow-400 dark:border-yellow-500',
  state:   'bg-blue-500/15 border-blue-400 dark:border-blue-500',
};
const STATE_TYPE_ICONS: Record<typeof STATE_TYPES[number], typeof Hash> = {
  array: Brackets, boolean: ToggleLeft, file: File, json: FileJson,
  mixed: Shapes, number: Hash, object: Box, string: CaseSensitive,
};

interface Props {
  onClose: () => void;
  existingIds: Set<string>;
  initialId?: string;
  language?: 'en' | 'de';
  allObjectIds?: Set<string>;
}

export default function NewDatapointModal({ onClose, existingIds, initialId = '', language = 'en', allObjectIds }: Props) {
  const isEn = language === 'en';
  const isAlias = initialId.startsWith('alias.');
  const [id, setId] = useState(initialId);
  const [name, setName] = useState('');
  const [objectType, setObjectType] = useState<typeof OBJECT_TYPES[number]>('state');
  const [stateType, setStateType] = useState<typeof STATE_TYPES[number]>('number');
  const [role, setRole] = useState('');
  const [unit, setUnit] = useState('');
  const [initialValue, setInitialValue] = useState('');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [read, setRead] = useState(true);
  const [write, setWrite] = useState(true);
  const [aliasTarget, setAliasTarget] = useState('');
  const [aliasSuggestionsOpen, setAliasSuggestionsOpen] = useState(false);
  const [aliasActiveIndex, setAliasActiveIndex] = useState(-1);
  const [roleSuggestionsOpen, setRoleSuggestionsOpen] = useState(false);
  const [unitSuggestionsOpen, setUnitSuggestionsOpen] = useState(false);
  const [idSuggestionsOpen, setIdSuggestionsOpen] = useState(false);
  const [idActiveIndex, setIdActiveIndex] = useState(-1);
  const [error, setError] = useState('');
  const [templateEnabled, setTemplateEnabled] = useState(false);
  const [templateKey, setTemplateKey] = useState(DEVICE_TEMPLATES[0].key);
  const [templateRows, setTemplateRows] = useState<TemplateRow[]>([]);
  const [report, setReport] = useState<{ created: string[]; failed: { id: string; message: string }[] } | null>(null);
  // Kept so a retry can reuse the original items — rebuilding them from the failed
  // ids alone would lose each one's objectType and common.
  const [lastBatch, setLastBatch] = useState<{ parent: CreateManyItem; children: CreateManyItem[] } | null>(null);

  const { data: roles = [] } = useAllRoles();
  const { data: units = [] } = useAllUnits();
  const createDatapoint = useCreateDatapoint();
  const createObjectsMany = useCreateObjectsMany();
  // A template batch is N sequential REST calls. Everything that could dismiss
  // the dialog or start a second run is gated on this, per the modal-shell rule
  // in CLAUDE.md.
  const batchPending = createObjectsMany.isPending;
  const showToast = useToast();
  const idRef = useRef<HTMLInputElement>(null);

  const templateApplies = templateEnabled && (objectType === 'device' || objectType === 'channel');

  const existingIdsSorted = useState(() => [...existingIds].sort())[0];
  const filteredIdSuggestions = id.trim()
    ? existingIdsSorted.filter((s) => s.toLowerCase().startsWith(id.toLowerCase())).slice(0, 30)
    : [];

  const nonAliasSorted = useState(() =>
    allObjectIds ? [...allObjectIds].filter((s) => !s.startsWith('alias.')).sort() : []
  )[0];
  const filteredAliasSuggestions = aliasTarget.trim()
    ? nonAliasSorted.filter((s) => s.toLowerCase().includes(aliasTarget.toLowerCase())).slice(0, 40)
    : [];

  useEffect(() => {
    idRef.current?.focus();
  }, []);

  // Rows for the template picker are adjusted in render, not in an effect —
  // React's documented pattern for "derive state from a prop/state change"
  // (https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes).
  // `rowsTemplateKey` / `rowsParentId` remember what the current `templateRows`
  // were last built for, so a change is detected and handled before this
  // render commits — no extra render/commit pass, unlike the effect version.
  const [rowsTemplateKey, setRowsTemplateKey] = useState<string | null>(null);
  const [rowsParentId, setRowsParentId] = useState(id);

  if (!templateApplies) {
    // Forget the tracked key while the template section is off (checkbox
    // unticked, or the object type left device/channel), so re-enabling it —
    // same template or not — always starts from a clean required-only
    // selection, the same as the old effect re-running on that transition.
    if (rowsTemplateKey !== null) setRowsTemplateKey(null);
  } else if (rowsTemplateKey !== templateKey) {
    // The template changed (or the section was just enabled): rebuild the
    // rows for it. This branch must win over the id-revalidation one below
    // when both changed in the same render — a fresh `initialSelection`
    // already accounts for the current id, so revalidating on top of it would
    // be redundant, not incorrect, but the ordering here is what guarantees
    // that rather than leaving it to chance.
    setRowsTemplateKey(templateKey);
    setRowsParentId(id);
    const template = DEVICE_TEMPLATES_BY_KEY.get(templateKey);
    setTemplateRows(template ? initialSelection(template, id.trim(), existingIds) : []);
  } else if (rowsParentId !== id) {
    // Only the id changed: revalidate collisions without discarding an
    // inline rename — never call initialSelection here, or a renamed row
    // would reset back to its template name on every keystroke.
    setRowsParentId(id);
    setTemplateRows((rows) => (rows.length ? revalidate(rows, id.trim(), existingIds) : rows));
  }

  const filteredRoles = role.trim()
    ? roles.filter((r) => r.toLowerCase().includes(role.toLowerCase()))
    : roles;
  const filteredUnits = unit.trim()
    ? units.filter((u) => u.toLowerCase().includes(unit.toLowerCase()))
    : units;

  function validate(): string {
    if (!id.trim()) return isEn ? 'ID is required.' : 'ID ist erforderlich.';
    if (!isValidIoBrokerId(id)) return isEn ? 'Invalid ID format. Use only letters, digits, underscores, hyphens and dots (e.g. javascript.0.myValue).' : 'Ungültiges ID-Format. Nur Buchstaben, Ziffern, Unterstriche, Bindestriche und Punkte erlaubt (z.B. javascript.0.meinWert).';
    if (existingIds.has(id.trim())) return isEn ? `Datapoint "${id.trim()}" already exists.` : `Datenpunkt "${id.trim()}" existiert bereits.`;
    if (!name.trim()) return isEn ? 'Name is required.' : 'Name ist erforderlich.';
    if (stateType === 'number' && min.trim() !== '' && max.trim() !== '') {
      const minNum = Number(min);
      const maxNum = Number(max);
      if (!Number.isFinite(minNum)) return isEn ? 'Min must be a number.' : 'Min muss eine Zahl sein.';
      if (!Number.isFinite(maxNum)) return isEn ? 'Max must be a number.' : 'Max muss eine Zahl sein.';
      if (minNum >= maxNum) return isEn ? 'Min must be less than Max.' : 'Min muss kleiner als Max sein.';
    }
    return '';
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const err = validate();
    if (err) { setError(err); return; }

    if (templateApplies) {
      // One-shot recompute against the current existingIds. The rows are not
      // rebuilt on that prop's identity (it is a fresh Set on most parent
      // renders), but realtimePatch pushes socket-delivered objects into it, so
      // a collision can appear while this dialog sits open. Revalidating here
      // means the submit decides on current data, and the user sees what
      // blocked it.
      const rows = revalidate(templateRows, id.trim(), existingIds);
      setTemplateRows(rows);
      // A collision only unchecks its row, it does not error. If one appeared
      // just now, silently creating the rest would drop a state the user had
      // selected without ever saying so — stop and let them see the marking.
      const lostToCollision = templateRows.filter(
        (before) => before.checked && rows.some((after) => after.source.name === before.source.name && after.collision)
      );
      if (lostToCollision.length > 0) {
        setError(isEn
          ? `Already exists in the meantime: ${lostToCollision.map((r) => r.name).join(', ')}. Review the marked states.`
          : `Existiert inzwischen bereits: ${lostToCollision.map((r) => r.name).join(', ')}. Markierte States prüfen.`);
        return;
      }
      if (hasBlockingError(rows)) {
        setError(isEn ? 'Fix the marked template states first.' : 'Markierte Vorlagen-States zuerst korrigieren.');
        return;
      }
      const children = selectedCreateItems(rows, id.trim());
      void runBatch(
        { id: id.trim(), objectType, common: { name: name.trim() } },
        children
      );
      return;
    }

    const aliasCommon = isAlias && aliasTarget.trim() ? { alias: { id: aliasTarget.trim() } } : {};
    createDatapoint.mutate(
      {
        id: id.trim(),
        objectType,
        common: objectType === 'state'
          ? {
              name: name.trim(),
              type: stateType,
              role: role.trim() || undefined,
              unit: stateType === 'boolean' ? undefined : (unit.trim() || undefined),
              min: stateType === 'number' && min.trim() !== '' ? Number(min) : undefined,
              max: stateType === 'number' && max.trim() !== '' ? Number(max) : undefined,
              read,
              write,
              ...aliasCommon,
            }
          : {
              name: name.trim(),
              ...aliasCommon,
            },
        initialValue: objectType === 'state' ? (initialValue.trim() || undefined) : undefined,
      },
      { onSuccess: onClose }
    );
  }

  // A failed parent is reported on its own; its children were never attempted,
  // so they are listed as skipped rather than as N copies of the same error.
  const parentFailedId = report && lastBatch && report.failed.some((f) => f.id === lastBatch.parent.id)
    ? lastBatch.parent.id
    : null;
  const reportFailures = report ? report.failed.filter((f) => parentFailedId === null || f.id === parentFailedId) : [];
  const reportSkipped = report && parentFailedId !== null ? report.failed.filter((f) => f.id !== parentFailedId) : [];

  async function runBatch(parent: CreateManyItem, children: CreateManyItem[]) {
    setLastBatch({ parent, children });
    const result = await createObjectsMany.mutateAsync({ parent, children });
    if (result.failed.length === 0) {
      showToast(
        isEn
          ? `Created ${parent.id} and ${children.length} state(s)`
          : `${parent.id} und ${children.length} State(s) angelegt`,
        'success'
      );
      onClose();
      return;
    }
    // Accumulate what exists on the server across retry rounds; only `failed`
    // describes the latest attempt. Replacing both would drop everything an
    // earlier round created from the user's view, and the "N of M" line with it.
    setReport((prev) => ({
      created: [...(prev?.created ?? []), ...result.created],
      failed: result.failed,
    }));
  }

  return (
    <Modal
      onClose={onClose}
      closeOnEscape={!batchPending}
      closeOnBackdrop={!batchPending}
      panelClassName="w-full max-w-[562px] h-[min(760px,92vh)] flex flex-col overflow-hidden"
      titleId="new-datapoint-title"
    >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-gray-700 shrink-0">
          <h2 id="new-datapoint-title" className="text-sm font-semibold text-gray-800 dark:text-gray-100">{isEn ? 'New datapoint' : 'Neuer Datenpunkt'}</h2>
          <button onClick={onClose} className="p-1 rounded text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700">
            <X size={16} />
          </button>
        </div>

        {report !== null ? (
          <div className="flex flex-col flex-1 min-h-0">
            <div className="px-5 py-4 flex-1 overflow-y-auto flex flex-col gap-2">
              <p className="text-xs text-amber-600 dark:text-amber-400">
                {isEn
                  ? `${report.created.length} of ${report.created.length + report.failed.length} objects created`
                  : `${report.created.length} von ${report.created.length + report.failed.length} Objekten angelegt`}
              </p>
              {report.created.map((cid) => (
                <div key={cid} className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
                  <span className="text-green-600 dark:text-green-400">✓</span>
                  <span className="truncate">{cid}</span>
                </div>
              ))}
              {reportFailures.map((f) => (
                <div key={f.id} className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
                  <span className="text-red-500">✗</span>
                  <span className="truncate">{f.id}</span>
                  <span className="ml-auto shrink-0 text-red-500">{f.message}</span>
                </div>
              ))}
              {/* Every child of a failed parent carries the same synthesised
                  sentence, so a 24-state template would repeat it 23 times.
                  One line plus the ids says the same thing. */}
              {reportSkipped.length > 0 && (
                <div className="flex flex-col gap-1 text-xs text-gray-500 dark:text-gray-400">
                  <span>
                    {isEn
                      ? `${reportSkipped.length} state(s) not attempted, because the parent failed:`
                      : `${reportSkipped.length} State(s) nicht versucht, weil das übergeordnete Objekt fehlschlug:`}
                  </span>
                  <span className="break-all">{reportSkipped.map((f) => f.id).join(', ')}</span>
                </div>
              )}
            </div>
            <div className="px-5 py-3 border-t border-gray-200 dark:border-gray-700 shrink-0 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!lastBatch) { onClose(); return; }
                  const failedIds = new Set(report.failed.map((f) => f.id));
                  const [first, ...rest] = [lastBatch.parent, ...lastBatch.children].filter((i) => failedIds.has(i.id));
                  if (!first) { onClose(); return; }
                  // The report is left standing rather than cleared: runBatch
                  // merges into it, so clearing here would discard what earlier
                  // rounds already created.
                  void runBatch(first, rest);
                }}
                disabled={batchPending}
                className="px-4 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {batchPending ? (isEn ? 'Retrying…' : 'Wird wiederholt…') : (isEn ? 'Retry' : 'Erneut versuchen')}
              </button>
              <button
                type="button"
                onClick={onClose}
                disabled={batchPending}
                className="px-4 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isEn ? 'Close' : 'Schließen'}
              </button>
            </div>
          </div>
        ) : (
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
        <div className="px-5 py-4 flex flex-col gap-3 flex-1 overflow-y-auto overflow-x-hidden">
          {/* Object type */}
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? 'Object type' : 'Objekttyp'}</span>
            <div className="grid grid-cols-4 gap-1.5">
              {OBJECT_TYPES.map((t) => {
                const Icon = OBJECT_TYPE_ICONS[t];
                const active = objectType === t;
                const activeText = t === 'state' ? 'text-blue-600 dark:text-blue-400' : getTypeColor(t);
                return (
                  <button
                    key={t}
                    type="button"
                    // Hand focus straight back to the ID field: picking a type
                    // is never the last thing anyone does in this dialog.
                    onClick={() => { setObjectType(t); idRef.current?.focus(); }}
                    aria-pressed={active}
                    className={`flex items-center justify-center gap-1.5 py-1.5 rounded border text-xs transition-colors ${
                      active
                        ? `${OBJECT_TYPE_ACTIVE_BG[t]} ${activeText}`
                        : 'bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'
                    }`}
                  >
                    <Icon size={14} />
                    <span>{isEn ? OBJECT_TYPE_LABELS[t].en : OBJECT_TYPE_LABELS[t].de}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ID */}
          <div className="flex flex-col gap-1 relative">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">ID <span className="text-red-500">*</span></span>
            <input
              ref={idRef}
              type="text"
              aria-label="ID"
              value={id}
              onChange={(e) => { setId(e.target.value); setError(''); setIdActiveIndex(-1); setIdSuggestionsOpen(true); }}
              onFocus={() => setIdSuggestionsOpen(true)}
              onBlur={() => setTimeout(() => setIdSuggestionsOpen(false), 150)}
              onKeyDown={(e) => {
                if (!idSuggestionsOpen || filteredIdSuggestions.length === 0) return;
                if (e.key === 'ArrowDown') { e.preventDefault(); setIdActiveIndex((i) => Math.min(i + 1, filteredIdSuggestions.length - 1)); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); setIdActiveIndex((i) => Math.max(i - 1, -1)); }
                else if (e.key === 'Enter' && idActiveIndex >= 0) { e.preventDefault(); setId(filteredIdSuggestions[idActiveIndex]); setIdSuggestionsOpen(false); setIdActiveIndex(-1); }
                else if (e.key === 'Escape') { setIdSuggestionsOpen(false); }
              }}
              placeholder={isEn ? 'e.g. javascript.0.myValue' : 'z.B. javascript.0.meinWert'}
              className="px-2.5 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-400 dark:focus:ring-blue-500 font-mono"
            />
            {idSuggestionsOpen && filteredIdSuggestions.length > 0 && (
              <ul className="absolute top-full left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded shadow-lg z-50 text-sm">
                {filteredIdSuggestions.map((s, i) => (
                  <li
                    key={s}
                    onMouseDown={() => { setId(s); setIdSuggestionsOpen(false); setIdActiveIndex(-1); }}
                    onMouseEnter={() => setIdActiveIndex(i)}
                    className={`px-2.5 py-1 cursor-pointer font-mono text-xs ${i === idActiveIndex ? 'bg-blue-600 text-white' : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700'}`}
                  >
                    {s}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Name */}
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">Name <span className="text-red-500">*</span></span>
            <input
              type="text"
              aria-label="Name"
              value={name}
              onChange={(e) => { setName(e.target.value); setError(''); }}
              placeholder={isEn ? 'Display name' : 'Anzeigename'}
              className="px-2.5 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-400 dark:focus:ring-blue-500"
            />
          </label>

          {(objectType === 'device' || objectType === 'channel') && (
            <div className="flex flex-col gap-2 p-2 rounded border border-gray-200 dark:border-gray-700">
              <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
                <input
                  type="checkbox"
                  checked={templateEnabled}
                  onChange={(e) => setTemplateEnabled(e.target.checked)}
                />
                {isEn ? 'Use device type template' : 'Gerätetyp-Vorlage verwenden'}
              </label>
              {templateApplies && (
                <DeviceTemplatePicker
                  templateKey={templateKey}
                  rows={templateRows}
                  parentId={id.trim()}
                  existingIds={existingIds}
                  language={language}
                  onTemplateChange={setTemplateKey}
                  onRowsChange={setTemplateRows}
                />
              )}
            </div>
          )}

          {templateApplies && id.trim() !== '' && selectedCreateItems(templateRows, id.trim()).length > 0 && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {isEn ? 'Creates' : 'Legt an'}: {selectedCreateItems(templateRows, id.trim()).map((i) => i.id).join(', ')}
            </p>
          )}

          {/* Alias target — only for alias.* IDs */}
          {isAlias && objectType === 'state' && (
            <div className="flex flex-col gap-1 relative">
              <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
                {isEn ? 'Alias target' : 'Alias-Ziel'} <span className="text-gray-400 font-normal">({isEn ? 'optional' : 'optional'})</span>
              </span>
              <input
                type="text"
                value={aliasTarget}
                onChange={(e) => { setAliasTarget(e.target.value); setAliasActiveIndex(-1); setAliasSuggestionsOpen(true); }}
                onFocus={() => setAliasSuggestionsOpen(true)}
                onBlur={() => setTimeout(() => setAliasSuggestionsOpen(false), 150)}
                onKeyDown={(e) => {
                  if (!aliasSuggestionsOpen || filteredAliasSuggestions.length === 0) return;
                  if (e.key === 'ArrowDown') { e.preventDefault(); setAliasActiveIndex((i) => Math.min(i + 1, filteredAliasSuggestions.length - 1)); }
                  else if (e.key === 'ArrowUp') { e.preventDefault(); setAliasActiveIndex((i) => Math.max(i - 1, -1)); }
                  else if (e.key === 'Enter' && aliasActiveIndex >= 0) { e.preventDefault(); setAliasTarget(filteredAliasSuggestions[aliasActiveIndex]); setAliasSuggestionsOpen(false); setAliasActiveIndex(-1); }
                  else if (e.key === 'Escape') setAliasSuggestionsOpen(false);
                }}
                placeholder={isEn ? 'e.g. hm-rpc.0.ABC123.1.TEMPERATURE' : 'z.B. hm-rpc.0.ABC123.1.TEMPERATUR'}
                className="px-2.5 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-400 dark:focus:ring-blue-500 font-mono"
              />
              {aliasSuggestionsOpen && filteredAliasSuggestions.length > 0 && (
                <ul className="absolute top-full left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded shadow-lg z-50 text-sm">
                  {filteredAliasSuggestions.map((s, i) => (
                    <li
                      key={s}
                      onMouseDown={() => { setAliasTarget(s); setAliasSuggestionsOpen(false); setAliasActiveIndex(-1); }}
                      onMouseEnter={() => setAliasActiveIndex(i)}
                      className={`px-2.5 py-1 cursor-pointer font-mono text-xs ${i === aliasActiveIndex ? 'bg-blue-600 text-white' : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700'}`}
                    >
                      {s}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {objectType === 'state' && (
            <>
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? 'State type' : 'State-Typ'}</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {STATE_TYPES.map((t) => {
                    const Icon = STATE_TYPE_ICONS[t];
                    const active = stateType === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setStateType(t)}
                        aria-pressed={active}
                        className={`flex items-center justify-center gap-1 py-1 rounded border text-[11px] transition-colors ${
                          active
                            ? 'bg-blue-500/15 border-blue-400 text-blue-600 dark:text-blue-400 dark:border-blue-500'
                            : 'bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'
                        }`}
                      >
                        <Icon size={12} />
                        <span>{t}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {stateType !== 'boolean' && (
                <div className="flex gap-3">
                  <label className="flex flex-col gap-1 flex-1 relative">
                    <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? 'Unit' : 'Einheit'}</span>
                    <input
                      type="text"
                      value={unit}
                      onChange={(e) => { setUnit(e.target.value); setUnitSuggestionsOpen(true); }}
                      onFocus={() => setUnitSuggestionsOpen(true)}
                      onBlur={() => setTimeout(() => setUnitSuggestionsOpen(false), 150)}
                      placeholder="°C, %, …"
                      className="px-2.5 py-1.5 h-[34px] text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-400 dark:focus:ring-blue-500"
                    />
                    {unitSuggestionsOpen && filteredUnits.length > 0 && (
                      <ul className="absolute top-full left-0 right-0 mt-1 max-h-36 overflow-y-auto bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded shadow-lg z-50 text-sm">
                        {filteredUnits.slice(0, 50).map((u) => (
                          <li
                            key={u}
                            onMouseDown={() => { setUnit(u); setUnitSuggestionsOpen(false); }}
                            className="px-2.5 py-1 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 font-mono text-xs"
                          >
                            {u}
                          </li>
                        ))}
                      </ul>
                    )}
                  </label>
                </div>
              )}

              {/* Rolle */}
              <label className="flex flex-col gap-1 relative">
                <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? 'Role' : 'Rolle'}</span>
                <input
                  type="text"
                  value={role}
                  onChange={(e) => { setRole(e.target.value); setRoleSuggestionsOpen(true); }}
                  onFocus={() => setRoleSuggestionsOpen(true)}
                  onBlur={() => setTimeout(() => setRoleSuggestionsOpen(false), 150)}
                  placeholder="value.temperature, switch, …"
                  className="px-2.5 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-400 dark:focus:ring-blue-500"
                />
                {roleSuggestionsOpen && filteredRoles.length > 0 && (
                  <ul className="absolute top-full left-0 right-0 mt-1 max-h-36 overflow-y-auto bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded shadow-lg z-50 text-sm">
                    {filteredRoles.slice(0, 50).map((r) => (
                      <li
                        key={r}
                        onMouseDown={() => { setRole(r); setRoleSuggestionsOpen(false); }}
                        className="px-2.5 py-1 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 font-mono text-xs"
                      >
                        {r}
                      </li>
                    ))}
                  </ul>
                )}
              </label>

              {/* Initial value + Min/Max (Min/Max only for state type number) */}
              <div className="flex gap-3">
                <label className="flex flex-col gap-1 flex-1 min-w-0">
                  <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{isEn ? 'Initial value' : 'Initialwert'} <span className="text-gray-400 font-normal">({isEn ? 'optional' : 'optional'})</span></span>
                  <input
                    type="text"
                    value={initialValue}
                    onChange={(e) => setInitialValue(e.target.value)}
                    placeholder="0"
                    className="px-2.5 py-1.5 h-[34px] text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-400 dark:focus:ring-blue-500"
                  />
                </label>
                {stateType === 'number' && (
                  <>
                    <label className="flex flex-col gap-1 flex-1 min-w-0">
                      <span className="text-xs font-medium text-gray-500 dark:text-gray-400">Min <span className="text-gray-400 font-normal">({isEn ? 'optional' : 'optional'})</span></span>
                      <input
                        type="number"
                        value={min}
                        onChange={(e) => setMin(e.target.value)}
                        placeholder="0"
                        className="px-2.5 py-1.5 h-[34px] text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-400 dark:focus:ring-blue-500"
                      />
                    </label>
                    <label className="flex flex-col gap-1 flex-1 min-w-0">
                      <span className="text-xs font-medium text-gray-500 dark:text-gray-400">Max <span className="text-gray-400 font-normal">({isEn ? 'optional' : 'optional'})</span></span>
                      <input
                        type="number"
                        value={max}
                        onChange={(e) => setMax(e.target.value)}
                        placeholder="100"
                        className="px-2.5 py-1.5 h-[34px] text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-blue-400 dark:focus:ring-blue-500"
                      />
                    </label>
                  </>
                )}
              </div>

              {/* Read / Write */}
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setRead(!read)}
                  aria-pressed={read}
                  title={isEn ? 'Readable' : 'Lesbar'}
                  className={`flex items-center gap-1 px-2 py-1 rounded border text-[11px] transition-colors ${
                    read
                      ? 'bg-blue-500/15 border-blue-400 text-blue-600 dark:text-blue-400 dark:border-blue-500'
                      : 'bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'
                  }`}
                >
                  <Eye size={12} />
                  {isEn ? 'Readable' : 'Lesbar'}
                </button>
                <button
                  type="button"
                  onClick={() => setWrite(!write)}
                  aria-pressed={write}
                  title={isEn ? 'Writable' : 'Schreibbar'}
                  className={`flex items-center gap-1 px-2 py-1 rounded border text-[11px] transition-colors ${
                    write
                      ? 'bg-blue-500/15 border-blue-400 text-blue-600 dark:text-blue-400 dark:border-blue-500'
                      : 'bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'
                  }`}
                >
                  <Pencil size={12} />
                  {isEn ? 'Writable' : 'Schreibbar'}
                </button>
              </div>
            </>
          )}
        </div>

          {/* Error + Footer */}
          <div className="px-5 py-3 border-t border-gray-200 dark:border-gray-700 shrink-0 flex flex-col gap-2">
            {error && (
              <p className="text-xs text-red-500 dark:text-red-400">{error}</p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
              >
                {isEn ? 'Cancel' : 'Abbrechen'}
              </button>
              <button
                type="submit"
                disabled={createDatapoint.isPending || batchPending}
                className="px-4 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {createDatapoint.isPending || batchPending ? (isEn ? 'Create…' : 'Anlegen…') : (isEn ? 'Create' : 'Anlegen')}
              </button>
            </div>
          </div>
        </form>
        )}
    </Modal>
  );
}
