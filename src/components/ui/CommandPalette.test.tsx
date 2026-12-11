import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CommandPalette from './CommandPalette';
import { CommandProvider, type Command } from '../../context/CommandContext';
import { useRegisterCommands } from '../../hooks/useRegisterCommands';
import { __resetModalStack } from '../../hooks/useModalStack';

afterEach(() => { cleanup(); __resetModalStack(); });

function cmd(id: string, titleEn: string, run = () => {}): Command {
  return { id, titleEn, titleDe: titleEn, group: 'data', run };
}

// Hoisted rather than declared inside `Harness` — a component created during
// another component's render is a new type on every render, so React remounts
// it and the registration effect would re-run each time.
function Reg({ cmds }: { cmds: Command[] }) { useRegisterCommands(cmds); return null; }

function Harness({ cmds, onClose, ids = [], rooms = [], onApplyPattern }: { cmds: Command[]; onClose?: () => void; ids?: string[]; rooms?: string[]; onApplyPattern?: (p: string) => void }) {
  return (
    <CommandProvider>
      <Reg cmds={cmds} />
      <CommandPalette
        onClose={onClose ?? (() => {})}
        language="en"
        allObjectIds={ids}
        onNavigateTo={() => {}}
        onApplyPattern={onApplyPattern ?? (() => {})}
        roomNames={rooms}
        functionNames={[]}
        roleNames={[]}
      />
    </CommandProvider>
  );
}

describe('CommandPalette', () => {
  it('lists all commands when the query is empty', () => {
    render(<Harness cmds={[cmd('a', 'Import'), cmd('b', 'Export')]} />);
    expect(screen.getByText('Import')).toBeTruthy();
    expect(screen.getByText('Export')).toBeTruthy();
  });

  it('filters commands as the user types', async () => {
    const user = userEvent.setup();
    render(<Harness cmds={[cmd('a', 'Import'), cmd('b', 'Export')]} />);
    await user.keyboard('imp');
    expect(screen.getByText('Import')).toBeTruthy();
    expect(screen.queryByText('Export')).toBeNull();
  });

  it('runs the highlighted command on Enter and closes', async () => {
    const user = userEvent.setup();
    const run = vi.fn();
    const onClose = vi.fn();
    render(<Harness cmds={[cmd('a', 'Import', run)]} onClose={onClose} />);
    await user.keyboard('{Enter}');
    expect(run).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('moves the highlight with ArrowDown', async () => {
    const user = userEvent.setup();
    const first = vi.fn();
    const second = vi.fn();
    render(<Harness cmds={[cmd('a', 'Alpha', first), cmd('b', 'Beta', second)]} />);
    await user.keyboard('{ArrowDown}{Enter}');
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });

  it('shows matching datapoint ids in their own section', async () => {
    const user = userEvent.setup();
    render(<Harness cmds={[]} ids={['hm-rpc.0.ABC.TEMPERATURE']} />);
    await user.keyboard('temperature');
    expect(screen.getByText('hm-rpc.0.ABC.TEMPERATURE')).toBeTruthy();
  });

  it('offers a token action when the query looks like a search token', async () => {
    const user = userEvent.setup();
    render(<Harness cmds={[]} />);
    await user.keyboard('room:Kitchen');
    expect(screen.getByText(/room:Kitchen/)).toBeTruthy();
  });

  it('lists room value suggestions after a room: prefix', async () => {
    const user = userEvent.setup();
    render(<Harness cmds={[]} rooms={['Kitchen', 'Living Room', 'Bath']} />);
    await user.keyboard('room:');
    expect(screen.getByText('Kitchen')).toBeTruthy();
    expect(screen.getByText('Living Room')).toBeTruthy();
    expect(screen.getByText('Bath')).toBeTruthy();
  });

  it('filters value suggestions as the value is typed', async () => {
    const user = userEvent.setup();
    render(<Harness cmds={[]} rooms={['Kitchen', 'Living Room', 'Bath']} />);
    await user.keyboard('room:kit');
    expect(screen.getByText('Kitchen')).toBeTruthy();
    expect(screen.queryByText('Bath')).toBeNull();
  });

  it('applies the picked room value on Enter and closes', async () => {
    const user = userEvent.setup();
    const onApplyPattern = vi.fn();
    const onClose = vi.fn();
    render(<Harness cmds={[]} rooms={['Kitchen']} onApplyPattern={onApplyPattern} onClose={onClose} />);
    await user.keyboard('room:kit{Enter}');
    expect(onApplyPattern).toHaveBeenCalledWith('room:Kitchen');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
