import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useRef } from 'react';
import ObjectDrawer from './ObjectDrawer';
import { SelectionContextProvider, useSelectionContext } from '../../context/SelectionContext';
import { ToastProvider } from '../../context/ToastContext';
import { UIContextProvider } from '../../context/UIContext';
import type { IoBrokerObject } from '../../types/iobroker';

// ColoredId splits the id into one <span> per `.`-segment, so no single node's
// own text (RTL's default getByText target) equals the full id string — see
// the identical workaround in ObjectEditor.test.tsx.
vi.mock('../../utils/coloredId', () => ({
  ColoredId: ({ id }: { id: string }) => <span>{id}</span>,
}));

// Selection-following, the folder skeleton and the delete-elsewhere gate are
// covered by useEditorSelection.test.tsx against the hook directly. These two
// tests are frame-only concerns: rendering and the Escape handler.
const objects: Record<string, IoBrokerObject> = {
  'test.0.a': { _id: 'test.0.a', type: 'state', common: { name: 'Alpha', type: 'number', read: true, write: true }, native: {} } as IoBrokerObject,
};

function Harness() {
  const containerRef = useRef<HTMLDivElement>(null);
  const { setSelectedId, setEditorOpen } = useSelectionContext();
  return (
    <div ref={containerRef}>
      <button onClick={() => { setSelectedId('test.0.a'); setEditorOpen(true); }}>open-a</button>
      <ObjectDrawer
        objects={objects}
        language="en"
        dateFormat="de"
        onOpenHistory={() => {}}
        containerRef={containerRef}
      />
    </div>
  );
}

function renderHarness() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <UIContextProvider>
        <ToastProvider>
          <SelectionContextProvider><Harness /></SelectionContextProvider>
        </ToastProvider>
      </UIContextProvider>
    </QueryClientProvider>,
  );
}

// vitest.config.ts does not set `globals: true`, so RTL's auto-cleanup-on-afterEach
// never registers — without this, each test's render() stacks on the previous one.
afterEach(() => {
  cleanup();
});

describe('ObjectDrawer', () => {
  it('renders nothing while closed', () => {
    renderHarness();
    expect(screen.queryByRole('region', { name: 'Object editor' })).toBeNull();
  });

  it('closes on Escape even when focus never left the table', async () => {
    const user = userEvent.setup();
    renderHarness();
    const opener = screen.getByText('open-a');
    await user.click(opener);
    await screen.findByRole('region', { name: 'Object editor' });
    // Opening the drawer from a table row never moves DOM focus into it —
    // simulate focus staying on the opener (standing in for the table's own
    // container) instead of pre-focusing the region, which was masking the
    // real bug: Escape only worked if something had already put focus inside
    // the drawer's own subtree.
    opener.focus();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Object editor' })).toBeNull());
  });

  it('Escape does not discard an unsaved draft — it asks first', async () => {
    const user = userEvent.setup();
    renderHarness();
    const opener = screen.getByText('open-a');
    await user.click(opener);
    await screen.findByRole('region', { name: 'Object editor' });
    await user.click(await screen.findByRole('button', { name: 'JSON' }));
    const textarea = await screen.findByRole('textbox');
    fireEvent.change(textarea, { target: { value: '{"changed":true}' } });
    // Same as above: focus back on the opener, not inside the drawer, before
    // Escape is pressed.
    opener.focus();
    await user.keyboard('{Escape}');
    // Still open, with the discard prompt up instead of a silent close.
    expect(await screen.findByText(/Discard changes\?/)).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Object editor' })).toBeTruthy();
  });
});
