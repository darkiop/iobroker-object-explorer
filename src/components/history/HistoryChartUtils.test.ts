import { describe, it, expect } from 'vitest';
import { formatTableValue } from './HistoryChartUtils';

describe('formatTableValue', () => {
  it('renders a stored null as "null", not as a missing value', () => {
    expect(formatTableValue(null)).toBe('null');
    expect(formatTableValue(null, '°C')).toBe('null');
  });

  it('renders an absent data point as an em dash', () => {
    expect(formatTableValue(undefined)).toBe('—');
    expect(formatTableValue(undefined, '°C')).toBe('—');
  });

  it('renders numbers, appending the unit when given', () => {
    expect(formatTableValue(21.5)).toBe('21.5');
    expect(formatTableValue(21.5, '°C')).toBe('21.5 °C');
  });

  it('keeps falsy-but-present values', () => {
    expect(formatTableValue(0, 'W')).toBe('0 W');
    expect(formatTableValue(false)).toBe('false');
    expect(formatTableValue('')).toBe('');
  });
});
