import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import ObjectDrawer from './ObjectDrawer';
import { registerTableContainer, __resetTableFocus } from '../../hooks/tableFocus';
import { useModalStack, __resetModalStack } from '../../hooks/useModalStack';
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

// The real chart fetches and draws; the History tab test below only cares about
// the button the tab hands it as `statsAction`, so render that and nothing else.
vi.mock('../history/HistoryChart', () => ({
  default: ({ statsAction }: { statsAction?: React.ReactNode }) => <div>{statsAction}</div>,
}));

// Selection-following, the folder skeleton and the delete-elsewhere gate are
// covered by useEditorSelection.test.tsx against the hook directly. These two
// tests are frame-only concerns: rendering and the Escape handler.
const objects: Record<string, IoBrokerObject> = {
  'test.0.a': { _id: 'test.0.a', type: 'state', common: { name: 'Alpha', type: 'number', read: true, write: true }, native: {} } as IoBrokerObject,
  // `hasHistory()` gates the History tab on exactly this flag.
  'test.0.h': {
    _id: 'test.0.h',
    type: 'state',
    common: { name: 'Hist', type: 'number', read: true, write: true, custom: { 'sql.0': { enabled: true } } },
    native: {},
  } as IoBrokerObject,
};

// Stands in for a dialog opened on top of the drawer (HistoryModal from the
// History tab). Only its presence on the modal stack matters here — that is
// what the drawer's Escape handler reads via hasOpenModal().
function StackedModal() {
  useModalStack();
  return <div data-testid="stacked-modal" />;
}

function Harness({ onOpenHistory = () => {} }: { onOpenHistory?: (id: string) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const { setSelectedId, setEditorOpen } = useSelectionContext();
  // Stands in for StateList's scroll container: the element that owns the ↑/↓
  // handler and that the drawer hands focus back to (B-25).
  useEffect(() => (tableRef.current ? registerTableContainer(tableRef.current) : undefined), []);
  return (
    <div ref={containerRef}>
      <div ref={tableRef} tabIndex={0} data-testid="table" />
      <button onClick={() => { setSelectedId('test.0.a'); setEditorOpen(true); }}>open-a</button>
      <button onClick={() => { setSelectedId('test.0.h'); setEditorOpen(true); }}>open-h</button>
      <button onClick={() => setModalOpen(true)}>open-modal</button>
      {modalOpen && <StackedModal />}
      <ObjectDrawer
        objects={objects}
        language="en"
        dateFormat="de"
        onOpenHistory={onOpenHistory}
        containerRef={containerRef}
      />
    </div>
  );
}

function renderHarness(onOpenHistory?: (id: string) => void) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <UIContextProvider>
        <ToastProvider>
          <SelectionContextProvider><Harness onOpenHistory={onOpenHistory} /></SelectionContextProvider>
        </ToastProvider>
      </UIContextProvider>
    </QueryClientProvider>,
  );
}

// vitest.config.ts does not set `globals: true`, so RTL's auto-cleanup-on-afterEach
// never registers — without this, each test's render() stacks on the previous one.
afterEach(() => {
  cleanup();
  __resetTableFocus();
  __resetModalStack();
});

describe('ObjectDrawer', () => {
  it('renders nothing while closed', () => {
    renderHarness();
    expect(screen.queryByRole('region', { name: 'Object editor' })).toBeNull();
  });

  // B-14: the drawer used to focus itself on open so its scoped Escape handler
  // would fire. That silently killed arrow-key paging — StateList listens for
  // ↑/↓ via onKeyDown on its own container, which never sees events once focus
  // sits in a sibling subtree. Escape runs off a document listener instead, so
  // the drawer has no reason to take focus at all.
  it('does not take focus when it opens, so the table keeps receiving arrow keys', async () => {
    const user = userEvent.setup();
    renderHarness();
    const opener = screen.getByText('open-a');

    // Reopening is the case that matters. On the very first open `shownId` is
    // still null, so the drawer renders nothing that commit and a focus effect
    // finds no node to grab. On every later open `shownId` already equals
    // `selectedId`, the region mounts in the same commit, and a focus effect
    // would land — which is why the bug only bit after the first use.
    await user.click(opener);
    await screen.findByRole('region', { name: 'Object editor' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Object editor' })).toBeNull());

    opener.focus();
    await user.click(opener);
    const region = await screen.findByRole('region', { name: 'Object editor' });
    expect(region.contains(document.activeElement)).toBe(false);
  });

  it('closes on Escape even when focus never left the table', async () => {
    const user = userEvent.setup();
    renderHarness();
    const opener = screen.getByText('open-a');
    await user.click(opener);
    await screen.findByRole('region', { name: 'Object editor' });
    // Focus stays where the click left it — on the opener, standing in for the
    // table's own container. Pre-focusing the region here would mask B-14.
    opener.focus();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Object editor' })).toBeNull());
  });

  // B-27: the History tab's "Fullscreen" button used to run `onClose()` before
  // `onOpenHistory()`, so opening the modal tore the drawer down underneath it
  // — invisible until the modal was closed again and nothing was left behind.
  it('opening the history modal from the History tab leaves the drawer standing', async () => {
    const user = userEvent.setup();
    const onOpenHistory = vi.fn();
    renderHarness(onOpenHistory);
    await user.click(screen.getByText('open-h'));
    await screen.findByRole('region', { name: 'Object editor' });
    await user.click(await screen.findByRole('button', { name: 'History' }));
    await user.click(await screen.findByRole('button', { name: /Fullscreen/ }));

    expect(onOpenHistory).toHaveBeenCalledWith('test.0.h');
    expect(screen.getByRole('region', { name: 'Object editor' })).toBeTruthy();
  });

  // The other half of E4 in manuel-tests.md: with that modal up, Escape belongs
  // to the modal alone. The drawer's document-level listener sees the key too
  // and has to stand down (hasOpenModal), or one Escape would close both.
  it('stands down from Escape while a modal is on the stack', async () => {
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByText('open-a'));
    await screen.findByRole('region', { name: 'Object editor' });
    await user.click(screen.getByText('open-modal'));
    await screen.findByTestId('stacked-modal');

    await user.keyboard('{Escape}');

    expect(screen.getByRole('region', { name: 'Object editor' })).toBeTruthy();
  });

  // B-25: clicking into one of the drawer's text fields used to be a keyboard
  // dead end — the ↑/↓ handler sits on StateList's container, which never sees
  // events from the drawer subtree, and Escape closed the drawer instead of
  // handing focus back. Escape is two-stage now: out of the field first, out
  // of the drawer second.
  it('Escape in a drawer text field returns focus to the table and leaves the drawer open', async () => {
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByText('open-a'));
    await screen.findByRole('region', { name: 'Object editor' });
    await user.click(await screen.findByRole('button', { name: 'JSON' }));
    const textarea = await screen.findByRole('textbox');
    textarea.focus();

    await user.keyboard('{Escape}');

    expect(document.activeElement).toBe(screen.getByTestId('table'));
    expect(screen.getByRole('region', { name: 'Object editor' })).toBeTruthy();
  });

  it('a second Escape — focus back on the table — closes the drawer', async () => {
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByText('open-a'));
    await screen.findByRole('region', { name: 'Object editor' });
    await user.click(await screen.findByRole('button', { name: 'JSON' }));
    (await screen.findByRole('textbox')).focus();

    await user.keyboard('{Escape}');
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('region', { name: 'Object editor' })).toBeNull());
  });

  it('closing the drawer hands focus to the table, not to document.body', async () => {
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByText('open-a'));
    await screen.findByRole('region', { name: 'Object editor' });

    // The X sits inside the drawer, so without an explicit hand-off focus
    // would land on <body> when it unmounts and every arrow key after it
    // would go nowhere.
    await user.click(screen.getByRole('button', { name: 'Close editor' }));

    await waitFor(() => expect(screen.queryByRole('region', { name: 'Object editor' })).toBeNull());
    expect(document.activeElement).toBe(screen.getByTestId('table'));
  });

  it('renders exactly one close button — the body header owns it', async () => {
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByText('open-a'));
    await screen.findByRole('region', { name: 'Object editor' });
    // The drawer frame used to stack its own X above the body's, so the
    // header showed two identical buttons doing the same thing (B-35).
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Close editor' })).toHaveLength(1));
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
