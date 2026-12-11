import { describe, it, expect } from 'vitest';
import { resolveDropAction } from './dropAction';

describe('resolveDropAction', () => {
  it('non-alias source onto alias.0 root → alias creation', () => {
    expect(resolveDropAction('hm-rpc.0.ABC.STATE', 'alias.0', 'move'))
      .toEqual({ type: 'alias', sourceId: 'hm-rpc.0.ABC.STATE', targetPath: 'alias.0' });
  });

  it('non-alias source onto an alias.0.* subfolder → alias creation', () => {
    expect(resolveDropAction('hm-rpc.0.ABC.STATE', 'alias.0.living_room', 'copy'))
      .toEqual({ type: 'alias', sourceId: 'hm-rpc.0.ABC.STATE', targetPath: 'alias.0.living_room' });
  });

  it('alias source onto an alias.0.* target → move/copy, not another alias', () => {
    expect(resolveDropAction('alias.0.foo.bar', 'alias.0.other', 'move'))
      .toEqual({ type: 'move', sourceId: 'alias.0.foo.bar', targetPath: 'alias.0.other' });
  });

  it('non-alias source onto a non-alias target → move (mode: move)', () => {
    expect(resolveDropAction('hm-rpc.0.ABC.STATE', 'hm-rpc.0.XYZ', 'move'))
      .toEqual({ type: 'move', sourceId: 'hm-rpc.0.ABC.STATE', targetPath: 'hm-rpc.0.XYZ' });
  });

  it('non-alias source onto a non-alias target → copy (mode: copy)', () => {
    expect(resolveDropAction('hm-rpc.0.ABC.STATE', 'hm-rpc.0.XYZ', 'copy'))
      .toEqual({ type: 'copy', sourceId: 'hm-rpc.0.ABC.STATE', targetPath: 'hm-rpc.0.XYZ' });
  });

  it('dropping onto the source\'s own current parent folder is a no-op', () => {
    expect(resolveDropAction('hm-rpc.0.ABC.STATE', 'hm-rpc.0.ABC', 'move')).toBeNull();
  });

  it('a bare "alias" target path (not alias.0) does not count as an alias-namespace target', () => {
    expect(resolveDropAction('hm-rpc.0.ABC.STATE', 'alias', 'move'))
      .toEqual({ type: 'move', sourceId: 'hm-rpc.0.ABC.STATE', targetPath: 'alias' });
  });

  it('a different alias instance (alias.1.*) does not count as an alias-namespace target', () => {
    expect(resolveDropAction('hm-rpc.0.ABC.STATE', 'alias.1.foo', 'move'))
      .toEqual({ type: 'move', sourceId: 'hm-rpc.0.ABC.STATE', targetPath: 'alias.1.foo' });
  });
});
