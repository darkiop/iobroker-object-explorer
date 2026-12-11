import { StrictMode } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import type { IoBrokerObject } from '../../types/iobroker';

const renameMutate = vi.hoisted(() => vi.fn());

vi.mock('../../hooks/useStates', () => ({
  useRenameDatapoint: () => ({ mutate: renameMutate }),
}));

import MoveDatapointModal from './MoveDatapointModal';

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

function renderModal(overrides: Partial<React.ComponentProps<typeof MoveDatapointModal>> = {}) {
  const onClose = vi.fn();
  const onMoved = vi.fn();
  const result = render(
    <MoveDatapointModal
      sourceId="hm-rpc.0.ABC.STATE"
      sourceObj={sourceObj}
      sourceState={undefined}
      existingIds={new Set<string>()}
      language="en"
      onClose={onClose}
      onMoved={onMoved}
      {...overrides}
    />
  );
  return { ...result, onClose, onMoved };
}

describe('MoveDatapointModal initialPath prefill', () => {
  it('without initialPath, defaults to the source\'s own current path', () => {
    renderModal();
    expect(screen.getByDisplayValue('hm-rpc.0.ABC')).toBeTruthy();
  });

  it('with initialPath, the new-path field is prefilled with it instead', () => {
    renderModal({ initialPath: 'hm-rpc.0.XYZ' });
    expect(screen.getByDisplayValue('hm-rpc.0.XYZ')).toBeTruthy();
  });
});

describe('MoveDatapointModal auto-confirm', () => {
  it('without autoConfirm, shows the dialog immediately and never calls rename', () => {
    renderModal({ initialPath: 'hm-rpc.0.XYZ' });

    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(renameMutate).not.toHaveBeenCalled();
  });

  it('with a valid target, autoConfirm submits immediately without ever rendering the dialog', () => {
    renameMutate.mockImplementation((_payload, { onSuccess }) => onSuccess());
    const { onMoved, onClose } = renderModal({ initialPath: 'hm-rpc.0.XYZ', autoConfirm: true });

    expect(renameMutate).toHaveBeenCalledTimes(1);
    expect(renameMutate.mock.calls[0][0]).toMatchObject({ oldId: 'hm-rpc.0.ABC.STATE', newId: 'hm-rpc.0.XYZ.STATE' });
    expect(onMoved).toHaveBeenCalledWith('hm-rpc.0.XYZ.STATE');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('falls back to the dialog, pre-filled with the error, when the target id already exists', () => {
    renderModal({ initialPath: 'hm-rpc.0.XYZ', autoConfirm: true, existingIds: new Set(['hm-rpc.0.XYZ.STATE']) });

    expect(renameMutate).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText(/already exists/i)).toBeTruthy();
  });

  it('falls back to the dialog, pre-filled with the error, when the rename request itself fails', () => {
    renameMutate.mockImplementation((_payload, { onError }) => onError(new Error('network down')));
    const { onMoved } = renderModal({ initialPath: 'hm-rpc.0.XYZ', autoConfirm: true });

    expect(renameMutate).toHaveBeenCalledTimes(1);
    expect(onMoved).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText(/network down/i)).toBeTruthy();
  });

  it('the StrictMode double-effect-invocation does not submit twice', () => {
    renameMutate.mockImplementation((_payload, { onSuccess }) => onSuccess());
    render(
      <StrictMode>
        <MoveDatapointModal
          sourceId="hm-rpc.0.ABC.STATE"
          sourceObj={sourceObj}
          sourceState={undefined}
          existingIds={new Set<string>()}
          language="en"
          initialPath="hm-rpc.0.XYZ"
          autoConfirm
          onClose={vi.fn()}
          onMoved={vi.fn()}
        />
      </StrictMode>
    );

    expect(renameMutate).toHaveBeenCalledTimes(1);
  });
});
