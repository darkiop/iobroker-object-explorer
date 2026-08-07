/**
 * Case-insensitive matching for `common.role`.
 *
 * ioBroker does not enforce lower case on `common.role` — the field is free text and an adapter
 * or a hand-edited object can carry any casing. Every role-driven UI decision therefore has to
 * compare case-insensitively, or an object with `"Switch"` silently loses its toggle while
 * `"switch"` keeps it (B-31). Matching is normalised at read time on purpose: rewriting the
 * stored role on save would be a silent data change and would leave existing objects broken.
 */

/** True when `role` is exactly `base` or a sub-role of it (`base.*`), ignoring case. */
export function roleMatches(role: string | null | undefined, base: string): boolean {
  if (!role) return false;
  const r = role.toLowerCase();
  return r === base || r.startsWith(base + '.');
}

/** The first segment of `role`, lower-cased — the key a role lookup table is indexed by. */
export function roleTop(role: string | null | undefined): string {
  if (!role) return '';
  return role.toLowerCase().split('.')[0];
}
