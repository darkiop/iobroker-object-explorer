import { Profiler } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Tooltip, TooltipProvider } from './Tooltip';

describe('Tooltip', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it('shows content after hover delay and hides on unhover', async () => {
    const user = userEvent.setup({ delay: null, advanceTimers: vi.advanceTimersByTime });
    render(
      <TooltipProvider delayDuration={300} disableHoverableContent>
        <Tooltip content="Hello tooltip">
          <button>Trigger</button>
        </Tooltip>
      </TooltipProvider>
    );

    expect(screen.queryAllByText('Hello tooltip')).toHaveLength(0);

    await user.hover(screen.getByText('Trigger'));
    await waitFor(() => expect(screen.queryAllByText('Hello tooltip').length).toBeGreaterThan(0));

    await user.unhover(screen.getByText('Trigger'));
    await waitFor(() => expect(screen.queryAllByText('Hello tooltip')).toHaveLength(0));
  });

  it('renders only children when content is undefined', () => {
    render(
      <TooltipProvider>
        <Tooltip content={undefined}>
          <button>NoTooltip</button>
        </Tooltip>
      </TooltipProvider>
    );
    expect(screen.getByText('NoTooltip')).not.toBeNull();
  });

  it('clamps tooltip position so it never renders outside the viewport', async () => {
    const user = userEvent.setup({ delay: null, advanceTimers: vi.advanceTimersByTime });
    render(
      <TooltipProvider delayDuration={0}>
        <Tooltip content="Edge tooltip">
          <button>EdgeTrigger</button>
        </Tooltip>
      </TooltipProvider>
    );

    const trigger = screen.getByText('EdgeTrigger');
    fireEvent.mouseEnter(trigger, { clientX: 5000, clientY: 5000 });
    fireEvent.mouseMove(trigger, { clientX: 5000, clientY: 5000 });

    await waitFor(() => expect(screen.queryByTestId('tooltip-content')).not.toBeNull());

    const el = screen.getByTestId('tooltip-content') as HTMLElement;
    const left = parseFloat(el.style.left);
    const top = parseFloat(el.style.top);
    expect(left).toBeLessThanOrEqual(window.innerWidth - 8);
    expect(top).toBeLessThanOrEqual(window.innerHeight - 8);

    await user.unhover(trigger);
  });

  it('shows only the innermost tooltip when triggers are nested', async () => {
    render(
      <TooltipProvider delayDuration={0}>
        <Tooltip content="Row tooltip">
          <div>
            Row
            <Tooltip content="Cell tooltip">
              <span>Cell</span>
            </Tooltip>
          </div>
        </Tooltip>
      </TooltipProvider>
    );

    const row = screen.getByText('Row');
    const cell = screen.getByText('Cell');

    fireEvent.mouseEnter(row, { clientX: 10, clientY: 10 });
    await waitFor(() => expect(screen.queryAllByText('Row tooltip').length).toBeGreaterThan(0));

    fireEvent.mouseEnter(cell, { clientX: 12, clientY: 12 });
    await waitFor(() => expect(screen.queryAllByText('Cell tooltip').length).toBeGreaterThan(0));
    expect(screen.queryAllByText('Row tooltip')).toHaveLength(0);

    // Back on the row itself the outer tooltip takes over again.
    fireEvent.mouseLeave(cell, { clientX: 10, clientY: 10 });
    fireEvent.mouseMove(row, { clientX: 10, clientY: 10 });
    await waitFor(() => expect(screen.queryAllByText('Row tooltip').length).toBeGreaterThan(0));
    expect(screen.queryAllByText('Cell tooltip')).toHaveLength(0);
  });

  it('does not re-render while a mousemove is pending or tracking the cursor', () => {
    const onRender = vi.fn();
    render(
      <Profiler id="tooltip-probe" onRender={onRender}>
        <TooltipProvider delayDuration={1000}>
          <Tooltip content="Hello">
            <button>MoveTrigger</button>
          </Tooltip>
        </TooltipProvider>
      </Profiler>
    );

    expect(onRender).toHaveBeenCalledTimes(1); // initial mount only

    const trigger = screen.getByText('MoveTrigger');
    fireEvent.mouseEnter(trigger, { clientX: 10, clientY: 10 });
    for (let i = 0; i < 20; i++) {
      fireEvent.mouseMove(trigger, { clientX: 10 + i, clientY: 10 + i });
    }

    // Delay (1000ms) never advanced, so the tooltip never shows — and none of
    // the mouseenter/mousemove handling above should have caused a re-render.
    expect(onRender).toHaveBeenCalledTimes(1);
  });
});
