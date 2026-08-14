import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { useState } from 'react';
import EditableRoomCell from './EditableRoomCell';
import EditableFunctionCell from './EditableFunctionCell';

// vitest.config.ts does not set `globals: true`, so RTL's auto-cleanup never
// registers — without this each render stacks on the previous one.
afterEach(() => cleanup());

const rooms = [{ id: 'enum.rooms.living', name: 'Living room' }];
const fns = [{ id: 'enum.functions.light', name: 'Light' }];

// Mirrors StateList: the forced-open request lives in the parent (roomEditId /
// fnEditId) and is cleared only by `onEditEnd`. Modelling that is the point —
// a parent that ignored onEditEnd would test a contract nobody implements.
function RoomHost({ locked, onEnd }: { locked: boolean; onEnd?: () => void }) {
  const [forced, setForced] = useState(true);
  return (
    <table><tbody><tr>
      <EditableRoomCell
        id="test.0.a"
        currentRoomEnumId={null}
        roomName=""
        roomEnums={rooms}
        onSelectRoom={vi.fn()}
        forceEdit={forced}
        locked={locked}
        onEditEnd={() => { setForced(false); onEnd?.(); }}
      />
    </tr></tbody></table>
  );
}

function FunctionHost({ locked, onEnd }: { locked: boolean; onEnd?: () => void }) {
  const [forced, setForced] = useState(true);
  return (
    <table><tbody><tr>
      <EditableFunctionCell
        id="test.0.a"
        currentFnEnumId={null}
        fnName=""
        fnEnums={fns}
        onSelectFunction={vi.fn()}
        forceEdit={forced}
        locked={locked}
        onEditEnd={() => { setForced(false); onEnd?.(); }}
      />
    </tr></tbody></table>
  );
}

// B-30: the context menu's "Edit room"/"Edit function" set a forced-open flag
// upstream. The lock only skipped acting on it, so unlocking (closing the
// drawer) re-ran the effect with the flag still set and the dropdown appeared
// on its own, long after the click that asked for it.
describe('EditableRoomCell — forced edit while locked', () => {
  it('opens the dropdown when the forced edit arrives unlocked', () => {
    render(<RoomHost locked={false} />);
    expect(screen.getByText('Living room')).toBeTruthy();
  });

  it('drops the request while locked, so unlocking does not open it', () => {
    const onEnd = vi.fn();
    const { rerender } = render(<RoomHost locked onEnd={onEnd} />);
    expect(screen.queryByText('Living room')).toBeNull();
    // Reporting back is the whole fix: only onEditEnd clears the request, and
    // a dropdown that never opened never reports its own close.
    expect(onEnd).toHaveBeenCalled();

    rerender(<RoomHost locked={false} onEnd={onEnd} />);
    expect(screen.queryByText('Living room')).toBeNull();
  });
});

describe('EditableFunctionCell — forced edit while locked', () => {
  it('drops the request while locked, so unlocking does not open it', () => {
    const onEnd = vi.fn();
    const { rerender } = render(<FunctionHost locked onEnd={onEnd} />);
    expect(screen.queryByText('Light')).toBeNull();
    expect(onEnd).toHaveBeenCalled();

    rerender(<FunctionHost locked={false} onEnd={onEnd} />);
    expect(screen.queryByText('Light')).toBeNull();
  });
});

describe('EditableRoomCell — font-size ladder', () => {
  it('renders the font-size var class, not a hardcoded text-xs', () => {
    const { container } = render(<RoomHost locked />);
    const cell = container.querySelector('[class*="group/room"]') as HTMLElement;
    expect(cell.className).toContain('text-(length:--oe-fs)');
    expect(cell.className).not.toMatch(/\btext-xs\b/);
  });
});
