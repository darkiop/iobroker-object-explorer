export type SortKey = 'checkbox' | 'write' | 'alias' | 'id' | 'name' | 'room' | 'function' | 'type' | 'role' | 'value' | 'unit' | 'ack' | 'ts' | 'history' | 'custom' | 'smart' | 'scripts' | 'relevanz';
export type DateFormatSetting = 'de' | 'us' | 'iso';

export const ALL_COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'checkbox', label: 'Auswahl' },
  { key: 'id',      label: 'ID' },
  { key: 'name',    label: 'Name' },
  { key: 'write',   label: 'Schreibschutz' },
  { key: 'history', label: 'History' },
  { key: 'custom',  label: 'Custom' },
  { key: 'smart',   label: 'SmartName' },
  { key: 'alias',   label: 'Alias' },
  { key: 'scripts', label: 'Skripte' },
  { key: 'room',      label: 'Raum' },
  { key: 'function',  label: 'Funktion' },
  { key: 'type',    label: 'Typ' },
  { key: 'role',    label: 'Rolle' },
  { key: 'value',   label: 'Wert' },
  { key: 'unit',    label: 'Einheit' },
  { key: 'ack',     label: 'Ack' },
  { key: 'ts',      label: 'Letztes Update' },
];

/**
 * Order the header row and StateRow emit their cells in. Both render via a fixed
 * chain of `show(key) && <td>`, so the visual column order is this one — not the
 * order `visibleCols` happens to be stored in (the column picker appends newly
 * enabled columns at the end). Anything computing colSpans has to use this.
 */
export const COLUMN_RENDER_ORDER: SortKey[] = ALL_COLUMNS.map((c) => c.key);

export function getColumnLabel(key: SortKey, language: 'en' | 'de' = 'de'): string {
  const isEn = language === 'en';
  switch (key) {
    case 'checkbox': return isEn ? 'Selection' : 'Auswahl';
    case 'write': return isEn ? 'Read only' : 'Schreibschutz';
    case 'history': return 'History';
    case 'custom': return 'Custom';
    case 'smart': return 'SmartName';
    case 'scripts': return isEn ? 'Scripts' : 'Skripte';
    case 'alias': return 'Alias';
    case 'id': return 'ID';
    case 'name': return 'Name';
    case 'room': return isEn ? 'Room' : 'Raum';
    case 'function': return isEn ? 'Function' : 'Funktion';
    case 'role': return isEn ? 'Role' : 'Rolle';
    case 'value': return isEn ? 'Value' : 'Wert';
    case 'unit': return isEn ? 'Unit' : 'Einheit';
    case 'ack': return 'ACK';
    case 'ts': return isEn ? 'Last Update' : 'Letztes Update';
    case 'type': return isEn ? 'Type' : 'Typ';
    case 'relevanz': return isEn ? 'Relevance' : 'Relevanz';
    default: return key;
  }
}

export const DEFAULT_COLS: SortKey[] = ['checkbox', 'id', 'name', 'room', 'function', 'role', 'value', 'ts'];

/** Columns whose width is user-configurable (excludes fixed icon columns) */
export const CONFIGURABLE_WIDTH_COLS: SortKey[] = ['id', 'name', 'room', 'function', 'type', 'role', 'value', 'unit', 'ack', 'ts', 'relevanz'];

export const BUILTIN_DEFAULT_WIDTHS: Record<SortKey, number> = {
  checkbox: 28, write: 28, history: 28, custom: 28, smart: 28, scripts: 28, alias: 28,
  id: 350, name: 220, room: 110, function: 110, type: 70, role: 130, value: 100,
  unit: 70, ack: 85, ts: 155, relevanz: 100,
};

export const BUILTIN_MIN_WIDTHS: Partial<Record<SortKey, number>> = {
  id: 150, name: 120, room: 60, function: 60, type: 50, role: 60, value: 60, unit: 40, ack: 65, ts: 80,
};

export const BUILTIN_MAX_WIDTHS: Partial<Record<SortKey, number>> = {
  id: 1400, name: 900, room: 400, function: 400, type: 200, role: 450,
  value: 700, unit: 200, ack: 200, ts: 260, relevanz: 200,
};
