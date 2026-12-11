import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDraftDebounce } from './useDraftDebounce';

describe('useDraftDebounce', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('updates the draft immediately but delays the commit', () => {
    const commit = vi.fn();
    const { result } = renderHook(() => useDraftDebounce('', commit, 300));

    act(() => { result.current.setDraft('a'); });
    expect(result.current.draft).toBe('a');
    expect(commit).not.toHaveBeenCalled();

    act(() => { vi.advanceTimersByTime(299); });
    expect(commit).not.toHaveBeenCalled();

    act(() => { vi.advanceTimersByTime(1); });
    expect(commit).toHaveBeenCalledWith('a');
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it('resets the delay on every new keystroke', () => {
    const commit = vi.fn();
    const { result } = renderHook(() => useDraftDebounce('', commit, 300));

    act(() => { result.current.setDraft('a'); });
    act(() => { vi.advanceTimersByTime(200); });
    act(() => { result.current.setDraft('ab'); });
    act(() => { vi.advanceTimersByTime(200); });
    expect(commit).not.toHaveBeenCalled();

    act(() => { vi.advanceTimersByTime(100); });
    expect(commit).toHaveBeenCalledWith('ab');
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it('commitNow commits synchronously and cancels a pending debounce', () => {
    const commit = vi.fn();
    const { result } = renderHook(() => useDraftDebounce('', commit, 300));

    act(() => { result.current.setDraft('a'); });
    act(() => { result.current.commitNow('b'); });
    expect(result.current.draft).toBe('b');
    expect(commit).toHaveBeenCalledWith('b');
    expect(commit).toHaveBeenCalledTimes(1);

    act(() => { vi.advanceTimersByTime(300); });
    expect(commit).toHaveBeenCalledTimes(1); // the earlier debounce for 'a' must not also fire
  });

  it('syncs the draft when the committed value changes from outside', () => {
    const commit = vi.fn();
    const { result, rerender } = renderHook(
      ({ committed }) => useDraftDebounce(committed, commit, 300),
      { initialProps: { committed: '' } }
    );

    rerender({ committed: 'external' });
    expect(result.current.draft).toBe('external');
  });
});
