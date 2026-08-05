import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { useEditorSelection } from './useEditorSelection';
import { SelectionContextProvider, useSelectionContext } from '../../context/SelectionContext';
import { UIContextProvider } from '../../context/UIContext';
import type { IoBrokerObject } from '../../types/iobroker';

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
  // it must be mounted inside UIContextProvider — same as App.tsx.
  return render(
    <UIContextProvider><SelectionContextProvider><Harness /></SelectionContextProvider></UIContextProvider>,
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
