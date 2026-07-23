import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef } from 'react';
import { useFocusTrap } from './useFocusTrap';

afterEach(cleanup);

function Trapped({ active = true }: { active?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, active);
  return (
    <div ref={ref}>
      <button>first</button>
      <button>middle</button>
      <button>last</button>
    </div>
  );
}

describe('useFocusTrap', () => {
  it('focuses the first focusable element on mount', () => {
    render(<Trapped />);
    expect(document.activeElement).toHaveProperty('textContent', 'first');
  });

  it('wraps Tab from the last element back to the first', async () => {
    const user = userEvent.setup();
    render(<Trapped />);
    await user.tab();
    await user.tab();
    expect(document.activeElement).toHaveProperty('textContent', 'last');
    await user.tab();
    expect(document.activeElement).toHaveProperty('textContent', 'first');
  });

  it('wraps Shift+Tab from the first element to the last', async () => {
    const user = userEvent.setup();
    render(<Trapped />);
    await user.tab({ shift: true });
    expect(document.activeElement).toHaveProperty('textContent', 'last');
  });

  it('restores focus to the previously active element on unmount', () => {
    const outside = document.createElement('button');
    outside.textContent = 'outside';
    document.body.appendChild(outside);
    outside.focus();
    const { unmount } = render(<Trapped />);
    expect(document.activeElement).toHaveProperty('textContent', 'first');
    unmount();
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });

  it('does nothing when inactive', () => {
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    render(<Trapped active={false} />);
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });
});
