import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useRef, useState } from 'react';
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

const initialObjects: Record<string, IoBrokerObject> = {
  'test.0.a': { _id: 'test.0.a', type: 'state', common: { name: 'Alpha', type: 'number', read: true, write: true }, native: {} } as IoBrokerObject,
  'test.0.b': { _id: 'test.0.b', type: 'state', common: { name: 'Bravo', type: 'number', read: true, write: true }, native: {} } as IoBrokerObject,
};

function Harness() {
  const containerRef = useRef<HTMLDivElement>(null);
  const { setSelectedId, setDrawerOpen } = useSelectionContext();
  const [objects, setObjects] = useState(initialObjects);
  return (
    <div ref={containerRef}>
      <button onClick={() => { setSelectedId('test.0.a'); setDrawerOpen(true); }}>open-a</button>
      <button onClick={() => setSelectedId('test.0.b')}>select-b</button>
      <button onClick={() => { setSelectedId('test.0.virtualFolder'); setDrawerOpen(true); }}>open-virtual</button>
      <button onClick={() => setObjects((prev) => { const next = { ...prev }; delete next['test.0.a']; return next; })}>delete-a</button>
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

  it('follows a selection change', async () => {
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByText('open-a'));
    expect(await screen.findByText('test.0.a')).toBeTruthy();
    await user.click(screen.getByText('select-b'));
    await waitFor(() => expect(screen.getByText('test.0.b')).toBeTruthy());
  });

  it('shows a folder skeleton for an id with no object, instead of closing', async () => {
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByText('open-virtual'));
    expect(await screen.findByRole('region', { name: 'Object editor' })).toBeTruthy();
    expect(screen.getByText('test.0.virtualFolder')).toBeTruthy();
  });

  it('closes on Escape inside the drawer', async () => {
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByText('open-a'));
    const region = await screen.findByRole('region', { name: 'Object editor' });
    region.focus();
    await user.type(region, '{Escape}');
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Object editor' })).toBeNull());
  });

  it('closes when the shown object is deleted elsewhere', async () => {
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByText('open-a'));
    expect(await screen.findByText('test.0.a')).toBeTruthy();
    await user.click(screen.getByText('delete-a'));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Object editor' })).toBeNull());
  });

  it('closes on a later delete after moving from a virtual folder to a real object', async () => {
    const user = userEvent.setup();
    renderHarness();
    // Regression: the resolved-once flag must survive the transition from an
    // id that never resolved (virtual folder) to one that does, so a delete
    // discovered afterwards still closes the drawer instead of falling back
    // to the folder skeleton for a datapoint that no longer exists.
    await user.click(screen.getByText('open-virtual'));
    expect(await screen.findByText('test.0.virtualFolder')).toBeTruthy();
    await user.click(screen.getByText('open-a'));
    expect(await screen.findByText('test.0.a')).toBeTruthy();
    await user.click(screen.getByText('delete-a'));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Object editor' })).toBeNull());
  });
});
