export const ID_SUGGEST_MIN_LEN = 2;
export const ID_SUGGEST_MAX = 20;

export const OBJECT_TYPES = ['state', 'channel', 'device', 'folder', 'enum', 'script', 'schedule', 'host', 'adapter', 'instance', 'meta', 'config', 'group', 'user'];

export interface Suggestion {
  display: string;
  insert: string;
  keepOpen?: boolean;
  autoSubmit?: boolean; // for ID suggestions: submit immediately on select
}

export type CommandDef = { prefix: string; label: string; color: string };
export const COMMANDS: CommandDef[] = [
  { prefix: 'room:',     label: 'room',  color: 'bg-sky-100 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300' },
  { prefix: 'function:', label: 'fn',    color: 'bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300' },
  { prefix: 'type:',     label: 'type',  color: 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300' },
  { prefix: 'role:',     label: 'role',  color: 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300' },
  { prefix: 'id:',       label: 'id',    color: 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300' },
  { prefix: 'name:',     label: 'name',  color: 'bg-teal-100 dark:bg-teal-900/40 text-teal-700 dark:text-teal-300' },
  { prefix: 'desc:',     label: 'desc',  color: 'bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300' },
];
export const ID_COLOR = 'bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-400';

export function cmdColor(insert: string): string {
  return COMMANDS.find((c) => insert.startsWith(c.prefix))?.color ?? ID_COLOR;
}
export function cmdLabel(insert: string): string {
  return COMMANDS.find((c) => insert.startsWith(c.prefix))?.label ?? 'id';
}

export function getTokenAtCursor(value: string, cursor: number): { token: string; start: number; end: number } {
  const before = value.slice(0, cursor);
  const start = before.lastIndexOf(' ') + 1;
  const after = value.slice(cursor);
  const endOffset = after.indexOf(' ');
  const end = endOffset === -1 ? value.length : cursor + endOffset;
  return { token: value.slice(start, end), start, end };
}

export function buildSuggestions(
  token: string,
  roomNames: string[],
  functionNames: string[],
  roleNames: string[],
  allObjectIds: string[],
  bareIdSuggest = true,
): Suggestion[] {
  const lower = token.toLowerCase();

  if (lower.startsWith('room:')) {
    const query = token.slice(5).toLowerCase();
    return roomNames.filter((n) => n.toLowerCase().includes(query))
      .map((n) => ({ display: n, insert: n.includes(' ') ? `room:"${n}"` : `room:${n}` }));
  }
  if (lower.startsWith('function:')) {
    const query = token.slice(9).toLowerCase();
    return functionNames.filter((n) => n.toLowerCase().includes(query))
      .map((n) => ({ display: n, insert: n.includes(' ') ? `function:"${n}"` : `function:${n}` }));
  }
  if (lower.startsWith('type:')) {
    const query = token.slice(5).toLowerCase();
    return OBJECT_TYPES.filter((t) => t.includes(query))
      .map((t) => ({ display: t, insert: `type:${t}` }));
  }
  if (lower.startsWith('role:')) {
    const query = token.slice(5).toLowerCase();
    return roleNames.filter((r) => r.toLowerCase().includes(query)).slice(0, 30)
      .map((r) => ({ display: r, insert: r.includes(' ') ? `role:"${r}"` : `role:${r}` }));
  }
  if (lower.startsWith('id:')) {
    const query = token.slice(3).toLowerCase();
    const startsWith: string[] = [];
    const contains: string[] = [];
    for (const id of allObjectIds) {
      const idLower = id.toLowerCase();
      if (idLower.startsWith(query)) startsWith.push(id);
      else if (query && idLower.includes(query)) contains.push(id);
      if (startsWith.length + contains.length >= ID_SUGGEST_MAX * 2) break;
    }
    return [...startsWith, ...contains].slice(0, ID_SUGGEST_MAX)
      .map((id) => ({ display: id, insert: `id:${id}`, autoSubmit: true }));
  }

  // Empty token (e.g. on focus) → show all filter prefixes
  if (lower.length === 0) {
    return COMMANDS.map((c) => ({ display: c.prefix, insert: c.prefix, keepOpen: true }));
  }

  // Keyword suggestions
  const kwSuggestions = COMMANDS
    .filter((c) => c.prefix.startsWith(lower))
    .map((c) => ({ display: c.prefix, insert: c.prefix, keepOpen: true }));
  if (kwSuggestions.length > 0) return kwSuggestions;

  // ID suggestions (only when no command keyword detected)
  if (bareIdSuggest && allObjectIds.length > 0 && lower.length >= ID_SUGGEST_MIN_LEN) {
    const startsWith: string[] = [];
    const contains: string[] = [];
    for (const id of allObjectIds) {
      const idLower = id.toLowerCase();
      if (idLower === lower) continue; // exact = no need to suggest
      if (idLower.startsWith(lower)) startsWith.push(id);
      else if (idLower.includes(lower)) contains.push(id);
      if (startsWith.length + contains.length >= ID_SUGGEST_MAX * 2) break;
    }
    return [...startsWith, ...contains].slice(0, ID_SUGGEST_MAX)
      .map((id) => ({ display: id, insert: id, autoSubmit: true }));
  }

  return [];
}
