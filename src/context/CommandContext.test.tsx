import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act, cleanup } from '@testing-library/react';
import { CommandProvider, useCommands, type Command } from './CommandContext';
import { useRegisterCommands } from '../hooks/useRegisterCommands';

afterEach(cleanup);

function Registrar({ cmds }: { cmds: Command[] }) {
  useRegisterCommands(cmds);
  return null;
}

function Readout() {
  const { commands, focusedPanel } = useCommands();
  return <div data-testid="out">{commands.map((c) => c.id).join(',')}|{focusedPanel}</div>;
}

function cmd(id: string, panelId?: 1 | 2, run = () => {}): Command {
  return { id, titleEn: id, titleDe: id, group: 'data', panelId, run };
}

describe('CommandContext', () => {
  it('exposes registered commands', () => {
    render(
      <CommandProvider>
        <Registrar cmds={[cmd('import'), cmd('export')]} />
        <Readout />
      </CommandProvider>
    );
    expect(screen.getByTestId('out').textContent).toContain('import,export');
  });

  it('unregisters commands when the registrar unmounts', () => {
    const { rerender } = render(
      <CommandProvider>
        <Registrar cmds={[cmd('import')]} />
        <Readout />
      </CommandProvider>
    );
    expect(screen.getByTestId('out').textContent).toContain('import');
    rerender(<CommandProvider><Readout /></CommandProvider>);
    expect(screen.getByTestId('out').textContent).not.toContain('import');
  });

  it('defaults the focused panel to 1', () => {
    render(<CommandProvider><Readout /></CommandProvider>);
    expect(screen.getByTestId('out').textContent).toContain('|1');
  });

  it('runs a global command regardless of focused panel', () => {
    const run = vi.fn();
    function Dispatcher() {
      const { commands, dispatch } = useCommands();
      return <button onClick={() => dispatch(commands[0])}>go</button>;
    }
    render(
      <CommandProvider>
        <Registrar cmds={[cmd('settings', undefined, run)]} />
        <Dispatcher />
      </CommandProvider>
    );
    act(() => { screen.getByText('go').click(); });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('runs only the focused panel copy of a panel-scoped command', () => {
    const runP1 = vi.fn();
    const runP2 = vi.fn();
    function Dispatcher() {
      const { commands, dispatch, setFocusedPanel } = useCommands();
      return (
        <>
          <button onClick={() => setFocusedPanel(2)}>focus2</button>
          <button onClick={() => dispatch(commands.find((c) => c.id === 'import')!)}>go</button>
        </>
      );
    }
    render(
      <CommandProvider>
        <Registrar cmds={[cmd('import', 1, runP1)]} />
        <Registrar cmds={[cmd('import', 2, runP2)]} />
        <Dispatcher />
      </CommandProvider>
    );
    act(() => { screen.getByText('focus2').click(); });
    act(() => { screen.getByText('go').click(); });
    expect(runP1).not.toHaveBeenCalled();
    expect(runP2).toHaveBeenCalledTimes(1);
  });

  it('deduplicates panel-scoped commands by id in the visible list', () => {
    render(
      <CommandProvider>
        <Registrar cmds={[cmd('import', 1)]} />
        <Registrar cmds={[cmd('import', 2)]} />
        <Readout />
      </CommandProvider>
    );
    const ids = screen.getByTestId('out').textContent!.split('|')[0].split(',');
    expect(ids.filter((i) => i === 'import')).toHaveLength(1);
  });

  it('omits hidden commands from the visible list but still finds them by id', () => {
    const run = vi.fn();
    function Trigger() {
      const { findCommand, dispatch } = useCommands();
      return <button onClick={() => dispatch(findCommand('reset-ls')!)}>reset</button>;
    }
    render(
      <CommandProvider>
        <Registrar cmds={[{ ...cmd('reset-ls'), hidden: true, run }]} />
        <Trigger />
        <Readout />
      </CommandProvider>
    );
    expect(screen.getByTestId('out').textContent).not.toContain('reset-ls');
    act(() => { screen.getByText('reset').click(); });
    expect(run).toHaveBeenCalledTimes(1);
  });
});
