import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, waitFor, cleanup, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { useEditorSelection } from './useEditorSelection';
import { useRenameDatapoint } from '../../hooks/useStates';
import { queryKeys } from '../../hooks/queryKeys';
import { SelectionContextProvider, useSelectionContext } from '../../context/SelectionContext';
import { UIContextProvider } from '../../context/UIContext';
import type { IoBrokerObject } from '../../types/iobroker';

// The rename case below drives the real mutation, so only the HTTP call itself
// is stubbed — the cache patch in its onSuccess is the part under test.
vi.mock('../../api/iobroker', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/iobroker')>();
  return { ...actual, renameDatapoint: vi.fn(async () => {}) };
});

const { renameDatapoint } = await import('../../api/iobroker');
const mockRenameDatapoint = renameDatapoint as ReturnType<typeof vi.fn>;

const initialObjects: Record<string, IoBrokerObject> = {
  'test.0.a': { _id: 'test.0.a', type: 'state', common: { name: 'Alpha', type: 'number', read: true, write: true }, native: {} } as IoBrokerObject,
  'test.0.b': { _id: 'test.0.b', type: 'state', common: { name: 'Bravo', type: 'number', read: true, write: true }, native: {} } as IoBrokerObject,
};

// Minimal harness: exercises the hook directly instead of through a frame
// component, so these tests keep covering the hook even if both ObjectDrawer
// and a future modal frame regress independently.
function Harness() {
  const { setSelectedId, editorOpen, setEditorOpen } = useSelectionContext();
  const [objects, setObjects] = useState(initialObjects);
  const { shownId, obj, pending, confirmPending, cancelPending, setDirty, close } = useEditorSelection(objects);
  return (
    <div>
      <button onClick={() => { setSelectedId('test.0.a'); setEditorOpen(true); }}>open-a</button>
      <button onClick={() => setSelectedId('test.0.b')}>select-b</button>
      <button onClick={() => { setSelectedId('test.0.b'); setEditorOpen(true); }}>open-b</button>
      <button onClick={() => { setSelectedId('test.0.virtualFolder'); setEditorOpen(true); }}>open-virtual</button>
      <button onClick={() => setObjects((prev) => { const next = { ...prev }; delete next['test.0.a']; return next; })}>delete-a</button>
      <button onClick={() => setDirty(true)}>make-dirty</button>
      <button onClick={close}>close</button>
      <button onClick={confirmPending}>confirm-pending</button>
      <button onClick={cancelPending}>cancel-pending</button>
      <div data-testid="editorOpen">{String(editorOpen)}</div>
      <div data-testid="shownId">{shownId ?? ''}</div>
      <div data-testid="objId">{obj?._id ?? ''}</div>
      <div data-testid="objType">{obj?.type ?? ''}</div>
      <div data-testid="pendingKind">{pending?.kind ?? ''}</div>
    </div>
  );
}

function renderHarness() {
  // SelectionContextProvider reads UIContext (to resolve editorSurface), so
  // it must be mounted inside UIContextProvider — same as App.tsx. The query
  // client is only there because the editor tree expects one; this harness
  // holds its objects in plain state.
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <UIContextProvider><SelectionContextProvider><Harness /></SelectionContextProvider></UIContextProvider>
    </QueryClientProvider>,
  );
}

// vitest.config.ts does not set `globals: true`, so RTL's auto-cleanup-on-afterEach
// never registers — without this, each test's render() stacks on the previous one.
afterEach(() => {
  cleanup();
});

describe('useEditorSelection', () => {
  it('follows a selection change', async () => {
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByText('open-a'));
    await waitFor(() => expect(screen.getByTestId('shownId').textContent).toBe('test.0.a'));
    await user.click(screen.getByText('select-b'));
    await waitFor(() => expect(screen.getByTestId('shownId').textContent).toBe('test.0.b'));
  });

  it('shows a folder skeleton for an id with no object, instead of closing', async () => {
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByText('open-virtual'));
    await waitFor(() => expect(screen.getByTestId('objId').textContent).toBe('test.0.virtualFolder'));
    expect(screen.getByTestId('objType').textContent).toBe('folder');
    expect(screen.getByTestId('editorOpen').textContent).toBe('true');
  });

  it('closes when the shown object is deleted elsewhere', async () => {
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByText('open-a'));
    await waitFor(() => expect(screen.getByTestId('shownId').textContent).toBe('test.0.a'));
    await user.click(screen.getByText('delete-a'));
    await waitFor(() => expect(screen.getByTestId('editorOpen').textContent).toBe('false'));
  });

  it('recovers from a delete-while-dirty instead of locking the editor', async () => {
    const user = userEvent.setup();
    renderHarness();
    // Regression: deleting the shown, dirty object from elsewhere (a row
    // menu, a batch delete, a realtime push) used to leave `dirtyRef` and
    // `pending` set after the vanish effect closed the editor. Both frames
    // stay mounted across a close, so that stale state survived and
    // swallowed the very next attempt to open a different object: the
    // follow-selection effect saw "dirty" and queued a switch prompt for an
    // object that was already gone, instead of advancing.
    await user.click(screen.getByText('open-a'));
    await waitFor(() => expect(screen.getByTestId('shownId').textContent).toBe('test.0.a'));
    await user.click(screen.getByText('make-dirty'));
    await user.click(screen.getByText('delete-a'));
    await waitFor(() => expect(screen.getByTestId('editorOpen').textContent).toBe('false'));
    await user.click(screen.getByText('open-b'));
    await waitFor(() => expect(screen.getByTestId('editorOpen').textContent).toBe('true'));
    expect(screen.getByTestId('objId').textContent).toBe('test.0.b');
    expect(screen.getByTestId('pendingKind').textContent).toBe('');
  });

  it('closes on a later delete after moving from a virtual folder to a real object', async () => {
    const user = userEvent.setup();
    renderHarness();
    // Regression: the resolved-once flag must survive the transition from an
    // id that never resolved (virtual folder) to one that does, so a delete
    // discovered afterwards still closes instead of falling back to the
    // folder skeleton for a datapoint that no longer exists.
    await user.click(screen.getByText('open-virtual'));
    await waitFor(() => expect(screen.getByTestId('objId').textContent).toBe('test.0.virtualFolder'));
    await user.click(screen.getByText('open-a'));
    await waitFor(() => expect(screen.getByTestId('shownId').textContent).toBe('test.0.a'));
    await user.click(screen.getByText('delete-a'));
    await waitFor(() => expect(screen.getByTestId('editorOpen').textContent).toBe('false'));
  });

  // Browser case D3 in manuel-tests.md: the ↓ key moves the selection while the
  // JSON draft is dirty, the prompt comes up, the user confirms. The keystroke
  // itself lives in StateList, but everything after it is this hook.
  it('confirming a switch prompt moves to the new id and drops the draft', async () => {
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByText('open-a'));
    await waitFor(() => expect(screen.getByTestId('shownId').textContent).toBe('test.0.a'));
    await user.click(screen.getByText('make-dirty'));

    await user.click(screen.getByText('select-b'));
    expect(screen.getByTestId('pendingKind').textContent).toBe('switch');
    expect(screen.getByTestId('shownId').textContent).toBe('test.0.a');

    await user.click(screen.getByText('confirm-pending'));
    await waitFor(() => expect(screen.getByTestId('shownId').textContent).toBe('test.0.b'));
    expect(screen.getByTestId('objId').textContent).toBe('test.0.b');
    expect(screen.getByTestId('pendingKind').textContent).toBe('');
    // The discarded draft must not haunt the next gesture: closing now goes
    // straight through instead of prompting for a draft that is gone.
    await user.click(screen.getByText('close'));
    expect(screen.getByTestId('editorOpen').textContent).toBe('false');
  });

  it('close() while dirty prompts instead of closing', async () => {
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByText('open-a'));
    await waitFor(() => expect(screen.getByTestId('shownId').textContent).toBe('test.0.a'));
    await user.click(screen.getByText('make-dirty'));
    await user.click(screen.getByText('close'));
    expect(screen.getByTestId('editorOpen').textContent).toBe('true');
    expect(screen.getByTestId('pendingKind').textContent).toBe('close');
  });

  it('confirming a close prompt actually closes', async () => {
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByText('open-a'));
    await waitFor(() => expect(screen.getByTestId('shownId').textContent).toBe('test.0.a'));
    await user.click(screen.getByText('make-dirty'));
    await user.click(screen.getByText('close'));
    expect(screen.getByTestId('pendingKind').textContent).toBe('close');
    await user.click(screen.getByText('confirm-pending'));
    expect(screen.getByTestId('editorOpen').textContent).toBe('false');
    expect(screen.getByTestId('pendingKind').textContent).toBe('');
  });

  it('cancelling a close prompt keeps the editor open and the draft dirty', async () => {
    const user = userEvent.setup();
    renderHarness();
    await user.click(screen.getByText('open-a'));
    await waitFor(() => expect(screen.getByTestId('shownId').textContent).toBe('test.0.a'));
    await user.click(screen.getByText('make-dirty'));
    await user.click(screen.getByText('close'));
    expect(screen.getByTestId('pendingKind').textContent).toBe('close');
    await user.click(screen.getByText('cancel-pending'));
    expect(screen.getByTestId('editorOpen').textContent).toBe('true');
    expect(screen.getByTestId('pendingKind').textContent).toBe('');
    // The draft is still dirty — cancel must not have cleared it — so a
    // second close() prompts again instead of closing outright.
    await user.click(screen.getByText('close'));
    expect(screen.getByTestId('editorOpen').textContent).toBe('true');
    expect(screen.getByTestId('pendingKind').textContent).toBe('close');
  });
});

// Browser case F1 in manuel-tests.md, driven through the real pieces: the
// mutation patches the object map in its own onSuccess, the modal's per-call
// onSuccess then relocates. Both land in the same chain but not necessarily in
// the same React commit, and the render in between is the one that used to see
// "the shown id is gone from the map" and close the editor.
function RenameHarness() {
  const { editorOpen, setSelectedId, setEditorOpen } = useSelectionContext();
  const { data: objects } = useQuery({
    queryKey: queryKeys.objects.all,
    queryFn: async () => initialObjects,
    staleTime: Infinity,
  });
  const { shownId, relocate, armRelocate } = useEditorSelection(objects ?? {});
  const rename = useRenameDatapoint();
  return (
    <div>
      <button onClick={() => { setSelectedId('test.0.a'); setEditorOpen(true); }}>open-a</button>
      <button
        onClick={() => {
          // ObjectEditor arms while its rename dialog is on screen; the mutate
          // call and its success handler are what RenameDatapointModal does.
          armRelocate(true);
          rename.mutate(
            { oldId: 'test.0.a', newId: 'test.0.renamed', obj: initialObjects['test.0.a'] },
            { onSuccess: () => relocate('test.0.renamed') },
          );
        }}
      >
        rename-a
      </button>
      <div data-testid="editorOpen">{String(editorOpen)}</div>
      <div data-testid="shownId">{shownId ?? ''}</div>
    </div>
  );
}

describe('useEditorSelection — rename through the real mutation', () => {
  it('keeps the editor open and follows the new id', async () => {
    const user = userEvent.setup();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <UIContextProvider><SelectionContextProvider><RenameHarness /></SelectionContextProvider></UIContextProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByText('rename-a')).toBeTruthy());
    await user.click(screen.getByText('open-a'));
    await waitFor(() => expect(screen.getByTestId('shownId').textContent).toBe('test.0.a'));

    await user.click(screen.getByText('rename-a'));

    await waitFor(() => expect(screen.getByTestId('shownId').textContent).toBe('test.0.renamed'));
    expect(screen.getByTestId('editorOpen').textContent).toBe('true');
  });

  // The failing half of F1. `renameDatapoint` is PUT-new + DELETE-old, and the
  // adapter pushes an objectChange for the deleted old id over the socket —
  // which can reach the object map *before* the fetch promise resolves, i.e.
  // before `relocate` has moved the editor off the old id. The editor then sees
  // its own shown id vanish and takes it for a delete-from-elsewhere.
  it('stays open when the old id is dropped from the map before the rename resolves', async () => {
    const user = userEvent.setup();
    let resolveRename!: () => void;
    mockRenameDatapoint.mockReturnValue(new Promise<void>((r) => { resolveRename = r; }));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <UIContextProvider><SelectionContextProvider><RenameHarness /></SelectionContextProvider></UIContextProvider>
      </QueryClientProvider>,
    );
    await user.click(screen.getByText('open-a'));
    await waitFor(() => expect(screen.getByTestId('shownId').textContent).toBe('test.0.a'));

    await user.click(screen.getByText('rename-a'));
    // The realtime push, arriving while the mutation is still in flight. The
    // tick is load-bearing: React Query notifies its observers through the
    // notify manager, so without it the render that sees the id missing never
    // happens and the case silently passes.
    await act(async () => {
      qc.setQueryData(queryKeys.objects.all, { 'test.0.b': initialObjects['test.0.b'] });
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(screen.getByTestId('editorOpen').textContent).toBe('true');

    await act(async () => { resolveRename(); });
    await waitFor(() => expect(screen.getByTestId('shownId').textContent).toBe('test.0.renamed'));
    expect(screen.getByTestId('editorOpen').textContent).toBe('true');

    // And the guard is gone again afterwards — a real delete of the new id
    // still closes, so this is a window, not a permanent exemption.
    await act(async () => {
      qc.setQueryData(queryKeys.objects.all, { 'test.0.b': initialObjects['test.0.b'] });
      await new Promise((r) => setTimeout(r, 0));
    });
    await waitFor(() => expect(screen.getByTestId('editorOpen').textContent).toBe('false'));
  });
});
