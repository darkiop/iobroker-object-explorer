export type DropAction =
  | { type: 'alias' | 'move' | 'copy'; sourceId: string; targetPath: string };

const ALIAS_NAMESPACE = 'alias.0';

/**
 * Decides what a drag-and-drop of `sourceId` onto `targetPath` should do.
 * A non-alias source dropped onto the alias.0 namespace creates an alias
 * there; everything else (including an alias source, even onto alias.0)
 * moves or copies the datapoint per `mode`. Returns null for a no-op drop
 * (target is already the source's current parent folder).
 */
export function resolveDropAction(sourceId: string, targetPath: string, mode: 'move' | 'copy'): DropAction | null {
  const sourceIsAlias = sourceId.startsWith('alias.');
  const targetIsAliasNamespace = targetPath === ALIAS_NAMESPACE || targetPath.startsWith(`${ALIAS_NAMESPACE}.`);

  if (targetIsAliasNamespace && !sourceIsAlias) {
    return { type: 'alias', sourceId, targetPath };
  }

  const currentParent = sourceId.split('.').slice(0, -1).join('.');
  if (targetPath === currentParent) return null;

  return { type: mode, sourceId, targetPath };
}
