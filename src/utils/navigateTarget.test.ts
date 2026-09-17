import { describe, it, expect } from 'vitest';
import { resolveNavigateTarget } from './navigateTarget';

describe('resolveNavigateTarget', () => {
  it('single id, panel 2 closed → self pane, targetId is the id', () => {
    expect(resolveNavigateTarget(['hm-rpc.0.ABC.STATE'], false))
      .toEqual({ pane: 'self', targetId: 'hm-rpc.0.ABC.STATE' });
  });

  it('single id, panel 2 open → other pane, targetId is the id', () => {
    expect(resolveNavigateTarget(['hm-rpc.0.ABC.STATE'], true))
      .toEqual({ pane: 'other', targetId: 'hm-rpc.0.ABC.STATE' });
  });

  it('multiple ids → targetId is the first one', () => {
    expect(resolveNavigateTarget(['alias.0.a', 'alias.0.b'], true))
      .toEqual({ pane: 'other', targetId: 'alias.0.a' });
  });

  it('empty ids array → targetId is empty', () => {
    expect(resolveNavigateTarget([], false))
      .toEqual({ pane: 'self', targetId: '' });
  });
});
