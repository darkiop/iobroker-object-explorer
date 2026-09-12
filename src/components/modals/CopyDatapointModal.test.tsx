import { StrictMode } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import type { IoBrokerObject } from '../../types/iobroker';

const createMutate = vi.hoisted(() => vi.fn());

vi.mock('../../hooks/useStates', () => ({
  useCreateDatapoint: () => ({ mutate: createMutate }),
}));

import CopyDatapointModal from './CopyDatapointModal';

const sourceObj: IoBrokerObject = {
  _id: 'hm-rpc.0.ABC.STATE',
  type: 'state',
  common: { name: 'My Sensor', role: 'value', type: 'number' },
  native: {},
} as IoBrokerObject;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderModal(overrides: Partial<React.ComponentProps<typeof CopyDatapointModal>> = {}) {
  const onClose = vi.fn();
  const onCreated = vi.fn();
  const result = render(
    <CopyDatapointModal
      sourceId="hm-rpc.0.ABC.STATE"
      sourceObj={sourceObj}
      existingIds={new Set<string>()}
      language="en"
      onClose={onClose}
      onCreated={onCreated}
      {...overrides}
    />
  );
  return { ...result, onClose, onCreated };
}

describe('CopyDatapointModal initialNewId / initialName prefill', () => {
  it('without overrides, defaults to sourceId + "_copy" and "<name> (Copy)"', () => {
    renderModal();
    expect(screen.getByDisplayValue('hm-rpc.0.ABC.STATE_copy')).toBeTruthy();
    expect(screen.getByDisplayValue('My Sensor (Copy)')).toBeTruthy();
  });

  it('with initialNewId/initialName, the fields are prefilled with them instead', () => {
    renderModal({ initialNewId: 'hm-rpc.0.XYZ.STATE', initialName: 'My Sensor' });
    expect(screen.getByDisplayValue('hm-rpc.0.XYZ.STATE')).toBeTruthy();
    expect(screen.getByDisplayValue('My Sensor')).toBeTruthy();
  });
});

describe('CopyDatapointModal auto-confirm', () => {
  it('without autoConfirm, shows the dialog immediately and never calls create', () => {
    renderModal({ initialNewId: 'hm-rpc.0.XYZ.STATE', initialName: 'My Sensor' });

    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(createMutate).not.toHaveBeenCalled();
  });

  it('with a valid target, autoConfirm submits immediately without ever rendering the dialog', () => {
    createMutate.mockImplementation((_payload, { onSuccess }) => onSuccess());
    const { onCreated, onClose } = renderModal({ initialNewId: 'hm-rpc.0.XYZ.STATE', initialName: 'My Sensor', autoConfirm: true });

    expect(createMutate).toHaveBeenCalledTimes(1);
    expect(createMutate.mock.calls[0][0]).toMatchObject({ id: 'hm-rpc.0.XYZ.STATE' });
    expect(onCreated).toHaveBeenCalledWith('hm-rpc.0.XYZ.STATE');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('falls back to the dialog, pre-filled with the error, when the target id already exists', () => {
    renderModal({
      initialNewId: 'hm-rpc.0.XYZ.STATE', initialName: 'My Sensor', autoConfirm: true,
      existingIds: new Set(['hm-rpc.0.XYZ.STATE']),
    });

    expect(createMutate).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText(/already exists/i)).toBeTruthy();
  });

  it('falls back to the dialog, pre-filled with the error, when the create request itself fails', () => {
    createMutate.mockImplementation((_payload, { onError }) => onError(new Error('network down')));
    const { onCreated } = renderModal({ initialNewId: 'hm-rpc.0.XYZ.STATE', initialName: 'My Sensor', autoConfirm: true });

    expect(createMutate).toHaveBeenCalledTimes(1);
    expect(onCreated).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText(/network down/i)).toBeTruthy();
  });

  it('the StrictMode double-effect-invocation does not submit twice', () => {
    createMutate.mockImplementation((_payload, { onSuccess }) => onSuccess());
    render(
      <StrictMode>
        <CopyDatapointModal
          sourceId="hm-rpc.0.ABC.STATE"
          sourceObj={sourceObj}
          existingIds={new Set<string>()}
          language="en"
          initialNewId="hm-rpc.0.XYZ.STATE"
          initialName="My Sensor"
          autoConfirm
          onClose={vi.fn()}
          onCreated={vi.fn()}
        />
      </StrictMode>
    );

    expect(createMutate).toHaveBeenCalledTimes(1);
  });
});
