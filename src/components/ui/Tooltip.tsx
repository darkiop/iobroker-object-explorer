import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface TooltipContextValue {
  delayDuration: number;
}

const TooltipContext = createContext<TooltipContextValue>({ delayDuration: 700 });

export interface TooltipProviderProps {
  delayDuration?: number;
  disableHoverableContent?: boolean;
  children: React.ReactNode;
}

export function TooltipProvider({ delayDuration = 700, children }: TooltipProviderProps) {
  return <TooltipContext.Provider value={{ delayDuration }}>{children}</TooltipContext.Provider>;
}

/**
 * The handlers Tooltip layers onto its child. Spelled out because React 19 types
 * `ReactElement` props as `unknown` unless a shape is given, and cloneElement below
 * has to read the child's own handler off `children.props` to chain it.
 */
type TooltipTriggerProps = {
  onMouseEnter?: React.MouseEventHandler;
  onMouseMove?: React.MouseEventHandler;
  onMouseLeave?: React.MouseEventHandler;
  onFocus?: React.FocusEventHandler;
  onBlur?: React.FocusEventHandler;
};

export interface TooltipProps {
  content: React.ReactNode;
  children: React.ReactElement<TooltipTriggerProps>;
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
  className?: string;
}

const CURSOR_OFFSET_X = 14;
const CURSOR_OFFSET_Y = 18;
const VIEWPORT_MARGIN = 8;

/**
 * Lets a tooltip tell the one wrapping it that the pointer reached a more specific
 * trigger. Rows carry a tooltip of their own (StateRow wraps the whole `<tr>`), so
 * without this both the row and the hovered cell would pop up a box at once.
 */
const TooltipNestingContext = createContext<{ setChildActive: (active: boolean) => void } | null>(null);

export function Tooltip({ content, children, className }: TooltipProps) {
  const { delayDuration } = useContext(TooltipContext);
  const parent = useContext(TooltipNestingContext);
  const [childActive, setChildActive] = useState(false);
  const [visible, setVisible] = useState(false);
  // Cursor position lives in a ref, not state: mousemove fires on every pixel of
  // movement, and routing that through setState re-rendered this component (and
  // reconciled its cloned child) once per pixel, for every one of the ~90 Tooltip
  // instances in the app — including instances that never end up shown, since the
  // old code updated state during the pending delay too. Position updates now go
  // straight onto the mounted node's style; only show/hide (`visible`) still needs
  // a render, since that's what mounts/unmounts the portal.
  const posRef = useRef({ x: 0, y: 0 });
  const contentRef = useRef<HTMLDivElement>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pendingRef = useRef(false);
  // A nested trigger took over: drop whatever this tooltip was about to show.
  // Done here rather than in an effect on `childActive`, because this call is
  // the only thing that ever turns the flag on — handling it at the source
  // keeps the timer and ref writes out of render and off the effect path.
  const handleChildActive = useCallback((active: boolean) => {
    setChildActive(active);
    if (!active) return;
    clearTimeout(timeoutRef.current);
    pendingRef.current = false;
    setVisible(false);
  }, []);
  const nesting = useMemo(() => ({ setChildActive: handleChildActive }), [handleChildActive]);

  useEffect(() => () => clearTimeout(timeoutRef.current), []);

  // Computes the viewport-clamped position for the given cursor point and writes
  // it directly onto the mounted tooltip node — no setState, so no re-render.
  // Before the node is mounted (pending phase) this only updates `posRef`.
  const applyPos = useCallback((x: number, y: number) => {
    posRef.current = { x, y };
    const el = contentRef.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    let px = x + CURSOR_OFFSET_X;
    let py = y + CURSOR_OFFSET_Y;
    if (px + width + VIEWPORT_MARGIN > window.innerWidth) px = x - width - CURSOR_OFFSET_X;
    if (py + height + VIEWPORT_MARGIN > window.innerHeight) py = y - height - CURSOR_OFFSET_Y;
    px = Math.max(VIEWPORT_MARGIN, Math.min(px, window.innerWidth - width - VIEWPORT_MARGIN));
    py = Math.max(VIEWPORT_MARGIN, Math.min(py, window.innerHeight - height - VIEWPORT_MARGIN));
    el.style.left = `${px}px`;
    el.style.top = `${py}px`;
    el.style.visibility = 'visible';
  }, []);

  // The portal just mounted (visible flipped true): paint the clamped position
  // before the browser's next paint so there's no flash at the unclamped
  // fallback spot the initial inline style uses.
  useLayoutEffect(() => {
    if (!visible) return;
    applyPos(posRef.current.x, posRef.current.y);
  }, [visible, applyPos]);

  if (content === undefined || content === null || content === '') {
    return children;
  }

  function scheduleShow(x: number, y: number) {
    applyPos(x, y);
    clearTimeout(timeoutRef.current);
    if (childActive) return;
    // The pointer sits on this trigger, so any tooltip further out must stand down.
    parent?.setChildActive(true);
    pendingRef.current = true;
    timeoutRef.current = setTimeout(() => { pendingRef.current = false; setVisible(true); }, delayDuration);
  }

  function hide() {
    clearTimeout(timeoutRef.current);
    pendingRef.current = false;
    parent?.setChildActive(false);
    setVisible(false);
  }

  const child = React.cloneElement(children, {
    onMouseEnter: (e: React.MouseEvent) => {
      children.props.onMouseEnter?.(e);
      scheduleShow(e.clientX, e.clientY);
    },
    onMouseMove: (e: React.MouseEvent) => {
      children.props.onMouseMove?.(e);
      // Nothing scheduled and nothing shown means a nested trigger had suppressed this
      // tooltip and the pointer has since moved back out of it — start over.
      if (!visible && !pendingRef.current) { scheduleShow(e.clientX, e.clientY); return; }
      applyPos(e.clientX, e.clientY);
    },
    onMouseLeave: (e: React.MouseEvent) => {
      children.props.onMouseLeave?.(e);
      hide();
    },
    onFocus: (e: React.FocusEvent) => {
      children.props.onFocus?.(e);
      const rect = (e.target as HTMLElement).getBoundingClientRect();
      scheduleShow(rect.left, rect.bottom);
    },
    onBlur: (e: React.FocusEvent) => {
      children.props.onBlur?.(e);
      hide();
    },
  });

  return (
    <TooltipNestingContext.Provider value={nesting}>
      {child}
      {visible &&
        createPortal(
          <div
            ref={contentRef}
            data-testid="tooltip-content"
            style={{
              // Placeholder coords only — visibility starts 'hidden' and the
              // useLayoutEffect above overwrites both via direct DOM style
              // writes before paint, so reading posRef.current here (which
              // `react-hooks/refs` flags as a render-time ref read) would add
              // nothing.
              position: 'fixed',
              top: 0,
              left: 0,
              visibility: 'hidden',
            }}
            className={
              className ??
              'z-9999 px-2.5 py-1.5 rounded shadow-lg border text-xs font-mono bg-gray-900 border-gray-600 text-gray-100 dark:bg-gray-950 dark:border-gray-700 pointer-events-none'
            }
          >
            {content}
          </div>,
          document.body
        )}
    </TooltipNestingContext.Provider>
  );
}
