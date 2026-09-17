import { describe, it, expect } from 'vitest';
import { resolveNavigateTarget } from './navigateTarget';

describe('resolveNavigateTarget', () => {
  it('single id, panel 2 closed → self pane, pattern is the id', () => {
    expect(resolveNavigateTarget(['hm-rpc.0.ABC.STATE'], false))
      .toEqual({ pane: 'self', pattern: 'hm-rpc.0.ABC.STATE' });
  });

  it('single id, panel 2 open → other pane, pattern is the id', () => {
    expect(resolveNavigateTarget(['hm-rpc.0.ABC.STATE'], true))
      .toEqual({ pane: 'other', pattern: 'hm-rpc.0.ABC.STATE' });
  });

  it('multiple ids, panel 2 closed → self pane, pattern falls back to alias.0.*', () => {
    expect(resolveNavigateTarget(['alias.0.a', 'alias.0.b'], false))
      .toEqual({ pane: 'self', pattern: 'alias.0.*' });
  });

  it('multiple ids, panel 2 open → other pane, pattern falls back to alias.0.*', () => {
    expect(resolveNavigateTarget(['alias.0.a', 'alias.0.b'], true))
      .toEqual({ pane: 'other', pattern: 'alias.0.*' });
  });

  it('empty ids array → pattern falls back to alias.0.*', () => {
    expect(resolveNavigateTarget([], false))
      .toEqual({ pane: 'self', pattern: 'alias.0.*' });
  });
});
