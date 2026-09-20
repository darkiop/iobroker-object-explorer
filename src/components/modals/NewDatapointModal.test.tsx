import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const createMutate = vi.hoisted(() => vi.fn());
const createManyAsync = vi.hoisted(() => vi.fn());
const showToast = vi.hoisted(() => vi.fn());

vi.mock('../../hooks/useStates', () => ({
  useCreateDatapoint: () => ({ mutate: createMutate, isPending: false }),
  useCreateObjectsMany: () => ({ mutateAsync: createManyAsync, isPending: false }),
  useAllRoles: () => ({ data: [] }),
  useAllUnits: () => ({ data: [] }),
}));

vi.mock('../../context/ToastContext', () => ({ useToast: () => showToast }));

import NewDatapointModal from './NewDatapointModal';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderModal(props: Partial<React.ComponentProps<typeof NewDatapointModal>> = {}) {
  const onClose = vi.fn();
  const result = render(
    <NewDatapointModal
      onClose={onClose}
      existingIds={new Set<string>()}
      language="en"
      {...props}
    />
  );
  return { ...result, onClose };
}

const templateLabel = /Use device type template/;

describe('NewDatapointModal template section', () => {
  it('is hidden for the default state object type', () => {
    renderModal();
    expect(screen.queryByLabelText(templateLabel)).toBeNull();
  });

  it('appears for device and for channel', () => {
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Device' }));
    expect(screen.getByLabelText(templateLabel)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Channel' }));
    expect(screen.getByLabelText(templateLabel)).toBeTruthy();
  });

  it('starts unticked and reveals the picker only when ticked', () => {
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: 'Device' }));
    const box = screen.getByLabelText(templateLabel) as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(screen.queryByText(/of 9/)).toBeNull();

    fireEvent.click(box);
    expect(screen.getByText(/of \d+/)).toBeTruthy();
  });

  it('previews the ids that will be created', () => {
    renderModal({ initialId: 'alias.0.Lamp' });
    fireEvent.click(screen.getByRole('button', { name: 'Device' }));
    fireEvent.click(screen.getByLabelText(templateLabel));
    fireEvent.click(screen.getByRole('button', { name: /Dimmer|Air conditioner/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Dimmer' }));
    expect(screen.getByText(/alias\.0\.Lamp\.SET/)).toBeTruthy();
  });

  it('submits the parent plus the checked children through the batch mutation', async () => {
    createManyAsync.mockResolvedValue({ created: ['alias.0.Lamp', 'alias.0.Lamp.SET'], failed: [] });
    const { onClose } = renderModal({ initialId: 'alias.0.Lamp' });

    fireEvent.click(screen.getByRole('button', { name: 'Device' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Lamp' } });
    fireEvent.click(screen.getByLabelText(templateLabel));
    fireEvent.click(screen.getByRole('button', { name: /Dimmer|Air conditioner/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Dimmer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(createManyAsync).toHaveBeenCalledTimes(1));
    const arg = createManyAsync.mock.calls[0][0];
    expect(arg.parent).toMatchObject({ id: 'alias.0.Lamp', objectType: 'device' });
    expect(arg.children.map((c: { id: string }) => c.id)).toEqual(['alias.0.Lamp.SET']);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('1'), 'success');
  });

  it('still uses the single-object mutation when the template is off', async () => {
    const { onClose } = renderModal({ initialId: 'alias.0.Lamp' });
    fireEvent.click(screen.getByRole('button', { name: 'Device' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Lamp' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
    expect(createManyAsync).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled(); // the existing mutate callback closes it
  });

  it('keeps the dialog open and reports per id when a child fails', async () => {
    createManyAsync.mockResolvedValue({
      created: ['alias.0.Lamp'],
      failed: [{ id: 'alias.0.Lamp.SET', message: 'API error: 404 Not Found' }],
    });
    const { onClose } = renderModal({ initialId: 'alias.0.Lamp' });

    fireEvent.click(screen.getByRole('button', { name: 'Device' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Lamp' } });
    fireEvent.click(screen.getByLabelText(templateLabel));
    fireEvent.click(screen.getByRole('button', { name: /Dimmer|Air conditioner/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Dimmer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(screen.getByText(/404 Not Found/)).toBeTruthy());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('alias.0.Lamp.SET')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  });

  it('retries only the failed ids', async () => {
    createManyAsync
      .mockResolvedValueOnce({ created: ['alias.0.Lamp'], failed: [{ id: 'alias.0.Lamp.SET', message: 'API error: 404 Not Found' }] })
      .mockResolvedValueOnce({ created: ['alias.0.Lamp.SET'], failed: [] });
    const { onClose } = renderModal({ initialId: 'alias.0.Lamp' });

    fireEvent.click(screen.getByRole('button', { name: 'Device' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Lamp' } });
    fireEvent.click(screen.getByLabelText(templateLabel));
    fireEvent.click(screen.getByRole('button', { name: /Dimmer|Air conditioner/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Dimmer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => expect(createManyAsync).toHaveBeenCalledTimes(2));
    const second = createManyAsync.mock.calls[1][0];
    expect(second.parent.id).toBe('alias.0.Lamp.SET'); // the only remaining id leads
    expect(second.children).toEqual([]);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});
