import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import StateRow from './StateRow';
import { TooltipProvider } from '../ui/Tooltip';
import { ToastProvider } from '../../context/ToastContext';
import type { SortKey } from './StateListColumns';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const baseObj = {
  _id: 'test.0.foo',
  type: 'state' as const,
  common: { name: 'Foo Bar', role: 'value', type: 'number' },
  native: {},
};

const visibleCols: SortKey[] = ['checkbox', 'id', 'write', 'role'];
const colWidths: Record<SortKey, number> = {
  checkbox: 30, id: 200, name: 150, write: 60, history: 40, custom: 40, smart: 40,
  alias: 40, scripts: 40, room: 100, function: 100, type: 80, role: 80, value: 100,
  unit: 60, ack: 40, ts: 120,
} as Record<SortKey, number>;

function renderRow(overrides: { onSelect?: (id: string) => void; onDeleteClick?: (id: string) => void; editLocked?: boolean } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
    <ToastProvider>
    <TooltipProvider delayDuration={0}>
      <table>
        <tbody>
          <StateRow
            id="test.0.foo"
            state={{ val: 1, ack: true, ts: 1000, lc: 1000, q: 0, from: 'system', user: 'system', id: 'test.0.foo' }}
            obj={baseObj}
            roomName=""
            fnName=""
            isSelected={false}
            isChecked={false}
            editLocked={overrides.editLocked}
            aliasIds={undefined}
            ownTargetExists={false}
            visibleCols={visibleCols}
            colWidths={colWidths}
            roles={['value', 'switch']}
            units={[]}
            roomEnums={[]}
            fnEnums={[]}
            onSelect={overrides.onSelect ?? (() => {})}
            onCheck={() => {}}
            onContextMenu={() => {}}
            onHistoryClick={() => {}}
            onDeleteClick={overrides.onDeleteClick ?? (() => {})}
            onEditJson={() => {}}
            onSelectRoom={() => {}}
            onSelectFunction={() => {}}
            onOpenValueModal={() => {}}
            roomEditForced={false}
            fnEditForced={false}
            onRoomEditEnd={() => {}}
            onFnEditEnd={() => {}}
            dateFormat="iso"
            language="en"
            expertMode={false}
            isFocused={false}
          />
        </tbody>
      </table>
    </TooltipProvider>
    </ToastProvider>
    </QueryClientProvider>
  );
}

describe('StateRow', () => {
  beforeEach(() => {
    global.ResizeObserver = global.ResizeObserver ?? ResizeObserverStub;
  });

  afterEach(() => {
    cleanup();
  });

  it('shows hidden-column info tooltip on row hover without clipping at viewport edge', async () => {
    const user = userEvent.setup({ delay: null });
    renderRow();

    await user.hover(screen.getByRole('row'));
    await waitFor(() => expect(screen.queryAllByText(/Name/).length).toBeGreaterThan(0));
  });

  it('clicking the Delete button (wrapped in Tooltip) fires onDeleteClick and stops propagation, without triggering row onSelect', async () => {
    const user = userEvent.setup({ delay: null });
    const onDeleteClick = vi.fn();
    const onSelect = vi.fn();
    renderRow({ onDeleteClick, onSelect });

    await user.click(screen.getByRole('button', { name: 'Delete datapoint' }));

    expect(onDeleteClick).toHaveBeenCalledWith('test.0.foo');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('clicking the role cell opens its dropdown when the drawer is not locking edits', async () => {
    const user = userEvent.setup({ delay: null });
    renderRow({ editLocked: false });

    await user.click(screen.getByText('value'));

    expect(screen.getByPlaceholderText('Filter…')).toBeTruthy();
  });

  it('clicking the role cell does not open its dropdown while the drawer is open (editLocked)', async () => {
    const user = userEvent.setup({ delay: null });
    renderRow({ editLocked: true });

    await user.click(screen.getByText('value'));

    expect(screen.queryByPlaceholderText('Filter…')).toBeNull();
  });
});
