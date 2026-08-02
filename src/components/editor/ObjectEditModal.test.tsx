import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ObjectEditModal from './ObjectEditModal';
import { SelectionContextProvider, useSelectionContext } from '../../context/SelectionContext';
import { ToastProvider } from '../../context/ToastContext';
import { UIContextProvider } from '../../context/UIContext';
import { __resetModalStack } from '../../hooks/useModalStack';
import type { IoBrokerObject } from '../../types/iobroker';

// ColoredId splits the id into one <span> per `.`-segment, so no single node's
// own text (RTL's default getByText target) equals the full id string — see
// the identical workaround in ObjectDrawer.test.tsx / ObjectEditor.test.tsx.
vi.mock('../../utils/coloredId', () => ({
  ColoredId: ({ id }: { id: string }) => <span>{id}</span>,
}));

const objects: Record<string, IoBrokerObject> = {
  'test.0.a': { _id: 'test.0.a', type: 'state', common: { name: 'Alpha', type: 'number', read: true, write: true }, native: {} } as IoBrokerObject,
};

function Harness() {
  const { setSelectedId, setEditorOpen } = useSelectionContext();
  return (
    <div>
      <button onClick={() => { setSelectedId('test.0.a'); setEditorOpen(true); }}>open-a</button>
      <ObjectEditModal
        objects={objects}
        language="en"
        dateFormat="de"
        onOpenHistory={() => {}}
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

async function openAndMakeDirty(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByText('open-a'));
  await screen.findByRole('dialog');
  await user.click(await screen.findByRole('button', { name: 'JSON' }));
  const textarea = await screen.findByRole('textbox');
  fireEvent.change(textarea, { target: { value: '{"changed":true}' } });
}

// vitest.config.ts does not set `globals: true`, so RTL's auto-cleanup-on-afterEach
// never registers — without this, each test's render() stacks on the previous one.
afterEach(() => {
  cleanup();
  __resetModalStack();
});

describe('ObjectEditModal', () => {
  it('renders nothing while closed', () => {
    renderHarness();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens as a dialog and closes on Escape when clean', async () => {
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByText('open-a'));
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('closes on a backdrop click when clean', async () => {
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByText('open-a'));
    await screen.findByRole('dialog');
    await user.click(screen.getByTestId('modal-backdrop'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('Escape does not discard an unsaved JSON draft — it asks first', async () => {
    const user = userEvent.setup();
    renderHarness();
    await openAndMakeDirty(user);
    await user.keyboard('{Escape}');
    // Still open, with the discard prompt up instead of a silent close.
    expect(await screen.findByText(/Discard changes\?/)).toBeTruthy();
    expect(screen.getAllByRole('dialog').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'JSON' })).toBeTruthy();
  });

  it('a backdrop click does not discard an unsaved JSON draft — it asks first', async () => {
    const user = userEvent.setup();
    renderHarness();
    await openAndMakeDirty(user);
    await user.click(screen.getAllByTestId('modal-backdrop')[0]);
    expect(await screen.findByText(/Discard changes\?/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'JSON' })).toBeTruthy();
  });

  it('the discard prompt sits above the editor dialog: a second Escape cancels only the prompt', async () => {
    const user = userEvent.setup();
    renderHarness();
    await openAndMakeDirty(user);
    await user.keyboard('{Escape}');
    await screen.findByText(/Discard changes\?/);
    // Second Escape must reach the topmost (the prompt), not re-trigger the
    // editor dialog's own onClose — cancelling it should leave the editor
    // open with the draft still dirty, provable by a third Escape prompting
    // again instead of closing outright.
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByText(/Discard changes\?/)).toBeNull());
    expect(screen.getByRole('button', { name: 'JSON' })).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(await screen.findByText(/Discard changes\?/)).toBeTruthy();
  });

  it('confirming the discard prompt actually closes the dialog', async () => {
    const user = userEvent.setup();
    renderHarness();
    await openAndMakeDirty(user);
    await user.keyboard('{Escape}');
    const discardTitle = await screen.findByText(/Discard changes\?/);
    // ConfirmDialog's default confirm label ("Delete") is generic, not
    // discard-specific — same as ObjectDrawer's identical usage. The editor's
    // own footer also has a "Delete" button (for the datapoint itself), so
    // this must be scoped to the confirm dialog.
    const confirmDialog = discardTitle.closest('[role="dialog"]') as HTMLElement;
    await user.click(within(confirmDialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
