import { useContext, useEffect, useId, useRef } from 'react';
import { CommandRegistryContext, type Command } from '../context/CommandContext';

/**
 * Registers a set of commands for the lifetime of the calling component.
 * Callers may pass a fresh array each render — registration only re-runs when
 * the command ids or their panel changes, so unstable `run` closures are fine.
 */
export function useRegisterCommands(commands: Command[]) {
  const key = useId();
  const registry = useContext(CommandRegistryContext);
  const latest = useRef(commands);
  latest.current = commands;

  const signature = commands.map((c) => `${c.id}:${c.panelId ?? 'g'}`).join('|');

  useEffect(() => {
    if (!registry) return;
    registry.register(key, latest.current);
    return () => registry.unregister(key);
  }, [registry, key, signature]);
}
