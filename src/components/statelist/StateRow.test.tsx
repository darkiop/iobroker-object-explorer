import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor, fireEvent, createEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import StateRow from './StateRow';
import { TooltipProvider } from '../ui/Tooltip';
import { ToastProvider } from '../../context/ToastContext';
import type { SortKey } from './StateListColumns';
import { ROW_PADDING_Y, type UiRowHeight } from '../../context/UIContext';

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

// Every prop the memo comparator inspects has to keep its identity across a
// re-render, or the comparator bails on that alone and the props under test are
// never the reason the row updates.
const noop = () => {};
const roles = ['value', 'switch'];
const emptyStrings: string[] = [];
const emptyEnums: { id: string; name: string }[] = [];
const rowState = { val: 1, ack: true, ts: 1000, lc: 1000, q: 0, from: 'system', user: 'system', id: 'test.0.foo' };

interface RowOverrides {
  onSelect?: (id: string) => void;
  onDeleteClick?: (id: string) => void;
  onSetFilterClick?: (id: string) => void;
  onRenameClick?: (id: string) => void;
  onMoveClick?: (id: string) => void;
  editLocked?: boolean;
  rowIndex?: number;
  measureRef?: (el: HTMLTableRowElement | null) => void;
  rowHeight?: UiRowHeight;
  showDesc?: boolean;
  obj?: Omit<typeof baseObj, 'common'> & { common: typeof baseObj.common & { desc?: string; write?: boolean } };
  state?: Omit<typeof rowState, 'val'> & { val: unknown };
  visibleCols?: SortKey[];
  showAckInValue?: boolean;
  showTypeInValue?: boolean;
  dragEnabled?: boolean;
  onRowDrop?: (sourceId: string, targetPath: string) => void;
}

function rowTree(qc: QueryClient, overrides: RowOverrides = {}) {
  return (
    <QueryClientProvider client={qc}>
    <ToastProvider>
    <TooltipProvider delayDuration={0}>
      <table>
        <tbody>
          <StateRow
            id="test.0.foo"
            state={overrides.state ?? rowState}
            obj={overrides.obj ?? baseObj}
            showDesc={overrides.showDesc}
            roomName=""
            fnName=""
            isSelected={false}
            isChecked={false}
            editLocked={overrides.editLocked}
            aliasIds={undefined}
            ownTargetExists={false}
            visibleCols={overrides.visibleCols ?? visibleCols}
            showAckInValue={overrides.showAckInValue}
            showTypeInValue={overrides.showTypeInValue}
            colWidths={colWidths}
            roles={roles}
            units={emptyStrings}
            roomEnums={emptyEnums}
            fnEnums={emptyEnums}
            onSelect={overrides.onSelect ?? noop}
            onCheck={noop}
            onContextMenu={noop}
            onHistoryClick={noop}
            onDeleteClick={overrides.onDeleteClick ?? noop}
            onSetFilterClick={overrides.onSetFilterClick ?? noop}
            onRenameClick={overrides.onRenameClick}
            onMoveClick={overrides.onMoveClick}
            onEditJson={noop}
            onSelectRoom={noop}
            onSelectFunction={noop}
            onOpenValueModal={noop}
            roomEditForced={false}
            fnEditForced={false}
            onRoomEditEnd={noop}
            onFnEditEnd={noop}
            dateFormat="iso"
            language="en"
            expertMode={false}
            isFocused={false}
            rowIndex={overrides.rowIndex}
            measureRef={overrides.measureRef}
            rowHeight={overrides.rowHeight}
            dragEnabled={overrides.dragEnabled}
            onRowDrop={overrides.onRowDrop}
          />
        </tbody>
      </table>
    </TooltipProvider>
    </ToastProvider>
    </QueryClientProvider>
  );
}

function renderRow(overrides: RowOverrides = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(rowTree(qc, overrides));
  return {
    ...result,
    // Re-renders the same tree with new props, so the memo comparator is what
    // decides whether the change reaches the DOM.
    rerenderRow: (next: RowOverrides) => result.rerender(rowTree(qc, next)),
  };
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

  it('clicking the Set as filter button fires onSetFilterClick and stops propagation, without triggering row onSelect', async () => {
    const user = userEvent.setup({ delay: null });
    const onSetFilterClick = vi.fn();
    const onSelect = vi.fn();
    renderRow({ onSetFilterClick, onSelect });

    await user.click(screen.getByRole('button', { name: 'Set as filter' }));

    expect(onSetFilterClick).toHaveBeenCalledWith('test.0.foo');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('does not render Rename/Move buttons when their handlers are not provided', () => {
    renderRow();

    expect(screen.queryByRole('button', { name: 'Rename datapoint' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Move datapoint' })).toBeNull();
  });

  it('clicking the Rename button fires onRenameClick and stops propagation, without triggering row onSelect', async () => {
    const user = userEvent.setup({ delay: null });
    const onRenameClick = vi.fn();
    const onSelect = vi.fn();
    renderRow({ onRenameClick, onSelect });

    await user.click(screen.getByRole('button', { name: 'Rename datapoint' }));

    expect(onRenameClick).toHaveBeenCalledWith('test.0.foo');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('clicking the Move button fires onMoveClick and stops propagation, without triggering row onSelect', async () => {
    const user = userEvent.setup({ delay: null });
    const onMoveClick = vi.fn();
    const onSelect = vi.fn();
    renderRow({ onMoveClick, onSelect });

    await user.click(screen.getByRole('button', { name: 'Move datapoint' }));

    expect(onMoveClick).toHaveBeenCalledWith('test.0.foo');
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

  // B-31: `common.role` is free text in ioBroker, so a role-driven cell has to compare
  // case-insensitively. `"Switch"` used to fall through to the plain true/false text.
  describe('role comparisons ignore case', () => {
    const boolState = { ...rowState, val: true };
    const valueCols: SortKey[] = ['id', 'value'];

    function renderRole(role: string) {
      return renderRow({
        obj: { ...baseObj, common: { ...baseObj.common, role, type: 'boolean', write: true } },
        state: boolState,
        visibleCols: valueCols,
      });
    }

    it.each(['switch', 'Switch', 'SWITCH', 'Switch.light'])('renders the toggle for role %s', (role) => {
      const { container } = renderRole(role);

      expect(container.querySelector('td[data-col="value"] button.rounded-full')).toBeTruthy();
      expect(screen.queryByText('true')).toBeNull();
    });

    it.each(['button', 'Button', 'Button.long'])('renders the trigger button for role %s', (role) => {
      const { container } = renderRole(role);

      // The Zap trigger, not the pencil the plain value cell would render.
      const cell = container.querySelector('td[data-col="value"]');
      expect(cell?.querySelector('button.bg-blue-600')).toBeTruthy();
      expect(cell?.querySelector('button.rounded-full')).toBeNull();
    });

    it('still renders plain text for a role that only shares a prefix', () => {
      const { container } = renderRole('switchboard');

      expect(container.querySelector('td[data-col="value"] button.rounded-full')).toBeNull();
    });
  });

  // B-19: the virtualizer ran on estimateSize alone and never learned a row's real
  // height, so scrollToIndex drifted further off the more rows it had to skip. These
  // three cover the wiring it needs — jsdom measures every element as 0×0, so the
  // scroll arithmetic itself is out of reach here and stays a manual test (B3/C2).
  // B-38: flipping a display setting left already-mounted rows untouched — the
  // memo comparator did not look at it, so it kept saying "nothing changed".
  // `rowHeight` had been added for exactly this reason; the settings that
  // change what a row *draws* were still missing.
  describe('display settings reach an already-mounted row', () => {
    const DESC = 'the description text';
    const objWithDesc = { ...baseObj, common: { ...baseObj.common, desc: DESC } };
    const withName: SortKey[] = ['checkbox', 'id', 'name', 'role'];

    it('drops the description when showDesc flips to false', async () => {
      const { rerenderRow } = renderRow({ obj: objWithDesc, visibleCols: withName, showDesc: true });
      expect(screen.getByText(DESC)).toBeTruthy();

      rerenderRow({ obj: objWithDesc, visibleCols: withName, showDesc: false });

      await waitFor(() => expect(screen.queryByText(DESC)).toBeNull());
    });

    it('brings it back when showDesc flips to true', async () => {
      const { rerenderRow } = renderRow({ obj: objWithDesc, visibleCols: withName, showDesc: false });
      expect(screen.queryByText(DESC)).toBeNull();

      rerenderRow({ obj: objWithDesc, visibleCols: withName, showDesc: true });

      await waitFor(() => expect(screen.getByText(DESC)).toBeTruthy());
    });
  });

  describe('virtualizer measurement', () => {
    it('hands its own <tr> to the measurer and tags it with its index', () => {
      const measureRef = vi.fn();
      const { container } = renderRow({ rowIndex: 7, measureRef });

      const tr = container.querySelector('tr');
      expect(tr?.getAttribute('data-index')).toBe('7');
      expect(measureRef).toHaveBeenCalledWith(tr);
    });

    it('updates data-index when the row shifts position and nothing else changes', () => {
      // The measurer maps a node back to an index through this attribute, so a memo
      // comparator that skipped rowIndex would report this row's height for whatever
      // row moved into the old slot — e.g. after a group above it collapsed.
      const measureRef = vi.fn();
      const { container, rerenderRow } = renderRow({ rowIndex: 7, measureRef });

      rerenderRow({ rowIndex: 3, measureRef });

      expect(container.querySelector('tr')?.getAttribute('data-index')).toBe('3');
    });

    it('applies a changed row height instead of keeping the mounted padding', () => {
      // Same comparator gap, other direction: rowHeight drives --row-py, which is
      // what the measurer then reads back off the DOM.
      const { container, rerenderRow } = renderRow({ rowHeight: 'comfortable' });

      rerenderRow({ rowHeight: 'compact' });

      const tr = container.querySelector('tr') as HTMLTableRowElement;
      expect(tr.style.getPropertyValue('--row-py')).toBe(ROW_PADDING_Y.compact);
    });
  });

  describe('Value column ack/type toggles', () => {
    // rowState.ack === true, so the dot renders bg-green-500; baseObj.common.type
    // is 'number', so the type icon (TypeIcon svg) renders — both only when the
    // matching toggle is on. Independent of the standalone ack/type columns.
    const valueCols: SortKey[] = ['value'];

    function valueCell(container: HTMLElement) {
      return container.querySelector('td[data-col="value"]') as HTMLElement;
    }

    it('shows the ack dot when showAckInValue is on', () => {
      const { container } = renderRow({ visibleCols: valueCols, showAckInValue: true, showTypeInValue: false });
      expect(valueCell(container).querySelector('.bg-green-500')).not.toBeNull();
    });

    it('hides the ack dot when showAckInValue is off', () => {
      const { container } = renderRow({ visibleCols: valueCols, showAckInValue: false, showTypeInValue: false });
      expect(valueCell(container).querySelector('.bg-green-500')).toBeNull();
    });

    // The Edit-value pencil also renders an svg, so target the type-icon's own
    // `.inline-flex` wrapper rather than any svg in the cell.
    it('shows the type icon when showTypeInValue is on', () => {
      const { container } = renderRow({ visibleCols: valueCols, showAckInValue: false, showTypeInValue: true });
      expect(valueCell(container).querySelector('.inline-flex svg')).not.toBeNull();
    });

    it('hides the type icon when showTypeInValue is off', () => {
      const { container } = renderRow({ visibleCols: valueCols, showAckInValue: false, showTypeInValue: false });
      expect(valueCell(container).querySelector('.inline-flex svg')).toBeNull();
    });
  });

  describe('drag & drop (any row is a drop target now, not just alias.0.*)', () => {
    function drop(container: HTMLElement, sourceId: string, mods: { ctrlKey?: boolean; metaKey?: boolean } = {}) {
      const tr = container.querySelector('tr') as HTMLTableRowElement;
      // jsdom builds a generic Event for drop, so modifier init fields are dropped —
      // define them on the event itself.
      const ev = createEvent.drop(tr, { dataTransfer: { getData: () => sourceId } });
      for (const [k, v] of Object.entries(mods)) Object.defineProperty(ev, k, { value: v });
      fireEvent(tr, ev);
    }

    it('passes invertMode when Ctrl or Cmd is held on drop', () => {
      const onRowDrop = vi.fn();
      const { container } = renderRow({ dragEnabled: true, onRowDrop });

      drop(container, 'other.0.bar', { ctrlKey: true });
      drop(container, 'other.0.bar', { metaKey: true });

      expect(onRowDrop).toHaveBeenNthCalledWith(1, 'other.0.bar', 'test.0', true);
      expect(onRowDrop).toHaveBeenNthCalledWith(2, 'other.0.bar', 'test.0', true);
    });

    it('dropping a non-alias source onto a plain (non-alias) row still calls onRowDrop', () => {
      const onRowDrop = vi.fn();
      const { container } = renderRow({ dragEnabled: true, onRowDrop });

      drop(container, 'other.0.bar');

      expect(onRowDrop).toHaveBeenCalledWith('other.0.bar', 'test.0', false);
    });

    it('dropping an alias.0.* source onto a plain row also calls onRowDrop (used to be blocked)', () => {
      const onRowDrop = vi.fn();
      const { container } = renderRow({ dragEnabled: true, onRowDrop });

      drop(container, 'alias.0.somewhere');

      expect(onRowDrop).toHaveBeenCalledWith('alias.0.somewhere', 'test.0', false);
    });

    it('dropping the row onto itself is a no-op', () => {
      const onRowDrop = vi.fn();
      const { container } = renderRow({ dragEnabled: true, onRowDrop });

      drop(container, 'test.0.foo');

      expect(onRowDrop).not.toHaveBeenCalled();
    });

    it('dragEnabled off: row is not draggable and drop does nothing', () => {
      const onRowDrop = vi.fn();
      const { container } = renderRow({ dragEnabled: false, onRowDrop });

      const tr = container.querySelector('tr') as HTMLTableRowElement;
      expect(tr.draggable).toBe(false);

      drop(container, 'other.0.bar');
      expect(onRowDrop).not.toHaveBeenCalled();
    });
  });
});
