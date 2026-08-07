import { describe, it, expect } from 'vitest';
import { roleMatches, roleTop } from './roleMatch';

describe('roleMatches', () => {
  it('matches the bare role', () => {
    expect(roleMatches('switch', 'switch')).toBe(true);
    expect(roleMatches('button', 'button')).toBe(true);
  });

  it('matches a sub-role', () => {
    expect(roleMatches('switch.light', 'switch')).toBe(true);
    expect(roleMatches('button.long', 'button')).toBe(true);
  });

  it('ignores the case of the role — ioBroker does not enforce lower case (B-31)', () => {
    expect(roleMatches('Switch', 'switch')).toBe(true);
    expect(roleMatches('SWITCH', 'switch')).toBe(true);
    expect(roleMatches('Switch.Light', 'switch')).toBe(true);
    expect(roleMatches('Button', 'button')).toBe(true);
    expect(roleMatches('Url', 'url')).toBe(true);
  });

  it('does not match a different role', () => {
    expect(roleMatches('level', 'switch')).toBe(false);
    expect(roleMatches('indicator.maintenance', 'switch')).toBe(false);
  });

  it('does not match on a bare prefix without the dot separator', () => {
    expect(roleMatches('switchboard', 'switch')).toBe(false);
    expect(roleMatches('Switchboard', 'switch')).toBe(false);
  });

  it('tolerates an empty or missing role', () => {
    expect(roleMatches('', 'switch')).toBe(false);
    expect(roleMatches(undefined, 'switch')).toBe(false);
    expect(roleMatches(null, 'switch')).toBe(false);
  });
});

describe('roleTop', () => {
  it('returns the first segment', () => {
    expect(roleTop('switch.light')).toBe('switch');
    expect(roleTop('value')).toBe('value');
  });

  it('lower-cases the segment so a color lookup still hits (B-31)', () => {
    expect(roleTop('Switch.Light')).toBe('switch');
    expect(roleTop('LEVEL')).toBe('level');
  });

  it('tolerates an empty or missing role', () => {
    expect(roleTop('')).toBe('');
    expect(roleTop(undefined)).toBe('');
    expect(roleTop(null)).toBe('');
  });
});
