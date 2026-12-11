import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react';
import type { LucideIcon } from 'lucide-react';

export type CommandGroup = 'create' | 'data' | 'analyze' | 'view' | 'nav' | 'settings';

export interface Command {
  /** Stable identifier. Panel-scoped commands share one id across panels. */
  id: string;
  titleEn: string;
  titleDe: string;
  group: CommandGroup;
  icon?: LucideIcon;
  /** Extra terms the matcher should consider, beyond the title. */
  keywords?: string[];
  run: () => void;
  /** Omit for global commands. Set for commands that act on one panel. */
  panelId?: 1 | 2;
  /** Dispatchable but never listed in the palette — used for destructive actions
   *  that other UI (e.g. the SettingsModal reset in Task 9) triggers directly. */
  hidden?: boolean;
}

interface CommandContextValue {
  /** Deduplicated by id — one entry per command, whichever panel registered it. */
  commands: Command[];
  focusedPanel: 1 | 2;
  setFocusedPanel: (panel: 1 | 2) => void;
  /** Runs the focused panel's copy of a panel-scoped command. */
  dispatch: (command: Command) => void;
  /** Finds a command by id, hidden ones included. */
  findCommand: (id: string) => Command | undefined;
}

const CommandContext = createContext<CommandContextValue | null>(null);

export function useCommands(): CommandContextValue {
  const ctx = useContext(CommandContext);
  if (!ctx) throw new Error('useCommands must be used inside CommandProvider');
  return ctx;
}

/** Internal — used by useRegisterCommands only. */
export const CommandRegistryContext = createContext<{
  register: (key: string, cmds: Command[]) => void;
  unregister: (key: string) => void;
} | null>(null);

export function CommandProvider({ children }: { children: ReactNode }) {
  const [registry, setRegistry] = useState<Record<string, Command[]>>({});
  const [focusedPanel, setFocusedPanel] = useState<1 | 2>(1);
  // `findCommand` and `dispatch` are stable callbacks that must see the current
  // registry without re-creating on every registration. Writing the ref in an
  // effect rather than during render keeps that indirection but leaves render
  // pure; both readers run from event handlers, i.e. after commit.
  const registryRef = useRef(registry);
  useEffect(() => {
    registryRef.current = registry;
  }, [registry]);

  const register = useCallback((key: string, cmds: Command[]) => {
    setRegistry((prev) => ({ ...prev, [key]: cmds }));
  }, []);

  const unregister = useCallback((key: string) => {
    setRegistry((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const all = useMemo(() => Object.values(registry).flat(), [registry]);

  const commands = useMemo(() => {
    const seen = new Set<string>();
    return all.filter((c) => {
      if (c.hidden) return false;
      if (seen.has(c.id)) return false;
      seen.add(c.id);
      return true;
    });
  }, [all]);

  /** Looks up any registered command including hidden ones — the only way to
   *  reach a `hidden: true` command, since `commands` omits them. */
  const findCommand = useCallback(
    (id: string) => Object.values(registryRef.current).flat().find((c) => c.id === id),
    []
  );

  const dispatch = useCallback((command: Command) => {
    if (command.panelId === undefined) {
      command.run();
      return;
    }
    const target = Object.values(registryRef.current)
      .flat()
      .find((c) => c.id === command.id && c.panelId === focusedPanel);
    (target ?? command).run();
  }, [focusedPanel]);

  const registryApi = useMemo(() => ({ register, unregister }), [register, unregister]);
  const value = useMemo(
    () => ({ commands, focusedPanel, setFocusedPanel, dispatch, findCommand }),
    [commands, focusedPanel, dispatch, findCommand]
  );

  return (
    <CommandRegistryContext.Provider value={registryApi}>
      <CommandContext.Provider value={value}>{children}</CommandContext.Provider>
    </CommandRegistryContext.Provider>
  );
}
