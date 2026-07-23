import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useColumnResize, LS_WIDTHS_KEY } from './useColumnResize';
import { BUILTIN_DEFAULT_WIDTHS, BUILTIN_MIN_WIDTHS, BUILTIN_MAX_WIDTHS } from '../components/statelist/StateListColumns';
import { DEL_COL_WIDTH } from '../components/statelist/StateListConstants';
import type { SortKey } from '../components/statelist/StateListColumns';

function setup(containerWidth: number, visibleCols: SortKey[], startWidths?: Partial<Record<SortKey, number>>) {
  if (startWidths) localStorage.setItem(LS_WIDTHS_KEY, JSON.stringify(startWidths));
  const el = document.createElement('div');
  Object.defineProperty(el, 'clientWidth', { value: containerWidth });
  const containerRef = { current: el };
  return renderHook(() =>
    useColumnResize({
      effectiveDefaults: BUILTIN_DEFAULT_WIDTHS,
      effectiveMin: BUILTIN_MIN_WIDTHS,
      effectiveMax: BUILTIN_MAX_WIDTHS,
      visibleCols,
      containerRef,
    })
  );
}

function total(widths: Record<SortKey, number>, visibleCols: SortKey[]) {
  return DEL_COL_WIDTH + visibleCols.reduce((sum, k) => sum + widths[k], 0);
}

describe('fitToContainer', () => {
  beforeEach(() => localStorage.clear());

  it('fills the container exactly on a wide (4K) viewport', () => {
    const cols: SortKey[] = ['checkbox', 'id', 'name', 'room', 'function', 'role', 'value', 'ts'];
    const { result } = setup(3400, cols);
    act(() => result.current.fitToContainer());
    expect(total(result.current.colWidths, cols)).toBe(3400);
  });

  it('never overflows a narrow container where min widths bind', () => {
    const cols: SortKey[] = ['checkbox', 'id', 'name', 'room', 'function', 'type', 'role', 'value', 'unit', 'ack', 'ts'];
    const { result } = setup(900, cols);
    act(() => result.current.fitToContainer());
    expect(total(result.current.colWidths, cols)).toBeLessThanOrEqual(900);
  });

  it('budgets icon columns with the defaults it resets them to', () => {
    const cols: SortKey[] = ['checkbox', 'alias', 'id', 'name', 'value'];
    // stored icon widths differ from the defaults the fit resets them to
    const { result } = setup(2000, cols, { checkbox: 90, alias: 90, id: 400, name: 300, value: 150 });
    act(() => result.current.fitToContainer());
    expect(result.current.colWidths.checkbox).toBe(BUILTIN_DEFAULT_WIDTHS.checkbox);
    expect(total(result.current.colWidths, cols)).toBe(2000);
  });

  it('caps columns at their max instead of overshooting', () => {
    const cols: SortKey[] = ['checkbox', 'id', 'name'];
    const { result } = setup(6000, cols);
    act(() => result.current.fitToContainer());
    expect(result.current.colWidths.id).toBeLessThanOrEqual(BUILTIN_MAX_WIDTHS.id!);
    expect(result.current.colWidths.name).toBeLessThanOrEqual(BUILTIN_MAX_WIDTHS.name!);
    expect(total(result.current.colWidths, cols)).toBeLessThanOrEqual(6000);
  });
});
