import { StrictMode } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import type { IoBrokerObject } from '../../types/iobroker';

const createMutate = vi.hoisted(() => vi.fn());

vi.mock('../../hooks/useStates', () => ({
  useCreateDatapoint: () => ({ mutate: createMutate }),
  useRoomEnums: () => ({ data: [] }),
  useFunctionEnums: () => ({ data: [] }),
  useAllRoles: () => ({ data: [] }),
  useAllUnits: () => ({ data: [] }),
}));

import CreateAliasModal from './CreateAliasModal';

const sourceObj: IoBrokerObject = {
  _id: 'hm-rpc.0.ABC.STATE',
  type: 'state',
  common: { name: 'My Sensor', role: 'value', type: 'number' },
  native: {},
} as IoBrokerObject;

// The modal portals into document.body, so cleanup has to be explicit.
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderModal(overrides: Partial<React.ComponentProps<typeof CreateAliasModal>> = {}) {
  const onClose = vi.fn();
  const onCreated = vi.fn();
  const result = render(
    <CreateAliasModal
      sourceId="hm-rpc.0.ABC.STATE"
      sourceObj={sourceObj}
      initialAliasId="alias.0.test.suffix"
      existingIds={new Set<string>()}
      language="en"
      onClose={onClose}
      onCreated={onCreated}
      {...overrides}
    />
  );
  return { ...result, onClose, onCreated };
}

describe('CreateAliasModal auto-confirm', () => {
  it('without autoConfirm, shows the dialog immediately and never calls create', () => {
    renderModal();

    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(createMutate).not.toHaveBeenCalled();
  });

  it('with valid defaults, autoConfirm submits immediately without ever rendering the dialog', () => {
    createMutate.mockImplementation((_payload, { onSuccess }) => onSuccess());
    const { onCreated, onClose } = renderModal({ autoConfirm: true });

    expect(createMutate).toHaveBeenCalledTimes(1);
    expect(createMutate.mock.calls[0][0]).toMatchObject({ id: 'alias.0.test.suffix' });
    expect(onCreated).toHaveBeenCalledWith('alias.0.test.suffix');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('falls back to the dialog, pre-filled with the error, when the suggested id already exists', () => {
    renderModal({ autoConfirm: true, existingIds: new Set(['alias.0.test.suffix']) });

    expect(createMutate).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText(/already exists/i)).toBeTruthy();
  });

  it('falls back to the dialog, pre-filled with the error, when the create request itself fails', () => {
    createMutate.mockImplementation((_payload, { onError }) => onError(new Error('network down')));
    const { onCreated } = renderModal({ autoConfirm: true });

    expect(createMutate).toHaveBeenCalledTimes(1);
    expect(onCreated).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText(/network down/i)).toBeTruthy();
  });

  it('the StrictMode double-effect-invocation does not submit twice', () => {
    createMutate.mockImplementation((_payload, { onSuccess }) => onSuccess());
    render(
      <StrictMode>
        <CreateAliasModal
          sourceId="hm-rpc.0.ABC.STATE"
          sourceObj={sourceObj}
          initialAliasId="alias.0.test.suffix"
          existingIds={new Set<string>()}
          language="en"
          autoConfirm
          onClose={vi.fn()}
          onCreated={vi.fn()}
        />
      </StrictMode>
    );

    expect(createMutate).toHaveBeenCalledTimes(1);
  });
});
