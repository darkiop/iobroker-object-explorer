import type { DeviceTemplate, TemplateState } from './deviceTemplates';
import { templateStateId, templateCommon } from './deviceTemplates';
import { isValidIdSegment } from './validation';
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
  // Trimmed, because selectedCreateItems trims too: a padded name would
  // otherwise miss the collision here and then be created under the id it
  // collides with.
  return parentId.trim() !== '' && existingIds.has(templateStateId(parentId, name.trim()));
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

/** Checks/unchecks the row for the given template state, addressed by its
 *  stable `source.name` — not its current (renamed) display name, since two
 *  rows can transiently share a display name (the `duplicate` case). */
export function setRowChecked(rows: TemplateRow[], sourceName: string, checked: boolean): TemplateRow[] {
  return rows.map((r) => (r.source.name === sourceName && !r.collision ? { ...r, checked } : r));
}

/** Neither a colliding nor an errored row can be created, so "All" never
 *  checks either — the same rule `revalidate` applies to a single row. */
export function setAllChecked(rows: TemplateRow[], checked: boolean): TemplateRow[] {
  return rows.map((r) => ({ ...r, checked: checked ? !r.collision && r.error === undefined : false }));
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
    // Validated as a single id *segment*, not against the real parent id: the
    // parent id is often half-typed while the user is still entering it, and
    // that must not make every row look invalid. `isValidIdSegment` also
    // rejects a dotted name, which would otherwise nest under the parent
    // instead of creating one flat state.
    if (r.name.trim() === '' || !isValidIdSegment(r.name)) {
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
    .map((r) => {
      // `isValidIdSegment` trims before testing, so a padded name passed
      // validation — the created object must not carry that padding.
      const name = r.name.trim();
      return {
        id: templateStateId(parentId, name),
        objectType: 'state' as const,
        common: templateCommon(r.source, name),
      };
    });
}
