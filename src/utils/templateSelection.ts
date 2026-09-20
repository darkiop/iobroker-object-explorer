import type { DeviceTemplate, TemplateState } from './deviceTemplates';
import { templateStateId, templateCommon } from './deviceTemplates';
import { isValidIoBrokerId } from './validation';
import type { IoBrokerObjectCommon } from '../types/iobroker';

/** One line in the device template picker. */
export interface TemplateRow {
  /** Current last ID segment — starts as `source.name` and is inline-editable. */
  name: string;
  source: TemplateState;
  checked: boolean;
  /** The target id already exists; the row is force-unchecked. */
  collision: boolean;
  error?: 'invalid' | 'duplicate';
}

/** What `useCreateObjectsMany` consumes. Mirrors CreateManyItem there. */
export interface TemplateCreateItem {
  id: string;
  objectType: 'state';
  common: Partial<IoBrokerObjectCommon>;
}

function collides(name: string, parentId: string, existingIds: Set<string>): boolean {
  return parentId.trim() !== '' && existingIds.has(templateStateId(parentId, name));
}

/**
 * Rows for a freshly picked template, with the required states checked. Every
 * template in the catalog has at least one — the generator drops the ones that
 * do not, so there is no empty-selection case to guard here.
 */
export function initialSelection(
  template: DeviceTemplate,
  parentId: string,
  existingIds: Set<string>
): TemplateRow[] {
  return template.states.map((source) => {
    const collision = collides(source.name, parentId, existingIds);
    return { name: source.name, source, checked: source.required && !collision, collision };
  });
}

export function setRowChecked(rows: TemplateRow[], name: string, checked: boolean): TemplateRow[] {
  return rows.map((r) => (r.name === name && !r.collision ? { ...r, checked } : r));
}

export function setAllChecked(rows: TemplateRow[], checked: boolean): TemplateRow[] {
  return rows.map((r) => ({ ...r, checked: checked ? !r.collision : false }));
}

export function checkedCount(rows: TemplateRow[]): number {
  return rows.filter((r) => r.checked).length;
}

/** Renames the row whose `source.name` matches, then revalidates every row. */
export function renameRow(
  rows: TemplateRow[],
  sourceName: string,
  next: string,
  parentId: string,
  existingIds: Set<string>
): TemplateRow[] {
  const renamed = rows.map((r) => (r.source.name === sourceName ? { ...r, name: next } : r));
  return revalidate(renamed, parentId, existingIds);
}

/**
 * Recomputes `collision` and `error` for every row — called after a rename and
 * whenever the parent id changes. Keeps each row's `checked` flag except that a
 * colliding row is always unchecked.
 */
export function revalidate(
  rows: TemplateRow[],
  parentId: string,
  existingIds: Set<string>
): TemplateRow[] {
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.name, (counts.get(r.name) ?? 0) + 1);

  return rows.map((r) => {
    let error: TemplateRow['error'];
    if (r.name.trim() === '' || !isValidIoBrokerId(templateStateId('x.0.y', r.name))) {
      error = 'invalid';
    } else if ((counts.get(r.name) ?? 0) > 1) {
      error = 'duplicate';
    }
    const collision = error === undefined && collides(r.name, parentId, existingIds);
    return { ...r, error, collision, checked: r.checked && !collision };
  });
}

/** True while a checked row cannot be created as named. */
export function hasBlockingError(rows: TemplateRow[]): boolean {
  return rows.some((r) => r.checked && r.error !== undefined);
}

export function selectedCreateItems(rows: TemplateRow[], parentId: string): TemplateCreateItem[] {
  return rows
    .filter((r) => r.checked && r.error === undefined)
    .map((r) => ({
      id: templateStateId(parentId, r.name),
      objectType: 'state' as const,
      common: templateCommon(r.source, r.name),
    }));
}
