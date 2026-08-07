import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import type { IoBrokerObject } from '../../types/iobroker';

const deleteMutate = vi.hoisted(() => vi.fn());

vi.mock('../../hooks/useStates', () => ({
  useCreateEnum: () => ({ mutate: vi.fn(), isPending: false }),
  useRenameEnum: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteEnum: () => ({ mutate: deleteMutate, isPending: false }),
  useUpdateRoomMembership: () => ({ mutate: vi.fn() }),
  useUpdateFunctionMembership: () => ({ mutate: vi.fn() }),
}));

import { UIContextProvider } from '../../context/UIContext';
import EnumManagerModal from './EnumManagerModal';

const ROOM_ID = 'enum.rooms.living';
const allObjects: Record<string, IoBrokerObject> = {
  [ROOM_ID]: {
    _id: ROOM_ID,
    type: 'enum',
    common: { name: 'Living room', members: ['test.0.a'] },
    native: {},
  } as IoBrokerObject,
};

// The modal portals into document.body, so cleanup has to be explicit.
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});

function renderManager() {
  return render(
    <UIContextProvider>
      <EnumManagerModal allObjects={allObjects} language="en" onClose={vi.fn()} />
    </UIContextProvider>,
  );
}

function openDeleteDialog() {
  fireEvent.click(screen.getByTitle('Delete'));
}

/** The row's own icon button is titled "Delete" as well, so the confirmation's
 *  buttons have to be looked up inside the dialog. */
function inDialog() {
  const dialogs = screen.getAllByRole('dialog');
  return within(dialogs[dialogs.length - 1]);
}

// B-09: this was the only object delete without the "delete permanently (skip
// the trash)" opt-out — the row showed an inline "Delete? ✓ ✗" strip with no
// room for it, so an enum could not be deleted past the trash at all.
describe('EnumManagerModal — delete confirmation', () => {
  it('asks through the shared delete dialog, not an inline strip', () => {
    renderManager();
    openDeleteDialog();

    expect(screen.getByText('Delete enum?')).toBeTruthy();
    expect(screen.getByText(ROOM_ID)).toBeTruthy();
    // The opt-out the inline strip could not offer.
    expect(inDialog().getByText(/permanently/i)).toBeTruthy();
  });

  it('deletes into the trash by default', () => {
    renderManager();
    openDeleteDialog();
    fireEvent.click(inDialog().getByRole('button', { name: 'Delete' }));

    expect(deleteMutate).toHaveBeenCalledWith({ enumId: ROOM_ID, permanent: false });
  });

  it('passes the permanent flag when the opt-out is checked', () => {
    renderManager();
    openDeleteDialog();
    fireEvent.click(inDialog().getByText(/permanently/i));
    fireEvent.click(inDialog().getByRole('button', { name: 'Delete' }));

    expect(deleteMutate).toHaveBeenCalledWith({ enumId: ROOM_ID, permanent: true });
  });

  it('deletes nothing when the dialog is cancelled', () => {
    renderManager();
    openDeleteDialog();
    fireEvent.click(inDialog().getByRole('button', { name: 'Cancel' }));

    expect(deleteMutate).not.toHaveBeenCalled();
    expect(screen.queryByText('Delete enum?')).toBeNull();
  });
});
