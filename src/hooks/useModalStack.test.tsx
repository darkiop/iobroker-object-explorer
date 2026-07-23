import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { useModalStack, hasOpenModal, __resetModalStack } from './useModalStack';

afterEach(() => { cleanup(); __resetModalStack(); });

function Probe({ label, onTop }: { label: string; onTop: (l: string, v: boolean) => void }) {
  const isTop = useModalStack();
  onTop(label, isTop);
  return <div>{label}</div>;
}

describe('useModalStack', () => {
  it('reports a single modal as topmost', () => {
    const seen: Record<string, boolean> = {};
    render(<Probe label="a" onTop={(l, v) => { seen[l] = v; }} />);
    expect(seen.a).toBe(true);
  });

  it('reports only the last-mounted modal as topmost', () => {
    const seen: Record<string, boolean> = {};
    const cb = (l: string, v: boolean) => { seen[l] = v; };
    render(<><Probe label="a" onTop={cb} /><Probe label="b" onTop={cb} /></>);
    expect(seen.a).toBe(false);
    expect(seen.b).toBe(true);
  });

  it('reports whether any modal is open, for global key handlers', () => {
    expect(hasOpenModal()).toBe(false);
    const { unmount } = render(<Probe label="a" onTop={() => {}} />);
    expect(hasOpenModal()).toBe(true);
    unmount();
    expect(hasOpenModal()).toBe(false);
  });

  it('promotes the previous modal back to topmost when the top unmounts', () => {
    const seen: Record<string, boolean> = {};
    const cb = (l: string, v: boolean) => { seen[l] = v; };
    const { rerender } = render(
      <><Probe label="a" onTop={cb} /><Probe label="b" onTop={cb} /></>
    );
    expect(seen.a).toBe(false);
    rerender(<><Probe label="a" onTop={cb} /></>);
    expect(seen.a).toBe(true);
  });
});
