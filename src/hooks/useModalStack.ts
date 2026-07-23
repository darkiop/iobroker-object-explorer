import { useEffect, useId, useState } from 'react';

let stack: string[] = [];
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((fn) => fn());
}

/** Test-only: clears the stack between cases. */
export function __resetModalStack() {
  stack = [];
  listeners.clear();
}

/**
 * Registers the calling modal on a global stack and returns whether it is
 * currently the topmost one. Only the topmost modal should react to Escape or
 * hold the focus trap.
 */
export function useModalStack(): boolean {
  const id = useId();
  const [, force] = useState(0);

  useEffect(() => {
    stack = [...stack, id];
    notify();
    const listener = () => force((n) => n + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      stack = stack.filter((x) => x !== id);
      notify();
    };
  }, [id]);

  return stack.length === 0 || stack[stack.length - 1] === id;
}
