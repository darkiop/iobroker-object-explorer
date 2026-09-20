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

  // Pins: the id-revalidation branch must call `revalidate`, never
  // `initialSelection` — the latter would reset a renamed row back to its
  // template name on every keystroke.
  it('keeps an inline rename after a further keystroke in the ID field', () => {
    renderModal({ initialId: 'alias.0.Lamp' });
    fireEvent.click(screen.getByRole('button', { name: 'Device' }));
    fireEvent.click(screen.getByLabelText(templateLabel));
    fireEvent.click(screen.getByRole('button', { name: /Dimmer|Air conditioner/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Dimmer' }));

    fireEvent.change(screen.getByDisplayValue('SET'), { target: { value: 'Level' } });
    expect(screen.getByDisplayValue('Level')).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('e.g. javascript.0.myValue'), { target: { value: 'alias.0.Lamp2' } });

    expect(screen.getByDisplayValue('Level')).toBeTruthy();
    expect(screen.queryByDisplayValue('SET')).toBeNull();
  });

  // Pins: switching the template must rebuild the rows from scratch
  // (required-only), not carry over a prior checked state. Socket also has an
  // ACTUAL row (same name as Dimmer's), so this only proves the reset if that
  // row comes back unchecked — a template swap that merely swapped labels
  // while keeping old `checked` flags would pass a same-name-free version of
  // this test but fail here.
  it('resets rows to required-only when the template is switched, even for a same-named row', () => {
    renderModal({ initialId: 'alias.0.Lamp' });
    fireEvent.click(screen.getByRole('button', { name: 'Device' }));
    fireEvent.click(screen.getByLabelText(templateLabel));
    fireEvent.click(screen.getByRole('button', { name: /Dimmer|Air conditioner/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Dimmer' }));

    fireEvent.click(screen.getByRole('checkbox', { name: 'ACTUAL' }));
    expect((screen.getByRole('checkbox', { name: 'ACTUAL' }) as HTMLInputElement).checked).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /Dimmer/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Socket' }));

    expect((screen.getByRole('checkbox', { name: 'ACTUAL' }) as HTMLInputElement).checked).toBe(false);
  });

  // Pins: `rowsTemplateKey` must reset to `null` when the template section is
  // disabled, not just when `templateKey` itself changes — otherwise
  // re-ticking the same template would skip the rebuild branch entirely and
  // silently keep the stale rows (including their `checked` state).
  it('rebuilds from required-only when re-enabling the same template after unticking', () => {
    renderModal({ initialId: 'alias.0.Lamp' });
    fireEvent.click(screen.getByRole('button', { name: 'Device' }));
    const box = screen.getByLabelText(templateLabel);
    fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: /Dimmer|Air conditioner/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Dimmer' }));

    fireEvent.click(screen.getByRole('checkbox', { name: 'ACTUAL' }));
    expect((screen.getByRole('checkbox', { name: 'ACTUAL' }) as HTMLInputElement).checked).toBe(true);

    fireEvent.click(box); // untick
    fireEvent.click(box); // retick, same template key

    expect((screen.getByRole('checkbox', { name: 'ACTUAL' }) as HTMLInputElement).checked).toBe(false);
  });
});
